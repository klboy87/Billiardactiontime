import { describe, expect, it } from "vitest";
import {
  assignCue,
  catalogFromPlaced,
  minimumBankRails,
  nameBall,
  pickObject,
  resolveGuidedShot,
  scanClothBalls,
  stepRails,
  type BallCatalog,
} from "./catalog.ts";
import type { Raster } from "./detect.ts";
import { calibrationHomography } from "./homography.ts";
import { solveShot } from "./shot.ts";
import { buildPockets } from "./table.ts";
import type { Vec2 } from "./vec.ts";

function raster(width: number, height: number): Raster {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function fill(image: Raster, r: number, g: number, b: number) {
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = r;
    image.data[i + 1] = g;
    image.data[i + 2] = b;
    image.data[i + 3] = 255;
  }
}

function disc(image: Raster, cx: number, cy: number, rad: number, r: number, g: number, b: number) {
  const x1 = Math.max(0, Math.floor(cx - rad - 1));
  const x2 = Math.min(image.width - 1, Math.ceil(cx + rad + 1));
  const y1 = Math.max(0, Math.floor(cy - rad - 1));
  const y2 = Math.min(image.height - 1, Math.ceil(cy + rad + 1));
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
      const i = (y * image.width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
    }
  }
}

function stripe(image: Raster, cx: number, cy: number, rad: number, r: number, g: number, b: number) {
  disc(image, cx, cy, rad, 244, 242, 232);
  const x1 = Math.max(0, Math.floor(cx - rad));
  const x2 = Math.min(image.width - 1, Math.ceil(cx + rad));
  const y1 = Math.max(0, Math.floor(cy - rad * 0.38));
  const y2 = Math.min(image.height - 1, Math.ceil(cy + rad * 0.38));
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
      const i = (y * image.width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
    }
  }
}

describe("photo auto-scan ball list", () => {
  it("populates a selectable list with the cue and named object balls when a photo frame locks", () => {
    const image = raster(420, 260);
    fill(image, 36, 104, 188);
    disc(image, 150, 150, 16, 246, 244, 236);
    disc(image, 230, 70, 16, 236, 196, 42);
    disc(image, 300, 150, 16, 132, 48, 186);
    disc(image, 180, 50, 16, 196, 36, 42);
    stripe(image, 90, 90, 16, 40, 150, 70);
    const quad = [
      { x: 12, y: 12 },
      { x: 408, y: 12 },
      { x: 408, y: 248 },
      { x: 12, y: 248 },
    ];
    const mapped = calibrationHomography(quad, 50, 100);
    const catalog = scanClothBalls(image, quad, mapped.toTable, 50, 100, 16);

    expect(catalog.cue).toBeTruthy();
    expect(catalog.cue!.label).toBe("Cue");
    expect(catalog.cue!.pattern).toBe("cue");
    expect(catalog.cue!.name).toBe("White");
    expect(catalog.objects.length).toBeGreaterThanOrEqual(4);

    const names = catalog.objects.map((ball) => ball.name);
    expect(names).toContain("Yellow");
    expect(names).toContain("Purple");
    expect(names).toContain("Red");
    expect(names).toContain("Green");

    for (const ball of catalog.objects) {
      expect(ball.role).toBe("object");
      expect(ball.label).toBe(`#${ball.number} ${ball.name}`);
      expect(ball.swatch.startsWith("#")).toBe(true);
      expect(ball.sampled.startsWith("#")).toBe(true);
      expect(ball.thumb.startsWith("data:image/svg+xml")).toBe(true);
      expect(Number.isFinite(ball.table.x)).toBe(true);
      expect(Number.isFinite(ball.table.y)).toBe(true);
      expect(ball.table.x).toBeGreaterThan(0);
      expect(ball.table.x).toBeLessThan(50);
    }

    const green = catalog.objects.find((ball) => ball.name === "Green");
    expect(green?.pattern).toBe("stripe");
    const yellow = catalog.objects.find((ball) => ball.name === "Yellow");
    expect(yellow?.pattern).toBe("solid");
    expect(catalog.objects.map((ball) => ball.number)).toEqual(catalog.objects.map((_, index) => index + 1));
  });
});

describe("guided ball, pocket, and rails", () => {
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

  it("selects the tapped chip as the object ball and follows pocket, shot type, and rail steps", () => {
    const yellow = catalog.objects.find((ball) => ball.name === "Yellow")!;
    const purple = catalog.objects.find((ball) => ball.name === "Purple")!;
    expect(yellow.label.startsWith("#")).toBe(true);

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

  it("lets a chip become the cue and keeps the other balls numbered", () => {
    const yellow = catalog.objects.find((ball) => ball.name === "Yellow")!;
    const next = assignCue(catalog, yellow.id);
    expect(next.cue?.id).toBe("cue");
    expect(next.cue?.label).toBe("Cue");
    expect(next.cue?.table).toEqual(yellow.table);
    expect(next.objects.some((ball) => ball.name === "White" || ball.sampled.startsWith("#f"))).toBe(true);
    expect(next.objects.map((ball) => ball.number)).toEqual([1, 2, 3]);
    expect(next.objects.every((ball) => ball.label === `#${ball.number} ${ball.name}`)).toBe(true);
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
