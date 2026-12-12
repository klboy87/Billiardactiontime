import type { Ball } from "./types";

export type Group = "solids" | "stripes";

export interface RuleState {
  player: 0 | 1;
  assignment: { 0: Group; 1: Group } | null;
  mode: "eight" | "solo";
}

export interface ShotFacts {
  firstHit: number | null;
  railAfterContact: boolean;
  pocketed: number[];
  cueScratch: boolean;
  eightWasTarget: boolean;
  wasBreak: boolean;
}

export type RuleReason =
  | "win-break"
  | "win"
  | "loss-early"
  | "loss-scratch"
  | "foul-none"
  | "foul-wrong"
  | "foul-rail"
  | "foul-scratch"
  | "continue"
  | "miss"
  | "solo-clear"
  | "solo-early"
  | "solo-miss"
  | "solo-foul";

export interface RuleResult {
  foul: boolean;
  continueTurn: boolean;
  switchTurn: boolean;
  gameOver: boolean;
  winner: 0 | 1 | null;
  banner: null | "win" | "loss" | "runover";
  ballInHand: boolean;
  kitchen: boolean;
  assignment: { 0: Group; 1: Group } | null;
  respotEight: boolean;
  reason: RuleReason;
  tookGroup: Group | null;
}

export function suitOf(id: number): "cue" | "eight" | Group {
  if (id === 0) return "cue";
  if (id === 8) return "eight";
  return id < 8 ? "solids" : "stripes";
}

export function otherGroup(g: Group): Group {
  return g === "solids" ? "stripes" : "solids";
}

export function isEightTarget(balls: Ball[], state: RuleState): boolean {
  if (state.mode === "solo") {
    return balls.every((b) => b.id === 0 || b.id === 8 || b.pocketed || b.falling);
  }
  if (!state.assignment) return false;
  const g = state.assignment[state.player];
  return balls.every((b) => b.pocketed || b.falling || b.id === 0 || b.id === 8 || suitOf(b.id) !== g);
}

function legalFirst(state: RuleState, shot: ShotFacts, first: number): boolean {
  if (state.mode === "solo") return first >= 1 && first <= 15;
  if (shot.wasBreak || !state.assignment) return first >= 1 && first <= 15;
  if (shot.eightWasTarget) return first === 8;
  return suitOf(first) === state.assignment[state.player];
}

function blank(state: RuleState): RuleResult {
  return {
    foul: false,
    continueTurn: false,
    switchTurn: false,
    gameOver: false,
    winner: null,
    banner: null,
    ballInHand: false,
    kitchen: false,
    assignment: state.assignment,
    respotEight: false,
    reason: "miss",
    tookGroup: null,
  };
}

export function resolveShot(state: RuleState, shot: ShotFacts): RuleResult {
  const pocketed = shot.pocketed.filter((id) => id !== 0 && id !== undefined);
  const madeEight = pocketed.includes(8);

  if (state.mode === "solo") {
    if (madeEight) {
      if (shot.cueScratch || !shot.eightWasTarget) {
        return { ...blank(state), foul: true, ballInHand: true, respotEight: true, banner: "runover", reason: "solo-early" };
      }
      return { ...blank(state), gameOver: true, winner: 0, banner: "win", reason: "solo-clear" };
    }
    const noHit = shot.firstHit === null;
    const noRail = shot.firstHit !== null && !shot.railAfterContact && pocketed.length === 0;
    if (shot.cueScratch || noHit || noRail) {
      return {
        ...blank(state),
        foul: true,
        ballInHand: true,
        banner: "runover",
        reason: shot.cueScratch ? "solo-foul" : "solo-miss",
      };
    }
    if (pocketed.length) return { ...blank(state), continueTurn: true, reason: "continue" };
    return { ...blank(state), continueTurn: true, banner: "runover", reason: "solo-miss" };
  }

  if (madeEight) {
    if (shot.cueScratch) {
      return {
        ...blank(state),
        foul: true,
        gameOver: true,
        winner: state.player === 0 ? 1 : 0,
        banner: "loss",
        reason: "loss-scratch",
      };
    }
    if (shot.wasBreak) {
      return { ...blank(state), gameOver: true, winner: state.player, banner: "win", reason: "win-break" };
    }
    if (!shot.eightWasTarget || shot.firstHit !== 8) {
      return {
        ...blank(state),
        gameOver: true,
        winner: state.player === 0 ? 1 : 0,
        banner: "loss",
        reason: "loss-early",
      };
    }
    return { ...blank(state), gameOver: true, winner: state.player, banner: "win", reason: "win" };
  }

  const noHit = shot.firstHit === null;
  const wrong = shot.firstHit !== null && !legalFirst(state, shot, shot.firstHit);
  const noRail = !noHit && !wrong && !shot.railAfterContact && pocketed.length === 0;
  if (shot.cueScratch || noHit || wrong || noRail) {
    const reason: RuleReason = shot.cueScratch ? "foul-scratch" : noHit ? "foul-none" : wrong ? "foul-wrong" : "foul-rail";
    return { ...blank(state), foul: true, switchTurn: true, ballInHand: true, kitchen: shot.wasBreak, reason };
  }

  let assignment = state.assignment;
  let took: Group | null = null;
  if (!assignment) {
    const suited = pocketed.filter((id) => id !== 8);
    if (suited.length) {
      const first = suitOf(suited[0]);
      if (first === "solids" || first === "stripes") {
        const uniform = suited.every((id) => suitOf(id) === first);
        if (!shot.wasBreak || uniform) {
          const other = otherGroup(first);
          assignment = state.player === 0 ? { 0: first, 1: other } : { 0: other, 1: first };
          took = first;
        }
      }
    }
  }

  const group = assignment ? assignment[state.player] : null;
  const madeOwn = pocketed.some((id) => id !== 8 && (group === null || suitOf(id) === group));
  const cont = shot.wasBreak ? pocketed.length > 0 : madeOwn;
  return {
    ...blank(state),
    assignment,
    tookGroup: took,
    continueTurn: cont,
    switchTurn: !cont,
    reason: cont ? "continue" : "miss",
  };
}

export function describeResult(r: RuleResult, who: string): string {
  switch (r.reason) {
    case "win-break":
      return `${who} made the 8 on the break`;
    case "win":
      return `${who} wins the rack`;
    case "loss-early":
      return `${who} pocketed the 8 too early`;
    case "loss-scratch":
      return `${who} scratched on the 8`;
    case "foul-none":
      return "Foul — no ball hit";
    case "foul-wrong":
      return "Foul — wrong ball first";
    case "foul-rail":
      return "Foul — no rail after contact";
    case "foul-scratch":
      return "Foul — scratch";
    case "continue":
      return r.tookGroup ? `${who} has ${r.tookGroup}` : "Nice pocket";
    case "miss":
      return "Miss";
    case "solo-clear":
      return "Rack cleared";
    case "solo-early":
      return "Early 8 — run over";
    case "solo-miss":
      return "Miss — run over";
    case "solo-foul":
      return "Foul — run over";
    default:
      return "";
  }
}
