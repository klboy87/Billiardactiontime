export type CueId = "maple" | "carbon" | "cocobolo" | "ebony";
export type ClothId = "blue" | "green" | "burgundy" | "slate";
export type AiLevel = "easy" | "club" | "pro";
export type GameMode = "ai" | "solo" | "pass";

export interface CueSpec {
  id: CueId;
  name: string;
  blurb: string;
  price: number;
  butt: string;
  shaft: string;
  wrap: string;
  tip: string;
  ring: string;
  carbon: boolean;
}

export interface ClothSpec {
  id: ClothId;
  name: string;
  blurb: string;
  price: number;
  color: string;
  sheen: string;
}

export const CUES: CueSpec[] = [
  {
    id: "maple",
    name: "Classic Maple",
    blurb: "Warm maple with a linen wrap and a brass joint.",
    price: 0,
    butt: "#c4893c",
    shaft: "#e4c48a",
    wrap: "#6b3a22",
    tip: "#d8c4a4",
    ring: "#d4af67",
    carbon: false,
  },
  {
    id: "carbon",
    name: "Carbon Fiber Pro",
    blurb: "Low-deflection black shaft and a cyan ferrule ring.",
    price: 400,
    butt: "#1c1e22",
    shaft: "#2c3036",
    wrap: "#0e7490",
    tip: "#eadcc4",
    ring: "#67e8f9",
    carbon: true,
  },
  {
    id: "cocobolo",
    name: "Cocobolo Gold",
    blurb: "Red cocobolo points and a gold ring.",
    price: 800,
    butt: "#6e2614",
    shaft: "#b15d34",
    wrap: "#3a120c",
    tip: "#f0e2c8",
    ring: "#f3c34a",
    carbon: false,
  },
  {
    id: "ebony",
    name: "Ebony Custom",
    blurb: "Black ebony, ivory ferrule, silver rings.",
    price: 1500,
    butt: "#141210",
    shaft: "#2c261e",
    wrap: "#0c0b0a",
    tip: "#f4efe4",
    ring: "#e6e6ea",
    carbon: false,
  },
];

export const CLOTHS: ClothSpec[] = [
  {
    id: "blue",
    name: "Tournament Blue",
    blurb: "Simonis-style electric blue.",
    price: 0,
    color: "#1a62c4",
    sheen: "#d5e6ff",
  },
  {
    id: "green",
    name: "Championship Green",
    blurb: "Classic championship worsted green.",
    price: 300,
    color: "#1a9a4e",
    sheen: "#d9ffe8",
  },
  {
    id: "burgundy",
    name: "Burgundy Hall",
    blurb: "Deep hall burgundy.",
    price: 600,
    color: "#9a2848",
    sheen: "#ffd5e0",
  },
  {
    id: "slate",
    name: "Slate Black",
    blurb: "Near-black cloth with a cool sheen.",
    price: 1000,
    color: "#232830",
    sheen: "#d5dbe6",
  },
];

export const PROMO_CODES: Record<string, number> = {
  BAT: 250,
  EFREN: 500,
  ACTION: 300,
};

export const AI_NAMES: Record<AiLevel, string> = {
  easy: "House Rookie",
  club: "Club Regular",
  pro: "Road Player",
};

/** Tournament solids 1–7. Stripes 9–15 reuse these. */
export const SOLID_COLORS: Record<number, string> = {
  1: "#f0d01a",
  2: "#1d4e9e",
  3: "#e23a32",
  4: "#6a287f",
  5: "#f08a18",
  6: "#1c8a3c",
  7: "#7a2438",
};

export function ballColor(id: number): string {
  if (id === 0) return "#f4f1ea";
  if (id === 8) return "#141414";
  return SOLID_COLORS[id <= 8 ? id : id - 8] ?? "#cccccc";
}

export function cueById(id: CueId): CueSpec {
  return CUES.find((c) => c.id === id) ?? CUES[0];
}

export function clothById(id: ClothId): ClothSpec {
  return CLOTHS.find((c) => c.id === id) ?? CLOTHS[0];
}
