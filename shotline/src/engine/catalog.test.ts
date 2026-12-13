import { describe, expect, it } from "vitest";
import {
  catalogFromPlaced,
  minimumBankRails,
  nameBall,
  pickObject,
  resolveGuidedShot,
  stepRails,
  type BallCatalog,
} from "./catalog.ts";
import { solveShot } from "./shot.ts";
import { buildPockets } from "./table.ts";
import type { Vec2 } from "./vec.ts";

describe("guided pocket and rails", () => {
  const pockets = buildPockets(50, 100, "standard");
  const leftSide = pockets.find((pocket) => pocket.id === "left-side")!;

  function tableOf(catalog: BallCatalog, id: string) {
    const pick = pickObject(catalog, id);
    if (!pick || !pick.cue) throw new Error("missing ball");
    return {
      pick,
      guide: {
        cue: pick.cue,
        object: pick.object,
        extras: pick.extras,
        pocket: leftSide,
        pockets,
        xIn: 50,
        yIn: 100,
      },
    };
  }

  const catalog = catalogFromPlaced([
    { image: { x: 10, y: 80 }, table: { x: 24, y: 50 }, appearance: { r: 244, g: 242, b: 232, luma: 240, sat: 0.04, whiteFrac: 0.96 }, cueLikely: true },
    { image: { x: 40, y: 40 }, table: { x: 32, y: 28 }, appearance: { r: 236, g: 196, b: 42, luma: 190, sat: 0.8, whiteFrac: 0 }, cueLikely: false },
    { image: { x: 80, y: 20 }, table: { x: 12, y: 78 }, appearance: { r: 132, g: 48, b: 186, luma: 90, sat: 0.7, whiteFrac: 0 }, cueLikely: false },
    { image: { x: 20, y: 120 }, table: { x: 40, y: 70 }, appearance: { r: 196, g: 36, b: 42, luma: 80, sat: 0.8, whiteFrac: 0 }, cueLikely: false },
  ]);

  it("follows pocket, shot type, and rail steps for a placed cue and object", () => {
    const yellow = catalog.objects.find((ball) => ball.name === "Yellow")!;
    const purple = catalog.objects.find((ball) => ball.name === "Purple")!;

    const first = tableOf(catalog, yellow.id);
    expect(first.pick.object).toEqual(yellow.table);
    expect(first.pick.extras).toHaveLength(2);
    expect(first.pick.extras.some((ball) => same(ball, purple.table))).toBe(true);
    expect(first.pick.cue && same(first.pick.cue, catalog.cue!.table)).toBe(true);

    const straight = solveShot({
      cue: first.pick.cue!,
      object: first.pick.object,
      pocket: leftSide,
      extras: first.pick.extras,
      xIn: 50,
      yIn: 100,
      pockets,
      speed: "medium",
      spin: { x: 0, y: 0 },
      throwOn: false,
    });
    expect(straight.pocket.id).toBe("left-side");
    expect(straight.cueOnly).toBeFalsy();

    const bank = resolveGuidedShot(first.guide, "bank", "min");
    expect(bank.minRails).toBe(minimumBankRails(first.guide));
    expect(bank.rails).toBe(bank.minRails);
    expect(bank.pocketId).toBe("left-side");
    expect(bank.bank).toBeTruthy();
    expect(bank.bank!.pocket.id).toBe("left-side");
    expect(bank.bank!.ballHit).toBeNull();

    const raised = resolveGuidedShot(first.guide, "bank", bank.rails, "up");
    expect(raised.rails).toBe(bank.rails + 1);
    expect(stepRails(bank.rails, bank.minRails, "up")).toBe(raised.rails);
    expect(raised.multi).toBeTruthy();
    expect(raised.multi!.rails).toBe(raised.rails);
    expect(raised.bank).toBeNull();

    const lowered = resolveGuidedShot(first.guide, "bank", raised.rails, "down");
    expect(lowered.rails).toBe(bank.minRails);
    expect(lowered.bank).toBeTruthy();

    const reset = resolveGuidedShot(first.guide, "bank", raised.rails, "min");
    expect(reset.rails).toBe(reset.minRails);
    expect(stepRails(4, reset.minRails, "min")).toBe(reset.minRails);
    expect(stepRails(reset.minRails, reset.minRails, "down")).toBe(reset.minRails);

    const kick = resolveGuidedShot(first.guide, "kick", "min");
    expect(kick.minRails).toBeGreaterThanOrEqual(1);
    expect(kick.rails).toBe(kick.minRails);
    expect(kick.kick).toBeTruthy();
    expect(kick.kick!.rails).toBe(kick.rails);

    const second = tableOf(catalog, purple.id);
    expect(same(second.pick.object, first.pick.object)).toBe(false);
    expect(second.pick.object).toEqual(purple.table);
    const otherBank = resolveGuidedShot(second.guide, "bank", "min");
    expect(otherBank.pocketId).toBe("left-side");
    if (otherBank.bank && bank.bank) {
      expect(same(otherBank.bank.object, bank.bank.object)).toBe(false);
    }
  });

  it("names the usual ball colors, including a stripe", () => {
    expect(nameBall({ r: 244, g: 242, b: 232, luma: 240, sat: 0.05, whiteFrac: 0.9 }).pattern).toBe("cue");
    expect(nameBall({ r: 236, g: 196, b: 42, luma: 190, sat: 0.8, whiteFrac: 0 }).name).toBe("Yellow");
    expect(nameBall({ r: 132, g: 48, b: 186, luma: 90, sat: 0.74, whiteFrac: 0 }).name).toBe("Purple");
    expect(nameBall({ r: 196, g: 36, b: 42, luma: 84, sat: 0.82, whiteFrac: 0 }).name).toBe("Red");
    expect(nameBall({ r: 20, g: 18, b: 22, luma: 19, sat: 0.1, whiteFrac: 0 }).name).toBe("Black");
    const band = nameBall({ r: 180, g: 170, b: 80, luma: 160, sat: 0.45, whiteFrac: 0.4 });
    expect(band.pattern).toBe("stripe");
  });
});

function same(a: Vec2, b: Vec2): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < 0.2;
}
