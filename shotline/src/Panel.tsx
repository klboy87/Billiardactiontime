import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { bankLabels, type BankPath, type BankRails, type RailId } from "./engine/bank.ts";
import type { BallCatalog, RailAction } from "./engine/catalog.ts";
import { cutHeadline, difficultyLine, objectLegend, outcomeCopy } from "./engine/format.ts";
import type { KickPath, KickRails } from "./engine/kick.ts";
import type { MapDot } from "./engine/map.ts";
import { SPEEDS, type ShotRead, type Speed, type Spin } from "./engine/shot.ts";
import type { Filming, Pocket, TableSizeId } from "./engine/table.ts";
import { TABLE_SPECS } from "./engine/table.ts";
import type { Vec2 } from "./engine/vec.ts";
import type { SelfTimer } from "./capture.ts";

export type ShotMode = "straight" | "bank" | "kick";
export type KickStep = "start" | "rail" | "end";

export type ScanGuide = {
  catalog: BallCatalog;
  selectedId: string | null;
  onPickBall: (id: string) => void;
  cueArmed: boolean;
  onCue: () => void;
  onAdd: () => void;
  onRescan: () => void;
  rails: number;
  minRails: number;
  onRails: (action: RailAction) => void;
  scanning: boolean;
};

export type Tool = "cue" | "object" | "extra" | "pocket";

function RetakeButton({ onRetake }: { onRetake: () => void }) {
  return (
    <button type="button" data-testid="retake" onClick={onRetake}>
      Retake
    </button>
  );
}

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
  bankEmpty,
  showAllRails,
  onToggleAll,
  diagram,
  kick,
  kickRails,
  onKickRails,
  bankRails = "min",
  onBankRails,
  kickIndex,
  kickCount,
  onNextKick,
  onSolveKick,
  kickManual,
  ignoreBalls,
  onIgnoreBalls,
  kickStep,
  onKickStep,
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
  onDetect,
  detecting,
  detectNote,
  recording,
  recordSeconds,
  onRecord,
  canRecord,
  editingCorners,
  onEditCorners,
  holdingLive = false,
  timer = "off",
  onTimer,
  liveTrack = false,
  onLiveTrack,
  onRetake,
  cueOnly = false,
  onCueOnly,
  showNumbers = true,
  showDegrees = true,
  onToggleNumbers,
  onToggleDegrees,
  firstRail = "auto",
  onFirstRail,
  guide = null,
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
  bankEmpty: string;
  showAllRails: boolean;
  onToggleAll: () => void;
  diagram: { quad: Vec2[]; dots: MapDot[]; aspect: number } | null;
  kick: KickPath | null;
  kickRails: KickRails;
  onKickRails: (rails: KickRails) => void;
  bankRails?: BankRails;
  onBankRails?: (rails: BankRails) => void;
  kickIndex: number;
  kickCount: number;
  onNextKick: () => void;
  onSolveKick: () => void;
  kickManual: boolean;
  ignoreBalls: boolean;
  onIgnoreBalls: () => void;
  kickStep: KickStep;
  onKickStep: (step: KickStep) => void;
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
  onDetect: () => void;
  detecting: boolean;
  detectNote: string;
  recording: boolean;
  recordSeconds: number;
  onRecord: () => void;
  canRecord: boolean;
  editingCorners: boolean;
  onEditCorners: () => void;
  holdingLive?: boolean;
  timer?: SelfTimer;
  onTimer?: (timer: SelfTimer) => void;
  liveTrack?: boolean;
  onLiveTrack?: () => void;
  onRetake?: () => void;
  cueOnly?: boolean;
  onCueOnly?: () => void;
  showNumbers?: boolean;
  showDegrees?: boolean;
  onToggleNumbers?: () => void;
  onToggleDegrees?: () => void;
  firstRail?: RailId | "auto";
  onFirstRail?: (rail: RailId | "auto") => void;
  guide?: ScanGuide | null;
}) {
  const [controlsOpen, setControlsOpen] = useState(false);
  if (holdingLive) {
    const choices: { id: SelfTimer; label: string }[] = [
      { id: "off", label: "Off" },
      { id: 3, label: "3" },
      { id: 5, label: "5" },
      { id: 10, label: "10" },
    ];
    return (
      <section className="panel cal" aria-label="Capture the table">
        <p className="step">Camera</p>
        <h2>Line up the table</h2>
        <p>Hold the phone steady and tap the shutter. Shot Line keeps the sharpest moment, then you can lower the phone and mark the shot.</p>
        <p className="section-label">Self-timer</p>
        <div className="choice-row" role="radiogroup" aria-label="Self-timer">
          {choices.map((choice) => (
            <button
              key={String(choice.id)}
              type="button"
              data-testid={`self-timer-${choice.id}`}
              aria-pressed={timer === choice.id}
              onClick={() => onTimer?.(choice.id)}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <button className="text-btn" type="button" data-testid="live-track" aria-pressed={liveTrack} onClick={onLiveTrack}>
          {liveTrack ? "Live track on (beta)" : "Live track (beta)"}
        </button>
      </section>
    );
  }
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
        {onRetake ? (
          <div className="mode with-retake">
            <RetakeButton onRetake={onRetake} />
          </div>
        ) : null}
        <div className="cal-actions">
          <button className="text-btn" type="button" onClick={onUndo} disabled={corners === 0}>
            Undo
          </button>
          <button className="text-btn" type="button" onClick={onResetCorners} disabled={corners === 0}>
            Start over
          </button>
          <button className="text-btn" type="button" data-testid="adjust-corners" onClick={onEditCorners}>
            Adjust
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
    <section className={`panel ${guide ? "guided" : ""} ${controlsOpen ? "open" : "compact"}`} aria-label="Shot">
      <div className="panel-fixed">
      {guide ? (
        <GuideBlock
          guide={guide}
          hasObject={hasObject}
          mode={mode}
          onMode={onMode}
          pockets={pockets}
          activePocketId={activePocketId}
          diagram={diagram}
          onPocket={onPocket}
          onAuto={onAuto}
          autoPocket={autoPocket}
          editingCorners={editingCorners}
          onEditCorners={onEditCorners}
          controlsOpen={controlsOpen}
          onToggleControls={() => setControlsOpen((open) => !open)}
        />
      ) : null}
      <div className={guide ? "legacy-controls" : undefined}>
      <button
        className="sheet-handle"
        type="button"
        aria-expanded={controlsOpen}
        data-testid="controls-toggle"
        onClick={() => setControlsOpen((open) => !open)}
      >
        {controlsOpen ? "Hide controls" : "Controls"}
      </button>
      <div className={`mode${onRetake ? " with-retake" : ""}`}>
        {onRetake ? <RetakeButton onRetake={onRetake} /> : null}
        <div className="mode-shots" role="radiogroup" aria-label="Straight shot, bank, or kick">
          <button type="button" aria-pressed={mode === "straight"} onClick={() => onMode("straight")}>
            Straight
          </button>
          <button type="button" data-testid="mode-bank" aria-pressed={mode === "bank"} onClick={() => onMode("bank")}>
            Bank
          </button>
          <button type="button" data-testid="mode-kick" aria-pressed={mode === "kick"} onClick={() => onMode("kick")}>
            Kick
          </button>
        </div>
      </div>
      <div className="steps" role="radiogroup" aria-label="What the next tap sets">
        {mode === "kick"
          ? (["start", "rail", "end"] as const).map((step) => (
              <button
                key={step}
                type="button"
                data-testid={`step-${step}`}
                aria-pressed={kickStep === step}
                onClick={() => onKickStep(step)}
              >
                {step === "start" ? "Start" : step === "rail" ? "Rail" : "End"}
              </button>
            ))
          : (cueOnly ? (["cue", "pocket"] as const) : (["cue", "object", "pocket"] as const)).map((step) => (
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
      {mode === "bank" || mode === "kick" ? (
        <RailStepper
          mode={mode}
          bank={bank}
          bankRails={bankRails}
          onBankRails={onBankRails}
          kickRails={kickRails}
          onKickRails={onKickRails}
        />
      ) : null}
      <div className="rail-picker tight compact-extra" data-testid="view-toggles">
        {mode !== "kick" ? (
          <button type="button" data-testid="cue-only" aria-pressed={cueOnly} onClick={onCueOnly}>
            Cue only
          </button>
        ) : null}
        <button type="button" data-testid="toggle-numbers" aria-pressed={showNumbers} onClick={onToggleNumbers}>
          Numbers
        </button>
        <button type="button" data-testid="toggle-degrees" aria-pressed={showDegrees} onClick={onToggleDegrees}>
          Degrees
        </button>
      </div>
      {mode === "kick" || mode === "bank" ? (
        <div className="rail-picker tight compact-extra" role="radiogroup" aria-label="First rail" data-testid="first-rail">
          {(["auto", "near", "far", "left", "right"] as const).map((id) => (
            <button key={id} type="button" aria-pressed={firstRail === id} onClick={() => onFirstRail?.(id)}>
              {id === "auto" ? "Auto" : id[0].toUpperCase() + id.slice(1)}
            </button>
          ))}
        </div>
      ) : null}
      <div className="panel-actions compact-extra">
        <button className="text-btn" type="button" data-testid="undo-balls" onClick={onUndoBalls}>Undo</button>
        <button className="text-btn" type="button" data-testid="reset-balls" onClick={onResetBalls}>Reset</button>
        <button className="text-btn" type="button" data-testid="find-balls" onClick={onDetect} disabled={detecting}>
          {detecting ? "Looking" : "Find balls"}
        </button>
        <button className="text-btn" type="button" data-testid="add-ball" aria-pressed={tool === "extra"} onClick={() => onTool("extra")}>
          Add ball
        </button>
        <button className="text-btn" type="button" data-testid="edit-corners" aria-pressed={editingCorners} onClick={onEditCorners}>
          {editingCorners ? "Done" : "Edit corners"}
        </button>
      </div>
      <PocketPicker
        pockets={pockets}
        activeId={activePocketId}
        diagram={diagram}
        onPick={onPocket}
        onAuto={onAuto}
        auto={autoPocket}
        autoLabel={mode === "kick" ? (kick && Number.isFinite(kick.missIn) ? "Clear end" : "End spot") : autoPocket ? "Auto pocket" : "Use auto"}
      />
      <AnglePin mode={mode} shot={shot} bank={bank} kick={kick} hasCue={hasCue} hasObject={hasObject} cueOnly={cueOnly} />
      {mode === "kick" ? (
        <div className="compact-extra">
        <KickPicker
          kickRails={kickRails}
          onKickRails={onKickRails}
          onSolve={onSolveKick}
          kickIndex={kickIndex}
          kickCount={kickCount}
          onNextKick={onNextKick}
          manual={kickManual}
          ignoreBalls={ignoreBalls}
          onIgnoreBalls={onIgnoreBalls}
        />
        </div>
      ) : null}
      </div>
      </div>
      <div className="panel-notes">
      <div className="readout" data-testid="shot-read">
        <div className="aim-wrap">
          {shot && (mode !== "bank" || bank?.cutDeg != null) ? <AimRing shot={shot} /> : <EmptyRing />}
          <p className="aim-caption">{mode === "bank" ? "Cue aim · at the ghost" : "Your view · aim at the ring"}</p>
        </div>
        <div>
          {mode === "kick" ? (
            <KickReadout kick={kick} kickIndex={kickIndex} kickCount={kickCount} manual={kickManual} />
          ) : mode === "bank" ? (
            <BankReadout
              bank={bank}
              hasObject={cueOnly ? hasCue : hasObject}
              hasCue={hasCue}
              cueOnly={cueOnly}
              shot={shot}
              autoPocket={autoPocket}
              onAuto={onAuto}
              bankIndex={bankIndex}
              bankCount={bankCount}
              onNextRail={onNextRail}
              empty={bankEmpty}
              showAllRails={showAllRails}
              onToggleAll={onToggleAll}
            />
          ) : shot && headline ? (
            <>
              <p className="pocket-name">
                {shot.pocket.name}
                {shot.enters && !shot.blocked && !shot.wrongSide ? (
                  <span className="auto-chip" data-testid="straight-rails">0 rails</span>
                ) : null}
                {autoPocket ? (
                  <span className="auto-chip">Auto</span>
                ) : (
                  <button className="text-btn" type="button" onClick={onAuto}>
                    Auto
                  </button>
                )}
              </p>
              {shot.cueOnly ? (
                <p className="frac">Cue ball to the pocket. No object ball.</p>
              ) : (
                <>
                  <p className="frac">{shot.wrongSide || shot.cutDeg > 80 ? "Move the cue ball behind the object ball." : headline.frac}</p>
                  {shot.shaftText ? (
                    <p className="frac" data-testid="shaft-tip">{shot.shaftText}</p>
                  ) : null}
                  {shot.shaftNote ? (
                    <p className="note" data-testid="shaft-note">{shot.shaftNote}</p>
                  ) : null}
                  <p className="diff" data-tone={tone}>
                    {difficultyLine(shot)}
                  </p>
                </>
              )}
            </>
          ) : (
            <>
              <p className="pocket-name">No shot yet</p>
              <p className="frac">{!hasCue ? "Tap the cue ball." : cueOnly ? "Tap a pocket." : "Tap the object ball."}</p>
            </>
          )}
        </div>
      </div>
      {mode === "bank" && bank ? (
        <div className="legend compact-extra">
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
        <div className="legend compact-extra">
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
      {(mode === "bank" && bank) || mode === "kick" ? (
        <div className="compact-extra">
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
            {correctionLabel}. Mirror line. Real distance and where it stops depend on speed, spin, and cloth.
          </p>
        </>
        </div>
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
        {canRecord ? (
          <button type="button" onClick={onRecord} aria-pressed={recording}>
            {recording ? `${recordSeconds}s` : "Rec"}
          </button>
        ) : null}
      </div>
      <p className="note">{detectNote}</p>
      </> : null}
      </div>
    </section>
  );
}

function AnglePin({
  mode,
  shot,
  bank,
  kick,
  hasCue,
  hasObject,
  cueOnly = false,
}: {
  mode: ShotMode;
  shot: ShotRead | null;
  bank: BankPath | null;
  kick: KickPath | null;
  hasCue: boolean;
  hasObject: boolean;
  cueOnly?: boolean;
}) {
  if (mode === "kick") {
    const n = kick?.rails;
    return (
      <p className="cut angle-pin">
        <span className="cut-num" data-testid="kick-rails-count">{n ?? "—"}</span>
        <span className="cut-rest">{n === 1 ? "rail" : "rails"}</span>
      </p>
    );
  }
  if (mode === "bank") {
    const rails = bank?.railCount;
    return (
      <p className="cut angle-pin">
        <span className="cut-num" data-testid="into-rail">{bank ? `${Math.round(bank.intoRailDeg)}°` : "—"}</span>
        <span className="cut-rest">{rails && rails > 1 ? `into rail · ${rails} rails` : "into the rail"}</span>
      </p>
    );
  }
  if (shot?.cueOnly) {
    return (
      <p className="cut angle-pin">
        <span className="cut-num" data-testid="cut-angle">Cue</span>
        <span className="cut-rest">to the pocket</span>
      </p>
    );
  }
  if (shot) {
    const headline = cutHeadline(shot);
    const hidden = shot.wrongSide || shot.cutDeg > 80;
    return (
      <p className="cut angle-pin">
        <span className="cut-num" data-testid="cut-angle">{hidden ? "—" : headline.deg}</span>
        <span className="cut-rest">{hidden ? "can't reach" : headline.rest}</span>
      </p>
    );
  }
  return (
    <p className="cut angle-pin">
      <span className="cut-num" data-testid="cut-angle">{!hasCue ? "Cue" : !hasObject ? "Ball" : "—"}</span>
      <span className="cut-rest">{!hasCue ? "tap the cue" : cueOnly ? "tap a pocket" : "tap the object"}</span>
    </p>
  );
}

function BankReadout({
  bank,
  hasObject,
  hasCue,
  cueOnly = false,
  shot,
  autoPocket,
  onAuto,
  bankIndex,
  bankCount,
  onNextRail,
  empty,
  showAllRails,
  onToggleAll,
}: {
  bank: BankPath | null;
  hasObject: boolean;
  hasCue: boolean;
  cueOnly?: boolean;
  shot: ShotRead | null;
  autoPocket: boolean;
  onAuto: () => void;
  bankIndex: number;
  bankCount: number;
  onNextRail: () => void;
  empty: string;
  showAllRails: boolean;
  onToggleAll: () => void;
}) {
  if (!bank) {
    return (
      <>
        <p className="pocket-name">Bank</p>
        <p className="frac bank-status" data-testid="bank-empty">
          {!hasObject ? (cueOnly ? "Tap the cue ball, then a pocket." : "Tap the object ball, then a pocket.") : empty}
        </p>
      </>
    );
  }
  const labels = bankLabels(bank);
  const cue =
    cueOnly
      ? "Cue ball only. It banks off the rail into the pocket."
      : bank.cutDeg == null || !shot
      ? hasCue
        ? "Cue ball can't aim this bank."
        : "Tap the cue ball for the ghost."
      : bank.wrongSide || bank.cutDeg > 85
        ? "Cue ball is on the wrong side for this rail."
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
        <button className="text-btn" type="button" data-testid="show-all-rails" aria-pressed={showAllRails} onClick={onToggleAll}>
          {showAllRails ? "Best rail" : "Show all rails"}
        </button>
      </p>
      <p className="bank-angles" data-testid="off-rail">
        {bank.railCount > 1
          ? `${bank.railCount} rails. ${bank.bounces.map((bounce) => `${bounce.railName} ${Math.round(bounce.intoDeg)}°`).join(" · ")}.`
          : `${labels.off}. Measured from the cushion. 90° is straight into the rail.`}
      </p>
      <p className="bank-status" data-testid="bank-status">
        {bank.railCount > 1
          ? bank.bounces
              .map((bounce) => `${bounce.index}. ${bounce.railName}. Into ${Math.round(bounce.intoDeg)}°, off ${Math.round(bounce.offDeg)}°.`)
              .join(" ")
          : `${bank.railName}. ${bank.aimLabel}. ${bank.warning ? `${bank.warning}.` : ""} ${labels.diamonds}.`}
      </p>
      {bank.aimNote ? (
        <p className="bank-status" data-testid="immonen-note">{bank.aimNote}</p>
      ) : null}
      {bank.shallow ? (
        <p className="bank-status" data-testid="shallow-note">
          Shallow bank: rail contact {bank.diamondsFromPocket.toFixed(1)} diamonds from the pocket.
        </p>
      ) : null}
      <p className="frac">{cue}</p>
    </>
  );
}

function railWord(count: number): string {
  return count === 1 ? "rail" : "rails";
}

function kickCountOf(rails: KickRails): number {
  if (rails === "any") return 1;
  if (rails === "7+") return 7;
  return rails;
}

function RailStepper({
  mode,
  bank,
  bankRails,
  onBankRails,
  kickRails,
  onKickRails,
}: {
  mode: ShotMode;
  bank: BankPath | null;
  bankRails: BankRails;
  onBankRails?: (rails: BankRails) => void;
  kickRails: KickRails;
  onKickRails: (rails: KickRails) => void;
}) {
  const shown = mode === "kick" ? kickCountOf(kickRails) : bankRails === "min" ? (bank?.railCount ?? 1) : bankRails;
  const label = mode === "kick"
    ? `${shown} ${railWord(shown)}`
    : bankRails === "min"
      ? `Min · ${shown} ${railWord(shown)}`
      : `${shown} ${railWord(shown)}`;
  function removeRail() {
    if (mode === "kick") {
      onKickRails(Math.max(1, kickCountOf(kickRails) - 1) as KickRails);
      return;
    }
    if (!onBankRails || bankRails === "min") return;
    if (bankRails <= 2) onBankRails("min");
    else onBankRails((bankRails - 1) as BankRails);
  }
  function addRail() {
    if (mode === "kick") {
      const next = Math.min(10, kickCountOf(kickRails) + 1);
      onKickRails(next >= 7 ? "7+" : (next as KickRails));
      return;
    }
    if (!onBankRails) return;
    const base = bankRails === "min" ? (bank?.railCount ?? 1) : bankRails;
    onBankRails(Math.min(3, base + 1) as BankRails);
  }
  return (
    <div className="rail-stepper" role="group" aria-label={mode === "kick" ? "Kick rails" : "Bank rails"} data-testid={mode === "kick" ? "kick-rail-stepper" : "bank-rails"}>
      <button type="button" data-testid={mode === "kick" ? "kick-rails-minus" : "bank-rails-minus"} aria-label="Remove a rail" onClick={removeRail}>
        −
      </button>
      {mode === "bank" ? (
        <button type="button" data-testid="bank-rails-min" aria-pressed={bankRails === "min"} onClick={() => onBankRails?.("min")}>
          Min
        </button>
      ) : (
        <button type="button" data-testid="kick-rails-min" aria-pressed={kickRails === 1} onClick={() => onKickRails(1)}>
          Min
        </button>
      )}
      <span className="rail-count" data-testid={mode === "kick" ? "kick-rails-label" : "bank-rails-label"}>{label}</span>
      <button type="button" data-testid={mode === "kick" ? "kick-rails-plus" : "bank-rails-plus"} aria-label="Add a rail" onClick={addRail}>
        +
      </button>
    </div>
  );
}

const KICK_CHOICES: { id: KickRails; label: string }[] = [
  { id: "any", label: "Any" },
  { id: 1, label: "1" },
  { id: 2, label: "2" },
  { id: 3, label: "3" },
  { id: 4, label: "4" },
  { id: 5, label: "5" },
  { id: 6, label: "6" },
  { id: "7+", label: "7+" },
];

function KickPicker({
  kickRails,
  onKickRails,
  onSolve,
  kickIndex,
  kickCount,
  onNextKick,
  manual,
  ignoreBalls,
  onIgnoreBalls,
}: {
  kickRails: KickRails;
  onKickRails: (rails: KickRails) => void;
  onSolve: () => void;
  kickIndex: number;
  kickCount: number;
  onNextKick: () => void;
  manual: boolean;
  ignoreBalls: boolean;
  onIgnoreBalls: () => void;
}) {
  return (
    <div className="rail-picker" role="radiogroup" aria-label="How many rails">
      {KICK_CHOICES.map((choice) => (
        <button
          key={String(choice.id)}
          type="button"
          data-testid={`kick-rails-${choice.id}`}
          aria-pressed={kickRails === choice.id}
          onClick={() => onKickRails(choice.id)}
        >
          {choice.label}
        </button>
      ))}
      <button className="text-btn" type="button" data-testid="kick-solve" onClick={onSolve}>
        Solve
      </button>
      {!manual && kickCount > 1 ? (
        <button className="text-btn" type="button" data-testid="kick-next" onClick={onNextKick}>
          {kickIndex}/{kickCount}
        </button>
      ) : null}
      <button className="text-btn" type="button" data-testid="ignore-balls" aria-pressed={ignoreBalls} onClick={onIgnoreBalls}>
        {ignoreBalls ? "Ignoring" : "Balls"}
      </button>
    </div>
  );
}

function KickReadout({
  kick,
  kickIndex,
  kickCount,
  manual,
}: {
  kick: KickPath | null;
  kickIndex: number;
  kickCount: number;
  manual: boolean;
}) {
  const miss = kick && Number.isFinite(kick.missIn) ? kick.missIn : null;
  const close = miss != null && miss < 0.6;
  return (
    <>
      {!kick ? (
        <p className="frac bank-status" data-testid="kick-read">
          Tap a starting ball, a spot on the first rail, and where that ball should end. A pocket on the map sets the end.
        </p>
      ) : (
        <>
          <p className="bank-status" data-testid="kick-read">
            {manual ? "Hand aim. " : `Solution ${kickIndex} of ${Math.max(kickCount, 1)}. `}
            {kick.rails === 0
              ? "The line reaches the end spot before a rail."
              : `${kick.rails} rail${kick.rails === 1 ? "" : "s"}. `}
            {miss == null
              ? "Tap an end spot."
              : close
                ? "The line runs through the end spot."
                : `Passes ${miss.toFixed(1)} in from the end spot.`}
          </p>
          {kick.sid ? (
            <p className="bank-status" data-testid="sid-read">{kick.sid}</p>
          ) : null}
          {kick.hits.map((hit) => (
            <p className="kick-line" key={`${hit.index}-${hit.rail}`} data-testid={`kick-hit-${hit.index}`}>
              {hit.index}. {hit.railName}. Into {Math.round(hit.intoDeg)}°, off {Math.round(hit.offDeg)}°. {hit.diamondText}.
            </p>
          ))}
          {kick.marks.map((mark, index) => (
            <p className="kick-line" key={`mark-${index}`}>
              {mark.kind === "pocket" ? `Drops in the ${mark.name}` : "Hits a ball"} before the end spot.
            </p>
          ))}
        </>
      )}
    </>
  );
}

function GuideBlock({
  guide,
  hasObject,
  mode,
  onMode,
  pockets,
  activePocketId,
  diagram,
  onPocket,
  onAuto,
  autoPocket,
  editingCorners,
  onEditCorners,
  controlsOpen,
  onToggleControls,
}: {
  guide: ScanGuide;
  hasObject: boolean;
  mode: ShotMode;
  onMode: (mode: ShotMode) => void;
  pockets: Pocket[];
  activePocketId: string | null;
  diagram: { quad: Vec2[]; dots: MapDot[]; aspect: number } | null;
  onPocket: (id: string) => void;
  onAuto: () => void;
  autoPocket: boolean;
  editingCorners: boolean;
  onEditCorners: () => void;
  controlsOpen: boolean;
  onToggleControls: () => void;
}) {
  const railLabel = guide.rails === 1 ? "1 rail" : `${guide.rails} rails`;
  return (
    <div className="guide" data-testid="scan-guide">
      <p className="guide-step">Step 1 · Pick a ball</p>
      <div className="ball-scroller" data-testid="ball-list" role="listbox" aria-label="Balls on the table">
        {guide.catalog.objects.length === 0 ? (
          <p className="guide-empty">{guide.scanning ? "Scanning the cloth…" : "No object balls yet. Tap + Add, then the photo."}</p>
        ) : (
          guide.catalog.objects.map((ball) => (
            <button
              key={ball.id}
              type="button"
              role="option"
              className="ball-chip"
              data-testid={`ball-${ball.number}`}
              data-ball-name={ball.name}
              data-ball-pattern={ball.pattern}
              aria-pressed={guide.selectedId === ball.id}
              aria-label={ball.label}
              onClick={() => guide.onPickBall(ball.id)}
            >
              <span
                className={`ball-thumb${ball.pattern === "stripe" ? " stripe" : ""}`}
                style={{ backgroundColor: ball.swatch, backgroundImage: `url("${ball.thumb}")` }}
              />
              <span className="ball-chip-name">{ball.label}</span>
            </button>
          ))
        )}
      </div>
      <div className="guide-actions">
        <button type="button" data-testid="guide-cue" aria-pressed={guide.cueArmed} onClick={guide.onCue}>
          Cue
        </button>
        <button type="button" data-testid="guide-add" onClick={guide.onAdd}>
          + Add
        </button>
        <button type="button" data-testid="guide-rescan" onClick={guide.onRescan} disabled={guide.scanning}>
          {guide.scanning ? "Looking" : "Rescan"}
        </button>
        <button type="button" data-testid="guide-frame" aria-pressed={editingCorners} onClick={onEditCorners}>
          {editingCorners ? "Done" : "Frame"}
        </button>
      </div>
      {hasObject ? (
        <div className="guide-step-two" data-testid="shot-step">
          <p className="guide-step">Step 2 · Pocket, shot, rails</p>
          <PocketPicker
            pockets={pockets}
            activeId={activePocketId}
            diagram={diagram}
            onPick={onPocket}
            onAuto={onAuto}
            auto={autoPocket}
            autoLabel="Auto"
          />
          <div className="mode-shots guide-modes" role="radiogroup" aria-label="Straight shot, bank, or kick">
            <button type="button" data-testid="mode-straight" aria-pressed={mode === "straight"} onClick={() => onMode("straight")}>
              Straight
            </button>
            <button type="button" data-testid="mode-bank" aria-pressed={mode === "bank"} onClick={() => onMode("bank")}>
              Bank
            </button>
            <button type="button" data-testid="mode-kick" aria-pressed={mode === "kick"} onClick={() => onMode("kick")}>
              Kick
            </button>
          </div>
          <div className="rail-step" data-testid="rail-stepper" role="group" aria-label="How many rails">
            <button type="button" data-testid="rails-down" aria-label="Fewer rails" onClick={() => guide.onRails("down")}>
              −
            </button>
            <button type="button" data-testid="rails-min" aria-pressed={guide.rails === guide.minRails} onClick={() => guide.onRails("min")}>
              Min
            </button>
            <span className="rail-count" data-testid="rails-count">{railLabel}</span>
            <button type="button" data-testid="rails-up" aria-label="More rails" onClick={() => guide.onRails("up")}>
              +
            </button>
          </div>
        </div>
      ) : null}
      <button className="sheet-handle" type="button" aria-expanded={controlsOpen} data-testid="controls-toggle" onClick={onToggleControls}>
        {controlsOpen ? "Hide details" : "More"}
      </button>
    </div>
  );
}

const FALLBACK_DOT: Record<string, { x: number; y: number }> = {
  "near-left": { x: 0.14, y: 0.86 },
  "near-right": { x: 0.86, y: 0.86 },
  "far-left": { x: 0.14, y: 0.14 },
  "far-right": { x: 0.86, y: 0.14 },
  "left-side": { x: 0.14, y: 0.5 },
  "right-side": { x: 0.86, y: 0.5 },
  "near-side": { x: 0.5, y: 0.86 },
  "far-side": { x: 0.5, y: 0.14 },
};

function PocketPicker({
  pockets,
  activeId,
  diagram,
  onPick,
  onAuto,
  auto,
  autoLabel,
}: {
  pockets: Pocket[];
  activeId: string | null;
  diagram: { quad: Vec2[]; dots: MapDot[]; aspect: number } | null;
  onPick: (id: string) => void;
  onAuto: () => void;
  auto: boolean;
  autoLabel: string;
}) {
  const dots: MapDot[] = diagram?.dots.length
    ? diagram.dots
    : pockets.map((pocket) => ({
        id: pocket.id,
        name: pocket.name,
        ...(FALLBACK_DOT[pocket.id] ?? { x: 0.5, y: 0.5 }),
      }));
  const aspect = diagram?.aspect ?? (pockets.some((pocket) => pocket.id === "near-side") ? 1.7 : 0.84);
  const height = 92;
  const width = Math.max(78, Math.min(168, Math.round(height * aspect)));
  return (
    <div className="pocket-picker" data-testid="pocket-picker">
      <div className="mini-table" style={{ width, height }} role="group" aria-label="Pockets">
        {diagram ? (
          <svg className="mini-quad" viewBox="0 0 100 100" aria-hidden="true">
            <polygon
              points={diagram.quad.map((point) => `${point.x * 100},${point.y * 100}`).join(" ")}
              fill="#0e6a4c"
              stroke="rgba(244,239,228,0.75)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
        {dots.map((dot) => (
          <button
            key={dot.id}
            type="button"
            className="pocket-dot"
            style={{ left: `${dot.x * 100}%`, top: `${dot.y * 100}%` }}
            data-testid={`pocket-${dot.id}`}
            aria-pressed={activeId === dot.id}
            aria-label={dot.name}
            onClick={() => onPick(dot.id)}
          />
        ))}
      </div>
      <button className="text-btn" type="button" aria-pressed={auto} onClick={onAuto}>
        {autoLabel}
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
