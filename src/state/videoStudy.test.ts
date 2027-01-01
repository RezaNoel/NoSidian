import { setLocale, locale, t } from "../i18n";
import { describe, expect, it, vi } from "vitest";
import { data, emptyTrack, moveStudy, study, videoCards, type Task } from "./videoStudy";
import { flushAll } from "./flush";
import { day } from "../core/videoStudy";

const task: Task = {
  id: "q", a: 4, b: 8, text: "Händler", sentence: "Der Händler wohnt hier.",
  video: { id: "1EPYzzsi_Y4", title: "Empire Cities", path: "old.md", offset: 0 },
  lang: "de", meaning: "fa", created: 1, version: "first", url: "", due: day(1), reason: "",
};

describe("video practice persistence", () => {
  it("restores queue, review and time independently after a transcript change", async () => {
    await study.load();
    study.update(d => {
      d.queue = [structuredClone(task)];
      d.session = ["q"];
      d.clips = [{...structuredClone(task), id:"word", note:"wort.md", card:"listen-word"}];
      d.tracks[task.video.id] = {...emptyTrack(), pos:23, version:"second"};
    });
    moveStudy(p => p==="old.md" ? "new.md" : p==="wort.md" ? "renamed.md" : p);
    await flushAll();
    study.update(d => { d.queue=[]; d.session=[]; d.clips=[]; });
    await study.load();
    expect(data.queue[0].id).toBe(data.session[0]);
    expect(data.queue[0].video.path).toBe("new.md");
    expect(data.tracks[task.video.id].pos).toBe(23);
    expect(data.clips[0]).toMatchObject({note:"renamed.md",a:4,b:8,version:"first"});
    const before = locale();
    try {
      await setLocale("fa");
      expect(videoCards()).toMatchObject([{id:"listen-word",question:"🎧 گوش بده",sourcePath:"new.md"}]);
      await setLocale("en");
      expect(videoCards()[0].question).toContain(t("lp-listen"));
      expect(videoCards()[0].question).not.toBe("🎧 گوش بده");
    } finally {
      await setLocale(before);
    }
  });
  it("retries the same snapshot after a write fails", async () => {
    const fail = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {throw new Error("quota")});
    study.update(d => { d.session = ["q"]; });
    await study.retry();
    expect(study.failed()).toBe(true);
    fail.mockRestore();
    await study.retry();
    expect(study.failed()).toBe(false);
    await study.load();
    expect(data.session).toEqual(["q"]);
  });
});
