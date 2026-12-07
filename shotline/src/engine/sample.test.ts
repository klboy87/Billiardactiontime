import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { choosePocket } from "./shot.ts";
import { buildPockets, viewSize, type PocketFit, type TableSizeId, type Filming } from "./table.ts";

type Sample = {
  tableSize: TableSizeId;
  filming: Filming;
  pocketFit: PocketFit;
  cue: [number, number];
  object: [number, number];
  extras: [number, number][];
};

const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as Sample;

describe("sample table", () => {
  it("is a makeable cut to the far-left corner that does not scratch on a stun shot", () => {
    const view = viewSize(scene.tableSize, scene.filming);
    const pockets = buildPockets(view.xIn, view.yIn, scene.pocketFit);
    const shot = choosePocket({
      cue: { x: scene.cue[0], y: scene.cue[1] },
      object: { x: scene.object[0], y: scene.object[1] },
      extras: scene.extras.map(([x, y]) => ({ x, y })),
      xIn: view.xIn,
      yIn: view.yIn,
      pockets,
      speed: "medium",
      spin: { x: 0, y: 0 },
      throwOn: false,
    });
    expect(shot.pocket.id).toBe("far-left");
    expect(shot.makeable).toBe(true);
    expect(shot.scratches).toBe(false);
    expect(shot.blocked).toBeNull();
    expect(shot.direction).toBe("left");
    expect(shot.cutDeg).toBeGreaterThan(15);
    expect(shot.cutDeg).toBeLessThan(30);
    expect(shot.fractionLabel).toBe("½");
  });
});
