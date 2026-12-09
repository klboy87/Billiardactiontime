import type { KickRails } from "./engine/kick.ts";
import type { Filming, PocketFit, TableSizeId } from "./engine/table.ts";
import type { Vec2 } from "./engine/vec.ts";

/** Off until the person picks a self-timer. Opening the camera never starts it. */
export type SelfTimer = "off" | 3 | 5 | 10;

export type CapturePhase = "live" | "counting" | "scanning" | "still";

export type CaptureState = {
  phase: CapturePhase;
  timer: SelfTimer;
  left: number | null;
};

export const INITIAL_CAPTURE: CaptureState = { phase: "live", timer: "off", left: null };

export type CaptureEvent =
  | { type: "open" }
  | { type: "shutter" }
  | { type: "count-done" }
  | { type: "scan-done" }
  | { type: "retake" }
  | { type: "set-timer"; timer: SelfTimer }
  | { type: "mode" }
  | { type: "orientation" }
  | { type: "scroll" }
  | { type: "visibility" }
  | { type: "background" };

const TIMER_KEY = "shotline-self-timer";

export function readSelfTimer(): SelfTimer {
  try {
    const raw = globalThis.localStorage?.getItem(TIMER_KEY);
    if (raw === "3" || raw === "5" || raw === "10") return Number(raw) as 3 | 5 | 10;
  } catch {
    /* Private mode has no storage. The shutter still works. */
  }
  return "off";
}

export function writeSelfTimer(timer: SelfTimer) {
  try {
    globalThis.localStorage?.setItem(TIMER_KEY, timer === "off" ? "off" : String(timer));
  } catch {
    /* The choice still applies for this visit. */
  }
}

/**
 * The still stays until Retake. Mode, rotation, scroll, and leaving the tab do not drop it.
 * Opening the camera does not start a timer.
 */
export function reduceCapture(state: CaptureState, event: CaptureEvent): CaptureState {
  if (event.type === "set-timer") {
    const counting = state.phase === "counting";
    return { ...state, timer: event.timer, phase: counting ? "live" : state.phase, left: null };
  }
  if (
    event.type === "open" ||
    event.type === "mode" ||
    event.type === "orientation" ||
    event.type === "scroll" ||
    event.type === "visibility" ||
    event.type === "background"
  ) {
    return state;
  }
  if (event.type === "retake") return { ...state, phase: "live", left: null };
  if (event.type === "shutter") {
    if (state.phase === "still" || state.phase === "scanning" || state.phase === "counting") return state;
    if (state.timer === "off") return { ...state, phase: "scanning", left: null };
    return { ...state, phase: "counting", left: state.timer };
  }
  if (event.type === "count-done") {
    if (state.phase !== "counting") return state;
    return { ...state, phase: "scanning", left: null };
  }
  if (event.type === "scan-done") {
    if (state.phase !== "scanning") return state;
    return { ...state, phase: "still", left: null };
  }
  return state;
}

export type ShotModeName = "straight" | "bank" | "kick";

export type SavedMarks = {
  corners: Vec2[];
  cue: Vec2 | null;
  object: Vec2 | null;
  extras: Vec2[];
  tableSize: TableSizeId;
  filming: Filming | "auto";
  pocketFit: PocketFit;
  mode: ShotModeName;
  pocketId: string | "auto";
  railId: string;
  kickStart: Vec2 | null;
  kickEnd: Vec2 | null;
  kickRails: KickRails;
  kickStep: "start" | "rail" | "end";
  correction: number;
};

export type SavedCapture = { image: Blob; marks: SavedMarks };

export type CaptureVault = {
  read(): Promise<SavedCapture | null>;
  write(image: Blob, marks: SavedMarks): Promise<void>;
  writeMarks(marks: SavedMarks): Promise<void>;
  clear(): Promise<void>;
};

export function memoryVault(): CaptureVault {
  let current: SavedCapture | null = null;
  return {
    async read() {
      return current;
    },
    async write(image, marks) {
      current = { image, marks };
    },
    async writeMarks(marks) {
      if (current) current = { image: current.image, marks };
    },
    async clear() {
      current = null;
    },
  };
}

const DB_NAME = "shotline-capture";
const STORE = "capture";
const KEY = "current";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Remembers the still across a reload. Retake deletes it. */
export function browserVault(): CaptureVault {
  if (typeof indexedDB === "undefined") return memoryVault();
  return {
    async read() {
      const db = await openDb();
      const record = await requestToPromise(db.transaction(STORE).objectStore(STORE).get(KEY));
      db.close();
      return (record as SavedCapture | undefined) ?? null;
    },
    async write(image, marks) {
      const db = await openDb();
      const store = db.transaction(STORE, "readwrite").objectStore(STORE);
      await requestToPromise(store.put({ image, marks }, KEY));
      db.close();
    },
    async writeMarks(marks) {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const get = store.get(KEY);
        get.onsuccess = () => {
          const existing = get.result as SavedCapture | undefined;
          if (existing) store.put({ image: existing.image, marks }, KEY);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    async clear() {
      const db = await openDb();
      await requestToPromise(db.transaction(STORE, "readwrite").objectStore(STORE).delete(KEY));
      db.close();
    },
  };
}

let vault: CaptureVault = browserVault();
let pendingMarks: SavedMarks | null = null;

export function setCaptureVault(next: CaptureVault) {
  vault = next;
}

export async function loadCapture(): Promise<{ url: string; marks: SavedMarks } | null> {
  const saved = await vault.read();
  if (!saved) return null;
  pendingMarks = saved.marks;
  const url = URL.createObjectURL(saved.image);
  return { url, marks: saved.marks };
}

export function takePendingMarks(): SavedMarks | null {
  const marks = pendingMarks;
  pendingMarks = null;
  return marks;
}

export async function saveCapture(image: Blob, marks: SavedMarks) {
  pendingMarks = marks;
  await vault.write(image, marks);
}

export async function saveCaptureMarks(marks: SavedMarks) {
  pendingMarks = marks;
  await vault.writeMarks(marks);
}

export async function clearCapture() {
  pendingMarks = null;
  await vault.clear();
}

/** A short synthesized beep plus a vibration, played when the still locks. */
export function freezeCue() {
  try {
    const Ctx = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      const audio = new Ctx();
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.type = "sine";
      tone.frequency.value = 880;
      const now = audio.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      tone.connect(gain);
      gain.connect(audio.destination);
      tone.start(now);
      tone.stop(now + 0.18);
      tone.onended = () => void audio.close();
    }
  } catch {
    /* The still still freezes if audio is blocked. */
  }
  try {
    navigator.vibrate?.(45);
  } catch {
    /* Some browsers hide vibration. */
  }
}
