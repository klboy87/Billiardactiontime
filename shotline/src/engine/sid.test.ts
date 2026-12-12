import { describe, expect, it } from "vitest";
import { kickFromContact, solveKick } from "./kick.ts";
import { sidLabel, sidTargetNumber } from "./sid.ts";
import { buildPockets, viewSize } from "./table.ts";

describe("SID one-rail kicks", () => {
  it("scales the short-rail target number", () => {
    expect(sidTargetNumber(1)).toBe(1);
    expect(sidTargetNumber(2)).toBe(2);
    expect(sidTargetNumber(4)).toBe(3);
    expect(sidTargetNumber(8)).toBe(5);
  });

  it("labels a long-rail kick to the short rail as T times S", () => {
    const { xIn, yIn } = viewSize("9", "end");
    const label = sidLabel({
      start: { x: 20, y: 30 },
      end: { x: 25, y: yIn - 2 },
      contact: { x: 4, y: 55 },
      rail: "left",
      xIn,
      yIn,
    });
    expect(label).toMatch(/^SID: .+ × .+ = .+$/);
  });

  it("adds the SID line only on a one-rail kick", () => {
    const { xIn, yIn } = viewSize("9", "end");
    const pockets = buildPockets(xIn, yIn, "standard");
    const table = {
      start: { x: 25, y: 30 },
      end: { x: 20, y: yIn - 4 },
      xIn,
      yIn,
      pockets,
      balls: [],
      ignoreBalls: true,
      correctionDeg: 0,
    };
    const one = kickFromContact(table, "left", 50, 1);
    expect(one?.rails).toBe(1);
    expect(one?.sid).toMatch(/^SID: /);
    const three = solveKick(table, 3);
    const shown = three[0];
    if (shown && shown.rails !== 1) expect(shown.sid).toBeNull();
  });
});
