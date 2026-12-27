// Settings of the personal site built from the vault. Stored per vault in
// `.nosidian/site.json`. Everything has a default, so an empty or older file
// still loads (normalizeSite fills the gaps).

/** Colors named like Quartz's theme, so a Quartz config imports one to one. */
export interface Palette {
  /** Page background. */
  light: string;
  /** Borders and subtle fills. */
  lightgray: string;
  /** Muted text, graph links. */
  gray: string;
  /** Body text. */
  darkgray: string;
  /** Headings and strong text. */
  dark: string;
  /** Links and the accent. */
  secondary: string;
  /** Hover and visited accents. */
  tertiary: string;
  /** Internal link background. */
  highlight: string;
  /** ==marked== text. */
  textHighlight: string;
}

export type SiteComponent =
  | "title" | "search" | "darkmode" | "explorer" | "graph" | "toc" | "backlinks" | "recent" | "tags"
  | "breadcrumbs" | "meta" | "taglist" | "nav";

export const SIDE_COMPONENTS: SiteComponent[] = ["title", "search", "darkmode", "explorer", "graph", "toc", "backlinks", "recent", "tags"];
export const BODY_COMPONENTS: SiteComponent[] = ["breadcrumbs", "meta", "taglist", "backlinks", "recent", "graph", "toc"];

export type LayoutPreset = "garden" | "docs" | "blog" | "minimal";

export interface SiteLayout {
  preset: LayoutPreset;
  /** Top bar with the title, menu links, search and theme switch. */
  header: boolean;
  left: SiteComponent[];
  right: SiteComponent[];
  beforeBody: SiteComponent[];
  afterBody: SiteComponent[];
  /** Widest the text column gets, in px. */
  width: number;
}

export interface SiteLink { label: string; url: string }

export type SelectionMode = "marked" | "folder" | "all";

export interface SiteDeploy {
  target: "folder" | "zip" | "github" | "ftp" | "webdav";
  folder: string;
  github: { repo: string; branch: string; domain: string };
  ftp: { host: string; port: number; user: string; dir: string; secure: boolean };
  webdav: { url: string; user: string; dir: string };
}

/** "garden" is the Quartz-like note site; "website" is a regular site with a landing page, blog and pages. */
export type SiteStyle = "garden" | "website";

export type SectionType =
  | "hero" | "about" | "features" | "stats" | "posts" | "projects" | "testimonials" | "timeline"
  | "skills" | "faq" | "cta" | "contact" | "gallery" | "text" | "note" | "code";

export const SECTION_TYPES: SectionType[] = ["hero", "about", "features", "stats", "posts", "projects", "testimonials", "timeline", "skills", "faq", "cta", "contact", "gallery", "text", "note", "code"];

/** One card, row or entry of a section. Each section type uses the fields it needs. */
export interface SectionItem { title: string; text: string; image: string; url: string; meta: string }

export type Framework = "none" | "react" | "vue";

export interface SiteSection {
  id: string;
  type: SectionType;
  hidden: boolean;
  /** In-page anchor, so menu links like #contact scroll to it. */
  anchor: string;
  title: string;
  subtitle: string;
  /** Markdown. */
  text: string;
  /** Vault path or web address. */
  image: string;
  buttons: SiteLink[];
  items: SectionItem[];
  /** Layout of the section; what it means depends on the type. */
  variant: string;
  columns: number;
  background: "none" | "soft" | "accent" | "image";
  align: "start" | "center";
  /** posts: how many; gallery: unused. */
  count: number;
  /** note: the vault note shown here. */
  note: string;
  code: { html: string; css: string; js: string; framework: Framework };
  /** contact: where the form is sent (Formspree, Getform, own endpoint) and the address shown. */
  form: { enabled: boolean; endpoint: string; email: string; phone: string; address: string };
}

export interface SitePage { id: string; slug: string; title: string; menu: boolean; sections: SiteSection[] }

export interface SiteSocial { kind: string; url: string }

export const SOCIAL_KINDS = ["github", "gitlab", "linkedin", "x", "mastodon", "bluesky", "telegram", "instagram", "youtube", "facebook", "whatsapp", "discord", "dribbble", "behance", "medium", "email", "phone", "rss", "website"];

export interface SiteWebsite {
  pages: SitePage[];
  blog: {
    enabled: boolean;
    /** Notes in this folder are posts; "" makes every published note that is not a page a post. */
    folder: string;
    title: string;
    slug: string;
    menu: boolean;
    perPage: number;
    view: "cards" | "list";
    covers: boolean;
    excerpts: boolean;
    share: boolean;
    related: boolean;
    prevNext: boolean;
    comments: { repo: string; repoId: string; category: string; categoryId: string };
  };
  header: { logo: string; showTitle: boolean; sticky: boolean; transparent: boolean; search: boolean; themeToggle: boolean; cta: SiteLink };
  footer: { about: string; social: boolean; copyright: string; menu: boolean };
  social: SiteSocial[];
  /** Widest the page content gets, in px. */
  width: number;
  buttons: "rounded" | "pill" | "square";
  animations: boolean;
  backToTop: boolean;
}

export interface SiteConfig {
  style: SiteStyle;
  title: string;
  description: string;
  author: string;
  /** Full address the site is served from, e.g. https://notes.example.com/ . Used for RSS, sitemap and share cards. */
  baseUrl: string;
  /** BCP 47 code; picks the words the site itself shows and the text direction. */
  language: string;
  selection: {
    mode: SelectionMode;
    /** For "folder": the folder that becomes the site. */
    folder: string;
    /** Folders or notes that never go on the site (prefix match, any case). */
    ignore: string[];
    /** Leave out notes with `draft: true`. */
    skipDrafts: boolean;
  };
  /** Note shown as the home page; "" picks index.md, then a list of recent notes. */
  home: string;
  theme: {
    preset: string;
    light: Palette;
    dark: Palette;
    mode: "auto" | "light" | "dark";
    fonts: { heading: string; body: string; code: string };
    /** Load fonts from Google Fonts; off uses what the reader's device has. */
    googleFonts: boolean;
    fontSize: number;
    radius: number;
  };
  layout: SiteLayout;
  nav: SiteLink[];
  footer: { text: string; links: SiteLink[] };
  features: {
    popovers: boolean;
    rss: boolean;
    sitemap: boolean;
    tagPages: boolean;
    folderPages: boolean;
    readingTime: boolean;
    dates: boolean;
    /** Graph shows every note instead of the neighbours of this one. */
    globalGraph: boolean;
  };
  /** Extra CSS appended after the theme. */
  css: string;
  /** Extra HTML for <head> (analytics, verification tags). */
  head: string;
  /** Code for people who write their own: a script for every page, HTML before </body>, and a vault folder copied into the site as is. */
  code: { js: string; bodyEnd: string; folder: string; framework: Framework };
  seo: { favicon: string; image: string; googleAnalytics: string; plausible: string; noindex: boolean; twitter: string };
  website: SiteWebsite;
  deploy: SiteDeploy;
  /** Readers need this password; the salt stays the same so that unchanged files do. */
  lock: { on: boolean; password: string; salt: string };
}

export const QUARTZ_LIGHT: Palette = {
  light: "#faf8f8", lightgray: "#e5e5e5", gray: "#b8b8b8", darkgray: "#4e4e4e", dark: "#2b2b2b",
  secondary: "#284b63", tertiary: "#84a59d", highlight: "rgba(143, 159, 169, 0.15)", textHighlight: "#fff23688",
};
export const QUARTZ_DARK: Palette = {
  light: "#161618", lightgray: "#393639", gray: "#646464", darkgray: "#d4d4d4", dark: "#ebebec",
  secondary: "#7b97aa", tertiary: "#84a59d", highlight: "rgba(143, 159, 169, 0.15)", textHighlight: "#b3aa0288",
};

export interface ThemePreset { id: string; light: Palette; dark: Palette; fonts: { heading: string; body: string; code: string } }

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "nosidian",
    light: { light: "#fbfbfc", lightgray: "#e4e7ec", gray: "#a3abb8", darkgray: "#3d4450", dark: "#1d222b", secondary: "#3b7ddd", tertiary: "#5a95e6", highlight: "rgba(59, 125, 221, 0.1)", textHighlight: "#ffe36e88" },
    dark: { light: "#15171c", lightgray: "#2a2e36", gray: "#5d6573", darkgray: "#cfd5de", dark: "#eef1f5", secondary: "#6aa1ec", tertiary: "#8db8f2", highlight: "rgba(106, 161, 236, 0.12)", textHighlight: "#b3a20288" },
    fonts: { heading: "Inter", body: "Inter", code: "JetBrains Mono" },
  },
  { id: "quartz", light: QUARTZ_LIGHT, dark: QUARTZ_DARK, fonts: { heading: "Schibsted Grotesk", body: "Source Sans 3", code: "IBM Plex Mono" } },
  {
    id: "golden",
    light: { light: "#fbf7f0", lightgray: "#e3ddd3", gray: "#b9b2a3", darkgray: "#4b463f", dark: "#2a2723", secondary: "#d4a017", tertiary: "#7d7259", highlight: "rgba(212, 160, 23, 0.1)", textHighlight: "#fff23688" },
    dark: { light: "#1e1c19", lightgray: "#2d2a26", gray: "#4b463f", darkgray: "#d1c9bc", dark: "#eee8dd", secondary: "#f2b326", tertiary: "#a6997d", highlight: "rgba(242, 179, 38, 0.1)", textHighlight: "#b3aa0288" },
    fonts: { heading: "Schibsted Grotesk", body: "Source Sans 3", code: "IBM Plex Mono" },
  },
  {
    id: "paper",
    light: { light: "#fffdf8", lightgray: "#ebe6da", gray: "#b3ab99", darkgray: "#3f3a33", dark: "#1f1b16", secondary: "#9a3412", tertiary: "#b45309", highlight: "rgba(154, 52, 18, 0.08)", textHighlight: "#fde68a99" },
    dark: { light: "#1b1916", lightgray: "#302c26", gray: "#655d50", darkgray: "#d8d0c2", dark: "#f3ede2", secondary: "#f0a070", tertiary: "#f5b880", highlight: "rgba(240, 160, 112, 0.1)", textHighlight: "#a1620788" },
    fonts: { heading: "Lora", body: "Lora", code: "IBM Plex Mono" },
  },
  {
    id: "forest",
    light: { light: "#f7faf7", lightgray: "#dde7de", gray: "#a2b3a4", darkgray: "#36453a", dark: "#18241b", secondary: "#2f7a4b", tertiary: "#5a9a6e", highlight: "rgba(47, 122, 75, 0.1)", textHighlight: "#d9f99d99" },
    dark: { light: "#131a15", lightgray: "#25302a", gray: "#56665b", darkgray: "#c9d8cd", dark: "#e9f2ec", secondary: "#6cc28f", tertiary: "#93d4ad", highlight: "rgba(108, 194, 143, 0.12)", textHighlight: "#4d7c0f88" },
    fonts: { heading: "Merriweather", body: "Source Sans 3", code: "JetBrains Mono" },
  },
  {
    id: "rose",
    light: { light: "#fdf9fa", lightgray: "#f0e1e5", gray: "#c2a6ae", darkgray: "#4a3a3f", dark: "#2a1d21", secondary: "#c0456a", tertiary: "#d77a96", highlight: "rgba(192, 69, 106, 0.08)", textHighlight: "#fbcfe899" },
    dark: { light: "#1c1518", lightgray: "#33262b", gray: "#6b5560", darkgray: "#e0cdd3", dark: "#f7ecef", secondary: "#f08aa8", tertiary: "#f4adc2", highlight: "rgba(240, 138, 168, 0.12)", textHighlight: "#9d174d88" },
    fonts: { heading: "Playfair Display", body: "Inter", code: "JetBrains Mono" },
  },
  {
    id: "mono",
    light: { light: "#ffffff", lightgray: "#e6e6e6", gray: "#a6a6a6", darkgray: "#333333", dark: "#111111", secondary: "#111111", tertiary: "#555555", highlight: "rgba(0, 0, 0, 0.06)", textHighlight: "#ffee5599" },
    dark: { light: "#0d0d0d", lightgray: "#262626", gray: "#5c5c5c", darkgray: "#d6d6d6", dark: "#fafafa", secondary: "#fafafa", tertiary: "#bbbbbb", highlight: "rgba(255, 255, 255, 0.08)", textHighlight: "#85750088" },
    fonts: { heading: "IBM Plex Sans", body: "IBM Plex Sans", code: "IBM Plex Mono" },
  },
];

/** Fonts offered in the font pickers; all are on Google Fonts. Vazirmatn and Noto cover Persian and Arabic. */
export const SITE_FONTS = [
  "Inter", "Source Sans 3", "Schibsted Grotesk", "IBM Plex Sans", "Noto Sans", "Roboto", "Open Sans", "Lato", "Nunito", "Work Sans",
  "Lora", "Merriweather", "Playfair Display", "Literata", "Source Serif 4", "Noto Serif",
  "Vazirmatn", "Noto Naskh Arabic", "Noto Sans Arabic", "Lalezar", "Noto Sans JP", "Noto Sans KR", "Noto Sans SC",
  "JetBrains Mono", "IBM Plex Mono", "Fira Code", "Source Code Pro",
];

export const LAYOUT_PRESETS: Record<LayoutPreset, Omit<SiteLayout, "width" | "preset">> = {
  garden: { header: false, left: ["title", "search", "darkmode", "explorer"], right: ["graph", "toc", "backlinks"], beforeBody: ["breadcrumbs", "meta", "taglist"], afterBody: [] },
  docs: { header: false, left: ["title", "search", "darkmode", "explorer"], right: ["toc"], beforeBody: ["breadcrumbs", "meta"], afterBody: ["backlinks"] },
  blog: { header: true, left: [], right: [], beforeBody: ["meta", "taglist"], afterBody: ["backlinks", "recent"] },
  minimal: { header: true, left: [], right: [], beforeBody: [], afterBody: [] },
};

export function defaultSite(vaultName = ""): SiteConfig {
  const preset = THEME_PRESETS[0];
  return {
    style: "garden",
    title: vaultName,
    description: "",
    author: "",
    baseUrl: "",
    language: "en",
    selection: { mode: "marked", folder: "", ignore: ["private", "templates", "drafts"], skipDrafts: true },
    home: "",
    theme: { preset: preset.id, light: { ...preset.light }, dark: { ...preset.dark }, mode: "auto", fonts: { ...preset.fonts }, googleFonts: true, fontSize: 17, radius: 8 },
    layout: { preset: "garden", ...structuredClone(LAYOUT_PRESETS.garden), width: 760 },
    nav: [],
    footer: { text: "", links: [] },
    features: { popovers: true, rss: true, sitemap: true, tagPages: true, folderPages: true, readingTime: true, dates: true, globalGraph: false },
    css: "",
    head: "",
    code: { js: "", bodyEnd: "", folder: "", framework: "none" },
    seo: { favicon: "", image: "", googleAnalytics: "", plausible: "", noindex: false, twitter: "" },
    website: {
      pages: [],
      blog: {
        enabled: true, folder: "", title: "Blog", slug: "blog", menu: true, perPage: 9, view: "cards", covers: true, excerpts: true, share: true, related: true, prevNext: true,
        comments: { repo: "", repoId: "", category: "", categoryId: "" },
      },
      header: { logo: "", showTitle: true, sticky: true, transparent: false, search: true, themeToggle: true, cta: { label: "", url: "" } },
      footer: { about: "", social: true, copyright: "", menu: true },
      social: [],
      width: 1120,
      buttons: "rounded",
      animations: true,
      backToTop: true,
    },
    deploy: {
      target: "folder",
      folder: "",
      github: { repo: "", branch: "gh-pages", domain: "" },
      ftp: { host: "", port: 21, user: "", dir: "/public_html", secure: true },
      webdav: { url: "", user: "", dir: "" },
    },
    lock: { on: false, password: "", salt: "" },
  };
}

type Plain = Record<string, unknown>;
const isObj = (v: unknown): v is Plain => !!v && typeof v === "object" && !Array.isArray(v);

/** Deep-merge a stored config over the defaults, dropping values of the wrong type. */
function merge<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) {
    if (Array.isArray(base)) return (Array.isArray(over) ? over : base) as T;
    return (over !== undefined && typeof over === typeof base ? over : base) as T;
  }
  const out: Plain = { ...base };
  for (const k of Object.keys(base)) out[k] = merge((base as Plain)[k], over[k]);
  return out as T;
}

export function normalizeSite(raw: unknown, vaultName?: string): SiteConfig {
  const s = merge(defaultSite(vaultName), raw);
  const known = new Set<string>([...SIDE_COMPONENTS, ...BODY_COMPONENTS, "nav"]);
  for (const k of ["left", "right", "beforeBody", "afterBody"] as const) {
    s.layout[k] = s.layout[k].filter((c) => typeof c === "string" && known.has(c));
  }
  if (!s.title.trim()) s.title = vaultName || "My notes";
  if (!(["marked", "folder", "all"] as string[]).includes(s.selection.mode)) s.selection.mode = "marked";
  s.layout.width = Math.min(1400, Math.max(480, s.layout.width || 760));
  s.theme.fontSize = Math.min(24, Math.max(12, s.theme.fontSize || 17));
  s.nav = s.nav.filter((l) => l && typeof l.label === "string" && typeof l.url === "string");
  s.footer.links = s.footer.links.filter((l) => l && typeof l.label === "string" && typeof l.url === "string");
  if (s.style !== "website") s.style = "garden";
  const w = s.website;
  w.width = Math.min(1600, Math.max(640, w.width || 1120));
  w.blog.perPage = Math.min(60, Math.max(3, Math.round(w.blog.perPage) || 9));
  w.blog.slug = w.blog.slug.trim().replace(/^\/+|\/+$/g, "") || "blog";
  w.social = w.social.filter((x) => x && typeof x.kind === "string" && typeof x.url === "string");
  const ids = new Set<string>();
  w.pages = (w.pages as unknown[]).filter(isObj).map((p, i) => normalizePage(p, i, ids));
  return s;
}

let seq = 0;
/** Short id for a new page, section or item. */
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

export function blankSection(type: SectionType): SiteSection {
  return {
    id: newId("s"), type, hidden: false, anchor: "", title: "", subtitle: "", text: "", image: "", buttons: [], items: [],
    variant: "", columns: 3, background: "none", align: type === "hero" || type === "cta" ? "center" : "start", count: 3, note: "",
    code: { html: "", css: "", js: "", framework: "none" }, form: { enabled: true, endpoint: "", email: "", phone: "", address: "" },
  };
}

export const blankItem = (): SectionItem => ({ title: "", text: "", image: "", url: "", meta: "" });

function normalizePage(raw: Plain, i: number, ids: Set<string>): SitePage {
  const p = merge<SitePage>({ id: "", slug: "", title: "", menu: true, sections: [] }, raw);
  if (!p.id || ids.has(p.id)) p.id = newId("p");
  ids.add(p.id);
  p.slug = i === 0 ? "" : p.slug.trim().replace(/^\/+|\/+$/g, "").toLowerCase();
  p.sections = (p.sections as unknown[]).filter(isObj).map((x) => {
    const t = SECTION_TYPES.includes(x.type as SectionType) ? x.type as SectionType : "text";
    const sec = merge(blankSection(t), x);
    sec.type = t;
    if (!sec.id || ids.has(sec.id)) sec.id = newId("s");
    ids.add(sec.id);
    sec.columns = Math.min(4, Math.max(1, Math.round(sec.columns) || 3));
    sec.count = Math.min(24, Math.max(1, Math.round(sec.count) || 3));
    sec.items = (sec.items as unknown[]).filter(isObj).map((it) => merge(blankItem(), it));
    sec.buttons = sec.buttons.filter((l) => l && typeof l.label === "string" && typeof l.url === "string");
    return sec;
  });
  return p;
}

export function applyThemePreset(s: SiteConfig, id: string): SiteConfig {
  const p = THEME_PRESETS.find((x) => x.id === id);
  if (!p) return s;
  return { ...s, theme: { ...s.theme, preset: id, light: { ...p.light }, dark: { ...p.dark }, fonts: { ...p.fonts } } };
}

export function applyLayoutPreset(s: SiteConfig, preset: LayoutPreset): SiteConfig {
  return { ...s, layout: { ...s.layout, preset, ...structuredClone(LAYOUT_PRESETS[preset]) } };
}

/** Words for the starter pages a new website gets; the studio passes them in the app's language. */
export interface StarterText {
  home: string; about: string; contact: string; heroText: string; readBlog: string; contactMe: string;
  aboutTitle: string; aboutText: string; whatIDo: string;
  f1: string; f1t: string; f2: string; f2t: string; f3: string; f3t: string;
  latest: string; ctaTitle: string; ctaText: string; contactTitle: string; contactText: string;
  journey: string; j1: string; j1t: string; j2: string; j2t: string; skills: string;
}

/** Home, About and Contact pages with sample sections, for a site switched to the website style. */
export function websiteStarter(title: string, x: StarterText, blogSlug = "blog"): SitePage[] {
  const sec = (type: SectionType, fill: Partial<SiteSection>): SiteSection => ({ ...blankSection(type), ...fill });
  const item = (fill: Partial<SectionItem>): SectionItem => ({ ...blankItem(), ...fill });
  return [
    {
      id: newId("p"), slug: "", title: x.home, menu: true,
      sections: [
        sec("hero", { title, text: x.heroText, buttons: [{ label: x.readBlog, url: `/${blogSlug}/` }, { label: x.contactMe, url: "/contact/" }] }),
        sec("about", { title: x.aboutTitle, text: x.aboutText, buttons: [{ label: x.about, url: "/about/" }] }),
        sec("features", { title: x.whatIDo, background: "soft", items: [item({ meta: "pen", title: x.f1, text: x.f1t }), item({ meta: "code", title: x.f2, text: x.f2t }), item({ meta: "idea", title: x.f3, text: x.f3t })] }),
        sec("posts", { title: x.latest, count: 3 }),
        sec("cta", { title: x.ctaTitle, text: x.ctaText, background: "accent", buttons: [{ label: x.contactMe, url: "/contact/" }] }),
      ],
    },
    {
      id: newId("p"), slug: "about", title: x.about, menu: true,
      sections: [
        sec("about", { title: x.aboutTitle, text: x.aboutText }),
        sec("timeline", { title: x.journey, items: [item({ meta: "2026", title: x.j1, text: x.j1t }), item({ meta: "2024", title: x.j2, text: x.j2t })] }),
        sec("skills", { title: x.skills, variant: "tags", items: [item({ title: "Markdown" }), item({ title: "NoSidian" })] }),
      ],
    },
    {
      id: newId("p"), slug: "contact", title: x.contact, menu: true,
      sections: [sec("contact", { title: x.contactTitle, text: x.contactText, form: { enabled: true, endpoint: "", email: "", phone: "", address: "" } })],
    },
  ];
}
