declare module "shot-engine" {
  export type EngineVec = { x: number; y: number };
  export type EngineTable = {
    w: number;
    h: number;
    ballR: number;
    cornerPocketR: number;
    sidePocketR: number;
  };
  export const TABLE_PRESETS: {
    "7ft": EngineTable;
    "8ft": EngineTable;
    "9ft": EngineTable;
  };
  export const CLOTH_DECEL: number;
  export const SPEED_PRESETS: { soft: number; medium: number; firm: number; break: number };
  export function resolveTable(table: string | Partial<EngineTable> & { w: number; h: number }): EngineTable;
  export function ghostPoint(object: EngineVec, aim: EngineVec, diameter?: number): EngineVec;
  export function pocketMouth(table: string | EngineTable, index: number): EngineVec;
  export function rollPath(
    origin: EngineVec,
    direction: EngineVec,
    table: string | EngineTable,
    opts?: { maxDist?: number; english?: number; obstacles?: EngineVec[] },
  ): { points: EngineVec[]; pocketIndex: number | null; blockedBy: number | null; distance: number };
  export function traceAim(input: {
    table: string | EngineTable;
    cue: EngineVec;
    balls?: EngineVec[];
    objectIndex?: number;
    aim: number;
    spin?: number;
    speed?: number;
    throwDeg?: number;
    english?: number;
    maxDist?: number;
  }): {
    ghost: EngineVec | null;
    cutDeg: number;
    cuePath: EngineVec[];
    cueDirection: EngineVec | null;
    cueStops: boolean;
    scratched: boolean;
    scratchPocketIndex: number | null;
    objectPath: EngineVec[];
    objectPocketed: boolean;
    objectPocketIndex: number | null;
    objectBlockedBy: number | null;
    cueBlockedBy: number | null;
    normal: EngineVec | null;
    contact: EngineVec | null;
  };
  export type ShotState = {
    table: "7ft" | "8ft" | "9ft";
    cue: EngineVec;
    balls: EngineVec[];
    aim: number;
    spin: number;
    speed: number;
    pocket: number | null;
    date?: string;
  };
  export function encodeShotState(state: ShotState): string;
  export function decodeShotState(text: string): ShotState | null;
  export function dailyPuzzle(date?: Date): ShotState;
}
