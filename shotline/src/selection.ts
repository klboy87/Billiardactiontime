export type Step = "cue" | "object" | "pocket";

/**
 * What a short tap does. Once the cue ball is set, a tap sets the object ball
 * unless the player explicitly chose the Cue step. The step never jumps back
 * to Cue on its own.
 */
export function tapTarget(step: Step, hasCue: boolean, locked: boolean): Step {
  if (step === "pocket") return "pocket";
  if (step === "object") return "object";
  if (locked && hasCue) return "cue";
  if (hasCue) return "object";
  return "cue";
}

/** Where the chips move after a ball is placed. Dragging does not call this. */
export function stepAfterPlace(placed: Step): Step {
  if (placed === "cue") return "object";
  return "pocket";
}
