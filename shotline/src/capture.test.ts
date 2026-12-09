import { describe, expect, it } from "vitest";
import {
  INITIAL_CAPTURE,
  memoryVault,
  reduceCapture,
  type CaptureEvent,
  type SavedMarks,
} from "./capture.ts";

const marks: SavedMarks = {
  corners: [
    { x: 1, y: 2 },
    { x: 3, y: 2 },
    { x: 3, y: 4 },
    { x: 1, y: 4 },
  ],
  cue: { x: 10, y: 12 },
  object: { x: 20, y: 30 },
  extras: [{ x: 4, y: 5 }],
  tableSize: "7",
  filming: "auto",
  pocketFit: "standard",
  mode: "bank",
  pocketId: "left-side",
  railId: "near",
  kickStart: null,
  kickEnd: null,
  kickRails: "any",
  kickStep: "start",
  correction: 0,
};

describe("capture stays on the still", () => {
  const still = reduceCapture(reduceCapture(INITIAL_CAPTURE, { type: "shutter" }), { type: "scan-done" });

  it("starts live, with the self-timer off, and does not count down on its own", () => {
    expect(INITIAL_CAPTURE).toEqual({ phase: "live", timer: "off", left: null });
    expect(reduceCapture(INITIAL_CAPTURE, { type: "open" })).toEqual(INITIAL_CAPTURE);
    const remembered = { ...INITIAL_CAPTURE, timer: 3 as const };
    expect(reduceCapture(remembered, { type: "open" })).toEqual(remembered);
  });

  it("takes the shutter straight to a scan, then a still", () => {
    expect(reduceCapture(INITIAL_CAPTURE, { type: "shutter" }).phase).toBe("scanning");
    expect(still.phase).toBe("still");
  });

  it("counts down only after the shutter, and only when a self-timer was chosen", () => {
    const armed = reduceCapture({ ...INITIAL_CAPTURE, timer: 5 }, { type: "shutter" });
    expect(armed).toEqual({ phase: "counting", timer: 5, left: 5 });
    expect(reduceCapture(armed, { type: "count-done" }).phase).toBe("scanning");
  });

  it.each(["mode", "orientation", "scroll", "visibility", "background"] as const)(
    "keeps the still across %s",
    (type) => {
      const next = reduceCapture(still, { type } as CaptureEvent);
      expect(next.phase).toBe("still");
      expect(next).toEqual(still);
    },
  );

  it("returns to live only on Retake", () => {
    expect(reduceCapture(still, { type: "retake" }).phase).toBe("live");
    expect(reduceCapture(still, { type: "shutter" }).phase).toBe("still");
  });

  it("remembers the picture and the marks until Retake", async () => {
    const vault = memoryVault();
    const image = new Blob(["still"], { type: "image/jpeg" });
    await vault.write(image, marks);
    const saved = await vault.read();
    expect(saved?.marks).toEqual(marks);
    expect(saved?.image).toBe(image);
    await vault.writeMarks({ ...marks, mode: "kick", pocketId: "far-right" });
    expect((await vault.read())?.marks.mode).toBe("kick");
    expect((await vault.read())?.image).toBe(image);
    await vault.clear();
    expect(await vault.read()).toBeNull();
  });
});
