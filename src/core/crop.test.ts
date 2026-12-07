import { describe, expect, it } from "vitest";
import { clampCrop, coverScale, drawTransform, initialCrop, outputSize, panBy, turnBy, zoomAt } from "./crop";

describe("crop geometry", () => {
  it("covers the frame at zoom 1", () => {
    expect(coverScale(400, 200, 100, 100, 0)).toBe(0.5);
    expect(coverScale(400, 200, 100, 100, 1)).toBe(0.5);
    expect(coverScale(200, 400, 100, 150, 0)).toBe(0.5);
  });

  it("never lets the frame show an edge", () => {
    // 400x200 in a 100 frame: shown 200x100, so x can move +-0.5 frame, y not at all.
    const s = clampCrop({ zoom: 1, x: 3, y: 3, turn: 0 }, 400, 200, 100, 100);
    expect(s.x).toBe(0.5);
    expect(s.y).toBe(0);
    expect(panBy(initialCrop(), -1000, 0, 400, 200, 100, 100).x).toBe(-0.5);
  });

  it("keeps zoom between 1 and 8", () => {
    expect(clampCrop({ zoom: 0.2, x: 0, y: 0, turn: 0 }, 10, 10, 10, 10).zoom).toBe(1);
    expect(clampCrop({ zoom: 99, x: 0, y: 0, turn: 0 }, 10, 10, 10, 10).zoom).toBe(8);
  });

  it("zooms around the pointer", () => {
    // Square image in square frame; zoom 2 at the right edge keeps that edge in place.
    const s = zoomAt(initialCrop(), 2, 50, 0, 100, 100, 100, 100);
    expect(s.zoom).toBe(2);
    expect(s.x).toBeCloseTo(-0.5);
    // At the centre the offset stays put.
    expect(zoomAt(initialCrop(), 3, 0, 0, 100, 100, 100, 100).x).toBe(0);
  });

  it("turns in quarter steps and wraps", () => {
    let s = initialCrop();
    for (let i = 0; i < 5; i++) s = turnBy(s, 400, 200, 100, 100);
    expect(s.turn).toBe(1);
    // Wide image turned upright can now move up and down instead.
    const t = clampCrop({ zoom: 1, x: 3, y: 3, turn: 1 }, 400, 200, 100, 100);
    expect(t.x).toBe(0);
    expect(t.y).toBe(0.5);
  });

  it("draws what the frame shows", () => {
    const d = drawTransform({ zoom: 2, x: 0.25, y: 0, turn: 0 }, 400, 200, 512, 512);
    expect(d.tx).toBe(256 + 128);
    expect(d.scale).toBeCloseTo((512 / 200) * 2);
  });

  it("does not upscale small photos", () => {
    expect(outputSize(initialCrop(), 300, 300, 1, 512)).toEqual([300, 300]);
    expect(outputSize(initialCrop(), 3000, 3000, 1, 512)).toEqual([512, 512]);
    expect(outputSize({ zoom: 2, x: 0, y: 0, turn: 0 }, 600, 900, 2 / 3, 1000)).toEqual([300, 450]);
  });
});
