import { describe, expect, it } from "vitest";
import { quickName, sharedText } from "./quickNote";

describe("quick notes", () => {
  it("makes a link of a shared page", () => {
    expect(sharedText({ text: "https://a.b/c", subject: "A [good] page" })).toBe("[A good page](https://a.b/c)");
    expect(sharedText({ text: "A page https://a.b/c", subject: "" })).toBe("[A page](https://a.b/c)");
    expect(sharedText({ text: "“some quote”\nhttps://a.b/c", subject: "Page" })).toBe("some quote\n\n[Page](https://a.b/c)");
  });
  it("keeps plain text and its subject", () => {
    expect(sharedText({ text: "hello", subject: "" })).toBe("hello");
    expect(sharedText({ text: "hello", subject: "Mail" })).toBe("Mail\n\nhello");
    expect(sharedText({ text: "Mail says", subject: "Mail" })).toBe("Mail says");
  });
  it("names a note after its first words", () => {
    expect(quickName("\n## خرید: نان/شیر\nx")).toBe("خرید نان شیر");
    expect(quickName("- [ ] call [Sara](tel:1)")).toBe("call Sara");
    expect(quickName("  \n")).toBeNull();
    expect(quickName("word ".repeat(40))!.length).toBeLessThanOrEqual(60);
  });
});
