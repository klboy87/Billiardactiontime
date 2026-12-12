import { CUES, CLOTHS, type AiLevel, type ClothId, type CueId, type GameMode } from "./catalog";
import type { Progress } from "./progress";

export interface UiHandlers {
  onPower(power: number, release: boolean): void;
  onSpin(ex: number, ey: number): void;
  onCamera(): void;
  onFine(): void;
  onSpinToggle(): void;
  onMove(): void;
  onShop(): void;
  onMenu(): void;
  onMute(): void;
  onCoins(): void;
  onMode(mode: GameMode): void;
  onLevel(level: AiLevel): void;
  onNewRack(): void;
  onBuyCue(id: CueId): void;
  onBuyCloth(id: ClothId): void;
  onRedeem(code: string): void;
  onClose(): void;
  onPassReady(): void;
  onAgain(): void;
  onKeep(): void;
}

export interface Ui {
  blocking(): boolean;
  setCoins(n: number, bump?: boolean): void;
  setStatus(text: string): void;
  setGroups(html: string): void;
  setPower(p: number, enabled: boolean): void;
  setSpin(ex: number, ey: number): void;
  setSpinOpen(open: boolean): void;
  setFine(on: boolean): void;
  setCam(mode: "angle" | "top"): void;
  setMute(muted: boolean): void;
  setMoveVisible(on: boolean): void;
  toast(msg: string): void;
  banner(opts: { title: string; body: string; keep: boolean } | null): void;
  pass(title: string | null): void;
  openMenu(mode: GameMode, level: AiLevel): void;
  openShop(): void;
  openPromo(): void;
  closeSheet(): void;
}

export function mountUi(progress: Progress, h: UiHandlers): Ui {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const coins = $("coins");
  const coinNum = $("coin-num");
  const mute = $("mute");
  const groups = $("groups");
  const status = $("status");
  const toastEl = $("toast");
  const power = $("power");
  const fill = $("power-fill");
  const pct = $("power-pct");
  const spin = $("spin");
  const spinFace = spin.querySelector(".spin-face") as HTMLElement;
  const spinDot = $("spin-dot");
  const fine = $("fine");
  const cam = $("cam");
  const move = $("move-ball");
  const banner = $("banner");
  const pass = $("pass");
  const scrim = $("scrim");
  const sheet = $("sheet");
  let toastTimer = 0;
  let spinOpen = false;

  const setPowerVisual = (p: number) => {
    const clamped = Math.max(0, Math.min(1, p));
    fill.style.height = `${clamped * 100}%`;
    pct.textContent = String(Math.round(clamped * 100));
  };

  const placeDot = (ex: number, ey: number) => {
    spinDot.style.left = `${(ex * 0.5 + 0.5) * 100}%`;
    spinDot.style.top = `${(-ey * 0.5 + 0.5) * 100}%`;
  };

  const readSpin = (e: PointerEvent) => {
    const rect = spinFace.getBoundingClientRect();
    let ex = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    let ey = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const m = Math.hypot(ex, ey);
    if (m > 1) {
      ex /= m;
      ey /= m;
    }
    if (m < 0.08) {
      ex = 0;
      ey = 0;
    }
    placeDot(ex, ey);
    h.onSpin(ex, ey);
  };

  power.addEventListener("pointerdown", (e) => {
    try { power.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    const moveP = (ev: PointerEvent) => {
      const rect = (power.querySelector(".power-track") as HTMLElement).getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      setPowerVisual(p);
      h.onPower(p, false);
    };
    moveP(e);
    const up = (ev: PointerEvent) => {
      moveP(ev);
      const rect = (power.querySelector(".power-track") as HTMLElement).getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      h.onPower(p, true);
      setPowerVisual(0);
      power.removeEventListener("pointermove", moveP);
      power.removeEventListener("pointerup", up);
    };
    power.addEventListener("pointermove", moveP);
    power.addEventListener("pointerup", up);
  });

  spinFace.addEventListener("pointerdown", (e) => {
    try { spinFace.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    readSpin(e);
    const moveS = (ev: PointerEvent) => readSpin(ev);
    const up = () => {
      spinFace.removeEventListener("pointermove", moveS);
      spinFace.removeEventListener("pointerup", up);
    };
    spinFace.addEventListener("pointermove", moveS);
    spinFace.addEventListener("pointerup", up);
  });

  $("cam").addEventListener("click", h.onCamera);
  fine.addEventListener("click", h.onFine);
  $("spin-toggle").addEventListener("click", h.onSpinToggle);
  move.addEventListener("click", h.onMove);
  $("shop").addEventListener("click", h.onShop);
  $("menu").addEventListener("click", h.onMenu);
  mute.addEventListener("click", h.onMute);
  coins.addEventListener("click", h.onCoins);
  scrim.addEventListener("click", (e) => {
    if (e.target === scrim) h.onClose();
  });

  const closeSheet = () => {
    scrim.hidden = true;
    sheet.innerHTML = "";
  };

  const shell = (title: string, body: string, testId: string) => {
    scrim.hidden = false;
    sheet.innerHTML = `<div class="head"><h2>${title}</h2><button type="button" class="ghost" id="sheet-close">Close</button></div><div data-testid="${testId}">${body}</div>`;
    sheet.querySelector("#sheet-close")?.addEventListener("click", h.onClose);
  };

  const ui: Ui = {
    blocking: () => !scrim.hidden || !banner.hidden || !pass.hidden,
    setCoins(n, bump) {
      coinNum.textContent = String(n);
      if (bump) {
        coins.classList.add("bump");
        window.setTimeout(() => coins.classList.remove("bump"), 160);
      }
    },
    setStatus: (t) => {
      status.textContent = t;
    },
    setGroups: (html) => {
      if (groups.innerHTML !== html) groups.innerHTML = html;
    },
    setPower(p, enabled) {
      setPowerVisual(p);
      power.classList.toggle("off", !enabled);
    },
    setSpin(ex, ey) {
      placeDot(ex, ey);
    },
    setSpinOpen(open) {
      spinOpen = open;
      spin.hidden = !open;
      $("spin-toggle").classList.toggle("on", open);
    },
    setFine: (on) => fine.classList.toggle("on", on),
    setCam: (mode) => {
      cam.textContent = mode === "top" ? "3D" : "Top";
      cam.classList.toggle("on", mode === "top");
    },
    setMute(muted) {
      mute.classList.toggle("off", muted);
      mute.setAttribute("aria-label", muted ? "Unmute" : "Mute");
    },
    setMoveVisible: (on) => {
      move.hidden = !on;
    },
    toast(msg) {
      toastEl.hidden = false;
      toastEl.textContent = msg;
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toastEl.hidden = true;
      }, 2200);
    },
    banner(opts) {
      if (!opts) {
        banner.hidden = true;
        banner.innerHTML = "";
        return;
      }
      banner.hidden = false;
      banner.innerHTML = `<div class="card"><h2>${opts.title}</h2><p>${opts.body}</p><div class="actions"><button type="button" id="again">New rack</button>${opts.keep ? '<button type="button" id="keep" class="ghost">Keep shooting</button>' : ""}</div></div>`;
      banner.querySelector("#again")?.addEventListener("click", h.onAgain);
      banner.querySelector("#keep")?.addEventListener("click", h.onKeep);
    },
    pass(title) {
      if (!title) {
        pass.hidden = true;
        pass.innerHTML = "";
        return;
      }
      pass.hidden = false;
      pass.innerHTML = `<div class="card"><h2>${title}</h2><p>Pass the phone, then line up your shot.</p><div class="actions"><button type="button" id="ready">I'm ready</button></div></div>`;
      pass.querySelector("#ready")?.addEventListener("click", h.onPassReady);
    },
    openMenu(mode, level) {
      const modeBtn = (id: GameMode, label: string) =>
        `<button type="button" data-mode="${id}" class="${mode === id ? "on" : ""}">${label}</button>`;
      const levelBtn = (id: AiLevel, label: string) =>
        `<button type="button" data-level="${id}" class="${level === id ? "on" : ""}">${label}</button>`;
      shell(
        "Game",
        `<div class="modes">${modeBtn("ai", "8-Ball vs AI")}${modeBtn("solo", "Break & Run")}${modeBtn("pass", "Pass & Play")}</div>
         <h3>Opponent</h3>
         <div class="levels">${levelBtn("easy", "Easy")}${levelBtn("club", "Club")}${levelBtn("pro", "Pro")}</div>
         <div class="modes">
           <button type="button" id="go-shop">Cue & cloth shop</button>
           <button type="button" id="go-promo" data-testid="promo-open">Promo codes</button>
           <button type="button" id="go-rack">New rack</button>
         </div>
         <div class="rules">
           <p>Drag the cloth to aim. Pull the power bar down and release. Slide it back to the top to cancel. Tap the spin pad to set English, follow, and draw.</p>
           <p>Open table until a suit drops. Pocket your group, then the 8. Early 8 or a scratch on the 8 loses the rack. 8 on the break wins. A scratch is ball in hand.</p>
         </div>`,
        "menu-modal",
      );
      sheet.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((b) => b.addEventListener("click", () => h.onMode(b.dataset.mode as GameMode)));
      sheet.querySelectorAll<HTMLButtonElement>("[data-level]").forEach((b) => b.addEventListener("click", () => h.onLevel(b.dataset.level as AiLevel)));
      sheet.querySelector("#go-shop")?.addEventListener("click", h.onShop);
      sheet.querySelector("#go-promo")?.addEventListener("click", () => ui.openPromo());
      sheet.querySelector("#go-rack")?.addEventListener("click", () => {
        h.onNewRack();
        h.onClose();
      });
    },
    openShop() {
      const cueRows = CUES.map((c) => {
        const owned = progress.ownsCue(c.id);
        const equipped = progress.data.cue === c.id;
        const label = equipped ? "Equipped" : owned ? "Equip" : `${c.price} coins`;
        return `<div class="row"><div class="swatch cue-swatch" style="background:linear-gradient(90deg, ${c.butt}, ${c.shaft})"></div><div><b>${c.name}</b><small>${c.blurb}</small></div><button type="button" data-cue="${c.id}" class="${equipped ? "on" : ""}">${label}</button></div>`;
      }).join("");
      const clothRows = CLOTHS.map((c) => {
        const owned = progress.ownsCloth(c.id);
        const equipped = progress.data.cloth === c.id;
        const label = equipped ? "Equipped" : owned ? "Equip" : `${c.price} coins`;
        return `<div class="row"><div class="swatch" style="background:${c.color}"></div><div><b>${c.name}</b><small>${c.blurb}</small></div><button type="button" data-cloth="${c.id}" class="${equipped ? "on" : ""}">${label}</button></div>`;
      }).join("");
      shell(
        "Shop",
        `<p class="note">Free-play coins. Pocket +10 · streak bonuses · win a rack +100. You have <b>${progress.data.coins}</b> coins.</p><h3>Cues</h3>${cueRows}<h3>Table cloths</h3>${clothRows}<p class="note"><button type="button" class="ghost" id="shop-promo">Have a promo code?</button></p>`,
        "shop-modal",
      );
      sheet.querySelectorAll<HTMLButtonElement>("[data-cue]").forEach((b) => b.addEventListener("click", () => h.onBuyCue(b.dataset.cue as CueId)));
      sheet.querySelectorAll<HTMLButtonElement>("[data-cloth]").forEach((b) => b.addEventListener("click", () => h.onBuyCloth(b.dataset.cloth as ClothId)));
      sheet.querySelector("#shop-promo")?.addEventListener("click", () => ui.openPromo());
    },
    openPromo() {
      shell(
        "Promo codes",
        `<p class="note">Starter codes for TikTok and social posts. Each code works once on this device.</p>
         <div class="promo-row"><input id="code-input" data-testid="code-input" maxlength="16" placeholder="CODE" autocomplete="off" /><button type="button" class="primary" id="redeem">Redeem</button></div>
         <div class="codes">
           <button type="button" data-code="BAT">BAT <small>250</small></button>
           <button type="button" data-code="EFREN">EFREN <small>500</small></button>
           <button type="button" data-code="ACTION">ACTION <small>300</small></button>
         </div>
         <p class="msg" id="code-msg" data-testid="code-msg"></p>`,
        "promo-modal",
      );
      const input = sheet.querySelector("#code-input") as HTMLInputElement;
      const redeem = () => h.onRedeem(input.value);
      sheet.querySelector("#redeem")?.addEventListener("click", redeem);
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") redeem();
      });
      sheet.querySelectorAll<HTMLButtonElement>("[data-code]").forEach((b) =>
        b.addEventListener("click", () => {
          input.value = b.dataset.code || "";
          h.onRedeem(input.value);
        }),
      );
    },
    closeSheet,
  };

  return ui;
}

export function setPromoMessage(message: string): void {
  const el = document.getElementById("code-msg");
  if (el) el.textContent = message;
}
