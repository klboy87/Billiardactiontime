import { describe, expect, it } from "vitest";
import { BALL_RADIUS_IN, ballCenterLimits, buildPockets } from "./table.ts";
import { add, dist, dot, len, normalize, scale, sub } from "./vec.ts";
import { kickFromContact, kickRailLimit, pocketEndPoint, solveKick, traceDirection, type KickTable } from "./kick.ts";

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
      expect(dist(hit.center, hit.cushionContact)).toBeCloseTo(BALL_RADIUS_IN, 5);
      expect(hit.center).toEqual(hit.contact);
      if (hit.rail === "left") expect(hit.cushionContact.x).toBeCloseTo(0, 5);
      if (hit.rail === "right") expect(hit.cushionContact.x).toBeCloseTo(xIn, 5);
      if (hit.rail === "near") expect(hit.cushionContact.y).toBeCloseTo(0, 5);
      if (hit.rail === "far") expect(hit.cushionContact.y).toBeCloseTo(yIn, 5);
      const along = hit.rail === "left" || hit.rail === "right" ? "y" : "x";
      expect(hit.cushionContact[along]).toBeCloseTo(hit.center[along], 5);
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

  it("stops the preview and the solve at the rail count that was selected", () => {
    const start = { x: 18, y: 16 };
    const preview = kickFromContact(table({ start }), "right", 70, kickRailLimit(3));
    expect(preview).not.toBeNull();
    expect(preview!.hits).toHaveLength(3);
    expect(preview!.rails).toBe(3);
    expect(preview!.points.length).toBeGreaterThan(3);
    const anyPreview = kickFromContact(table({ start }), "right", 70, kickRailLimit("any"));
    expect(anyPreview!.hits).toHaveLength(kickRailLimit("any"));
    expect(kickRailLimit("any")).toBe(4);
    expect(kickRailLimit("7+")).toBe(10);
    const solved = solveKick(table({ start: { x: 25, y: 40 }, end: { x: 20, y: 70 } }), 3);
    expect(solved.length).toBeGreaterThan(0);
    for (const path of solved) {
      expect(path.rails).toBe(3);
      expect(path.hits).toHaveLength(3);
    }
  });
});

/** Angle from the cushion face, 90° square into the rail. Independent of the solver's stored degrees. */
function cushionAngle(dir: { x: number; y: number }, normal: { x: number; y: number }): number {
  const dl = Math.hypot(dir.x, dir.y) || 1;
  const nl = Math.hypot(normal.x, normal.y) || 1;
  const into = Math.min(1, Math.abs((dir.x * normal.x + dir.y * normal.y) / (dl * nl)));
  return (Math.asin(into) * 180) / Math.PI;
}

function railNormalOf(rail: string): { x: number; y: number } {
  if (rail === "near") return { x: 0, y: 1 };
  if (rail === "far") return { x: 0, y: -1 };
  if (rail === "left") return { x: 1, y: 0 };
  return { x: -1, y: 0 };
}

describe("kick angles in physical table inches", () => {
  const layouts = [
    { name: "end", xIn: 39, yIn: 78 },
    { name: "side", xIn: 78, yIn: 39 },
  ];

  it("keeps into and off within 0.01° at every bounce for 1 through 7 rails", () => {
    for (const layout of layouts) {
      const pockets = buildPockets(layout.xIn, layout.yIn, "standard");
      const start = { x: layout.xIn * 0.42, y: layout.yIn * 0.22 };
      const dir = normalize({ x: 0.35, y: 0.92 });
      const traced = traceDirection(table({ start, ...layout, pockets }), dir, 7);
      expect(traced.hits.length, layout.name).toBeGreaterThanOrEqual(7);
      const points = [start, ...traced.hits.map((hit) => hit.contact)];
      for (let i = 0; i < 7; i++) {
        const hit = traced.hits[i];
        const normal = railNormalOf(hit.rail);
        const incoming = sub(hit.contact, points[i]);
        const outgoing = i + 1 < traced.hits.length ? sub(traced.hits[i + 1].contact, hit.contact) : hit.outDir;
        const into = cushionAngle(incoming, normal);
        const off = cushionAngle(outgoing, normal);
        expect(Math.abs(into - off), `${layout.name} rail ${i + 1} ${hit.rail}`).toBeLessThan(0.01);
        const r = ballCenterLimits(layout.xIn, layout.yIn).minX;
        if (hit.rail === "near") expect(hit.contact.y).toBeCloseTo(r, 4);
        if (hit.rail === "far") expect(hit.contact.y).toBeCloseTo(layout.yIn - r, 4);
        if (hit.rail === "left") expect(hit.contact.x).toBeCloseTo(r, 4);
        if (hit.rail === "right") expect(hit.contact.x).toBeCloseTo(layout.xIn - r, 4);
      }
    }
  });

  it("aims in table inches, not in a unit square", () => {
    const wide = { xIn: 39, yIn: 78 };
    const pockets = buildPockets(wide.xIn, wide.yIn, "standard");
    const start = { x: 20, y: 24 };
    const end = { x: 16, y: 58 };
    const box = ballCenterLimits(wide.xIn, wide.yIn);
    const w = box.w;
    const h = box.h;
    const startI = { x: start.x - box.minX, y: start.y - box.minY };
    const endI = { x: end.x - box.minX, y: end.y - box.minY };
    const physical = normalize(sub({ x: imageFold(endI.x, 1, w), y: imageFold(endI.y, 0, h) }, startI));
    const square = normalize(
      sub(
        { x: imageFold(endI.x / w, 1, 1), y: imageFold(endI.y / h, 0, 1) },
        { x: startI.x / w, y: startI.y / h },
      ),
    );
    const traced = traceDirection(table({ start, end, ...wide, pockets }), physical, 1);
    expect(traced.hits[0]?.rail).toBe("right");
    const traveled = normalize(sub(traced.hits[0].contact, start));
    const physicalGap = Math.abs(cushionAngle(traveled, railNormalOf("right")) - cushionAngle(physical, railNormalOf("right")));
    const squareGap = Math.abs(cushionAngle(square, { x: 1, y: 0 }) - cushionAngle(physical, { x: 1, y: 0 }));
    expect(physicalGap).toBeLessThan(0.01);
    expect(squareGap).toBeGreaterThan(1);
    expect(Math.abs(dot(normalize(physical), normalize(square)))).toBeLessThan(0.999);
    expect(len(physical)).toBeGreaterThan(0.9);
  });

  it("solves only the chosen first rail, from each cushion, for 1 through 7 rails", () => {
    const rails = ["near", "far", "left", "right"] as const;
    const start = { x: 20, y: 30 };
    const end = { x: 22, y: 62 };
    for (const rail of rails) {
      for (let n = 1; n <= 7; n++) {
        const solutions = solveKick(table({ start, end, firstRail: rail }), n as 1);
        for (const path of solutions) {
          expect(path.hits[0]?.rail, `${rail} N=${n}`).toBe(rail);
          expect(path.rails, `${rail} N=${n}`).toBe(n);
          for (let i = 0; i < path.hits.length; i++) {
            const hit = path.hits[i];
            const prev = i === 0 ? start : path.hits[i - 1].contact;
            const next = i + 1 < path.hits.length ? path.hits[i + 1].contact : add(hit.contact, scale(hit.outDir, 4));
            const into = cushionAngle(sub(hit.contact, prev), railNormalOf(hit.rail));
            const off = cushionAngle(sub(next, hit.contact), railNormalOf(hit.rail));
            expect(Math.abs(into - off), `${rail} N=${n} bounce ${i}`).toBeLessThan(0.01);
          }
        }
      }
    }
  });
});

function imageFold(v: number, k: number, size: number): number {
  if (k >= 0) return k % 2 === 0 ? k * size + v : (k + 1) * size - v;
  const a = -k;
  return a % 2 === 0 ? -a * size + v : -(a - 1) * size - v;
}
