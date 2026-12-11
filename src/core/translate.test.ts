import { describe, expect, it } from "vitest";
import { buildRequest, deeplTarget, parseResponse, translate, TRANSLATE_HOSTS } from "./translate";

describe("translation requests", () => {
  it("builds Google free, Google Cloud and DeepL requests on allowed hosts", () => {
    const g = buildRequest("google", "hello world", "fa");
    expect(g.url).toContain("tl=fa");
    expect(g.url).toContain("q=hello%20world");
    expect(g.body).toBeUndefined();
    const c = buildRequest("google-cloud", "hi", "zh", " KEY ");
    expect(c.url).toContain("key=KEY");
    expect(JSON.parse(c.body!)).toEqual({ q: "hi", target: "zh-CN", format: "text" });
    const free = buildRequest("deepl", "hi", "en", "abc:fx");
    expect(free.url).toBe("https://api-free.deepl.com/v2/translate");
    expect(free.auth).toBe("DeepL-Auth-Key abc:fx");
    expect(JSON.parse(free.body!).target_lang).toBe("EN-US");
    expect(buildRequest("deepl", "hi", "de", "abc").url).toBe("https://api.deepl.com/v2/translate");
    for (const r of [g, c, free]) expect(TRANSLATE_HOSTS).toContain(new URL(r.url).host);
    expect(deeplTarget("pt-BR")).toBe("PT-BR");
  });

  it("reads each service's answer", () => {
    expect(parseResponse("google", JSON.stringify([[["سلام ", "hello ", null], ["دنیا", "world", null]], null, "en"]))).toEqual({ text: "سلام دنیا", detected: "en" });
    expect(parseResponse("google-cloud", JSON.stringify({ data: { translations: [{ translatedText: "l&#39;eau", detectedSourceLanguage: "en" }] } }))).toEqual({ text: "l'eau", detected: "en" });
    expect(parseResponse("deepl", JSON.stringify({ translations: [{ text: "Hallo", detected_source_language: "EN" }] }))).toEqual({ text: "Hallo", detected: "en" });
    expect(() => parseResponse("deepl", JSON.stringify({ message: "Wrong key" }))).toThrow("Wrong key");
  });

  it("translates into English when the text is already in the target language", async () => {
    const seen: string[] = [];
    const send = async (req: { url: string }) => {
      const tl = new URL(req.url).searchParams.get("tl")!;
      seen.push(tl);
      return JSON.stringify([[[tl === "en" ? "book" : "کتاب", "کتاب"]], null, "fa"]);
    };
    expect((await translate(send, "google", "کتاب", "fa")).text).toBe("book");
    expect(seen).toEqual(["fa", "en"]);
  });
});
