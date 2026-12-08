import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { bankLabels, type BankPath } from "./engine/bank.ts";
import { cutHeadline, difficultyLine, objectLegend, outcomeCopy } from "./engine/format.ts";
import { SPEEDS, type ShotRead, type Speed, type Spin } from "./engine/shot.ts";
import type { Filming, Pocket, TableSizeId } from "./engine/table.ts";
import { TABLE_SPECS } from "./engine/table.ts";

export type ShotMode = "straight" | "bank";

export type Tool = "cue" | "object" | "extra" | "pocket";

const STEPS = [
  { title: "Near-left pocket", body: "Tap the corner closest to you, on your left." },
  { title: "Near-right pocket", body: "Now the other near corner, on your right." },
  { title: "Far-right pocket", body: "The far corner on your right." },
  { title: "Far-left pocket", body: "The last corner. Far, and on your left." },
];

export function Panel({
  calibrated,
  corners,
  calError,
  onUndo,
  onResetCorners,
  filming,
  onFilming,
  tableSize,
  onTableSize,
  shot,
  hasCue,
  hasObject,
  mode,
  onMode,
  bank,
  bankIndex,
  bankCount,
  onNextRail,
  pockets,
  activePocketId,
  onPocket,
  correction,
  onCorrection,
  autoPocket,
  onAuto,
  tool,
  onTool,
  onUndoBalls,
  onResetBalls,
  speed,
  onSpeed,
  spin,
  onSpin,
  frozen,
  onFreeze,
  onDetect,
  detecting,
  detectNote,
  recording,
  recordSeconds,
  onRecord,
  canRecord,
}: {
  calibrated: boolean;
  corners: number;
  calError: string;
  onUndo: () => void;
  onResetCorners: () => void;
  filming: Filming | "auto";
  onFilming: (filming: Filming | "auto") => void;
  tableSize: TableSizeId;
  onTableSize: (size: TableSizeId) => void;
  shot: ShotRead | null;
  hasCue: boolean;
  hasObject: boolean;
  mode: ShotMode;
  onMode: (mode: ShotMode) => void;
  bank: BankPath | null;
  bankIndex: number;
  bankCount: number;
  onNextRail: () => void;
  pockets: Pocket[];
  activePocketId: string | null;
  onPocket: (id: string) => void;
  correction: number;
  onCorrection: (degrees: number) => void;
  autoPocket: boolean;
  onAuto: () => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  onUndoBalls: () => void;
  onResetBalls: () => void;
  speed: Speed;
  onSpeed: (speed: Speed) => void;
  spin: Spin;
  onSpin: (spin: Spin) => void;
  frozen: boolean;
  onFreeze: () => void;
  onDetect: () => void;
  detecting: boolean;
  detectNote: string;
  recording: boolean;
  recordSeconds: number;
  onRecord: () => void;
  canRecord: boolean;
}) {
  const [controlsOpen, setControlsOpen] = useState(false);
  if (!calibrated) {
    const step = STEPS[Math.min(corners, 3)];
    return (
      <section className="panel cal" aria-label="Calibrate the table">
        <p className="step">Corner {Math.min(corners + 1, 4)} of 4</p>
        <h2>{corners >= 4 ? "Check the frame" : step.title}</h2>
        <p>
          {calError ||
            (corners >= 4
              ? "The white frame should sit on the cushions."
              : step.body)}
        </p>
        <p>Go around the cloth in order. Near rail first.</p>
        <div className="dots" aria-hidden="true">
          {STEPS.map((_, index) => (
            <i key={index} className={index < corners ? "on" : ""} />
          ))}
        </div>
        <div className="choice-row" role="radiogroup" aria-label="Where you are standing" style={{ marginTop: 12 }}>
          <button type="button" aria-pressed={filming === "auto"} onClick={() => onFilming("auto")}>
            Auto
          </button>
          <button type="button" aria-pressed={filming === "end"} onClick={() => onFilming("end")}>
            From the end
          </button>
          <button type="button" aria-pressed={filming === "side"} onClick={() => onFilming("side")}>
            From the side
          </button>
          <button type="button" onClick={() => onTableSize(tableSize === "9" ? "8" : tableSize === "8" ? "7" : "9")}>
            {TABLE_SPECS[tableSize].label} table
          </button>
        </div>
        <div className="cal-actions">
          <button className="text-btn" type="button" onClick={onUndo} disabled={corners === 0}>
            Undo
          </button>
          <button className="text-btn" type="button" onClick={onResetCorners} disabled={corners === 0}>
            Start over
          </button>
        </div>
      </section>
    );
  }

  const headline = shot ? cutHeadline(shot) : null;
  const outcome = shot ? outcomeCopy(shot) : null;
  const tone = shot ? diffTone(shot) : "bad";
  const spinName = spinNameOf(spin);

  const correctionLabel =
    Math.abs(correction) < 0.2 ? "Even with the mirror" : correction > 0 ? `${trimDeg(correction)}° long` : `${trimDeg(Math.abs(correction))}° short`;

  return (
    <section className={`panel ${controlsOpen ? "open" : "compact"}`} aria-label="Shot">
      <button
        className="sheet-handle"
        type="button"
        aria-expanded={controlsOpen}
        data-testid="controls-toggle"
        onClick={() => setControlsOpen((open) => !open)}
      >
        {controlsOpen ? "Hide controls" : "Controls"}
      </button>
      <div className="mode" role="radiogroup" aria-label="Straight shot or bank">
        <button type="button" aria-pressed={mode === "straight"} onClick={() => onMode("straight")}>
          Straight
        </button>
        <button type="button" data-testid="mode-bank" aria-pressed={mode === "bank"} onClick={() => onMode("bank")}>
          Bank
        </button>
      </div>
      <div className="steps" role="radiogroup" aria-label="What the next tap sets">
        {(["cue", "object", "pocket"] as const).map((step) => (
          <button
            key={step}
            type="button"
            data-testid={`step-${step}`}
            aria-pressed={tool === step}
            onClick={() => onTool(step)}
          >
            {step === "cue" ? "Cue" : step === "object" ? "Object" : "Pocket"}
          </button>
        ))}
      </div>
      <div className="panel-actions">
        <button className="text-btn" type="button" data-testid="undo-balls" onClick={onUndoBalls}>Undo</button>
        <button className="text-btn" type="button" data-testid="reset-balls" onClick={onResetBalls}>Reset</button>
      </div>
      <PocketPicker pockets={pockets} activeId={activePocketId} wide={pockets.some((pocket) => pocket.id === "near-side")} onPick={onPocket} onAuto={onAuto} auto={autoPocket} />
      <div className="readout" data-testid="shot-read">
        <div className="aim-wrap">
          {shot && (mode !== "bank" || bank?.cutDeg != null) ? <AimRing shot={shot} /> : <EmptyRing />}
          <p className="aim-caption">{mode === "bank" ? "Cue aim · at the ghost" : "Your view · aim at the ring"}</p>
        </div>
        <div>
          {mode === "bank" ? (
            <BankReadout
              bank={bank}
              hasObject={hasObject}
              hasCue={hasCue}
              shot={shot}
              autoPocket={autoPocket}
              onAuto={onAuto}
              bankIndex={bankIndex}
              bankCount={bankCount}
              onNextRail={onNextRail}
            />
          ) : shot && headline ? (
            <>
              <p className="pocket-name">
                {shot.pocket.name}
                {autoPocket ? (
                  <span className="auto-chip">Auto</span>
                ) : (
                  <button className="text-btn" type="button" onClick={onAuto}>
                    Auto
                  </button>
                )}
              </p>
              <p className="cut">
                <span className="cut-num" data-testid="cut-angle">
                  {shot.wrongSide || shot.cutDeg > 80 ? "—" : headline.deg}
                </span>
                <span className="cut-rest">{shot.wrongSide || shot.cutDeg > 80 ? "can't reach" : headline.rest}</span>
              </p>
              <p className="frac">{shot.wrongSide || shot.cutDeg > 80 ? "Move the cue ball behind the object ball." : headline.frac}</p>
              <p className="diff" data-tone={tone}>
                {difficultyLine(shot)}
              </p>
            </>
          ) : (
            <>
              <p className="pocket-name">No shot yet</p>
              <p className="cut">
                <span className="cut-num">{!hasCue ? "Cue" : "Ball"}</span>
              </p>
              <p className="frac">{!hasCue ? "Tap the cue ball." : "Tap the object ball."}</p>
            </>
          )}
        </div>
      </div>
      {mode === "bank" && bank ? (
        <div className="legend">
          <span>
            <i className="swatch bank" />
            Object ball to the rail, then the pocket
          </span>
          {shot && outcome ? (
            <span className={outcome.tone === "ok" ? "" : outcome.tone === "warn" ? "warn" : "bad"}>
              <i className={outcome.tone === "bad" ? "swatch red" : "swatch dot"} />
              {outcome.text}
            </span>
          ) : null}
        </div>
      ) : shot && outcome ? (
        <div className="legend">
          <span>
            <i className={shot.enters && !shot.blocked ? "swatch gold" : "swatch red"} />
            {objectLegend(shot)}
          </span>
          <span className={outcome.tone === "ok" ? "" : outcome.tone === "warn" ? "warn" : "bad"}>
            <i className={outcome.tone === "bad" ? "swatch red" : "swatch dot"} />
            {outcome.text}
          </span>
        </div>
      ) : null}
      {mode === "bank" && bank ? (
        <>
          <label className="bank-slider">
            <span>Short</span>
            <input
              type="range"
              min={-6}
              max={6}
              step={0.5}
              value={correction}
              data-testid="bank-correction"
              aria-label="How much shorter or longer the bank comes off the rail, in degrees"
              aria-valuetext={correctionLabel}
              onChange={(event) => onCorrection(Number(event.target.value))}
            />
            <span>Long</span>
          </label>
          <p className="note" data-testid="bank-note">
            {correctionLabel}. Mirror line. A real bank comes off a little shorter or longer with speed, spin, and cloth.
          </p>
        </>
      ) : null}

      {controlsOpen ? <>
      <p className="speed-label">Speed</p>
      <div className="speed" role="radiogroup" aria-label="Speed">
        {SPEEDS.map((option) => (
          <button
            key={option}
            type="button"
            data-testid={`speed-${option}`}
            aria-pressed={speed === option}
            onClick={() => onSpeed(option)}
          >
            {option[0].toUpperCase() + option.slice(1)}
          </button>
        ))}
      </div>

      <p className="spin-label">Tip</p>
      <div className="spin-row">
        <SpinPad spin={spin} onChange={onSpin} />
        <div className="spin-meta">
          <strong>{spinName.title}</strong>
          <p>{spinName.detail}</p>
          <button className="text-btn" type="button" onClick={() => onSpin({ x: 0, y: 0 })}>
            Center · stun
          </button>
        </div>
      </div>

      <div className="tools" role="toolbar" aria-label="Place balls">
        <ToolButton tool="cue" current={tool} onTool={onTool} label="Cue" />
        <ToolButton tool="object" current={tool} onTool={onTool} label="Object" />
        <ToolButton tool="extra" current={tool} onTool={onTool} label="Ball" />
        <ToolButton tool="pocket" current={tool} onTool={onTool} label="Pocket" />
        <button type="button" onClick={onDetect} disabled={detecting}>
          {detecting ? "Looking" : "Find"}
        </button>
        <button type="button" onClick={onFreeze} aria-pressed={frozen}>
          {frozen ? "Live" : "Hold"}
        </button>
        {canRecord ? (
          <button type="button" onClick={onRecord} aria-pressed={recording}>
            {recording ? `${recordSeconds}s` : "Rec"}
          </button>
        ) : null}
      </div>
      <p className="note">{detectNote}</p>
      </> : null}
    </section>
  );
}

function BankReadout({
  bank,
  hasObject,
  hasCue,
  shot,
  autoPocket,
  onAuto,
  bankIndex,
  bankCount,
  onNextRail,
}: {
  bank: BankPath | null;
  hasObject: boolean;
  hasCue: boolean;
  shot: ShotRead | null;
  autoPocket: boolean;
  onAuto: () => void;
  bankIndex: number;
  bankCount: number;
  onNextRail: () => void;
}) {
  if (!bank) {
    return (
      <>
        <p className="pocket-name">Bank</p>
        <p className="cut">
          <span className="cut-num">—</span>
        </p>
        <p className="frac" data-testid="bank-empty">
          {!hasObject
            ? "Tap the object ball, then a pocket."
            : "No makeable one-rail bank into that pocket. The cue ball has to reach the ghost with a cut under 80°. Move the cue ball or pick another pocket."}
        </p>
      </>
    );
  }
  const labels = bankLabels(bank);
  const cue =
    bank.cutDeg == null || !shot || bank.cutDeg > 80 || bank.wrongSide
      ? hasCue
        ? "Cue ball can't aim this bank."
        : "Tap the cue ball for the ghost."
      : `Cue ${cutHeadline(shot).deg} ${cutHeadline(shot).rest}, ${cutHeadline(shot).frac}.`;
  return (
    <>
      <p className="pocket-name">
        {bank.pocket.name}
        {autoPocket ? (
          <span className="auto-chip">Auto</span>
        ) : (
          <button className="text-btn" type="button" onClick={onAuto}>
            Auto
          </button>
        )}
        {bankCount > 1 ? (
          <button className="text-btn" type="button" data-testid="next-rail" onClick={onNextRail}>
            Rail {bankIndex} of {bankCount}
          </button>
        ) : null}
      </p>
      <p className="cut">
        <span className="cut-num" data-testid="into-rail">
          {labels.into.replace("Into rail ", "")}
        </span>
        <span className="cut-rest">into the rail</span>
      </p>
      <p className="bank-angles" data-testid="off-rail">
        {labels.off}. Measured from the cushion. 90° is straight into the rail.
      </p>
      <p className="diff" data-tone="medium" data-testid="diamonds">
        {labels.diamonds}
      </p>
      <p className="frac">{cue}</p>
    </>
  );
}

function PocketPicker({
  pockets,
  activeId,
  wide,
  onPick,
  onAuto,
  auto,
}: {
  pockets: Pocket[];
  activeId: string | null;
  wide: boolean;
  onPick: (id: string) => void;
  onAuto: () => void;
  auto: boolean;
}) {
  return (
    <div className="pocket-picker" data-testid="pocket-picker">
      <div className={`mini-table ${wide ? "wide" : "tall"}`} role="group" aria-label="Pockets">
        {pockets.map((pocket) => (
          <button
            key={pocket.id}
            type="button"
            className={`pocket-dot ${pocket.kind} ${pocket.id}`}
            data-testid={`pocket-${pocket.id}`}
            aria-pressed={activeId === pocket.id}
            aria-label={pocket.name}
            onClick={() => onPick(pocket.id)}
          />
        ))}
      </div>
      <button className="text-btn" type="button" aria-pressed={auto} onClick={onAuto}>
        {auto ? "Auto pocket" : "Use auto"}
      </button>
    </div>
  );
}

function trimDeg(value: number): string {
  const shown = Math.round(value * 2) / 2;
  return Number.isInteger(shown) ? String(shown) : shown.toFixed(1);
}

function ToolButton({
  tool,
  current,
  onTool,
  label,
}: {
  tool: Tool;
  current: Tool;
  onTool: (tool: Tool) => void;
  label: string;
}) {
  return (
    <button type="button" aria-pressed={current === tool} onClick={() => onTool(tool)}>
      {label}
    </button>
  );
}

function AimRing({ shot }: { shot: ShotRead }) {
  const bad = !shot.enters || shot.scratches || Boolean(shot.blocked) || shot.wrongSide;
  const theta = (Math.min(shot.cutDeg, 80) * Math.PI) / 180;
  const offset = Math.sin(theta) * 2;
  const side = shot.direction === "left" ? -1 : shot.direction === "right" ? 1 : 0;
  const radius = 28;
  const cx = 46;
  const cy = 46;
  const mx = cx + side * Math.min(offset, 1.45) * radius;
  const tone = bad ? "#ff5d6c" : "#f0c14d";
  return (
    <svg className="aim-ring" viewBox="0 0 92 92" aria-hidden="true">
      <circle cx={cx} cy={cy} r={radius} fill={bad ? "rgba(255,93,108,0.16)" : "rgba(240,193,77,0.16)"} stroke={tone} strokeWidth="2" />
      <circle cx={mx} cy={cy} r="11" fill="none" stroke={tone} strokeWidth="1.6" strokeDasharray="2 2.5" />
      <path d={`M ${mx - 5} ${cy} H ${mx + 5} M ${mx} ${cy - 5} V ${cy + 5}`} stroke={tone} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function EmptyRing() {
  return (
    <svg className="aim-ring" viewBox="0 0 92 92" aria-hidden="true">
      <circle cx="46" cy="46" r="28" fill="none" stroke="rgba(244,239,228,0.35)" strokeWidth="2" />
    </svg>
  );
}

function SpinPad({ spin, onChange }: { spin: Spin; onChange: (spin: Spin) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  function update(event: ReactPointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const radius = rect.width / 2 - 10;
    let x = (event.clientX - (rect.left + rect.width / 2)) / radius;
    let y = -(event.clientY - (rect.top + rect.height / 2)) / radius;
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    onChange({ x, y });
  }
  return (
    <div
      className="spin-pad"
      ref={ref}
      data-testid="spin-pad"
      role="slider"
      aria-label="Cue tip. Up is follow, down is draw, left and right are english."
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number(spin.y.toFixed(2))}
      aria-valuetext={spinNameOf(spin).title}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        update(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) update(event);
      }}
    >
      <i className="spin-dot" style={{ left: `${50 + spin.x * 36}%`, top: `${50 - spin.y * 36}%` }} />
    </div>
  );
}

function spinNameOf(spin: Spin): { title: string; detail: string } {
  const follow = spin.y > 0.18 ? "Follow" : spin.y < -0.18 ? "Draw" : "Stun";
  const side = spin.x > 0.18 ? "right english" : spin.x < -0.18 ? "left english" : "no side english";
  const detail =
    follow === "Stun" && side === "no side english"
      ? "Centered tip. The cue ball leaves on the 90° tangent."
      : follow === "Follow"
        ? "Top hits bend the cue ball forward of the tangent."
        : follow === "Draw"
          ? "Low hits bend the cue ball back from the tangent."
          : "Side english changes the rebound off a rail.";
  return { title: side === "no side english" ? follow : `${follow}, ${side}`, detail };
}

function diffTone(shot: ShotRead): "easy" | "medium" | "hard" | "bad" {
  if (!shot.enters || shot.blocked || shot.wrongSide || shot.overlapping) return "bad";
  if (shot.difficulty === "Easy") return "easy";
  if (shot.difficulty === "Medium") return "medium";
  return "hard";
}
