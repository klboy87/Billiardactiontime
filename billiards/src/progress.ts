import { PROMO_CODES, type ClothId, type CueId } from "./catalog";

export interface SaveData {
  coins: number;
  ownedCues: CueId[];
  ownedCloths: ClothId[];
  cue: CueId;
  cloth: ClothId;
  mute: boolean;
  usedCodes: string[];
  stats: { pockets: number; wins: number; losses: number; bestStreak: number; clears: number };
}

const KEY = "bat-billiards-v1";

const DEFAULTS: SaveData = {
  coins: 0,
  ownedCues: ["maple"],
  ownedCloths: ["blue"],
  cue: "maple",
  cloth: "blue",
  mute: false,
  usedCodes: [],
  stats: { pockets: 0, wins: 0, losses: 0, bestStreak: 0, clears: 0 },
};

export class Progress {
  data: SaveData = structuredClone(DEFAULTS);

  load(): void {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      this.data = {
        ...structuredClone(DEFAULTS),
        ...parsed,
        stats: { ...DEFAULTS.stats, ...(parsed.stats ?? {}) },
        ownedCues: parsed.ownedCues?.length ? parsed.ownedCues : ["maple"],
        ownedCloths: parsed.ownedCloths?.length ? parsed.ownedCloths : ["blue"],
      };
      if (!this.data.ownedCues.includes("maple")) this.data.ownedCues.unshift("maple");
      if (!this.data.ownedCloths.includes("blue")) this.data.ownedCloths.unshift("blue");
    } catch {
      this.data = structuredClone(DEFAULTS);
    }
  }

  save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* private mode */
    }
  }

  addCoins(n: number): void {
    this.data.coins += n;
    this.save();
  }

  setCoins(n: number): void {
    this.data.coins = n;
    this.save();
  }

  spend(n: number): boolean {
    if (this.data.coins < n) return false;
    this.data.coins -= n;
    this.save();
    return true;
  }

  ownsCue(id: CueId): boolean {
    return this.data.ownedCues.includes(id);
  }

  ownsCloth(id: ClothId): boolean {
    return this.data.ownedCloths.includes(id);
  }

  redeem(code: string): { ok: boolean; message: string; amount: number } {
    const key = code.trim().toUpperCase();
    const amount = PROMO_CODES[key];
    if (!amount) return { ok: false, message: "That code isn't active", amount: 0 };
    if (this.data.usedCodes.includes(key)) return { ok: false, message: "Already redeemed on this device", amount: 0 };
    this.data.usedCodes.push(key);
    this.addCoins(amount);
    return { ok: true, message: `+${amount} coins`, amount };
  }
}
