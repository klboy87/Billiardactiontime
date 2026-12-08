import { describe, expect, it } from "vitest";
import { buildPockets } from "./table.ts";
import { add, dist, normalize, scale, sub } from "./vec.ts";
import { kickFromContact, pocketEndPoint, solveKick, traceDirection, type KickTable } from "./kick.ts";

const xIn = 50;
const yIn = 100;
const pockets = buildPockets(xIn, yIn, "standard");

function table(over: Partial<KickTable> = {}): KickTable {
  return {
    start: { x: 18, y: 16 },
    end: null,
    xIn,
    yIn,
    pockets,
    balls: [],
    ignoreBalls: false,
    correctionDeg: 0,
    ...over,
  };
}

describe("kick reflection", () => {
  const dir = normalize({ x: 0.42, y: 0.9 });

  it("bounces at least 10 rails, with equal into and off angles on each cushion", () => {
    const traced = traceDirection(table(), dir, 10);
    expect(traced.hits).toHaveLength(10);
    const rails = new Set(traced.hits.map((hit) => hit.rail));
    expect(rails.size).toBeGreaterThan(1);
    for (const hit of traced.hits) {
      expect(hit.offDeg).toBeCloseTo(hit.intoDeg, 4);
      expect(hit.intoDeg).toBeGreaterThan(1);
      expect(hit.intoDeg).toBeLessThan(89);
      expect(hit.diamonds).toBeGreaterThanOrEqual(0);
      expect(hit.diamonds).toBeLessThanOrEqual(8);
      expect(hit.diamondText.length).toBeGreaterThan(4);
    }
  });

  it("solves a one-rail kick on each of the four rails", () => {
    const start = { x: 25, y: 40 };
    const aims: { rail: "near" | "right" | "far" | "left"; end: { x: number; y: number } }[] = [
      { rail: "right", end: { x: 20, y: 70 } },
      { rail: "left", end: { x: 30, y: 72 } },
      { rail: "far", end: { x: 18, y: 55 } },
      { rail: "near", end: { x: 34, y: 62 } },
    ];
    for (const aim of aims) {
      const solutions = solveKick(table({ start, end: aim.end }), 1);
      const match = solutions.find((path) => path.hits[0]?.rail === aim.rail);
      expect(match, aim.rail).toBeTruthy();
      expect(match!.missIn).toBeLessThan(0.35);
      expect(match!.rails).toBe(1);
      expect(match!.hits[0].offDeg).toBeCloseTo(match!.hits[0].intoDeg, 4);
    }
  });

  it("solves N = 1 through 7 on a path it just traced", () => {
    const start = { x: 16, y: 22 };
    const full = traceDirection(table({ start }), dir, 8);
    expect(full.hits.length).toBeGreaterThanOrEqual(7);
    for (let n = 1; n <= 7; n++) {
      const hit = full.hits[n - 1];
      const next = full.hits[n];
      const gap = next ? dist(hit.contact, next.contact) : 24;
      const end = add(hit.contact, scale(hit.outDir, Math.max(1.5, Math.min(10, gap * 0.4))));
      const solutions = solveKick(table({ start, end }), n as 1);
      expect(solutions.length, `N=${n}`).toBeGreaterThan(0);
      expect(solutions[0].rails, `N=${n}`).toBe(n);
      expect(solutions[0].missIn, `N=${n}`).toBeLessThan(0.75);
      const match = solutions.find((path) => path.hits[0]?.rail === full.hits[0].rail);
      expect(match, `N=${n}`).toBeTruthy();
      expect(match!.missIn, `N=${n}`).toBeLessThan(0.75);
    }
  });

  it("trims the line where it passes closest to the end spot", () => {
    const start = { x: 22, y: 18 };
    const seed = kickFromContact(table({ start }), "right", 64);
    expect(seed).not.toBeNull();
    const hit = seed!.hits[0];
    const spot = add(hit.contact, scale(hit.outDir, 14));
    const perp = { x: -hit.outDir.y, y: hit.outDir.x };
    const end = add(spot, scale(perp, 2));
    const path = kickFromContact(table({ start, end }), "right", 64);
    expect(path).not.toBeNull();
    expect(path!.missIn).toBeGreaterThan(1.6);
    expect(path!.missIn).toBeLessThan(2.3);
    expect(dist(path!.end, end)).toBeCloseTo(path!.missIn, 4);
    expect(path!.rails).toBeGreaterThan(0);
    expect(path!.points.length).toBeGreaterThan(2);
  });

  it("skips a solved kick that runs through a marked ball", () => {
    const start = { x: 25, y: 40 };
    const end = { x: 20, y: 70 };
    const open = solveKick(table({ start, end }), 1);
    expect(open.length).toBeGreaterThan(0);
    const rail = open[0].hits[0].rail;
    const mid = {
      x: (start.x + open[0].hits[0].contact.x) / 2,
      y: (start.y + open[0].hits[0].contact.y) / 2,
    };
    const blocked = solveKick(table({ start, end, balls: [mid] }), 1);
    expect(blocked.find((path) => path.hits[0]?.rail === rail)).toBeUndefined();
    const ignored = solveKick(table({ start, end, balls: [mid], ignoreBalls: true }), 1);
    expect(ignored.some((path) => path.hits[0]?.rail === rail)).toBe(true);
  });

  it("flags a pocket and a ball, and ignore-balls drops only the ball", () => {
    const start = { x: 25, y: 30 };
    const corner = pockets.find((pocket) => pocket.id === "far-left")!;
    const end = pocketEndPoint(corner, xIn, yIn);
    const aimed = solveKick(table({ start, end }), 1);
    expect(aimed.length).toBeGreaterThan(0);
    const intoPocket = aimed.find((path) => path.marks.some((mark) => mark.kind === "pocket")) ?? aimed[0];
    const direct = traceDirection(
      table({ start, balls: [{ x: (start.x + 8) / 2, y: start.y }] }),
      normalize({ x: -1, y: 0.05 }),
      2,
    );
    // A ball sitting on the way to the left rail.
    const left = direct.hits.find((hit) => hit.rail === "left");
    expect(left).toBeTruthy();
    const blocked = traceDirection(
      table({
        start,
        balls: [add(start, scale(normalize(sub(left!.contact, start)), dist(start, left!.contact) * 0.45))],
      }),
      normalize(sub(left!.contact, start)),
      2,
    );
    expect(blocked.marks.some((mark) => mark.kind === "ball")).toBe(true);
    const ignored = traceDirection(
      table({
        start,
        ignoreBalls: true,
        balls: [add(start, scale(normalize(sub(left!.contact, start)), dist(start, left!.contact) * 0.45))],
      }),
      normalize(sub(left!.contact, start)),
      2,
    );
    expect(ignored.marks.some((mark) => mark.kind === "ball")).toBe(false);
    expect(ignored.hits.length).toBe(blocked.hits.length);

    const toward = normalize(sub(end, start));
    const dropped = traceDirection(table({ start, end }), toward, 3);
    const pocketHit = dropped.marks.some((mark) => mark.kind === "pocket") || intoPocket.marks.some((mark) => mark.kind === "pocket");
    expect(pocketHit).toBe(true);
  });
});
