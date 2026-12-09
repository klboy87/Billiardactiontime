import { describe, expect, it } from "vitest";
import { chooseFrame, deltaOf, sharpnessOf, type ScoredFrame } from "./frames.ts";

describe("frame choice", () => {
  it("keeps the latest frame when the phone is steady", () => {
    const frames: ScoredFrame<string>[] = [
      { item: "older", delta: 1, sharp: 80, at: 0 },
      { item: "now", delta: 2, sharp: 40, at: 400 },
    ];
    expect(chooseFrame(frames, 400)).toBe("now");
  });

  it("skips a shaky latest frame and keeps the sharpest calm one", () => {
    const frames: ScoredFrame<string>[] = [
      { item: "soft", delta: 4, sharp: 12, at: 0 },
      { item: "crisp", delta: 3, sharp: 90, at: 200 },
      { item: "swing", delta: 28, sharp: 8, at: 450 },
    ];
    expect(chooseFrame(frames, 450)).toBe("crisp");
  });

  it("ignores samples older than half a second", () => {
    const frames: ScoredFrame<string>[] = [
      { item: "stale", delta: 1, sharp: 200, at: 0 },
      { item: "swing", delta: 30, sharp: 5, at: 700 },
    ];
    expect(chooseFrame(frames, 700)).toBe("swing");
  });

  it("reads a flat grid as still and a shifted grid as motion", () => {
    const flat = new Float32Array(25).fill(10);
    const edge = new Float32Array(25);
    for (let i = 0; i < 5; i++) edge[i * 5 + 2] = 40;
    expect(deltaOf(flat, flat)).toBe(0);
    expect(deltaOf(flat, edge)).toBeGreaterThan(5);
    expect(sharpnessOf(edge, 5, 5)).toBeGreaterThan(sharpnessOf(flat, 5, 5));
  });
});
