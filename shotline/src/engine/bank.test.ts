import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BALL_RADIUS_IN, buildPockets, viewSize, type Pocket } from "./table.ts";
import { dist, normalize, pointSegmentDistance, sub } from "./vec.ts";
import { cutInfo, ghostBall } from "./shot.ts";
import {
  angleFromRail,
  bankClear,
  bankLabels,
  bankMakeable,
  bankPaths,
  banksForTarget,
  diamondCount,
  evaluateRail,
  leaveDirection,
  reflectAcross,
  solveBanks,
  type BankInput,
  type BankPath,
} from "./bank.ts";

const xIn = 50;
const yIn = 100;
const pockets = buildPockets(xIn, yIn, "standard");
const farLeft = pockets.find((pocket) => pocket.id === "far-left")!;

function input(over: Partial<BankInput> & Pick<BankInput, "object" | "pocket">): BankInput {
  return {
    cue: null,
    extras: [],
    pockets,
    xIn,
    yIn,
    correctionDeg: 0,
    ...over,
  };
}

describe("pockets and bank readouts", () => {
  it("builds all 6 pockets, with side pockets on the long-rail midpoints", () => {
    const fromEnd = buildPockets(50, 100, "standard");
    expect(fromEnd).toHaveLength(6);
    expect(fromEnd.map((pocket) => pocket.id).sort()).toEqual(
      ["far-left", "far-right", "left-side", "near-left", "near-right", "right-side"].sort(),
    );
    expect(fromEnd.find((pocket) => pocket.id === "left-side")!.aim).toEqual({ x: 0, y: 50 });
    expect(fromEnd.find((pocket) => pocket.id === "right-side")!.aim).toEqual({ x: 50, y: 50 });

    const fromSide = buildPockets(100, 50, "standard");
    expect(fromSide).toHaveLength(6);
    expect(fromSide.find((pocket) => pocket.id === "near-side")!.aim).toEqual({ x: 50, y: 0 });
    expect(fromSide.find((pocket) => pocket.id === "far-side")!.aim).toEqual({ x: 50, y: 50 });
  });

  it("treats a cut past 90° and a cue ball on the wrong side as not makeable", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const info = cutInfo({ x: 8, y: 0 }, object, aim);
    expect(info.degrees).toBeGreaterThan(90);

    const wrong = evaluateRail(input({ object: { x: 20, y: 50 }, cue: { x: 42, y: 50 }, pocket: farLeft }), "right");
    expect(wrong.ok).toBe(true);
    if (!wrong.ok) return;
    expect(wrong.path.wrongSide || (wrong.path.cutDeg ?? 0) > 80).toBe(true);
    expect(bankMakeable(wrong.path)).toBe(false);

    const offered = bankPaths(input({ object: { x: 20, y: 50 }, cue: { x: 42, y: 50 }, pocket: farLeft }));
    expect(offered.some((path) => path.rail === "right")).toBe(false);
    for (const path of offered) {
      expect(path.wrongSide).toBe(false);
      expect(path.cutDeg ?? 0).toBeLessThanOrEqual(85);
    }
  });

  it("uses one angle wording, measured from the cushion, on every label", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const hit = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.intoRailDeg + hit.path.fromSquareDeg).toBeCloseTo(90, 5);
    const labels = bankLabels(hit.path);
    expect(labels.into).toBe(`Into rail ${Math.round(hit.path.intoRailDeg)}°`);
    expect(labels.off).toBe(`Off rail ${Math.round(hit.path.offRailDeg)}°`);
    expect(labels.into.replace("Into", "Off")).toBe(labels.off);
    expect(`${labels.into} ${labels.off} ${labels.diamonds}`).not.toMatch(/square/i);
  });

  it("still offers a side pocket when the bank is geometrically possible", () => {
    const side = pockets.find((pocket) => pocket.id === "right-side")!;
    const paths = bankPaths(input({ object: { x: 20, y: 30 }, cue: { x: 12, y: 18 }, pocket: side }));
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((path) => path.pocket.id === "right-side")).toBe(true);
  });
});

describe("bank reflection", () => {
  it("finds a one-rail bank on the sample table", () => {
    const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as {
      tableSize: "7" | "8" | "9";
      filming: "end" | "side";
      pocketFit: "tight" | "standard" | "easy";
      cue: [number, number];
      object: [number, number];
      extras: [number, number][];
    };
    const view = viewSize(scene.tableSize, scene.filming);
    const tablePockets = buildPockets(view.xIn, view.yIn, scene.pocketFit);
    const banks = banksForTarget({
      object: { x: scene.object[0], y: scene.object[1] },
      cue: { x: scene.cue[0], y: scene.cue[1] },
      extras: scene.extras.map(([x, y]) => ({ x, y })),
      pocket: "auto",
      pockets: tablePockets,
      xIn: view.xIn,
      yIn: view.yIn,
    });
    expect(banks.length).toBeGreaterThan(0);
    expect(banks[0].offRailDeg).toBeCloseTo(banks[0].intoRailDeg, 4);
    expect(banks[0].ghost).not.toBeNull();
  });

  it("puts the contact where the object-to-mirror line meets the cushion", () => {
    const railX = xIn - BALL_RADIUS_IN;
    const object = { x: 20, y: 20 };
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: aim.x - 2, y: aim.y },
      jawB: { x: aim.x + 2, y: aim.y },
      aim,
      hole: { x: aim.x, y: aim.y + 3 },
    };
    const hit = evaluateRail(
      input({
        object,
        pocket,
        pockets: [pocket],
      }),
      "right",
    );
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    const mirror = { x: 2 * railX - aim.x, y: aim.y };
    const t = (railX - object.x) / (mirror.x - object.x);
    const expected = { x: railX, y: object.y + t * (mirror.y - object.y) };
    expect(hit.path.contact.x).toBeCloseTo(expected.x, 6);
    expect(hit.path.contact.y).toBeCloseTo(expected.y, 6);
    expect(hit.path.contact.y).toBeCloseTo(50, 6);
    expect(reflectAcross(aim, { origin: { x: railX, y: 0 }, normal: { x: -1, y: 0 } }).x).toBeCloseTo(mirror.x, 6);
  });

  it("keeps the angle into the rail equal to the angle off it", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const hit = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    const inDir = normalize(sub(hit.path.contact, { x: 20, y: 20 }));
    const outDir = normalize(sub(aim, hit.path.contact));
    const into = angleFromRail(inDir, hit.path.normal);
    const off = angleFromRail(outDir, hit.path.normal);
    expect(off).toBeCloseTo(into, 5);
    expect(hit.path.intoRailDeg).toBeCloseTo(into, 5);
    expect(hit.path.offRailDeg).toBeCloseTo(off, 5);
    expect(hit.path.fromSquareDeg).toBeCloseTo(90 - into, 5);
    const back = leaveDirection(outDir, hit.path.normal, into);
    expect(back.x).toBeCloseTo(outDir.x, 5);
    expect(back.y).toBeCloseTo(outDir.y, 5);
  });

  it("numbers diamonds from the near end of a side rail, 4 at the side pocket", () => {
    expect(diamondCount("right", { x: xIn - BALL_RADIUS_IN, y: 50 }, xIn, yIn)).toBeCloseTo(4, 8);
    expect(diamondCount("left", { x: BALL_RADIUS_IN, y: 0 }, xIn, yIn)).toBeCloseTo(0, 8);
    expect(diamondCount("near", { x: 25, y: BALL_RADIUS_IN }, xIn, yIn)).toBeCloseTo(2, 8);
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const hit = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.diamonds).toBeCloseTo(4, 5);
    expect(hit.path.diamondText).toBe("4 diamonds from the near end");
  });

  it("rejects a contact that falls in a pocket mouth", () => {
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 10, y: 48 },
      jawB: { x: 10, y: 52 },
      aim: { x: 10, y: 50 },
      hole: { x: 6, y: 50 },
    };
    const hit = evaluateRail(
      input({ object: { x: 30, y: 50 }, pocket, pockets: [...pockets, pocket] }),
      "left",
    );
    expect(hit.ok).toBe(false);
    if (hit.ok) return;
    expect(hit.reason).toBe("off-segment");
  });

  it("rejects a path that falls into a different pocket on the way", () => {
    // A pocket mouth sits on the lane from the object ball to the right cushion.
    const blocker: Pocket = {
      id: "blocker",
      name: "Blocker",
      short: "Blocker",
      kind: "side",
      jawA: { x: 28, y: 22 },
      jawB: { x: 28, y: 30 },
      aim: { x: 28, y: 26 },
      hole: { x: 26, y: 26 },
    };
    const hit = evaluateRail(
      input({
        object: { x: 12, y: 32 },
        pocket: pockets.find((item) => item.id === "near-left")!,
        pockets: [...pockets, blocker],
      }),
      "right",
    );
    expect(hit.ok).toBe(false);
    if (hit.ok) return;
    expect(hit.reason).toBe("pocket");
  });

  it("rejects a path that runs through another ball", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const clear = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(clear.ok).toBe(true);
    if (!clear.ok) return;
    const mid = {
      x: (20 + clear.path.contact.x) / 2,
      y: (20 + clear.path.contact.y) / 2,
    };
    const blocked = evaluateRail(
      input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket], extras: [mid] }),
      "right",
    );
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;
    expect(blocked.path.ballHit).not.toBeNull();
    expect(blocked.path.warning).toMatch(/Blocked by ball/);
  });

  it("drops a rail whose line into the ghost crosses another ball, and still offers the open rails", () => {
    const paths = bankPaths(
      input({
        object: { x: 25, y: 40 },
        cue: { x: 25, y: 20 },
        pocket: farLeft,
      }),
    );
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      if (path.aimSystem === "mirror" && !path.slid) expect(path.offRailDeg).toBeCloseTo(path.intoRailDeg, 4);
      if (path.aimSystem === "immonen") expect(path.aimLabel).toMatch(/^Immonen /);
      expect(path.diamonds).toBeGreaterThan(0);
      expect(path.diamonds).toBeLessThan(8);
      expect(path.ballHit).toBeNull();
    }
    expect(paths[0].aimBlocked).toBe(false);
    const open = paths.find((path) => !path.aimBlocked) ?? paths[0];
    expect(open.ghost).not.toBeNull();
    expect(dist(open.ghost!, open.object)).toBeCloseTo(2.25, 5);
    expect(dist(open.ghost!, ghostBall(open.object, open.contact))).toBeLessThan(1e-6);

    const onTheGhost = {
      x: (open.ghost!.x + 25) / 2,
      y: (open.ghost!.y + 20) / 2,
    };
    const again = bankPaths(
      input({
        object: { x: 25, y: 40 },
        cue: { x: 25, y: 20 },
        pocket: farLeft,
        extras: [onTheGhost],
      }),
    );
    const blockedRail = again.find((path) => path.rail === open.rail);
    expect(blockedRail?.aimBlocked).toBe(true);
    expect(blockedRail?.warning).toMatch(/Blocked by ball/);
  });

  it("puts every rail bounce on the rubber, one ball radius outside the center", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    for (const rail of ["near", "right", "far", "left"] as const) {
      const hit = evaluateRail(input({ object: { x: 24, y: 40 }, pocket, pockets: [pocket] }), rail);
      if (!hit.ok) continue;
      for (const bounce of hit.path.bounces) {
        expect(dist(bounce.center, bounce.cushionContact)).toBeCloseTo(BALL_RADIUS_IN, 5);
        expect(bounce.center).toEqual(bounce.contact);
        if (bounce.rail === "left") expect(bounce.cushionContact.x).toBeCloseTo(0, 5);
        if (bounce.rail === "right") expect(bounce.cushionContact.x).toBeCloseTo(xIn, 5);
        if (bounce.rail === "near") expect(bounce.cushionContact.y).toBeCloseTo(0, 5);
        if (bounce.rail === "far") expect(bounce.cushionContact.y).toBeCloseTo(yIn, 5);
        const along = bounce.rail === "left" || bounce.rail === "right" ? "y" : "x";
        expect(bounce.cushionContact[along]).toBeCloseTo(bounce.center[along], 5);
      }
    }
  });

  it("bypasses a 1-rail bank blocked by a mid-table ball", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const object = { x: 20, y: 20 };
    const clear = evaluateRail(input({ object, pocket, pockets: [pocket] }), "right");
    expect(clear.ok).toBe(true);
    if (!clear.ok) return;
    const blocker = {
      x: (object.x + clear.path.contact.x) / 2,
      y: (object.y + clear.path.contact.y) / 2,
    };
    const blocked = evaluateRail(input({ object, pocket, pockets: [pocket], extras: [blocker] }), "right");
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;
    expect(blocked.path.ballHit).not.toBeNull();
    expect(blocked.path.warning).toMatch(/Blocked by ball/);
    const scene = input({ object, pocket, pockets: [pocket], extras: [blocker] });
    const chosen = solveBanks(scene, "min");
    expect(chosen.length).toBeGreaterThan(0);
    const shot = chosen[0];
    expect(bankClear(scene, shot)).toBe(true);
    expect(shot.ballHit).toBeNull();
    expect(shot.aimBlocked).toBe(false);
    const lane = [shot.object, ...shot.bounces.map((bounce) => bounce.center), shot.pocket.aim];
    for (let i = 0; i < lane.length - 1; i++) {
      expect(pointSegmentDistance(blocker, lane[i], lane[i + 1])).toBeGreaterThanOrEqual(BALL_RADIUS_IN * 2 - 1e-6);
    }
    const sameBlockedRail = shot.rail === "right" && shot.railCount === 1;
    expect(sameBlockedRail).toBe(false);
  });

  it("bends only the leave when the short/long correction is on", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const even = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    const long = evaluateRail(
      input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket], correctionDeg: 3 }),
      "right",
    );
    expect(even.ok && long.ok).toBe(true);
    if (!even.ok || !long.ok) return;
    expect(long.path.contact).toEqual(even.path.contact);
    expect(long.path.intoRailDeg).toBeCloseTo(even.path.intoRailDeg, 6);
    expect(long.path.offRailDeg).toBeCloseTo(even.path.intoRailDeg - 3, 5);
    expect(long.path.correctedEnd).not.toBeNull();
    expect(even.path.correctedEnd).toBeNull();
  });
});

describe("owner-reported banks", () => {
  const nearLeft = pockets.find((pocket) => pocket.id === "near-left")!;
  const leftSide = pockets.find((pocket) => pocket.id === "left-side")!;

  it("offers a bank into the near-left corner from a center cue and a ball by that corner", () => {
    const paths = bankPaths(
      input({
        object: { x: 12, y: 32 },
        cue: { x: 6, y: 28 },
        pocket: nearLeft,
      }),
    );
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((path) => path.pocket.id === "near-left")).toBe(true);
    expect(paths.some((path) => path.rail === "right" || path.rail === "far")).toBe(true);
    for (const path of paths) {
      expect(path.wrongSide).toBe(false);
      expect(path.cutDeg ?? 0).toBeLessThanOrEqual(85);
      if (path.aimSystem === "mirror" && !path.slid) expect(path.offRailDeg).toBeCloseTo(path.intoRailDeg, 4);
      if (path.aimSystem === "immonen") expect(path.aimLabel).toMatch(/^Immonen /);
      else if (path.slid) expect(path.warning).toMatch(/jaw|Thin|Tough/);
    }
  });

  it("banks the yellow ball off the near rail into the left side with equal table-space angles", () => {
    const hit = evaluateRail(
      input({
        object: { x: 32, y: 28 },
        cue: { x: 24, y: 50 },
        pocket: leftSide,
      }),
      "near",
    );
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.contact.y).toBeCloseTo(BALL_RADIUS_IN, 5);
    expect(hit.path.bounces[0].cushionContact.y).toBeCloseTo(0, 5);
    expect(hit.path.bounces[0].center.y).toBeCloseTo(BALL_RADIUS_IN, 5);
    expect(dist(hit.path.bounces[0].center, hit.path.bounces[0].cushionContact)).toBeCloseTo(BALL_RADIUS_IN, 5);
    expect(hit.path.intoRailDeg).toBeGreaterThan(20);
    expect(hit.path.intoRailDeg).toBeLessThan(85);
    expect(hit.path.offRailDeg).toBeCloseTo(hit.path.intoRailDeg, 4);
    expect(hit.path.normal.y).toBeCloseTo(1, 5);
    expect(hit.path.normal.x).toBeCloseTo(0, 5);
    expect(hit.path.diamondText).toMatch(/from the left/);
    const offered = bankPaths(
      input({
        object: { x: 32, y: 28 },
        cue: { x: 24, y: 50 },
        pocket: leftSide,
      }),
    );
    expect(offered.some((path) => path.rail === "near")).toBe(true);
  });

  it("marks a bank whose contact is within a diamond of the pocket", () => {
    const hit = evaluateRail(
      input({ object: { x: 12, y: 88 }, cue: { x: 24, y: 50 }, pocket: farLeft }),
      "right",
    );
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.diamondsFromPocket).toBeLessThan(1.05);
    expect(hit.path.shallow).toBe(true);
  });

  it("never banks off a rail that holds the pocket, and never leaves flatter than 5°", () => {
    const holds: Record<string, string[]> = {
      "near-left": ["near", "left"],
      "near-right": ["near", "right"],
      "far-right": ["far", "right"],
      "far-left": ["far", "left"],
      "left-side": ["left"],
      "right-side": ["right"],
      "near-side": ["near"],
      "far-side": ["far"],
    };
    for (const pocket of pockets) {
      const forbidden = holds[pocket.id] ?? [];
      const direct = evaluateRail(
        input({ object: { x: 24, y: 40 }, cue: { x: 24, y: 55 }, pocket }),
        forbidden[0] as "near",
      );
      expect(direct.ok, pocket.id).toBe(false);
      const paths = bankPaths(input({ object: { x: 18, y: 36 }, cue: { x: 28, y: 52 }, pocket }));
      for (const path of paths) {
        expect(forbidden, `${pocket.id} ${path.rail}`).not.toContain(path.rail);
        expect(path.offRailDeg, `${pocket.id} ${path.rail}`).toBeGreaterThanOrEqual(5);
      }
    }
  });
});

describe("minimum rails and the bar-box near-right bank", () => {
  const bar = viewSize("7", "end");
  const barPockets = buildPockets(bar.xIn, bar.yIn, "standard");
  const nearRight = barPockets.find((pocket) => pocket.id === "near-right")!;
  // Object tucked on the bottom-left cushion, cue near bottom-center.
  // One-rail search used to return nothing: near and right hold the pocket,
  // the left rail says the ball is on the cushion, and the far rail is the wrong side.
  const object = { x: 4.2, y: 8 };
  const cue = { x: 19.5, y: 10 };

  function barInput(over: Partial<BankInput> = {}): BankInput {
    return {
      object,
      cue,
      extras: [],
      pocket: nearRight,
      pockets: barPockets,
      xIn: bar.xIn,
      yIn: bar.yIn,
      correctionDeg: 0,
      ...over,
    };
  }

  function crossesCue(path: BankPath, ball = cue): boolean {
    const points = [path.object, ...path.bounces.map((bounce) => bounce.contact), path.pocket.aim];
    for (let i = 0; i < points.length - 1; i++) {
      const gap = dist(ball, closest(ball, points[i], points[i + 1]));
      const along = dist(points[i], closest(ball, points[i], points[i + 1]));
      if (along > 0.4 && along < dist(points[i], points[i + 1]) - 0.2 && gap < 2.25 - 0.08) return true;
    }
    return false;
  }

  it("never leaves the near-right bar-box bank blank, and the line does not run through the cue ball", () => {
    const banks = solveBanks(barInput(), "min");
    expect(banks.length).toBeGreaterThan(0);
    const shot = banks[0];
    expect(shot.pocket.id).toBe("near-right");
    expect(shot.railCount).toBeGreaterThanOrEqual(1);
    expect(shot.railCount).toBeLessThanOrEqual(3);
    expect(shot.bounces).toHaveLength(shot.railCount);
    expect(crossesCue(shot)).toBe(false);
    expect(bankClear(barInput(), shot)).toBe(true);
    for (const bounce of shot.bounces) {
      expect(bounce.intoDeg).toBeGreaterThanOrEqual(5);
      expect(bounce.offDeg).toBeGreaterThanOrEqual(5);
      expect(Math.hypot(bounce.nose.x - bounce.contact.x, bounce.nose.y - bounce.contact.y)).toBeCloseTo(BALL_RADIUS_IN, 5);
      expect(Math.hypot(bounce.cushionContact.x - bounce.center.x, bounce.cushionContact.y - bounce.center.y)).toBeCloseTo(BALL_RADIUS_IN, 5);
    }

    const through = barInput({ object: { x: 8, y: 9 }, cue: { x: 20, y: 6 } });
    const blocked = bankPaths(through).find((path) => path.rail === "left");
    expect(blocked).toBeTruthy();
    expect(crossesCue(blocked!, through.cue!)).toBe(true);
    const stepped = solveBanks(through, "min")[0];
    expect(stepped.railCount).toBeGreaterThan(1);
    expect(crossesCue(stepped, through.cue!)).toBe(false);
    expect(bankClear(through, stepped)).toBe(true);
  });

  it("keeps the minimum rail count until the player adds a rail", () => {
    const open = {
      object: { x: 20, y: 30 },
      cue: { x: 12, y: 18 },
      pocket: barPockets.find((pocket) => pocket.id === "right-side")!,
    };
    const minimum = solveBanks(barInput(open), "min");
    const added = solveBanks(barInput(open), 2);
    expect(minimum.length).toBeGreaterThan(0);
    expect(minimum[0].railCount).toBe(1);
    expect(added.length).toBeGreaterThan(0);
    expect(added[0].railCount).toBe(2);
    expect(added[0].bounces).toHaveLength(2);
    const sameContact =
      dist(minimum[0].contact, added[0].contact) < 0.5 && minimum[0].rail === added[0].rail && added[0].bounces.length === 1;
    expect(sameContact).toBe(false);
    const back = solveBanks(barInput(open), "min");
    expect(back[0].railCount).toBe(1);
    expect(dist(back[0].contact, minimum[0].contact)).toBeLessThan(0.05);
  });
});

function closest(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-12) return a;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2));
  return { x: a.x + abx * t, y: a.y + aby * t };
}
