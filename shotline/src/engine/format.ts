import type { ShotRead } from "./shot.ts";

export function cutHeadline(shot: ShotRead): { deg: string; rest: string; frac: string } {
  if (shot.direction === "straight" || shot.cutDeg < 0.75) {
    return { deg: "0°", rest: "straight in", frac: "full ball" };
  }
  const rounded = shot.cutDeg < 10 ? shot.cutDeg.toFixed(1) : String(Math.round(shot.cutDeg));
  const frac =
    shot.fractionLabel === "thin"
      ? "thin hit"
      : shot.fractionLabel === "full"
        ? "full ball"
        : `${shot.fractionLabel} ball`;
  return { deg: `${rounded}°`, rest: `cut to the ${shot.direction}`, frac };
}

export function toleranceText(deg: number): string {
  if (!Number.isFinite(deg) || deg <= 0.02) return "almost no window";
  if (deg >= 8) return "a wide window, ±8° or more";
  const text = deg < 1 ? deg.toFixed(2) : deg.toFixed(1);
  return `aim within ±${text}°`;
}

export function outcomeCopy(shot: ShotRead): { text: string; tone: "ok" | "bad" | "warn" } {
  if (shot.overlapping) return { text: "Balls are overlapping", tone: "bad" };
  if (shot.wrongSide) return { text: "Cue ball is on the wrong side", tone: "bad" };
  if (shot.blocked?.phase === "aim") return { text: "A ball blocks the aim line", tone: "bad" };
  if (shot.blocked?.phase === "object") return { text: "A ball blocks the pocket", tone: "bad" };
  if (!shot.enters) {
    const extra =
      Number.isFinite(shot.missIn) && shot.missIn < 40 ? ` · off by ${shot.missIn.toFixed(1)} in` : "";
    return { text: `Misses the pocket${extra}`, tone: "bad" };
  }
  if (shot.scratches) return { text: "Cue ball scratches!", tone: "bad" };
  if (shot.blocked?.phase === "cue") {
    const cm = Math.round(shot.cueDistanceIn * 2.54);
    return { text: `Cue ball hits another ball at ${cm} cm`, tone: "warn" };
  }
  if (shot.stopsAtContact) return { text: "Cue ball stops at contact", tone: "ok" };
  const cm = Math.round(shot.cueDistanceIn * 2.54);
  return { text: `Cue ball ends ${cm} cm from contact`, tone: "ok" };
}

export function objectLegend(shot: ShotRead): string {
  if (shot.blocked?.phase === "aim" || shot.blocked?.phase === "object") return "Path is blocked";
  if (!shot.enters || shot.wrongSide || shot.overlapping) return "Ball misses";
  return "Ball goes in";
}

export function difficultyLine(shot: ShotRead): string {
  if (shot.overlapping || shot.wrongSide) return "Not a shot";
  if (shot.blocked?.phase === "aim" || shot.blocked?.phase === "object") return "Blocked";
  if (!shot.enters) return "Miss";
  return `${shot.difficulty} · ${toleranceText(shot.toleranceDeg)}`;
}
