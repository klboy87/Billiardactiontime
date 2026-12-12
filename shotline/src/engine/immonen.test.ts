import { describe, expect, it } from "vitest";
import { immonenAim, immonenNotes, immonenNumber } from "./immonen.ts";
import { buildPockets, viewSize } from "./table.ts";

describe("Immonen matching numbers", () => {
  it("follows the published from-rail scale", () => {
    expect(immonenNumber(0)).toBe(0);
    expect(immonenNumber(1)).toBe(4);
    expect(immonenNumber(4)).toBe(16);
    expect(immonenNumber(5)).toBe(20);
    expect(immonenNumber(5.5)).toBeCloseTo(22.5, 6);
    expect(immonenNumber(6)).toBe(25);
    expect(immonenNumber(11)).toBe(60);
  });

  it("aims a cross-table 16-16 line off a rail that does not hold the pocket", () => {
    const { xIn, yIn } = viewSize("9", "end");
    const unit = Math.max(xIn, yIn) / 8;
    const pocket = buildPockets(xIn, yIn, "standard").find((item) => item.id === "far-left")!;
    // k = 4 down the left rail from the far-left pocket. Number 16 is 1.6 diamonds along the near rail.
    const from = { x: 0, y: yIn - 4 * unit };
    const bank = { x: 1.6 * unit, y: 0 };
    const object = { x: (from.x + bank.x) / 2, y: (from.y + bank.y) / 2 };
    const aim = immonenAim({ object, pocket, rail: "near", xIn, yIn });
    expect(aim).not.toBeNull();
    expect(aim!.number).toBeGreaterThan(14);
    expect(aim!.number).toBeLessThan(18);
    expect(aim!.point.y).toBeGreaterThan(2);
    expect(aim!.point.y).toBeLessThan(8);
    const sameRail = buildPockets(xIn, yIn, "standard").find((item) => item.id === "near-left")!;
    expect(immonenAim({ object, pocket: sameRail, rail: "near", xIn, yIn })).toBeNull();
  });

  it("falls back when the pocket is a side pocket", () => {
    const { xIn, yIn } = viewSize("9", "end");
    const pocket = buildPockets(xIn, yIn, "standard").find((item) => item.id === "left-side")!;
    expect(immonenAim({ object: { x: 30, y: 40 }, pocket, rail: "near", xIn, yIn })).toBeNull();
  });

  it("writes the speed and reverse-cut notes", () => {
    expect(immonenNotes(20, false)).toBe("medium-slow");
    expect(immonenNotes(45, false)).toBe("hit firmer");
    expect(immonenNotes(20, true)).toContain("Reverse cut: overbank slightly or use outside english");
  });
});
