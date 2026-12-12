export interface Ball {
  id: number;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  wx: number;
  wy: number;
  wz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  pocketed: boolean;
  falling: boolean;
  pocketIndex: number;
}

export type SimEvent =
  | { type: "hit"; a: number; b: number; speed: number }
  | { type: "rail"; id: number; speed: number }
  | { type: "pocket"; id: number; pocket: number; speed: number };
