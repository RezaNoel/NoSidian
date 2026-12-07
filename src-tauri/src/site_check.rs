//! Checks a GitHub Pages target before and after publishing, so a publish
//! does not end with a build that sits in "Queued" without the person
//! knowing why.
//!
//! What it looks at: GitHub's own status page (an Actions or Pages incident
//! leaves every build queued), whether the repository is private on a free
//! plan (Pages is off there), whether Actions is turned on for the
//! repository, whether Pages builds from the branch NoSidian pushes to
//! (and not from a custom workflow), the `github-pages` environment's
//! approval and branch rules, and builds that are stuck in the queue.
//!
//! With `fix` set, the safe repairs are made on the spot: Actions turned on,
//! Pages pointed at the branch, the branch allowed in the environment, and
//! older stuck builds cancelled (the newest push carries the whole site).
//! Making a private repository public is never done without the person
//! pressing the button for it (`site_github_fix`).

#![allow(clippy::result_large_err)]

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use crate::commands::CmdResult;
use crate::github::{Api, GitHub};
use crate::site::{err, gh, gh_err, github_target, SiteTarget};
use crate::sync::parse_rfc3339;

/// A queued build older than this is treated as stuck.
const STUCK_QUEUED_SECS: u64 = 5 * 60;
/// A running Pages build older than this blocks the ones behind it.
const STUCK_RUNNING_SECS: u64 = 20 * 60;
const STATUS_URL: &str = "https://www.githubstatus.com/api/v2/summary.json";

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SiteIssue {
    /// Stable id the app turns into a sentence: github-incident,
    /// private-free, actions-off, pages-workflow, pages-branch, pages-off,
    /// needs-approval, branch-blocked, runs-queued, run-stuck, build-errored.
    pub code: String,
    /// Extra words for the sentence (incident name, branch, count, error).
    pub detail: String,
    /// Put right by this check.
    pub fixed: bool,
    /// Can be put right with a button (`site_github_fix`).
    pub fixable: bool,
}

fn issue(code: &str, detail: impl ToString) -> SiteIssue {
    SiteIssue { code: code.into(), detail: detail.to_string(), fixed: false, fixable: false }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RunInfo {
    /// queued, waiting, in_progress, completed, ...
    pub status: String,
    pub conclusion: Option<String>,
    /// Seconds since GitHub created the run.
    pub age: u64,
    pub url: String,
    pub sha: String,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SiteCheck {
    pub repo: String,
    pub issues: Vec<SiteIssue>,
    pub run: Option<RunInfo>,
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn age_of(created: &str) -> u64 {
    let at = parse_rfc3339(created) / 1000;
    if at == 0 { 0 } else { now_secs().saturating_sub(at) }
}

fn run_info(r: &Value) -> RunInfo {
    let s = |k: &str| r.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    RunInfo {
        status: s("status"),
        conclusion: r.get("conclusion").and_then(|x| x.as_str()).map(str::to_string),
        age: age_of(&s("created_at")),
        url: s("html_url"),
        sha: s("head_sha"),
    }
}

/// Names of GitHub's Actions/Pages incidents going on now, from the public
/// status page. Empty when all is well or the page cannot be read.
pub fn github_incidents() -> Vec<String> {
    let Ok(resp) = ureq::get(STATUS_URL).timeout(Duration::from_secs(8)).set("User-Agent", "NoSidian").call() else {
        return Vec::new();
    };
    let Ok(v) = resp.into_json::<Value>() else { return Vec::new() };
    incidents_from(&v)
}

fn incidents_from(v: &Value) -> Vec<String> {
    let watched = |name: &str| name == "Actions" || name == "Pages";
    let mut out: Vec<String> = Vec::new();
    let bad: Vec<String> = v
        .get("components")
        .and_then(|x| x.as_array())
        .into_iter()
        .flatten()
        .filter(|c| watched(c.get("name").and_then(|x| x.as_str()).unwrap_or("")))
        .filter(|c| c.get("status").and_then(|x| x.as_str()).is_some_and(|s| s != "operational"))
        .filter_map(|c| c.get("name").and_then(|x| x.as_str()).map(str::to_string))
        .collect();
    if bad.is_empty() {
        return out;
    }
    for i in v.get("incidents").and_then(|x| x.as_array()).into_iter().flatten() {
        if let Some(n) = i.get("name").and_then(|x| x.as_str()) {
            out.push(n.to_string());
        }
    }
    if out.is_empty() {
        out.push(bad.join(", "));
    }
    out
}

/// GitHub's own Pages build ("pages build and deployment"), or a workflow
/// that deploys Pages; other workflows in the repository are left alone.
fn is_pages_run(r: &Value) -> bool {
    let path = r.get("path").and_then(|x| x.as_str()).unwrap_or("");
    let name = r.get("name").and_then(|x| x.as_str()).unwrap_or("").to_ascii_lowercase();
    path.starts_with("dynamic/pages") || name.contains("pages")
}

/// Pages runs with the given status, newest first.
fn runs(api: &Api, full: &str, status: &str) -> Vec<Value> {
    let q = if status.is_empty() { "per_page=20".to_string() } else { format!("status={status}&per_page=50") };
    gh(api, "GET", &format!("/repos/{full}/actions/runs?{q}"), None)
        .ok()
        .and_then(|v| v.get("workflow_runs").and_then(|x| x.as_array()).cloned())
        .unwrap_or_default()
        .into_iter()
        .filter(is_pages_run)
        .collect()
}

/// The newest Pages build in the repository.
pub fn latest_run(api: &Api, full: &str) -> Option<RunInfo> {
    runs(api, full, "").first().map(run_info)
}

/// Waits up to ~12 s for GitHub to start the run for commit `sha`.
pub fn wait_for_run(api: &Api, full: &str, sha: &str) -> Option<RunInfo> {
    for _ in 0..6 {
        std::thread::sleep(Duration::from_secs(2));
        if let Some(r) = latest_run(api, full) {
            if r.sha == sha || sha.is_empty() {
                return Some(r);
            }
        }
    }
    None
}

/// After a publish: when the new build is still queued and GitHub reports
/// an incident, say so (the check before the push may have been clean).
pub fn note_run(issues: &mut Vec<SiteIssue>, run: Option<&RunInfo>) {
    let queued = run.is_some_and(|r| r.status == "queued" || r.status == "waiting" || r.status == "pending");
    if queued && !issues.iter().any(|i| i.code == "github-incident") {
        for name in github_incidents() {
            issues.push(issue("github-incident", name));
        }
    }
}

/// Looks the target over; with `fix`, repairs what is safe to repair.
pub fn check(api: &Api, me: &Value, full: &str, branch: &str, fix: bool) -> Vec<SiteIssue> {
    let mut out: Vec<SiteIssue> = github_incidents().into_iter().map(|n| issue("github-incident", n)).collect();

    let repo = match gh(api, "GET", &format!("/repos/{full}"), None) {
        Ok(r) => r,
        // Not made yet: the publish creates it public, with Pages on.
        Err(_) => return out,
    };
    let private = repo.get("private").and_then(|x| x.as_bool()).unwrap_or(false);
    let plan = me.pointer("/plan/name").and_then(|x| x.as_str()).unwrap_or("free");
    let owner_is_me = repo.pointer("/owner/login").and_then(|x| x.as_str()) == me.get("login").and_then(|x| x.as_str());
    if private && plan == "free" && owner_is_me {
        let mut i = issue("private-free", full);
        i.fixable = true;
        out.push(i);
        return out;
    }

    // Actions must be on: every Pages build is a workflow run now.
    if let Ok(p) = gh(api, "GET", &format!("/repos/{full}/actions/permissions"), None) {
        if p.get("enabled").and_then(|x| x.as_bool()) == Some(false) {
            let mut i = issue("actions-off", "");
            if fix {
                i.fixed = gh(api, "PUT", &format!("/repos/{full}/actions/permissions"), Some(&json!({ "enabled": true, "allowed_actions": "all" }))).is_ok();
            }
            out.push(i);
        }
    }

    // Pages: on, built from our branch, by GitHub's own build (not a custom workflow).
    match gh(api, "GET", &format!("/repos/{full}/pages"), None) {
        Ok(p) => {
            let wrong_type = p.get("build_type").and_then(|x| x.as_str()) == Some("workflow");
            let from = p.pointer("/source/branch").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let wrong_branch = !from.is_empty() && from != branch;
            if wrong_type || wrong_branch {
                let mut i = if wrong_type { issue("pages-workflow", branch) } else { issue("pages-branch", format!("{from} → {branch}")) };
                if fix {
                    let body = json!({ "build_type": "legacy", "source": { "branch": branch, "path": "/" } });
                    i.fixed = gh(api, "PUT", &format!("/repos/{full}/pages"), Some(&body)).is_ok();
                }
                out.push(i);
            }
            if let Ok(b) = gh(api, "GET", &format!("/repos/{full}/pages/builds/latest"), None) {
                if b.get("status").and_then(|x| x.as_str()) == Some("errored") {
                    let msg = b.pointer("/error/message").and_then(|x| x.as_str()).unwrap_or("").to_string();
                    out.push(issue("build-errored", msg));
                }
            }
        }
        // Turned on by the publish itself.
        Err(ureq::Error::Status(404, _)) => out.push(SiteIssue { fixed: fix, ..issue("pages-off", "") }),
        Err(_) => {}
    }

    // The github-pages environment: reviewers hold every deploy until
    // someone approves it; a branch rule can shut our branch out.
    if let Ok(env) = gh(api, "GET", &format!("/repos/{full}/environments/github-pages"), None) {
        let reviewers = env
            .get("protection_rules")
            .and_then(|x| x.as_array())
            .into_iter()
            .flatten()
            .any(|r| r.get("type").and_then(|x| x.as_str()) == Some("required_reviewers"));
        if reviewers {
            out.push(issue("needs-approval", ""));
        }
        if env.pointer("/deployment_branch_policy/custom_branch_policies").and_then(|x| x.as_bool()) == Some(true) {
            let names: Vec<String> = gh(api, "GET", &format!("/repos/{full}/environments/github-pages/deployment-branch-policies?per_page=100"), None)
                .ok()
                .and_then(|v| v.get("branch_policies").and_then(|x| x.as_array()).cloned())
                .unwrap_or_default()
                .iter()
                .filter_map(|p| p.get("name").and_then(|x| x.as_str()).map(str::to_string))
                .collect();
            if !names.iter().any(|n| branch_matches(n, branch)) {
                let mut i = issue("branch-blocked", branch);
                if fix {
                    i.fixed = gh(api, "POST", &format!("/repos/{full}/environments/github-pages/deployment-branch-policies"), Some(&json!({ "name": branch, "type": "branch" }))).is_ok();
                }
                out.push(i);
            }
        }
    }

    // Builds that are stuck. Pages builds run one at a time per repository,
    // so an old one hanging holds every later one in the queue.
    let mut queued: Vec<Value> = runs(api, full, "queued");
    queued.extend(runs(api, full, "waiting"));
    queued.sort_by_key(|r| std::cmp::Reverse(r.get("created_at").and_then(|x| x.as_str()).unwrap_or("").to_string()));
    let stale: Vec<&Value> = queued.iter().filter(|r| age_of(r.get("created_at").and_then(|x| x.as_str()).unwrap_or("")) > STUCK_QUEUED_SECS).collect();
    let running: Vec<Value> = runs(api, full, "in_progress")
        .into_iter()
        .filter(|r| age_of(r.get("created_at").and_then(|x| x.as_str()).unwrap_or("")) > STUCK_RUNNING_SECS)
        .collect();
    let cancel = |r: &Value| -> bool {
        let id = r.get("id").and_then(|x| x.as_u64()).unwrap_or(0);
        id != 0 && gh(api, "POST", &format!("/repos/{full}/actions/runs/{id}/cancel"), None).is_ok()
    };
    if !running.is_empty() {
        let mut i = issue("run-stuck", running.len());
        if fix {
            i.fixed = running.iter().all(cancel);
        }
        out.push(i);
    }
    if !stale.is_empty() {
        let mut i = issue("runs-queued", stale.len());
        if fix {
            // Keep none of the stale ones: the push that follows starts a
            // fresh build with the whole site in it.
            i.fixed = stale.iter().all(|r| cancel(r));
        }
        out.push(i);
    }
    out
}

/// GitHub branch-policy names are fnmatch patterns; `*` is the common case.
fn branch_matches(pattern: &str, branch: &str) -> bool {
    if pattern == branch || pattern == "*" || pattern == "**" {
        return true;
    }
    if let Some(prefix) = pattern.strip_suffix('*') {
        return branch.starts_with(prefix) && !branch[prefix.len()..].contains('/');
    }
    false
}

fn target_parts(app: &AppHandle, target: &SiteTarget) -> CmdResult<(Api, Value, String, String)> {
    github_target(app, &app.state::<GitHub>(), target)
}

/// Looks a GitHub Pages target over without changing anything.
#[tauri::command(async)]
pub fn site_github_check(app: AppHandle, target: SiteTarget) -> CmdResult<SiteCheck> {
    let (api, me, full, branch) = target_parts(&app, &target)?;
    let issues = check(&api, &me, &full, &branch, false);
    let run = latest_run(&api, &full);
    Ok(SiteCheck { repo: full, issues, run })
}

/// Repairs the target. `action` is "all" (every safe repair) or
/// "make-public" (only when the person pressed that button).
#[tauri::command(async)]
pub fn site_github_fix(app: AppHandle, target: SiteTarget, action: String) -> CmdResult<SiteCheck> {
    let (api, me, full, branch) = target_parts(&app, &target)?;
    if action == "make-public" {
        gh(&api, "PATCH", &format!("/repos/{full}"), Some(&json!({ "private": false }))).map_err(gh_err)?;
    } else if action != "all" {
        return Err(err("site-bad-target", action));
    }
    let issues = check(&api, &me, &full, &branch, true);
    let run = latest_run(&api, &full);
    Ok(SiteCheck { repo: full, issues, run })
}

/// The newest build of the target, to follow it until the site is live.
#[tauri::command(async)]
pub fn site_github_run(app: AppHandle, target: SiteTarget) -> CmdResult<Option<RunInfo>> {
    let (api, _, full, _) = target_parts(&app, &target)?;
    Ok(latest_run(&api, &full))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_incidents_only_for_actions_and_pages() {
        let ok = json!({ "components": [{ "name": "Actions", "status": "operational" }, { "name": "Git Operations", "status": "major_outage" }], "incidents": [{ "name": "Git is slow" }] });
        assert!(incidents_from(&ok).is_empty());
        let bad = json!({ "components": [{ "name": "Actions", "status": "partial_outage" }, { "name": "Pages", "status": "degraded_performance" }], "incidents": [{ "name": "Disruption with GitHub Actions" }] });
        assert_eq!(incidents_from(&bad), vec!["Disruption with GitHub Actions".to_string()]);
        let quiet = json!({ "components": [{ "name": "Pages", "status": "degraded_performance" }], "incidents": [] });
        assert_eq!(incidents_from(&quiet), vec!["Pages".to_string()]);
    }

    #[test]
    fn matches_branch_policies() {
        assert!(branch_matches("gh-pages", "gh-pages"));
        assert!(branch_matches("*", "main"));
        assert!(branch_matches("release*", "release-1"));
        assert!(!branch_matches("main", "gh-pages"));
        assert!(!branch_matches("re*", "re/x"));
    }

    #[test]
    fn picks_pages_runs() {
        assert!(is_pages_run(&json!({ "path": "dynamic/pages/pages-build-deployment", "name": "pages build and deployment" })));
        assert!(is_pages_run(&json!({ "path": ".github/workflows/deploy.yml", "name": "Deploy Quartz site to GitHub Pages" })));
        assert!(!is_pages_run(&json!({ "path": ".github/workflows/ci.yml", "name": "CI" })));
    }

    #[test]
    fn reads_run_age() {
        let r = run_info(&json!({ "status": "queued", "conclusion": null, "created_at": "2000-01-01T00:00:00Z", "html_url": "u", "head_sha": "s" }));
        assert_eq!(r.status, "queued");
        assert!(r.age > 3600);
        assert!(r.conclusion.is_none());
    }
}
