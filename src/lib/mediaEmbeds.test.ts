import { describe, expect, it } from "vitest";
import { parseEmbed } from "./mediaEmbeds";
import { mapUrl, telUrl } from "./platformLinks";

describe("music and podcast players", () => {
  it("builds the service's own player address", () => {
    expect(parseEmbed("https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=x")?.src).toBe("https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC?utm_source=generator");
    expect(parseEmbed("https://soundcloud.com/artist/song")?.src).toContain("w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fartist%2Fsong");
    expect(parseEmbed("https://castbox.fm/episode/Some-Talk-id2101519-id612345678")?.src).toMatch(/^https:\/\/castbox\.fm\/app\/castbox\/player\/id2101519\/id612345678\?/);
    expect(parseEmbed("https://castbox.fm/channel/My-Show-id2101519")?.src).toMatch(/player\/id2101519\?/);
    expect(parseEmbed("https://podcasts.apple.com/us/podcast/show/id123456?i=1000654321")?.src).toBe("https://embed.podcasts.apple.com/us/podcast/show/id123456?i=1000654321");
    expect(parseEmbed("https://www.deezer.com/en/album/302127")?.src).toBe("https://widget.deezer.com/widget/auto/album/302127");
  });

  it("leaves other links alone", () => {
    expect(parseEmbed("https://example.com/track/1")).toBeNull();
    expect(parseEmbed("https://soundcloud.com/artist")).toBeNull();
    expect(parseEmbed("javascript:alert(1)")).toBeNull();
  });

  it("makes dialer and map addresses", () => {
    expect(telUrl("+98 (912) 123-4567")).toBe("tel:+989121234567");
    expect(mapUrl("Tehran, Azadi")).toContain("query=Tehran%2C%20Azadi");
  });
});
