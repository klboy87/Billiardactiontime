import { AI_NAMES, ballColor, cueById, clothById, type AiLevel, type ClothId, type CueId, type GameMode } from "./catalog";
import { TableAudio } from "./audio";
import { Progress } from "./progress";
import { createWorld, type CamMode, type Guide, type World } from "./render/scene";
import { angDelta, predictAim } from "./sim/aim";
import { chooseShot, type AiShot } from "./sim/ai";
import {
  allResting,
  createBall,
  findOpenSpot,
  rackBalls,
  spotLegal,
  step,
  strikeCue,
} from "./sim/physics";
import { BALL_R, FOOT_SPOT, HALF_L, HALF_W } from "./sim/table";
import { describeResult, isEightTarget, resolveShot, type Group, type RuleState, type ShotFacts } from "./sim/rules";
import type { Ball, SimEvent } from "./sim/types";
import { mountUi, setPromoMessage, type Ui } from "./ui";

type Phase = "aim" | "place" | "cue" | "sim" | "ai" | "pass" | "banner";

class Game {
  balls: Ball[] = [];
  mode: GameMode = "ai";
  level: AiLevel = "club";
  player: 0 | 1 = 0;
  assignment: { 0: Group; 1: Group } | null = null;
  isBreak = true;
  phase: Phase = "aim";
  aim = 0;
  aimTarget = 0;
  spin = { x: 0, y: 0 };
  power = 0;
  charging = false;
  fine = false;
  cam: CamMode = "angle";
  hand = false;
  kitchenOnly = false;
  lastLegal = { x: 0, z: 0 };
  streak = 0;
  rackCoins = 0;
  soloT0 = 0;
  cueT = -1;
  struck = false;
  strokePower = 0;
  aimAtStroke = 0;
  spinAtStroke = { x: 0, y: 0 };
  pending: ShotFacts = this.emptyShot();
  aiT = 0;
  aiFired = false;
  aiShot: AiShot | null = null;
  drag: "aim" | "ball" | null = null;
  dragX = 0;

  constructor(
    private world: World,
    private ui: Ui,
    private audio: TableAudio,
    private progress: Progress,
  ) {}

  start(mode: GameMode = this.mode): void {
    this.mode = mode;
    this.balls = rackBalls((Math.random() * 1e9) | 0);
    this.player = 0;
    this.assignment = null;
    this.isBreak = true;
    this.hand = false;
    this.streak = 0;
    this.rackCoins = 0;
    this.soloT0 = performance.now();
    this.phase = "aim";
    this.cueT = -1;
    this.struck = false;
    this.power = 0;
    const cue = this.balls[0];
    const apex = this.balls[1];
    this.aim = Math.atan2(apex.z - cue.z, apex.x - cue.x);
    this.aimTarget = this.aim;
    this.ui.banner(null);
    this.ui.pass(null);
    this.ui.closeSheet();
    this.world.setCloth(this.progress.data.cloth);
    this.world.setCue(this.progress.data.cue);
  }

  emptyShot(): ShotFacts {
    return {
      firstHit: null,
      railAfterContact: false,
      pocketed: [],
      cueScratch: false,
      eightWasTarget: false,
      wasBreak: false,
    };
  }

  ruleState(): RuleState {
    return {
      player: this.player,
      assignment: this.assignment,
      mode: this.mode === "solo" ? "solo" : "eight",
    };
  }

  who(player = this.player): string {
    if (this.mode === "solo") return "You";
    if (this.mode === "pass") return player === 0 ? "Player 1" : "Player 2";
    return player === 0 ? "You" : AI_NAMES[this.level];
  }

  update(dt: number): void {
    this.aim += angDelta(this.aim, this.aimTarget) * Math.min(1, dt * 14);
    if (this.charging && this.phase === "aim") {
      /* power comes from the slider */
    }
    if (this.cueT >= 0 && this.cueT < 1.25) this.cueT += dt / 0.16;
    if (!this.struck && this.phase === "cue" && this.cueGap() <= BALL_R + 0.004) {
      this.struck = true;
      const speed = 0.32 + Math.pow(this.strokePower, 1.5) * 8.3;
      const dirX = Math.cos(this.aimAtStroke);
      const dirZ = Math.sin(this.aimAtStroke);
      strikeCue(this.balls[0], dirX, dirZ, speed, this.spinAtStroke.x, this.spinAtStroke.y);
      this.phase = "sim";
      this.hand = false;
    }
    if (this.phase === "sim") {
      const events = step(this.balls, Math.min(dt, 0.033));
      this.consume(events);
      if (allResting(this.balls)) this.finishShot();
    }
    if (this.phase === "ai") this.tickAi(dt);
    this.world.updateCamera(dt);
    this.world.sync(this.balls);
    this.world.setCuePose(this.cuePose());
    this.world.setGuides(this.guides());
    const cue = this.balls[0];
    const placing = this.phase === "place";
    this.world.setRing(cue.x, cue.z, spotLegal(this.balls, cue.x, cue.z, this.kitchenOnly), placing);
    this.paintHud();
  }

  tickAi(dt: number): void {
    this.aiT += dt;
    if (this.aiShot) this.aimTarget = this.aiShot.angle;
    if (this.aiT > 0.95 && !this.aiFired && this.aiShot) {
      this.aiFired = true;
      this.aim = this.aiShot.angle;
      this.spin = { x: this.aiShot.ex, y: this.aiShot.ey };
      this.ui.setSpin(this.spin.x, this.spin.y);
      this.beginStroke(this.aiShot.power);
    }
  }

  beginStroke(power: number): void {
    if (this.phase !== "aim" && this.phase !== "ai") return;
    if (power < 0.05) return;
    this.strokePower = power;
    this.aimAtStroke = this.aim;
    this.spinAtStroke = { ...this.spin };
    this.pending = {
      ...this.emptyShot(),
      eightWasTarget: isEightTarget(this.balls, this.ruleState()),
      wasBreak: this.isBreak,
    };
    this.cueT = 0;
    this.struck = false;
    this.phase = "cue";
    this.power = 0;
    this.charging = false;
    this.audio.cue();
    if (navigator.vibrate) navigator.vibrate(10);
  }

  consume(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === "hit") {
        this.audio.clack(e.speed);
        if (this.pending.firstHit === null && (e.a === 0 || e.b === 0)) {
          this.pending.firstHit = e.a === 0 ? e.b : e.a;
        }
      } else if (e.type === "rail") {
        this.audio.thud(e.speed);
        if (this.pending.firstHit !== null) this.pending.railAfterContact = true;
      } else if (e.type === "pocket") {
        this.audio.pocket(e.speed);
        if (navigator.vibrate) navigator.vibrate(16);
        if (e.id === 0) this.pending.cueScratch = true;
        else {
          this.pending.pocketed.push(e.id);
          this.payPocket(e.id);
        }
      }
    }
  }

  payPocket(id: number): void {
    this.streak += 1;
    let coins = id === 8 ? 25 : 10;
    if (this.streak === 3) coins += 20;
    if (this.streak === 5) coins += 50;
    if (this.streak === 8) coins += 80;
    this.progress.addCoins(coins);
    this.progress.data.stats.pockets += 1;
    this.progress.save();
    this.rackCoins += coins;
    this.ui.setCoins(this.progress.data.coins, true);
    if (this.streak === 3 || this.streak === 5 || this.streak === 8) this.ui.toast(`Streak ${this.streak} · +${coins}`);
  }

  finishShot(): void {
    const result = resolveShot(this.ruleState(), this.pending);
    if (result.assignment) this.assignment = result.assignment;
    this.isBreak = false;
    if (result.foul || !result.continueTurn) {
      if (this.streak > this.progress.data.stats.bestStreak) this.progress.data.stats.bestStreak = this.streak;
      this.streak = 0;
      this.progress.save();
    }
    if (result.respotEight) this.respotEight();
    const text = describeResult(result, this.who());
    if (result.banner) {
      if (result.banner === "win") {
        const bonus = this.mode === "solo" ? 150 : 100;
        this.progress.addCoins(bonus);
        this.rackCoins += bonus;
        if (this.mode === "solo") this.progress.data.stats.clears += 1;
        else this.progress.data.stats.wins += 1;
        this.progress.save();
      } else if (result.banner === "loss" && this.player === 0) {
        this.progress.data.stats.losses += 1;
        this.progress.save();
      }
      const title = result.banner === "win" ? "Rack won" : result.banner === "loss" ? "Rack lost" : "Run over";
      this.phase = "banner";
      this.ui.banner({
        title,
        body: `${text}. +${this.rackCoins} coins this rack.`,
        keep: this.mode === "solo" && result.banner === "runover",
      });
      this.ui.setCoins(this.progress.data.coins, true);
      return;
    }
    if (result.foul || result.tookGroup) this.ui.toast(text);
    if (result.switchTurn) this.player = this.player === 0 ? 1 : 0;
    if (result.ballInHand) this.giveHand(result.kitchen);
    else this.hand = false;

    if (this.mode === "ai" && this.player === 1) this.startAi();
    else if (this.mode === "pass" && result.switchTurn) {
      this.phase = "pass";
      this.ui.pass(this.who());
    } else if (result.ballInHand) this.phase = "place";
    else this.phase = "aim";
  }

  giveHand(kitchen: boolean): void {
    this.hand = true;
    this.kitchenOnly = kitchen;
    const cue = this.balls[0];
    if (cue.pocketed || cue.falling || cue.y < 0) {
      const spot = findOpenSpot(this.balls, kitchen);
      this.balls[0] = createBall(0, spot.x, spot.z);
    } else {
      cue.vx = cue.vz = cue.wx = cue.wy = cue.wz = cue.vy = 0;
      cue.y = BALL_R;
      cue.pocketed = false;
      cue.falling = false;
      if (!spotLegal(this.balls, cue.x, cue.z, kitchen)) {
        const spot = findOpenSpot(this.balls, kitchen);
        cue.x = spot.x;
        cue.z = spot.z;
      }
    }
    this.lastLegal = { x: this.balls[0].x, z: this.balls[0].z };
  }

  respotEight(): void {
    this.balls[8].pocketed = true;
    const spots = [
      { x: FOOT_SPOT, z: 0 },
      { x: FOOT_SPOT, z: 0.09 },
      { x: FOOT_SPOT - 0.12, z: 0 },
      { x: 0.2, z: 0.2 },
    ];
    const spot = spots.find((s) => spotLegal(this.balls, s.x, s.z, false)) ?? { x: 0.15, z: -0.2 };
    this.balls[8] = createBall(8, spot.x, spot.z);
  }

  startAi(): void {
    if (this.hand) {
      const spot = findOpenSpot(this.balls, this.kitchenOnly);
      this.balls[0] = createBall(0, spot.x, spot.z);
      this.hand = false;
    }
    this.aiShot = chooseShot(this.balls, this.ruleState(), this.level, this.isBreak);
    this.phase = "ai";
    this.aiT = 0;
    this.aiFired = false;
    this.aimTarget = this.aiShot.angle;
  }

  /** Distance from the cue-ball center back to the tip. Larger means further behind. */
  cueGap(): number {
    const rest = BALL_R + 0.02 + this.power * 0.72;
    if (this.cueT < 0 || this.cueT > 1.2) return rest;
    const start = BALL_R + 0.02 + this.strokePower * 0.72;
    const end = BALL_R * 0.35;
    const t = Math.min(this.cueT, 1);
    const u = t * t * (3 - 2 * t);
    return start + (end - start) * u;
  }

  cuePose() {
    const cue = this.balls[0];
    const dirX = Math.cos(this.aim);
    const dirZ = Math.sin(this.aim);
    const gap = this.cueGap();
    const visible =
      !cue.pocketed &&
      (this.phase === "aim" || this.phase === "ai" || this.phase === "cue" || (this.phase === "sim" && this.cueT < 1.05));
    return { x: cue.x, z: cue.z, y: Math.max(cue.y, BALL_R), dirX, dirZ, gap, ex: this.spin.x, ey: this.spin.y, visible };
  }

  guides(): Guide | null {
    if (this.phase !== "aim" && this.phase !== "ai" && this.phase !== "cue") return null;
    if (this.balls[0].pocketed) return null;
    const dirX = Math.cos(this.aim);
    const dirZ = Math.sin(this.aim);
    const pred = predictAim(this.balls, dirX, dirZ);
    const cue = this.balls[0];
    const x1 = cue.x + dirX * BALL_R;
    const z1 = cue.z + dirZ * BALL_R;
    if (pred.ghost && pred.objectId !== null) {
      const obj = this.balls[pred.objectId];
      return {
        x1,
        z1,
        x2: pred.ghost.x,
        z2: pred.ghost.z,
        ghost: pred.ghost,
        showTarget: true,
        targetColor: ballColor(pred.objectId),
        tx1: obj.x + pred.nx * BALL_R,
        tz1: obj.z + pred.nz * BALL_R,
        tx2: obj.x + pred.nx * (BALL_R + 0.72),
        tz2: obj.z + pred.nz * (BALL_R + 0.72),
        showReflect: false,
        rx1: 0,
        rz1: 0,
        rx2: 0,
        rz2: 0,
      };
    }
    const end = pred.rail ?? { x: cue.x + dirX * 1.1, z: cue.z + dirZ * 1.1 };
    return {
      x1,
      z1,
      x2: end.x,
      z2: end.z,
      ghost: null,
      showTarget: false,
      targetColor: "#fff",
      tx1: 0,
      tz1: 0,
      tx2: 0,
      tz2: 0,
      showReflect: true,
      rx1: end.x,
      rz1: end.z,
      rx2: end.x + pred.nx * 0.36,
      rz2: end.z + pred.nz * 0.36,
    };
  }

  paintHud(): void {
    this.ui.setCoins(this.progress.data.coins);
    this.ui.setStatus(this.statusLine());
    this.ui.setGroups(this.groupsHtml());
    this.ui.setPower(this.power, this.phase === "aim" && !this.ui.blocking());
    this.ui.setMoveVisible(this.hand && this.phase === "aim");
    this.ui.setCam(this.cam);
    this.ui.setFine(this.fine);
  }

  statusLine(): string {
    if (this.phase === "place") return this.kitchenOnly ? "Ball in hand — behind the head string" : "Ball in hand — drag the cue ball";
    if (this.phase === "sim" || this.phase === "cue") return "Balls rolling";
    if (this.phase === "ai") return `${AI_NAMES[this.level]} is aiming`;
    if (this.phase === "pass") return "Pass the phone";
    if (this.phase === "banner") return "Rack over";
    if (this.mode === "solo") {
      const left = this.balls.filter((b) => b.id !== 0 && !b.pocketed).length;
      const secs = Math.max(0, Math.floor((performance.now() - this.soloT0) / 1000));
      const m = Math.floor(secs / 60);
      const s = String(secs % 60).padStart(2, "0");
      return `Break & run · ${left} left · ${m}:${s} · streak ${this.streak}`;
    }
    const suit = this.assignment ? this.assignment[this.player] : this.isBreak ? "break" : "open table";
    return `${this.who()} · ${suit}`;
  }

  groupsHtml(): string {
    if (this.mode === "solo") {
      return `<span class="tag">Break &amp; run</span><span class="muted">streak ${this.streak}</span>`;
    }
    if (!this.assignment) {
      const n = this.balls.filter((b) => b.id > 0 && !b.pocketed).length;
      return `<span class="tag">Open table</span><span class="muted">${n} balls</span>`;
    }
    const eightGone = this.balls[8].pocketed;
    const eight = `<i class="pip eight${eightGone ? " out" : ""}">8</i>`;
    return this.sideBlock(0) + eight + this.sideBlock(1);
  }

  sideBlock(p: 0 | 1): string {
    const g = this.assignment?.[p];
    if (!g) return "";
    const ids = g === "solids" ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
    const label = this.mode === "pass" ? (p === 0 ? "P1" : "P2") : p === 0 ? "You" : "AI";
    const pips = ids
      .map((id) => {
        const gone = this.balls[id].pocketed || this.balls[id].falling;
        const c = ballColor(id);
        const bg = id > 8 ? `background:linear-gradient(#fff 22%, ${c} 22% 78%, #fff 78%)` : `background:${c}`;
        return `<i class="pip${gone ? " out" : ""}" style="${bg}"></i>`;
      })
      .join("");
    return `<span class="side${p === this.player ? " on" : ""}"><b>${label} ${g}</b><span class="pips">${pips}</span></span>`;
  }

  moveBall(p: { x: number; z: number }): void {
    const cue = this.balls[0];
    cue.x = Math.max(-HALF_L + BALL_R, Math.min(HALF_L - BALL_R, p.x));
    cue.z = Math.max(-HALF_W + BALL_R, Math.min(HALF_W - BALL_R, p.z));
    cue.vx = cue.vz = 0;
    cue.y = BALL_R;
    if (spotLegal(this.balls, cue.x, cue.z, this.kitchenOnly)) this.lastLegal = { x: cue.x, z: cue.z };
  }

  onPointerDown(e: PointerEvent): void {
    if (this.ui.blocking()) return;
    this.audio.unlock();
    const canvas = e.currentTarget as HTMLCanvasElement;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    const p = this.world.pointerToTable(e.clientX, e.clientY);
    if (this.phase === "place" && p) {
      this.drag = "ball";
      this.moveBall(p);
      return;
    }
    if (this.phase === "aim") {
      this.drag = "aim";
      this.dragX = e.clientX;
    }
  }

  onPointerMove(e: PointerEvent): void {
    if (this.drag === "ball") {
      const p = this.world.pointerToTable(e.clientX, e.clientY);
      if (p) this.moveBall(p);
      return;
    }
    if (this.drag !== "aim" || this.phase !== "aim") return;
    const p = this.world.pointerToTable(e.clientX, e.clientY);
    const cue = this.balls[0];
    if (!this.fine && p && Math.hypot(p.x - cue.x, p.z - cue.z) > 0.09) {
      this.aimTarget = Math.atan2(p.z - cue.z, p.x - cue.x);
    } else {
      const dx = e.clientX - this.dragX;
      this.aimTarget += dx * (this.fine ? 0.0021 : 0.008);
      this.dragX = e.clientX;
    }
  }

  onPointerUp(): void {
    if (this.drag === "ball") {
      const cue = this.balls[0];
      if (!spotLegal(this.balls, cue.x, cue.z, this.kitchenOnly)) {
        cue.x = this.lastLegal.x;
        cue.z = this.lastLegal.z;
      }
      this.phase = "aim";
    }
    this.drag = null;
  }

  onPower(p: number, release: boolean): void {
    if (this.ui.blocking() || (this.phase !== "aim" && !release)) return;
    if (!release) {
      if (this.phase !== "aim") return;
      this.charging = true;
      this.power = p;
      return;
    }
    this.charging = false;
    if (this.phase === "aim" && p >= 0.06) this.beginStroke(p);
    this.power = 0;
  }

  buyCue(id: CueId): void {
    const spec = cueById(id);
    if (!this.progress.ownsCue(id)) {
      if (!this.progress.spend(spec.price)) {
        this.ui.toast("Not enough coins");
        this.ui.openShop();
        return;
      }
      this.progress.data.ownedCues.push(id);
    }
    this.progress.data.cue = id;
    this.progress.save();
    this.world.setCue(id);
    this.ui.openShop();
  }

  buyCloth(id: ClothId): void {
    const spec = clothById(id);
    if (!this.progress.ownsCloth(id)) {
      if (!this.progress.spend(spec.price)) {
        this.ui.toast("Not enough coins");
        this.ui.openShop();
        return;
      }
      this.progress.data.ownedCloths.push(id);
    }
    this.progress.data.cloth = id;
    this.progress.save();
    this.world.setCloth(id);
    this.ui.openShop();
  }

  loadMidgame(): void {
    const layout: Array<[number, number, number]> = [
      [0, -0.42, 0.1],
      [1, 0.48, -0.2],
      [2, -0.08, 0.24],
      [3, 0.78, 0.22],
      [5, 0.12, -0.34],
      [7, 0.98, -0.1],
      [8, 1.05, 0.18],
      [11, -0.7, -0.2],
      [13, 0.58, 0.36],
      [14, -0.18, -0.06],
      [15, 0.22, 0.1],
    ];
    this.balls = new Array(16);
    for (let id = 0; id < 16; id++) this.balls[id] = createBall(id, 0, 2, 0);
    for (const [id, x, z] of layout) this.balls[id] = createBall(id, x, z, id === 1 ? 0 : 0.2);
    for (const id of [4, 6, 9, 10, 12]) {
      this.balls[id].pocketed = true;
      this.balls[id].y = -1;
    }
    this.mode = "ai";
    this.player = 0;
    this.assignment = { 0: "solids", 1: "stripes" };
    this.isBreak = false;
    this.hand = false;
    this.phase = "aim";
    this.streak = 2;
    this.rackCoins = 70;
    if (this.progress.data.coins < 80) this.progress.setCoins(80);
    this.aim = Math.atan2(this.balls[1].z - this.balls[0].z, this.balls[1].x - this.balls[0].x);
    this.aimTarget = this.aim;
    this.ui.banner(null);
    this.ui.pass(null);
  }
}

async function boot(): Promise<void> {
  await Promise.race([
    Promise.all([
      document.fonts.load('800 96px Inter'),
      document.fonts.load('800 22px "Barlow Condensed"'),
    ]),
    new Promise((r) => setTimeout(r, 1800)),
  ]);
  const canvas = document.getElementById("view") as HTMLCanvasElement;
  const world = createWorld(canvas);
  const audio = new TableAudio();
  const progress = new Progress();
  progress.load();
  world.setCloth(progress.data.cloth);
  world.setCue(progress.data.cue);
  audio.setMuted(progress.data.mute);

  let game!: Game;
  const ui = mountUi(progress, {
    onPower: (p, release) => game.onPower(p, release),
    onSpin: (ex, ey) => {
      game.spin.x = ex;
      game.spin.y = ey;
    },
    onCamera: () => {
      game.cam = game.cam === "angle" ? "top" : "angle";
      world.setCamera(game.cam);
      ui.setCam(game.cam);
    },
    onFine: () => {
      game.fine = !game.fine;
      ui.setFine(game.fine);
    },
    onSpinToggle: () => ui.setSpinOpen(document.getElementById("spin")!.hidden),
    onMove: () => {
      if (!game.hand) return;
      game.phase = "place";
    },
    onShop: () => ui.openShop(),
    onMenu: () => ui.openMenu(game.mode, game.level),
    onMute: () => {
      audio.unlock();
      progress.data.mute = !progress.data.mute;
      audio.setMuted(progress.data.mute);
      progress.save();
      ui.setMute(progress.data.mute);
    },
    onCoins: () => ui.openShop(),
    onMode: (mode) => {
      game.start(mode);
      ui.closeSheet();
    },
    onLevel: (level) => {
      game.level = level;
      ui.openMenu(game.mode, game.level);
    },
    onNewRack: () => game.start(game.mode),
    onBuyCue: (id) => game.buyCue(id),
    onBuyCloth: (id) => game.buyCloth(id),
    onRedeem: (code) => {
      const res = progress.redeem(code);
      setPromoMessage(res.message);
      ui.setCoins(progress.data.coins, res.ok);
      if (res.ok) ui.toast(res.message);
    },
    onClose: () => ui.closeSheet(),
    onPassReady: () => {
      ui.pass(null);
      game.phase = game.hand ? "place" : "aim";
    },
    onAgain: () => game.start(game.mode),
    onKeep: () => {
      ui.banner(null);
      game.streak = 0;
      game.phase = game.hand ? "place" : "aim";
    },
  });
  ui.setMute(progress.data.mute);
  ui.setCoins(progress.data.coins);
  ui.setSpin(0, 0);
  ui.setCam("angle");
  game = new Game(world, ui, audio, progress);
  game.start("ai");

  canvas.addEventListener("pointerdown", (e) => game.onPointerDown(e));
  canvas.addEventListener("pointermove", (e) => game.onPointerMove(e));
  canvas.addEventListener("pointerup", () => game.onPointerUp());
  canvas.addEventListener("pointercancel", () => game.onPointerUp());
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("pointerdown", () => audio.unlock(), { once: false });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") ui.closeSheet();
      if (ui.blocking()) return;
      if (e.key === "ArrowLeft" || e.key === "a") game.aimTarget -= game.fine ? 0.008 : 0.03;
      if (e.key === "ArrowRight" || e.key === "d") game.aimTarget += game.fine ? 0.008 : 0.03;
      if (e.key === " " && !e.repeat && game.phase === "aim") {
        e.preventDefault();
        game.charging = true;
      }
      if (e.key === "c") {
        game.cam = game.cam === "angle" ? "top" : "angle";
        world.setCamera(game.cam);
      }
      if (e.key === "f") game.fine = !game.fine;
      if (e.key === "m") {
        progress.data.mute = !progress.data.mute;
        audio.setMuted(progress.data.mute);
        ui.setMute(progress.data.mute);
      }
    },
  );
  window.addEventListener("keyup", (e) => {
    if (e.key === " " && game.charging) {
      game.charging = false;
      if (game.phase === "aim" && game.power >= 0.06) game.beginStroke(game.power);
      game.power = 0;
    }
  });
  let spaceHeld = false;
  window.addEventListener("keydown", (e) => {
    if (e.key === " ") spaceHeld = true;
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === " ") spaceHeld = false;
  });
  window.addEventListener("resize", () => world.resize());
  window.addEventListener("wheel", (e) => {
    if (ui.blocking()) return;
    e.preventDefault();
    game.aimTarget += Math.sign(e.deltaY) * (game.fine ? 0.004 : 0.015);
  }, { passive: false });

  let last = performance.now();
  let ready = false;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (spaceHeld && game.phase === "aim" && !ui.blocking()) {
      game.charging = true;
      game.power = Math.min(1, game.power + dt * 0.55);
    }
    game.update(dt);
    world.render();
    if (!ready) {
      ready = true;
      publish();
    }
    requestAnimationFrame(frame);
  };

  function publish(): void {
    const api = {
      get ready() {
        return ready;
      },
      get phase() {
        return game.phase;
      },
      get aim() {
        return game.aim;
      },
      get coins() {
        return progress.data.coins;
      },
      get assignment() {
        return game.assignment;
      },
      balls: () => game.balls.map((b) => ({ id: b.id, x: b.x, z: b.z, y: b.y, pocketed: b.pocketed, vx: b.vx, vz: b.vz })),
      setAim(angle: number) {
        game.aim = angle;
        game.aimTarget = angle;
      },
      setSpin(ex: number, ey: number) {
        game.spin = { x: ex, y: ey };
        ui.setSpin(ex, ey);
        ui.setSpinOpen(true);
      },
      setPower(p: number) {
        game.power = p;
        game.charging = p > 0;
        ui.setPower(p, true);
      },
      shoot(p = 0.7) {
        game.phase = "aim";
        game.beginStroke(p);
      },
      setCamera(mode: CamMode) {
        game.cam = mode;
        world.setCamera(mode);
        ui.setCam(mode);
      },
      openShop() {
        ui.openShop();
      },
      openPromo() {
        ui.openPromo();
      },
      closeOverlays() {
        ui.closeSheet();
        ui.banner(null);
        ui.pass(null);
      },
      setCloth(id: ClothId) {
        if (!progress.ownsCloth(id)) progress.data.ownedCloths.push(id);
        progress.data.cloth = id;
        progress.save();
        world.setCloth(id);
      },
      setCue(id: CueId) {
        if (!progress.ownsCue(id)) progress.data.ownedCues.push(id);
        progress.data.cue = id;
        progress.save();
        world.setCue(id);
      },
      giveCoins(n: number) {
        progress.addCoins(n);
        ui.setCoins(progress.data.coins, true);
      },
      loadMidgame() {
        game.loadMidgame();
      },
      predict() {
        const dirX = Math.cos(game.aim);
        const dirZ = Math.sin(game.aim);
        return predictAim(game.balls, dirX, dirZ);
      },
      resting: () => allResting(game.balls),
    };
    window.__BAT = api;
  }

  requestAnimationFrame(frame);
}

declare global {
  interface Window {
    __BAT?: Record<string, unknown>;
  }
}

boot().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  document.body.insertAdjacentHTML("beforeend", `<pre style="position:fixed;inset:12px;color:#fff;z-index:50;white-space:pre-wrap">${msg}</pre>`);
  console.error(err);
});
