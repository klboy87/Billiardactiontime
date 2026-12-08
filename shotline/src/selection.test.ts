import { describe, expect, it } from "vitest";
import { stepAfterPlace, tapTarget } from "./selection.ts";

describe("ball tap flow", () => {
  it("sets the cue first, then the object, and does not go back to the cue", () => {
    expect(tapTarget("cue", false, false)).toBe("cue");
    expect(stepAfterPlace("cue")).toBe("object");
    expect(tapTarget("object", true, false)).toBe("object");
    expect(stepAfterPlace("object")).toBe("pocket");
    expect(tapTarget("pocket", true, false)).toBe("pocket");
    expect(stepAfterPlace("pocket")).toBe("pocket");
  });

  it("uses the object ball when the cue is already set, even if the chip was left on Cue", () => {
    expect(tapTarget("cue", true, false)).toBe("object");
  });

  it("keeps replacing the cue only when the Cue chip was chosen on purpose", () => {
    expect(tapTarget("cue", true, true)).toBe("cue");
    expect(stepAfterPlace("cue")).toBe("object");
  });
});
