import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { openRearCamera } from "./camera.ts";
import {
  INITIAL_CAPTURE,
  clearCapture,
  freezeCue,
  readSelfTimer,
  reduceCapture,
  saveCapture,
  saveCaptureMarks,
  takePendingMarks,
  writeSelfTimer,
  type CaptureState,
  type SavedMarks,
  type SelfTimer,
} from "./capture.ts";
import { drawLoupe, drawOverlay } from "./draw.ts";
import { bankShotRead, banksForTarget, describeReject, evaluateRail, RAIL_NAME, type BankPath, type BankRails, type RailId } from "./engine/bank.ts";
import { kickFromContact, kickRailLimit, nearestRail, pocketEndPoint, solveKick, type KickPath, type KickRails } from "./engine/kick.ts";
import { pocketMap } from "./engine/map.ts";
import { chooseFrame, deltaOf, sharpnessOf, type ScoredFrame } from "./engine/frames.ts";
import {
  addObjectBall,
  assignCue,
  kickAimPoint,
  minimumBankRails,
  minimumKickRails,
  pickObject,
  scanClothBalls,
  stepRails,
  type BallCatalog,
} from "./engine/catalog.ts";
import { sampleAppearance, type Raster } from "./engine/detect.ts";
import { cutHeadline, outcomeCopy } from "./engine/format.ts";
import { applyH, calibrationHomography, isConvexQuad, type Mat3 } from "./engine/homography.ts";
import { projectedBallRadius } from "./engine/rings.ts";
import { nonClothCentroid, snapTablePoint } from "./engine/snap.ts";
import { tableInches, tableQuadIssue } from "./engine/orient.ts";
import { decodeShotState } from "shot-engine";
import { chooseCuePocket, choosePocket, solveCueToPocket, solveShot, type ShotRead, type Speed, type Spin } from "./engine/shot.ts";
import {
  BALL_RADIUS_IN,
  TABLE_SPECS,
  buildPockets,
  clampToTable,
  viewSize,
  type Filming,
  type PocketFit,
  type TableSizeId,
} from "./engine/table.ts";
import { stepAfterPlace, tapTarget } from "./selection.ts";
import { detectClothQuad, followTable, lockTable, type TrackLock } from "./engine/track.ts";
import { dist, type Vec2 } from "./engine/vec.ts";
import { IconBack, IconSave, IconSliders } from "./icons.tsx";
import { Panel, type KickStep, type ShotMode, type Tool } from "./Panel.tsx";
import type { RailAction } from "./engine/catalog.ts";

export type Source =
  | { kind: "camera"; stream: MediaStream }
  | { kind: "image"; url: string }
  | { kind: "sample" }
  | { kind: "kept"; url: string };

type SampleFile = {
  image: string;
  tableSize: TableSizeId;
  filming: Filming;
  pocketFit: PocketFit;
  corners: [number, number][];
  cue: [number, number];
  object: [number, number];
  extras: [number, number][];
};

type BallDrag = { kind: "cue" } | { kind: "object" } | { kind: "extra"; index: number };
type Drag =
  | BallDrag
  | { kind: "corner"; index: number }
  | { kind: "kick-start"; ball: BallDrag | null }
  | { kind: "kick-end" }
  | { kind: "kick-rail" };
type PointerDrag = { id: number; x: number; y: number; moved: boolean; drag: Drag | null; grab: Drag | null };

const POCKET_FITS: PocketFit[] = ["tight", "standard", "easy"];
const RECORD_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

export function Session({
  source,
  initialSize,
  onBack,
  onRetake,
}: {
  source: Source;
  initialSize: TableSizeId;
  onBack: () => void;
  onRetake?: () => void;
}) {
  const [tableSize, setTableSize] = useState<TableSizeId>(initialSize);
  const [filming, setFilming] = useState<Filming | "auto">("auto");
  const [pocketFit, setPocketFit] = useState<PocketFit>("standard");
  const [corners, setCorners] = useState<Vec2[]>([]);
  const [cue, setCue] = useState<Vec2 | null>(null);
  const [objectBall, setObjectBall] = useState<Vec2 | null>(null);
  const [extras, setExtras] = useState<Vec2[]>([]);
  const [catalog, setCatalog] = useState<BallCatalog | null>(null);
  const [selectedBallId, setSelectedBallId] = useState<string | null>(null);
  const [railCount, setRailCount] = useState(0);
  const [cueArmed, setCueArmed] = useState(false);
  const [pocketId, setPocketId] = useState<string | "auto">("auto");
  const [mode, setMode] = useState<ShotMode>("straight");
  const [railId, setRailId] = useState<RailId | "auto">("auto");
  const [kickFirst, setKickFirst] = useState<RailId | "auto">("auto");
  const [cueOnly, setCueOnly] = useState(false);
  const [showNumbers, setShowNumbers] = useState(() => readFlag("shotline-numbers", true));
  const [showDegrees, setShowDegrees] = useState(() => readFlag("shotline-degrees", true));
  const [showAllRails, setShowAllRails] = useState(false);
  const [kickStart, setKickStart] = useState<Vec2 | null>(null);
  const [kickEnd, setKickEnd] = useState<Vec2 | null>(null);
  const [kickPocketId, setKickPocketId] = useState<string | null>(null);
  const [kickContact, setKickContact] = useState<{ rail: RailId; along: number } | null>(null);
  const [kickManual, setKickManual] = useState(false);
  const [kickRails, setKickRails] = useState<KickRails>(1);
  const [bankRails, setBankRails] = useState<BankRails>("min");
  const [kickIndex, setKickIndex] = useState(0);
  const [ignoreBalls, setIgnoreBalls] = useState(false);
  const [kickStep, setKickStep] = useState<KickStep>("start");
  const [correction, setCorrection] = useState(0);
  const [speed, setSpeed] = useState<Speed>("medium");
  const [spin, setSpin] = useState<Spin>({ x: 0, y: 0 });
  const [throwOn, setThrowOn] = useState(false);
  const [tool, setTool] = useState<Tool>("cue");
  const [stepLocked, setStepLocked] = useState(false);
  const [capture, setCapture] = useState<CaptureState>(() => ({
    ...INITIAL_CAPTURE,
    phase: source.kind === "kept" ? "still" : "live",
    timer: readSelfTimer(),
  }));
  const [liveTrack, setLiveTrack] = useState(false);
  const [trackLost, setTrackLost] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [detectNote, setDetectNote] = useState("");
  const [detecting, setDetecting] = useState(false);
  const autoScan = useRef(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [stageOnly, setStageOnly] = useState(() => new URLSearchParams(window.location.search).get("full") === "1");
  const [recordSeconds, setRecordSeconds] = useState(0);
  const canRecord =
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype &&
    RECORD_TYPES.some((type) => MediaRecorder.isTypeSupported(type));
  const [editCorners, setEditCorners] = useState(false);
  const [loupe, setLoupe] = useState<Vec2 | null>(null);
  const [cornerNote, setCornerNote] = useState("");
  const longTimerRef = useRef(0);
  const quadIssue = corners.length === 4 ? tableQuadIssue(corners) : "";
  const calError = cornerNote || quadIssue;

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const snapRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(source.kind === "camera" ? source.stream : null);
  const frozenRef = useRef(source.kind === "kept");
  const captureRef = useRef(capture);
  captureRef.current = capture;
  const liveTrackRef = useRef(liveTrack);
  liveTrackRef.current = liveTrack;
  const lostRef = useRef(false);
  const countTimer = useRef(0);
  const modelRef = useRef<TrackLock | null>(null);
  const bufferRef = useRef<ScoredFrame<HTMLCanvasElement>[]>([]);
  const gridRef = useRef<Float32Array | null>(null);
  const sampleAt = useRef(0);
  const trackAt = useRef(0);
  const cornerPush = useRef(0);
  const tableSizeRef = useRef(tableSize);
  tableSizeRef.current = tableSize;
  const filmingRef = useRef(filming);
  filmingRef.current = filming;
  const pocketFitRef = useRef(pocketFit);
  pocketFitRef.current = pocketFit;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const pocketIdRef = useRef(pocketId);
  pocketIdRef.current = pocketId;
  const railIdRef = useRef(railId);
  railIdRef.current = railId;
  const kickFirstRef = useRef(kickFirst);
  kickFirstRef.current = kickFirst;
  const cueOnlyRef = useRef(cueOnly);
  cueOnlyRef.current = cueOnly;
  const objectRef = useRef(objectBall);
  objectRef.current = objectBall;
  const extrasRef = useRef(extras);
  extrasRef.current = extras;
  const detectedRef = useRef<Vec2[]>([]);
  const obstacleScan = useRef(false);
  const pointerRef = useRef<PointerDrag | null>(null);
  const recordRef = useRef<{ rec: MediaRecorder; chunks: Blob[]; timer: number } | null>(null);
  const paintRef = useRef<() => void>(() => {});
  const sizeRef = useRef({ cssW: 0, cssH: 0, dpr: 1 });
  const frameRef = useRef({
    rect: { x: 0, y: 0, w: 0, h: 0 },
    srcW: 0,
    srcH: 0,
    toImage: null as Mat3 | null,
    toTable: null as Mat3 | null,
    xIn: 50,
    yIn: 100,
  });
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const pinchRef = useRef<{ pointers: Map<number, Vec2>; dist: number; zoom: number; pan: Vec2; mid: Vec2 } | null>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const lockedRef = useRef(stepLocked);
  lockedRef.current = stepLocked;
  const cueRef = useRef(cue);
  cueRef.current = cue;
  const historyRef = useRef<{
    cue: Vec2 | null;
    object: Vec2 | null;
    extras: Vec2[];
    pocketId: string | "auto";
    tool: Tool;
    locked: boolean;
    kickStart: Vec2 | null;
    kickEnd: Vec2 | null;
    kickContact: { rail: RailId; along: number } | null;
    kickManual: boolean;
    kickPocketId: string | null;
    kickStep: KickStep;
  }[]>([]);
  const cornersRef = useRef(corners);
  cornersRef.current = corners;

  const view = corners.length === 4 && isConvexQuad(corners, 80) && filming === "auto"
    ? tableInches(tableSize, corners)
    : viewSize(tableSize, filming === "auto" ? "end" : filming);
  const pockets = useMemo(
    () => buildPockets(view.xIn, view.yIn, pocketFit),
    [view.xIn, view.yIn, pocketFit],
  );
  const mapping = useMemo(() => {
    if (corners.length !== 4 || !isConvexQuad(corners, 80)) return null;
    try {
      return calibrationHomography(corners, view.xIn, view.yIn);
    } catch {
      return null;
    }
  }, [corners, view.xIn, view.yIn]);
  const calibrated = mapping !== null && quadIssue === "";

  const straightShot = useMemo<ShotRead | null>(() => {
    if (!cue || !calibrated) return null;
    if (cueOnly) {
      const shared = { cue, extras, xIn: view.xIn, yIn: view.yIn, pockets, speed, spin };
      if (pocketId === "auto") return chooseCuePocket(shared);
      const pocket = pockets.find((item) => item.id === pocketId) ?? pockets[0];
      return solveCueToPocket({ ...shared, pocket });
    }
    if (!objectBall) return null;
    const shared = {
      cue,
      object: objectBall,
      extras,
      xIn: view.xIn,
      yIn: view.yIn,
      pockets,
      speed,
      spin,
      throwOn,
    };
    if (pocketId === "auto") return choosePocket(shared);
    const pocket = pockets.find((item) => item.id === pocketId) ?? pockets[0];
    return solveShot({ ...shared, pocket });
  }, [cue, cueOnly, objectBall, extras, view.xIn, view.yIn, pockets, speed, spin, throwOn, pocketId, calibrated]);

  const bankOptions = useMemo<BankPath[]>(() => {
    const traveler = cueOnly ? cue : objectBall;
    if (mode !== "bank" || !traveler || !calibrated) return [];
    const pocket = pocketId === "auto" ? "auto" : (pockets.find((item) => item.id === pocketId) ?? pockets[0]);
    return banksForTarget({
      object: traveler,
      cue: cueOnly ? null : cue,
      extras,
      pocket,
      pockets,
      xIn: view.xIn,
      yIn: view.yIn,
      correctionDeg: correction,
      speed,
      spin,
      rails: bankRails,
    });
  }, [mode, cueOnly, objectBall, cue, extras, pocketId, pockets, view.xIn, view.yIn, correction, speed, spin, calibrated, bankRails]);
  const bank =
    railId === "auto"
      ? (bankOptions[0] ?? null)
      : (bankOptions.find((path) => path.rail === railId) ?? bankOptions[0] ?? null);
  const shot = mode === "bank" ? (bank ? bankShotRead(bank) : null) : mode === "kick" ? null : straightShot;
  const diagram = useMemo(() => {
    if (!mapping) return null;
    return pocketMap(
      corners,
      pockets.map((pocket) => ({
        id: pocket.id,
        name: pocket.name,
        at: applyH(mapping.toImage, pocket.aim),
      })),
    );
  }, [mapping, corners, pockets]);
  const kickBalls = useMemo(() => {
    const balls = [cue, objectBall, ...extras].filter((ball): ball is Vec2 => ball != null);
    if (!kickStart) return balls;
    return balls.filter((ball) => dist(ball, kickStart) > BALL_RADIUS_IN * 1.6);
  }, [cue, objectBall, extras, kickStart]);
  const kickTable = useMemo(() => {
    if (!kickStart || !calibrated) return null;
    return {
      start: kickStart,
      end: kickEnd,
      xIn: view.xIn,
      yIn: view.yIn,
      pockets,
      balls: kickBalls,
      ignoreBalls,
      correctionDeg: correction,
      firstRail: kickFirst,
    };
  }, [kickStart, kickEnd, calibrated, view.xIn, view.yIn, pockets, kickBalls, ignoreBalls, correction, kickFirst]);
  const guidedKickRails: KickRails =
    catalog && selectedBallId && mode === "kick"
      ? (Math.max(1, Math.min(10, railCount || 1)) as KickRails)
      : kickRails;
  const kickSolutions = useMemo<KickPath[]>(() => {
    if (mode !== "kick" || !kickTable || !kickTable.end || kickManual) return [];
    return solveKick(kickTable, guidedKickRails);
  }, [mode, kickTable, kickManual, guidedKickRails]);
  const kickPath = useMemo<KickPath | null>(() => {
    if (mode !== "kick" || !kickTable) return null;
    if (kickManual && kickContact) return kickFromContact(kickTable, kickContact.rail, kickContact.along, kickRailLimit(guidedKickRails));
    if (!kickSolutions.length) return null;
    return kickSolutions[Math.min(kickIndex, kickSolutions.length - 1)] ?? null;
  }, [mode, kickTable, kickManual, kickContact, kickSolutions, kickIndex, guidedKickRails]);
  useEffect(() => {
    const zoom = Number(new URLSearchParams(window.location.search).get("zoom"));
    if (!(zoom > 1) || !bank || !mapping) return;
    let tries = 0;
    let timer = 0;
    const aim = () => {
      const imageEl = imageRef.current;
      const { cssW, cssH } = sizeRef.current;
      tries += 1;
      if (!imageEl?.naturalWidth || cssW < 20 || cssH < 20) {
        if (tries < 40) timer = window.setTimeout(aim, 50);
        return;
      }
      const cushion = bank.bounces[0]?.cushionContact ?? bank.contact;
      const image = applyH(mapping.toImage, cushion);
      if (!Number.isFinite(image.x)) return;
      const srcW = imageEl.naturalWidth;
      const srcH = imageEl.naturalHeight;
      const base = fitContain(srcW, srcH, cssW, cssH);
      const z = Math.max(1, Math.min(4, zoom));
      zoomRef.current = z;
      panRef.current = {
        x: base.w * z * (0.5 - image.x / srcW),
        y: base.h * z * (0.42 - image.y / srcH),
      };
    };
    aim();
    return () => window.clearTimeout(timer);
  }, [bank, mapping, stageOnly, mediaReady]);

  const bankEmpty = useMemo(() => {
    const traveler = cueOnly ? cue : objectBall;
    if (!traveler) return cueOnly ? "Tap the cue ball, then a pocket." : "Tap the object ball, then a pocket.";
    const pocket = pocketId === "auto" ? null : pockets.find((item) => item.id === pocketId) ?? null;
    if (railId !== "auto" && !bankOptions.some((path) => path.rail === railId)) {
      return `No bank off the ${RAIL_NAME[railId].toLowerCase()} from here.`;
    }
    if (!pocket) return cueOnly
      ? "No bank from the cue ball. Pick a pocket on the map."
      : "No bank from this ball. Pick a pocket on the map, or move the cue ball behind the object.";
    const reasons = (["near", "right", "far", "left"] as const).map((rail) => {
      const hit = evaluateRail(
        {
          object: traveler,
          cue: cueOnly ? null : cue,
          extras,
          pocket,
          pockets,
          xIn: view.xIn,
          yIn: view.yIn,
          correctionDeg: correction,
          speed,
          spin,
        },
        rail,
      );
      if (hit.ok) return null;
      return `${RAIL_NAME[rail]}: ${describeReject(hit.reason)}.`;
    });
    return `No bank into the ${pocket.name}. ${reasons.filter(Boolean).join(" ")}`;
  }, [cueOnly, objectBall, cue, pocketId, railId, bankOptions, pockets, extras, view.xIn, view.yIn, correction, speed, spin]);

  const guidePocket = useMemo(() => {
    if (pocketId !== "auto") return pockets.find((item) => item.id === pocketId) ?? pockets[0];
    return bankOptions[0]?.pocket ?? straightShot?.pocket ?? pockets[0];
  }, [pocketId, pockets, bankOptions, straightShot]);
  const guidedMin = useMemo(() => {
    if (!objectBall || !guidePocket || !calibrated) return mode === "straight" ? 0 : 1;
    const table = { cue, object: objectBall, extras, pocket: guidePocket, pockets, xIn: view.xIn, yIn: view.yIn };
    if (mode === "bank") return minimumBankRails(table);
    if (mode === "kick") return minimumKickRails(table);
    return 0;
  }, [objectBall, guidePocket, calibrated, mode, cue, extras, pockets, view.xIn, view.yIn]);
  const railSyncKey = `${mode}|${selectedBallId ?? ""}|${pocketId}|${guidedMin}|${guidePocket?.id ?? ""}`;
  useEffect(() => {
    if (!catalog || !selectedBallId || !objectBall) return;
    setRailCount(guidedMin);
    if (mode === "bank") setBankRails("min");
    if (mode !== "kick" || !cue || !guidePocket) return;
    setKickStart(cue);
    setKickEnd(kickAimPoint(objectBall, guidePocket, view.xIn, view.yIn));
    setKickPocketId(guidePocket.id);
    setKickManual(false);
    setKickIndex(0);
  }, [railSyncKey]);

  frameRef.current.toImage = mapping?.toImage ?? null;
  frameRef.current.toTable = mapping?.toTable ?? null;
  frameRef.current.xIn = view.xIn;
  frameRef.current.yIn = view.yIn;

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const observer = new ResizeObserver(() => {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.max(2, Math.round(rect.width * dpr));
      canvas.height = Math.max(2, Math.round(rect.height * dpr));
      sizeRef.current = { cssW: rect.width, cssH: rect.height, dpr };
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (source.kind !== "camera") return;
    const video = document.createElement("video");
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    video.srcObject = streamRef.current;
    videoRef.current = video;
    const ready = () => setMediaReady(true);
    video.addEventListener("loadeddata", ready);
    video.play().catch(() => setLoadError("The camera didn't start. Try a photo instead."));
    return () => {
      video.removeEventListener("loadeddata", ready);
      video.pause();
      video.srcObject = null;
      videoRef.current = null;
    };
  }, [source]);

  useEffect(() => {
    if (source.kind === "camera") return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      imageRef.current = image;
      setMediaReady(true);
      if (source.kind === "image") {
        const found = cornersFromImage(image);
        if (found) {
          setCorners(found);
          setCornerNote("");
          setTool("object");
          setEditCorners(false);
        } else {
          setCorners([]);
          setCornerNote("Couldn't read the pockets. Tap the four corners.");
        }
      }
    };
    image.onerror = () => setLoadError("That picture couldn't be opened.");
    if (source.kind === "sample") {
      const params = new URLSearchParams(window.location.search);
      const cloth = params.get("cloth");
      const samplePath = cloth === "blue" ? "fixtures/blue-bar.json" : "sample/table.json";
      fetch(`${import.meta.env.BASE_URL}${samplePath}`)
        .then((response) => {
          if (!response.ok) throw new Error("missing sample");
          return response.json() as Promise<SampleFile>;
        })
        .then((data) => {
          if (cancelled) return;
          setTableSize(data.tableSize);
          setFilming(data.filming);
          setPocketFit(data.pocketFit);
          setCorners(data.corners.map(([x, y]) => ({ x, y })));
          setCue({ x: data.cue[0], y: data.cue[1] });
          setObjectBall({ x: data.object[0], y: data.object[1] });
          setExtras(data.extras.map(([x, y]) => ({ x, y })));
          setPocketId("auto");
          setRailId("auto");
          setTool("pocket");
          setStepLocked(false);
          const params = new URLSearchParams(window.location.search);
          const layout = params.get("layout");
          const shared = decodeShotState(params.get("s") ?? "");
          const pair = (key: string): Vec2 | null => {
            const raw = params.get(key);
            if (!raw) return null;
            const [x, y] = raw.split(",").map(Number);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            return { x, y };
          };
          if (shared) {
            const size: TableSizeId = shared.table === "7ft" ? "7" : shared.table === "8ft" ? "8" : "9";
            setTableSize(size);
            const spec = TABLE_SPECS[size];
            const toView = (p: { x: number; y: number }) => clampToTable({ x: p.y, y: p.x }, spec.widthIn, spec.lengthIn);
            setCue(toView(shared.cue));
            const balls = shared.balls.map(toView);
            setObjectBall(balls[0] ?? null);
            setExtras(balls.slice(1));
            setSpin({ x: 0, y: Math.max(-1, Math.min(1, shared.spin)) });
            setSpeed(speedFromInches(shared.speed));
            const pocketIds = ["near-left", "far-left", "near-right", "far-right", "left-side", "right-side"];
            if (shared.pocket != null && pocketIds[shared.pocket]) setPocketId(pocketIds[shared.pocket]);
            setMode("straight");
            setTool("pocket");
            setStepLocked(true);
          } else if (layout === "bank-corner") {
            setMode("bank");
            setCue({ x: 8, y: 28 });
            setObjectBall({ x: 12, y: 18 });
            setExtras([]);
            setPocketId("far-left");
            setRailId("auto");
            setTool("object");
            setStepLocked(true);
          } else if (layout === "bank-side") {
            setMode("bank");
            setCue({ x: 24, y: 50 });
            setObjectBall({ x: 32, y: 28 });
            setExtras([]);
            setPocketId("left-side");
            setRailId("near");
            setTool("object");
            setStepLocked(true);
          } else if (layout === "bank-avoid") {
            setTableSize("7");
            setFilming("end");
            setMode("bank");
            setPocketId("far-left");
            setRailId("auto");
            setBankRails("min");
            setTool("pocket");
            setStepLocked(true);
          } else if (layout === "bank-zoom") {
            setTableSize("7");
            setFilming("end");
            setMode("bank");
            setPocketId("far-right");
            setRailId("left");
            setBankRails(1);
            setTool("pocket");
            setStepLocked(true);
          } else if (layout === "bank-near-right" || layout === "bank-add-rail") {
            setTableSize("7");
            setFilming("end");
            setMode("bank");
            setCue({ x: 24, y: 6 });
            setObjectBall({ x: 8, y: 12 });
            setExtras([]);
            setPocketId("near-right");
            setRailId("auto");
            setBankRails(layout === "bank-add-rail" ? 3 : "min");
            setTool("pocket");
            setStepLocked(true);
          } else if (layout === "straight-rings") {
            setTableSize("7");
            setFilming("end");
            setMode("straight");
            setCue({ x: 18, y: 16 });
            setObjectBall({ x: 24, y: 48 });
            setExtras([]);
            setPocketId("far-right");
            setRailId("auto");
            setTool("pocket");
            setStepLocked(true);
          } else if (layout === "kick-min") {
            setTableSize("7");
            setFilming("end");
            setMode("kick");
            setExtras([]);
            const start = { x: 16, y: 28 };
            const end = pair("end") ?? { x: 34, y: 70 };
            setCue(start);
            setObjectBall({ x: 28, y: 40 });
            setKickStart(start);
            setKickEnd(end);
            setKickRails(1);
            setKickManual(false);
            setKickStep("end");
            setStepLocked(true);
          } else if (layout === "kick") {
            setMode("kick");
            setExtras([]);
            const start = pair("start") ?? { x: 16, y: 22 };
            const end = pair("end") ?? { x: 34, y: 70 };
            setCue(start);
            setObjectBall({ x: 40, y: 40 });
            setKickStart(start);
            setKickEnd(end);
            setKickManual(false);
            setKickStep("end");
            const rails = params.get("rails");
            if (rails === "any" || rails === "7+") setKickRails(rails);
            else if (rails && Number(rails) >= 1 && Number(rails) <= 10) setKickRails(Number(rails) as KickRails);
          }
          const folder = cloth === "blue" ? "fixtures" : "sample";
          image.src = `${import.meta.env.BASE_URL}${folder}/${data.image}`;
        })
        .catch(() => setLoadError("The sample table didn't load."));
    } else {
      image.src = source.url;
    }
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    if (autoScan.current) return;
    if (!calibrated || !mapping) return;
    if (source.kind === "sample" || source.kind === "kept") return;
    if (source.kind === "camera" && capture.phase !== "still") return;
    autoScan.current = true;
    void onDetect();
  }, [calibrated, mapping, source.kind, capture.phase]);

  useEffect(() => {
    if (source.kind !== "kept") return;
    const marks = takePendingMarks();
    if (marks) applyMarks(marks);
  }, [source]);

  useEffect(() => {
    if (capture.phase !== "still") return;
    if (source.kind !== "camera" && source.kind !== "kept") return;
    const marks: SavedMarks = {
      corners,
      cue,
      object: objectBall,
      extras,
      tableSize,
      filming,
      pocketFit,
      mode,
      pocketId,
      railId,
      kickStart,
      kickEnd,
      kickRails,
      kickStep,
      correction,
    };
    const handle = window.setTimeout(() => {
      void saveCaptureMarks(marks);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [capture.phase, source.kind, corners, cue, objectBall, extras, mode, pocketId, railId, tableSize, filming, pocketFit, kickStart, kickEnd, kickRails, kickStep, correction]);

  useEffect(() => {
    return () => window.clearInterval(countTimer.current);
  }, []);

  useEffect(() => {
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      paintRef.current();
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      const active = recordRef.current;
      if (active && active.rec.state !== "inactive") active.rec.stop();
      window.clearInterval(active?.timer);
    };
  }, []);

  function paint() {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const stageRect = stage.getBoundingClientRect();
    const cssW = stageRect.width;
    const cssH = stageRect.height;
    if (cssW < 2 || cssH < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const bw = Math.max(2, Math.round(cssW * dpr));
    const bh = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    const scaleX = bw / cssW;
    const scaleY = bh / cssH;
    sizeRef.current = { cssW, cssH, dpr: scaleX };
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = "#050607";
    ctx.fillRect(0, 0, cssW, cssH);

    const laid = layoutFrame();
    if (!laid) return;
    const { rect } = laid;
    const video = videoRef.current;
    const image = imageRef.current;

    if (frozenRef.current && snapRef.current) {
      ctx.drawImage(snapRef.current, rect.x, rect.y, rect.w, rect.h);
    } else if (source.kind === "camera" && video) {
      ctx.drawImage(video, rect.x, rect.y, rect.w, rect.h);
      rememberLiveFrame(video);
      followLiveTable(video);
    } else if (image) {
      ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h);
    }

    const project = (point: Vec2) => {
      const matrix = frameRef.current.toImage;
      if (!matrix) return { x: Number.NaN, y: Number.NaN };
      return imageToCss(applyH(matrix, point));
    };
    const lost = lostRef.current && liveTrackRef.current && !frozenRef.current;
    drawOverlay(ctx, {
      project,
      cornersCss: lost ? [] : cornersRef.current.map(imageToCss),
      calibrating: !calibrated,
      xIn: frameRef.current.xIn,
      yIn: frameRef.current.yIn,
      pockets,
      selectedId: mode === "kick" ? kickPocketId : (shot?.pocket.id ?? bank?.pocket.id ?? (pocketId === "auto" ? null : pocketId)),
      cue,
      objectBall,
      extras,
      shot: lost ? null : shot,
      bank: lost ? null : mode === "bank" ? bank : null,
      banks: lost ? [] : mode === "bank" ? bankOptions : [],
      showAllRails: mode === "bank" && showAllRails && !lost,
      kick: lost ? null : mode === "kick" ? kickPath : null,
      kickStart: mode === "kick" ? kickStart : null,
      kickEnd: mode === "kick" ? kickEnd : null,
      viewW: cssW,
      viewH: cssH,
      showNumbers,
      showDegrees,
      cueOnly,
      cropping: editCorners,
      badges: catalog?.objects
        .filter((ball) => ball.id !== selectedBallId)
        .map((ball) => ({ at: ball.table, text: String(ball.number), color: ball.swatch })),
    });
    if (loupe && editCorners) drawLoupe(ctx, loupe, cssW, cssH);
  }
  paintRef.current = paint;

  function mediaSize() {
    if (frozenRef.current && snapRef.current) return { srcW: snapRef.current.width, srcH: snapRef.current.height };
    const video = videoRef.current;
    const image = imageRef.current;
    return {
      srcW: (source.kind === "camera" ? video?.videoWidth : image?.naturalWidth) || 0,
      srcH: (source.kind === "camera" ? video?.videoHeight : image?.naturalHeight) || 0,
    };
  }

  function layoutFrame() {
    const { cssW, cssH } = sizeRef.current;
    const { srcW, srcH } = mediaSize();
    if (!srcW || !srcH || cssW < 2 || cssH < 2) return null;
    const base = fitContain(srcW, srcH, cssW, cssH);
    const z = zoomRef.current;
    const pan = panRef.current;
    const rect = {
      x: (cssW - base.w * z) / 2 + pan.x,
      y: (cssH - base.h * z) / 2 + pan.y,
      w: base.w * z,
      h: base.h * z,
    };
    frameRef.current.rect = rect;
    frameRef.current.srcW = srcW;
    frameRef.current.srcH = srcH;
    return { rect, srcW, srcH };
  }

  function imageToCss(point: Vec2): Vec2 {
    const laid = layoutFrame();
    if (!laid) return { x: Number.NaN, y: Number.NaN };
    const { rect, srcW, srcH } = laid;
    return {
      x: rect.x + (point.x / srcW) * rect.w,
      y: rect.y + (point.y / srcH) * rect.h,
    };
  }

  function cssToImage(x: number, y: number, clampEdge = false): Vec2 | null {
    const laid = layoutFrame();
    if (!laid) return null;
    const { rect, srcW, srcH } = laid;
    let ix = ((x - rect.x) / rect.w) * srcW;
    let iy = ((y - rect.y) / rect.h) * srcH;
    if (clampEdge) {
      return {
        x: Math.max(0, Math.min(srcW - 1, ix)),
        y: Math.max(0, Math.min(srcH - 1, iy)),
      };
    }
    if (x < rect.x - 12 || y < rect.y - 12 || x > rect.x + rect.w + 12 || y > rect.y + rect.h + 12) return null;
    ix = Math.max(0, Math.min(srcW - 1, ix));
    iy = Math.max(0, Math.min(srcH - 1, iy));
    return { x: ix, y: iy };
  }

  function cssToTable(x: number, y: number): Vec2 | null {
    const matrix = frameRef.current.toTable;
    if (!matrix) return null;
    const image = cssToImage(x, y);
    if (!image) return null;
    const point = applyH(matrix, image);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    const { xIn, yIn } = frameRef.current;
    if (point.x < -10 || point.y < -10 || point.x > xIn + 10 || point.y > yIn + 10) return null;
    return point;
  }

  function projectTable(point: Vec2): Vec2 | null {
    const matrix = frameRef.current.toImage;
    if (!matrix) return null;
    const image = applyH(matrix, point);
    if (!Number.isFinite(image.x) || !Number.isFinite(image.y)) return null;
    return imageToCss(image);
  }

  function localPoint(event: ReactPointerEvent<HTMLCanvasElement>): Vec2 {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function ballHitRadius(at: Vec2): number {
    const center = projectTable(at);
    const edge = projectTable({ x: at.x + BALL_RADIUS_IN * 1.8, y: at.y });
    if (!center || !edge || !Number.isFinite(center.x) || !Number.isFinite(edge.x)) return 28;
    return Math.max(28, Math.hypot(edge.x - center.x, edge.y - center.y));
  }

  function snapPlacement(table: Vec2): Vec2 {
    const { xIn, yIn, toImage, toTable } = frameRef.current;
    let local: Vec2 | null = null;
    if (toImage && toTable) {
      const frame = cleanFrame();
      const raster = frame ? canvasRaster(frame) : null;
      if (raster) {
        const image = applyH(toImage, table);
        if (Number.isFinite(image.x) && Number.isFinite(image.y)) {
          const radius = projectedBallRadius(toImage, table);
          const found = nonClothCentroid(raster, image, Math.max(6, radius * 1.8));
          if (found) {
            const back = applyH(toTable, found);
            if (Number.isFinite(back.x) && Number.isFinite(back.y)) local = back;
          }
        }
      }
    }
    return clampToTable(snapTablePoint(table, detectedRef.current, local), xIn, yIn);
  }

  function ballAt(drag: BallDrag): Vec2 | null {
    if (drag.kind === "cue") return cue;
    if (drag.kind === "object") return objectBall;
    return extras[drag.index] ?? null;
  }

  function hitBall(x: number, y: number): BallDrag | null {
    const marks: { drag: BallDrag; at: Vec2 }[] = [];
    if (cue) marks.push({ drag: { kind: "cue" }, at: cue });
    if (objectBall) marks.push({ drag: { kind: "object" }, at: objectBall });
    extras.forEach((ball, index) => marks.push({ drag: { kind: "extra", index }, at: ball }));
    let best: { drag: BallDrag; distance: number } | null = null;
    for (const mark of marks) {
      const at = projectTable(mark.at);
      if (!at) continue;
      const distance = Math.hypot(at.x - x, at.y - y);
      const limit = ballHitRadius(mark.at);
      if (distance < limit && (!best || distance < best.distance)) best = { drag: mark.drag, distance };
    }
    return best?.drag ?? null;
  }

  function remember() {
    historyRef.current.push({
      cue, object: objectBall, extras, pocketId, tool, locked: stepLocked,
      kickStart, kickEnd, kickContact, kickManual, kickPocketId, kickStep,
    });
    if (historyRef.current.length > 30) historyRef.current.shift();
  }

  function undoBalls() {
    const prev = historyRef.current.pop();
    if (!prev) return;
    setCue(prev.cue);
    setObjectBall(prev.object);
    setExtras(prev.extras);
    setPocketId(prev.pocketId);
    setTool(prev.tool);
    setStepLocked(prev.locked);
    setKickStart(prev.kickStart);
    setKickEnd(prev.kickEnd);
    setKickContact(prev.kickContact);
    setKickManual(prev.kickManual);
    setKickPocketId(prev.kickPocketId);
    setKickStep(prev.kickStep);
  }

  function resetBalls() {
    remember();
    setCue(null);
    setObjectBall(null);
    setExtras([]);
    setPocketId("auto");
    setRailId("auto");
    setTool("cue");
    setStepLocked(false);
    setKickStart(null);
    setKickEnd(null);
    setKickContact(null);
    setKickManual(false);
    setKickPocketId(null);
    setKickStep("start");
    setKickIndex(0);
  }

  function hitKick(x: number, y: number): Drag | null {
    if (mode !== "kick") return null;
    const handles: { drag: Drag; at: Vec2 }[] = [];
    if (kickContact) {
      const at = nearestRail(
        kickContact.rail === "left" || kickContact.rail === "right"
          ? { x: kickContact.rail === "left" ? 0 : view.xIn, y: kickContact.along }
          : { x: kickContact.along, y: kickContact.rail === "near" ? 0 : view.yIn },
        view.xIn,
        view.yIn,
      ).contact;
      handles.push({ drag: { kind: "kick-rail" }, at });
    }
    if (kickEnd) handles.push({ drag: { kind: "kick-end" }, at: kickEnd });
    if (kickStart) {
      const ball = hitBall(projectTable(kickStart)?.x ?? -999, projectTable(kickStart)?.y ?? -999);
      handles.push({ drag: { kind: "kick-start", ball }, at: kickStart });
    }
    let best: { drag: Drag; distance: number } | null = null;
    for (const handle of handles) {
      const at = projectTable(handle.at);
      if (!at) continue;
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance < 48 && (!best || distance < best.distance)) best = { drag: handle.drag, distance };
    }
    return best?.drag ?? null;
  }

  function placeKickRail(table: Vec2, force = false) {
    const near = nearestRail(table, frameRef.current.xIn, frameRef.current.yIn);
    const wanted = kickFirstRef.current;
    const rail = wanted !== "auto" && near.rail !== wanted && near.distance > 8 && !force ? wanted : near.rail;
    const along =
      rail === near.rail ? near.along : rail === "left" || rail === "right" ? table.y : table.x;
    if (force || near.distance < 12 || kickStep === "rail" || wanted !== "auto") {
      setKickContact({ rail, along });
      setKickManual(true);
      setKickFirst(rail);
    }
  }

  function imageOnPicture(image: Vec2 | null): image is Vec2 {
    if (!image || !Number.isFinite(image.x) || !Number.isFinite(image.y)) return false;
    const { srcW, srcH } = frameRef.current;
    if (!srcW || !srcH) return false;
    return image.x >= 1 && image.y >= 1 && image.x <= srcW - 2 && image.y <= srcH - 2;
  }

  function hitCorner(x: number, y: number): number | null {
    let bestIndex: number | null = null;
    let bestDistance = editCorners || !calibrated ? 64 : 44;
    cornersRef.current.forEach((corner, index) => {
      const at = imageToCss(corner);
      if (!Number.isFinite(at.x)) return;
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    return bestIndex;
  }

  function hitPocket(x: number, y: number): string | null {
    let best: { id: string; distance: number } | null = null;
    for (const pocket of pockets) {
      const at = projectTable(pocket.aim);
      if (!at) continue;
      const distance = Math.hypot(at.x - x, at.y - y);
      const limit = pocket.kind === "side" || toolRef.current === "pocket" ? 72 : 56;
      if (distance < limit && (!best || distance < best.distance)) best = { id: pocket.id, distance };
    }
    return best?.id ?? null;
  }

  function beginPinch(point: Vec2, pointerId: number) {
    const pinch = pinchRef.current;
    if (!pinch) return;
    pinch.pointers.set(pointerId, point);
    if (pinch.pointers.size < 2) return;
    const [a, b] = [...pinch.pointers.values()];
    pinch.dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    pinch.zoom = zoomRef.current;
    pinch.pan = { ...panRef.current };
    pinch.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    pointerRef.current = null;
  }

  function movePinch() {
    const pinch = pinchRef.current;
    if (!pinch || pinch.pointers.size < 2) return;
    const [a, b] = [...pinch.pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    zoomRef.current = Math.max(1, Math.min(4, pinch.zoom * (dist / pinch.dist)));
    panRef.current = {
      x: pinch.pan.x + (mid.x - pinch.mid.x),
      y: pinch.pan.y + (mid.y - pinch.mid.y),
    };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a synthetic tap has no pointer to capture */ }
    const point = localPoint(event);
    if (!pinchRef.current) pinchRef.current = { pointers: new Map(), dist: 1, zoom: 1, pan: { x: 0, y: 0 }, mid: point };
    beginPinch(point, event.pointerId);
    if ((pinchRef.current?.pointers.size ?? 0) >= 2) return;
    window.clearTimeout(longTimerRef.current);
    const ball = calibrated ? hitBall(point.x, point.y) : null;
    const corner = hitCorner(point.x, point.y);
    // A ball wins over a corner handle. Corners move in Edit corners, or after a long-press.
    let grab: Drag | null = null;
    if (ball && mode === "kick") grab = hitKick(point.x, point.y) ?? ball;
    else if (ball) grab = ball;
    else if (!calibrated || editCorners) grab = corner != null ? { kind: "corner", index: corner } : null;
    else if (mode === "kick") grab = hitKick(point.x, point.y);
    pointerRef.current = {
      id: event.pointerId,
      x: point.x,
      y: point.y,
      moved: false,
      drag: null,
      grab,
    };
    if (calibrated && !editCorners && corner != null && !ball) {
      const pointerId = event.pointerId;
      longTimerRef.current = window.setTimeout(() => {
        const pointer = pointerRef.current;
        if (!pointer || pointer.moved || pointer.drag || pointer.id !== pointerId) return;
        if (hitBall(pointer.x, pointer.y)) return;
        const held = hitCorner(pointer.x, pointer.y);
        if (held == null) return;
        pointer.grab = { kind: "corner", index: held };
        pointer.drag = pointer.grab;
        remember();
      }, 520);
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const point = localPoint(event);
    const pinch = pinchRef.current;
    if (pinch?.pointers.has(event.pointerId)) {
      pinch.pointers.set(event.pointerId, point);
      if (pinch.pointers.size >= 2) {
        movePinch();
        return;
      }
    }
    const pointer = pointerRef.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (Math.hypot(point.x - pointer.x, point.y - pointer.y) > 14) {
      pointer.moved = true;
      window.clearTimeout(longTimerRef.current);
    }
    if (pointer.moved && !pointer.drag && pointer.grab) {
      pointer.drag = pointer.grab;
      remember();
    }
    if (!pointer.drag) return;
    if (pointer.drag.kind === "corner") {
      setLoupe(point);
      const image = cssToImage(point.x, point.y, true);
      if (!image) return;
      const index = pointer.drag.index;
      setCorners((list) => list.map((corner, i) => (i === index ? image : corner)));
      return;
    }
    const offset = event.pointerType === "touch" ? 46 : 0;
    const table = cssToTable(point.x, point.y - offset);
    if (!table) return;
    const next = snapPlacement(clampToTable(table, frameRef.current.xIn, frameRef.current.yIn));
    if (pointer.drag.kind === "cue") setCue(next);
    else if (pointer.drag.kind === "object") setObjectBall(next);
    else if (pointer.drag.kind === "extra") {
      const index = pointer.drag.index;
      setExtras((list) => list.map((ball, i) => (i === index ? next : ball)));
    } else if (pointer.drag.kind === "kick-start") {
      setKickStart(next);
      setKickManual(false);
      setKickIndex(0);
      const ball = pointer.drag.ball;
      if (ball?.kind === "cue") setCue(next);
      else if (ball?.kind === "object") setObjectBall(next);
      else if (ball?.kind === "extra") {
        const index = ball.index;
        setExtras((list) => list.map((item, i) => (i === index ? next : item)));
      }
    } else if (pointer.drag.kind === "kick-end") {
      setKickEnd(next);
      setKickPocketId(null);
      setKickManual(false);
      setKickIndex(0);
    } else if (pointer.drag.kind === "kick-rail") {
      placeKickRail(table, true);
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    const pinch = pinchRef.current;
    const wasPinch = (pinch?.pointers.size ?? 0) >= 2;
    pinch?.pointers.delete(event.pointerId);
    if (pinch && pinch.pointers.size === 0) pinchRef.current = null;
    window.clearTimeout(longTimerRef.current);
    setLoupe(null);
    const pointer = pointerRef.current;
    if (pointer?.id === event.pointerId) pointerRef.current = null;
    if (wasPinch || !pointer || pointer.id !== event.pointerId) return;
    const point = localPoint(event);
    if (pointer.moved && pointer.drag) {
      if (pointer.drag.kind === "cue" && cueRef.current) setCue(snapPlacement(cueRef.current));
      else if (pointer.drag.kind === "object" && objectRef.current) setObjectBall(snapPlacement(objectRef.current));
      return;
    }
    if (pointer.drag?.kind === "corner") modelRef.current = null;
    if (!calibrated) {
      const markingLive = liveTrackRef.current && captureRef.current.phase === "live";
      if (source.kind === "camera" && captureRef.current.phase !== "still" && !markingLive) return;
      if (pointer.drag?.kind === "corner" || pointer.grab?.kind === "corner") return;
      const image = cssToImage(point.x, point.y);
      if (!imageOnPicture(image)) {
        setCornerNote("That tap is off the picture. Tap a corner pocket.");
        return;
      }
      setCornerNote("");
      if (cornersRef.current.length >= 4) return;
      setCorners((list) => (list.length >= 4 ? list : [...list, image]));
      return;
    }
    if (pointer.grab?.kind === "corner") return;
    if (mode === "kick") {
      const table = cssToTable(point.x, point.y);
      if (!table) return;
      const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
      remember();
      if (kickStep === "start") {
        const ball = hitBall(point.x, point.y);
        const at = ball ? ballAt(ball) ?? next : next;
        setKickStart(at);
        setKickManual(false);
        setKickIndex(0);
        if (!lockedRef.current) setKickStep("rail");
        return;
      }
      if (kickStep === "rail") {
        placeKickRail(table);
        if (!lockedRef.current) setKickStep("end");
        return;
      }
      const pocket = hitPocket(point.x, point.y);
      const found = pocket ? pockets.find((item) => item.id === pocket) : null;
      if (found) {
        setKickEnd(pocketEndPoint(found, frameRef.current.xIn, frameRef.current.yIn));
        setKickPocketId(found.id);
      } else {
        setKickEnd(next);
        setKickPocketId(null);
      }
      setKickManual(false);
      setKickIndex(0);
      return;
    }
    const step = toolRef.current;
    if (step === "extra") {
      const ball = hitBall(point.x, point.y);
      if (ball?.kind === "extra") {
        remember();
        setExtras((list) => list.filter((_, index) => index !== ball.index));
        return;
      }
      const table = cssToTable(point.x, point.y);
      if (!table) return;
      remember();
      const next = snapPlacement(clampToTable(table, frameRef.current.xIn, frameRef.current.yIn));
      const imagePoint = cssToImage(point.x, point.y) ?? { x: 0, y: 0 };
      const frame = cleanFrame();
      const raster = frame ? canvasRaster(frame) : null;
      const appearance = raster
        ? sampleAppearance(raster, imagePoint.x, imagePoint.y, 12)
        : { r: 180, g: 180, b: 180, luma: 180, sat: 0, whiteFrac: 0 };
      setCatalog((current) => addObjectBall(current ?? { cue: null, objects: [] }, next, imagePoint, appearance));
      detectedRef.current = [...detectedRef.current, next];
      if (objectRef.current) setExtras((list) => [...list, next].slice(0, 8));
      return;
    }
    const target = tapTarget(step, cueRef.current != null, lockedRef.current);
    if (target === "pocket") {
      const pocket = hitPocket(point.x, point.y);
      if (!pocket) return;
      remember();
      setPocketId(pocket);
      return;
    }
    if (target === "object" && cueRef.current) {
      const cueAt = projectTable(cueRef.current);
      const edge = projectTable({ x: cueRef.current.x + BALL_RADIUS_IN, y: cueRef.current.y });
      const onCue = cueAt && edge ? Math.max(14, Math.hypot(edge.x - cueAt.x, edge.y - cueAt.y) * 1.15) : 18;
      // Only ignore a tap that is actually on the cue ball. Nearby balls on a small photo must still place.
      if (cueAt && Math.hypot(cueAt.x - point.x, cueAt.y - point.y) < onCue) return;
    }
    const table = cssToTable(point.x, point.y);
    if (!table) return;
    const next = snapPlacement(clampToTable(table, frameRef.current.xIn, frameRef.current.yIn));
    remember();
    if (target === "cue") setCue(next);
    else setObjectBall(next);
    if (!lockedRef.current) setTool(stepAfterPlace(target));
  }

  function cleanFrame(): HTMLCanvasElement | null {
    if (frozenRef.current && snapRef.current) return cloneCanvas(snapRef.current);
    const video = videoRef.current;
    const image = imageRef.current;
    const srcW = (source.kind === "camera" ? video?.videoWidth : image?.naturalWidth) || 0;
    const srcH = (source.kind === "camera" ? video?.videoHeight : image?.naturalHeight) || 0;
    if (!srcW || !srcH) return null;
    const copy = document.createElement("canvas");
    copy.width = srcW;
    copy.height = srcH;
    const ctx = copy.getContext("2d");
    if (!ctx) return null;
    if (source.kind === "camera" && video) ctx.drawImage(video, 0, 0, srcW, srcH);
    else if (image) ctx.drawImage(image, 0, 0, srcW, srcH);
    else return null;
    return copy;
  }

  function applyCapture(next: CaptureState) {
    captureRef.current = next;
    setCapture(next);
    frozenRef.current = next.phase === "still";
  }

  function currentMarks(patch: Partial<SavedMarks> = {}): SavedMarks {
    return {
      corners: cornersRef.current,
      cue: cueRef.current,
      object: objectRef.current,
      extras: extrasRef.current,
      tableSize: tableSizeRef.current,
      filming: filmingRef.current,
      pocketFit: pocketFitRef.current,
      mode: modeRef.current,
      pocketId: pocketIdRef.current,
      railId: railIdRef.current,
      kickStart,
      kickEnd,
      kickRails,
      kickStep,
      correction,
      ...patch,
    };
  }

  function applyMarks(marks: SavedMarks) {
    setCorners(marks.corners);
    cornersRef.current = marks.corners;
    setCue(marks.cue);
    setObjectBall(marks.object);
    setExtras(marks.extras);
    setTableSize(marks.tableSize);
    setFilming(marks.filming);
    setPocketFit(marks.pocketFit);
    setMode(marks.mode);
    setPocketId(marks.pocketId);
    setRailId(marks.railId as typeof railId);
    setKickStart(marks.kickStart);
    setKickEnd(marks.kickEnd);
    setKickRails(marks.kickRails);
    setKickStep(marks.kickStep);
    setCorrection(marks.correction);
  }

  function rememberLiveFrame(video: HTMLVideoElement) {
    const phase = captureRef.current.phase;
    if (phase !== "live" && phase !== "counting") return;
    const now = performance.now();
    if (now - sampleAt.current < 90) return;
    if (video.videoWidth < 2 || video.videoHeight < 2) return;
    sampleAt.current = now;
    const capW = Math.min(video.videoWidth, 1600);
    const capH = Math.max(2, Math.round(video.videoHeight * (capW / video.videoWidth)));
    const full = document.createElement("canvas");
    full.width = capW;
    full.height = capH;
    const ctx = full.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, capW, capH);
    const cols = 48;
    const rows = 64;
    const tiny = document.createElement("canvas");
    tiny.width = cols;
    tiny.height = rows;
    const tinyCtx = tiny.getContext("2d", { willReadFrequently: true });
    if (!tinyCtx) return;
    tinyCtx.drawImage(full, 0, 0, cols, rows);
    const pixels = tinyCtx.getImageData(0, 0, cols, rows).data;
    const grid = new Float32Array(cols * rows);
    for (let i = 0; i < grid.length; i++) {
      const offset = i * 4;
      grid[i] = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
    }
    const delta = gridRef.current ? deltaOf(gridRef.current, grid) : 0;
    gridRef.current = grid;
    bufferRef.current.push({ item: full, delta, sharp: sharpnessOf(grid, cols, rows), at: now });
    bufferRef.current = bufferRef.current.filter((frame) => now - frame.at <= 650);
  }

  function followLiveTable(video: HTMLVideoElement) {
    if (!liveTrackRef.current || frozenRef.current || captureRef.current.phase !== "live") return;
    if (cornersRef.current.length !== 4) return;
    const now = performance.now();
    if (now - trackAt.current < 70) return;
    trackAt.current = now;
    const maxW = 420;
    const scale = Math.min(1, maxW / video.videoWidth);
    const w = Math.max(2, Math.round(video.videoWidth * scale));
    const h = Math.max(2, Math.round(video.videoHeight * scale));
    const scratch = document.createElement("canvas");
    scratch.width = w;
    scratch.height = h;
    const ctx = scratch.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    const raster: Raster = { width: w, height: h, data: pixels.data };
    const small = cornersRef.current.map((point) => ({ x: point.x * scale, y: point.y * scale }));
    if (!modelRef.current) modelRef.current = lockTable(raster, small, 22);
    const lock = lostRef.current ? { ...modelRef.current, search: 48 } : modelRef.current;
    const step = followTable(raster, lock, small);
    if (step.lost) {
      if (!lostRef.current) {
        lostRef.current = true;
        setTrackLost(true);
      }
      return;
    }
    if (lostRef.current) {
      lostRef.current = false;
      setTrackLost(false);
    }
    const full = step.corners.map((point) => ({ x: point.x / scale, y: point.y / scale }));
    cornersRef.current = full;
    const mapped = calibrationHomography(full, frameRef.current.xIn, frameRef.current.yIn);
    frameRef.current.toImage = mapped.toImage;
    frameRef.current.toTable = mapped.toTable;
    if (now - cornerPush.current > 160) {
      cornerPush.current = now;
      setCorners(full);
    }
  }

  function beginShutter() {
    if (source.kind !== "camera") return;
    const next = reduceCapture(captureRef.current, { type: "shutter" });
    applyCapture(next);
    if (next.phase === "counting" && next.left) runCountdown(next.left);
    if (next.phase === "scanning") void runScan();
  }

  function runCountdown(seconds: number) {
    window.clearInterval(countTimer.current);
    const end = performance.now() + seconds * 1000;
    countTimer.current = window.setInterval(() => {
      const left = Math.ceil((end - performance.now()) / 1000);
      if (left <= 0) {
        window.clearInterval(countTimer.current);
        const scanning = reduceCapture(captureRef.current, { type: "count-done" });
        applyCapture(scanning);
        void runScan();
        return;
      }
      const ticking = { ...captureRef.current, left };
      captureRef.current = ticking;
      setCapture(ticking);
    }, 80);
  }

  function chooseTimer(timer: SelfTimer) {
    window.clearInterval(countTimer.current);
    writeSelfTimer(timer);
    applyCapture(reduceCapture(captureRef.current, { type: "set-timer", timer }));
  }

  async function runScan() {
    const started = performance.now();
    const chosen = chooseFrame(bufferRef.current, started) ?? cleanFrame();
    const wait = Math.max(0, 700 - (performance.now() - started));
    await new Promise((resolve) => window.setTimeout(resolve, wait));
    if (captureRef.current.phase !== "scanning") return;
    if (!chosen) {
      applyCapture(reduceCapture(captureRef.current, { type: "retake" }));
      return;
    }
    commitStill(chosen);
  }

  function commitStill(canvas: HTMLCanvasElement) {
    snapRef.current = canvas;
    frozenRef.current = true;
    const raster = canvasRaster(canvas);
    const found = raster ? detectClothQuad(raster) : null;
    let nextCorners = cornersRef.current;
    let cueMark = cueRef.current;
    let objectMark = objectRef.current;
    let extraMarks = extrasRef.current;
    if (found && raster) {
      nextCorners = found;
      cornersRef.current = found;
      setCorners(found);
      setCornerNote("");
      setEditCorners(false);
    } else {
      setCornerNote("Couldn't read the pockets. Tap the four corners.");
    }
    applyCapture(reduceCapture(captureRef.current, { type: "scan-done" }));
    freezeCue();
    const marks = currentMarks({ corners: nextCorners, cue: cueMark, object: objectMark, extras: extraMarks });
    canvas.toBlob((blob) => {
      if (blob) void saveCapture(blob, marks);
    }, "image/jpeg", 0.86);
  }

  function toggleTrack() {
    window.clearInterval(countTimer.current);
    setLiveTrack((on) => {
      if (!on) {
        modelRef.current = null;
        if (captureRef.current.phase === "counting") {
          const back = { ...captureRef.current, phase: "live" as const, left: null };
          captureRef.current = back;
          setCapture(back);
        }
      }
      return !on;
    });
  }

  async function retake() {
    window.clearInterval(countTimer.current);
    snapRef.current = null;
    modelRef.current = null;
    bufferRef.current = [];
    gridRef.current = null;
    lostRef.current = false;
    setTrackLost(false);
    setLiveTrack(false);
    setMode("straight");
    setCorners([]);
    cornersRef.current = [];
    obstacleScan.current = false;
    detectedRef.current = [];
    resetBalls();
    autoScan.current = false;
    setCatalog(null);
    setSelectedBallId(null);
    setCueArmed(false);
    setRailCount(0);
    applyCapture(reduceCapture({ ...captureRef.current, phase: "still" }, { type: "retake" }));
    await clearCapture();
    if (source.kind === "kept") onRetake?.();
    else videoRef.current?.play().catch(() => {});
  }

  async function onDetect() {
    if (!mapping && !frameRef.current.toTable) {
      setDetectNote("Calibrate the four corners first.");
      return;
    }
    setDetecting(true);
    setDetectNote("");
    await new Promise((resolve) => setTimeout(resolve, 40));
    try {
      const frame = cleanFrame();
      const toTable = frameRef.current.toTable;
      if (!frame || !toTable) {
        setDetectNote("The picture isn't ready yet.");
        return;
      }
      const raster = canvasRaster(frame);
      if (!raster) return;
      const radius = ballRadiusPx(frameRef.current.toImage ?? toTable, frameRef.current.xIn, frameRef.current.yIn);
      const scanned = scanClothBalls(raster, cornersRef.current, toTable, frameRef.current.xIn, frameRef.current.yIn, radius);
      const next = attachThumbs(frame, scanned);
      setCatalog(next);
      setSelectedBallId(null);
      setCue(next.cue?.table ?? null);
      setObjectBall(null);
      setExtras([]);
      setCueArmed(false);
      detectedRef.current = [next.cue, ...next.objects].flatMap((ball) => (ball ? [ball.table] : []));
      setPocketId("auto");
      setRailId("auto");
      setTool("object");
      setStepLocked(false);
      setCueOnly(false);
      setEditCorners(false);
      setDetectNote(
        next.objects.length
          ? `${next.objects.length} ball${next.objects.length === 1 ? "" : "s"}. Pick one below.`
          : next.cue
            ? "Found the cue ball. Tap + Add for an object ball."
            : "Nothing round stood out. Tap + Add, then the cloth.",
      );
    } finally {
      setDetecting(false);
    }
  }

  function chooseListedBall(id: string) {
    if (!catalog) return;
    if (cueArmed || toolRef.current === "cue") {
      const next = assignCue(catalog, id);
      setCatalog(next);
      setCue(next.cue?.table ?? null);
      setSelectedBallId(null);
      setObjectBall(null);
      setExtras([]);
      setCueArmed(false);
      setTool("object");
      setStepLocked(false);
      return;
    }
    const pick = pickObject(catalog, id);
    if (!pick) return;
    remember();
    setSelectedBallId(id);
    setCue(pick.cue);
    setObjectBall(pick.object);
    setExtras(pick.extras);
    setCueOnly(false);
    setTool("pocket");
    setStepLocked(true);
    if (modeRef.current === "kick" && pick.cue) setKickStart(pick.cue);
  }

  function changeRails(action: RailAction) {
    if (action === "up" && modeRef.current === "straight") {
      setMode("bank");
      setBankRails("min");
      setRailId("auto");
      return;
    }
    if (modeRef.current === "bank") {
      const current = bankRails === "min" ? (bank?.railCount ?? 1) : bankRails;
      if (action === "min" || (action === "down" && current <= 1)) {
        setBankRails("min");
        return;
      }
      if (action === "down") {
        setBankRails(current <= 2 ? "min" : ((current - 1) as BankRails));
        return;
      }
      setBankRails(Math.min(3, current + 1) as BankRails);
      return;
    }
    const next = stepRails(railCount, guidedMin, action);
    setRailCount(next);
    if (next >= 1) {
      setKickRails(next as KickRails);
      setKickManual(false);
      setKickIndex(0);
    }
  }

  async function saveFrame() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const file = new File([blob], "shot-line.png", { type: "image/png" });
    const text = shareText(shot, mode === "bank" ? bank : null);
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Shot Line", text });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    downloadBlob(blob, "shot-line.png");
  }

  function toggleRecord() {
    if (recordRef.current && recording) {
      recordRef.current.rec.stop();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas?.captureStream) return;
    const mime = RECORD_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mime) return;
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    rec.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    rec.onstop = () => {
      window.clearInterval(recordRef.current?.timer);
      recordRef.current = null;
      setRecording(false);
      setRecordSeconds(0);
      const blob = new Blob(chunks, { type: mime });
      const ext = mime.includes("mp4") ? "mp4" : "webm";
      const file = new File([blob], `shot-line.${ext}`, { type: mime });
      if (navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file], title: "Shot Line", text: shareText(shot, mode === "bank" ? bank : null) }).catch(() => {
          downloadBlob(blob, file.name);
        });
      } else {
        downloadBlob(blob, file.name);
      }
      stream.getTracks().forEach((track) => track.stop());
    };
    rec.start(200);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const seconds = Math.round((Date.now() - started) / 1000);
      setRecordSeconds(seconds);
      if (seconds >= 20) recordRef.current?.rec.stop();
    }, 250);
    recordRef.current = { rec, chunks, timer };
    setRecording(true);
  }

  async function flipCamera() {
    if (source.kind !== "camera" || !navigator.mediaDevices?.getUserMedia) return;
    const current = streamRef.current?.getVideoTracks()[0]?.getSettings().facingMode;
    const next = current === "user" ? "environment" : "user";
    try {
      const stream = await openRearCamera(next === "user" ? "user" : "environment");
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setLoadError("Couldn't switch cameras.");
    }
  }

  function leave() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    onBack();
  }

  const showShutter = source.kind === "camera" && capture.phase === "live" && !liveTrack;
  const showRetake = capture.phase === "still" && (source.kind === "camera" || source.kind === "kept");
  const coach = trackLost && liveTrack
    ? "Lost table, hold steady."
    : !mediaReady
    ? source.kind === "camera"
      ? "Starting the camera…"
      : "Opening the picture…"
    : !calibrated
      ? corners.length >= 4
        ? "Drag the corners onto the pockets."
        : cornerNote || "Tap the four corner pockets, near-left first."
      : editCorners
        ? "Drag a corner. Tap Done when the frame sits on the rails."
        : mode === "kick"
          ? !kickStart
            ? "Tap the starting ball."
            : !kickContact && !kickPath
              ? "Tap the first rail, then drag the contact along it."
              : !kickEnd
                ? "Tap the end spot, or a pocket on the map."
                : !kickPath && kickBalls.length > 0 && !ignoreBalls
                  ? "A marked ball is in the way. Turn on Ignore balls to see the line."
                  : ""
          : !cue
            ? "Tap the cue ball."
            : !objectBall
              ? "Tap the object ball."
              : (shot?.coaching ?? "");

  const bankIndex = bank ? bankOptions.findIndex((path) => path.rail === bank.rail) + 1 : 0;
  const kickShown = kickSolutions.length ? Math.min(kickIndex, kickSolutions.length - 1) + 1 : kickPath ? 1 : 0;
  const sentence = mode === "kick" && kickPath
    ? `Kick. ${kickPath.rails} rails. ${kickPath.hits.map((hit) => `${hit.index} ${hit.railName} into ${Math.round(hit.intoDeg)} off ${Math.round(hit.offDeg)}`).join(". ")}. ${Number.isFinite(kickPath.missIn) ? `${kickPath.missIn.toFixed(1)} inches from the end spot.` : ""}`
    : bank
      ? `${bank.pocket.name}. Bank off the ${bank.railName.toLowerCase()}. Into rail ${Math.round(bank.intoRailDeg)} degrees. Off rail ${Math.round(bank.offRailDeg)} degrees. ${bank.diamondText}.${bank.warning ? ` ${bank.warning}.` : ""}`
      : shot
        ? `${shot.pocket.name}. ${cutHeadline(shot).deg} ${cutHeadline(shot).rest}, ${cutHeadline(shot).frac}. ${outcomeCopy(shot).text}.`
        : coach;

  return (
    <div className={`session ${stageOnly ? "stage-only" : ""}`} data-ready={mediaReady && (mode === "kick" ? Boolean(kickPath) : Boolean(shot)) ? "yes" : "no"} data-testid="session" data-capture={source.kind === "camera" || source.kind === "kept" ? capture.phase : "photo"} data-step={mode === "kick" ? kickStep : tool} data-balls={catalog ? String(catalog.objects.length) : ""}>
      <div className="stage" ref={stageRef} data-testid="stage">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(event) => event.preventDefault()}
        />
        <header className="topbar">
          <button className="icon-btn" type="button" onClick={leave} aria-label="Back">
            <IconBack />
          </button>
          <div className="title-block">
            <strong>Shot Line</strong>
            <span>Billiard Action Time</span>
          </div>
          <button className="icon-btn text" type="button" data-testid="fit-view" onClick={() => { zoomRef.current = 1; panRef.current = { x: 0, y: 0 }; }} aria-label="Fit the picture">
            Fit
          </button>
          <button className="icon-btn text" type="button" data-testid="stage-only" aria-pressed={stageOnly} onClick={() => setStageOnly((value) => !value)} aria-label="Hide or show the controls">
            {stageOnly ? "Show" : "Full"}
          </button>
          <button className="icon-btn" type="button" onClick={saveFrame} aria-label="Save or share this frame">
            <IconSave />
          </button>
          <button className="icon-btn" type="button" onClick={() => setSetupOpen(true)} aria-label="Table setup">
            <IconSliders />
          </button>
        </header>
        {loadError ? <p className="coach">{loadError}</p> : null}
        {!shot && !loadError && coach && !catalog && capture.phase !== "counting" && capture.phase !== "scanning" && !(source.kind === "camera" && capture.phase === "live" && !liveTrack) ? <p className="coach">{coach}</p> : null}
        {recording ? <p className="hold-chip" style={{ left: 12, right: "auto" }}>Rec {recordSeconds}s</p> : null}
        {source.kind === "camera" && liveTrack && capture.phase !== "still" ? (
          <button className="track-toggle" type="button" data-testid="live-track-stage" aria-pressed={liveTrack} onClick={toggleTrack}>
            Live track (beta)
          </button>
        ) : null}
        {capture.phase === "counting" && capture.left ? (
          <div className="count-overlay" aria-live="assertive">
            <strong>{capture.left}</strong>
          </div>
        ) : null}
        {capture.phase === "scanning" ? (
          <div className="scan-overlay">
            <i className="scan-line" />
            <p>Scanning the table</p>
          </div>
        ) : null}
        {showShutter ? (
          <div className="capture-stack">
            <p className="capture-label">Hold steady, tap to capture</p>
            <button className="shutter" type="button" data-testid="shutter" aria-label="Capture the table" onClick={beginShutter} />
          </div>
        ) : null}
      </div>
      <Panel
        calibrated={calibrated}
        corners={corners.length}
        calError={calError}
        onUndo={() => setCorners((list) => list.slice(0, -1))}
        onResetCorners={() => {
          setCorners([]);
          autoScan.current = false;
          setCatalog(null);
          setSelectedBallId(null);
        }}
        filming={filming}
        onFilming={(value) => { setFilming(value); setRailId("auto"); }}
        tableSize={tableSize}
        onTableSize={(value) => { setTableSize(value); setRailId("auto"); }}
        shot={shot}
        hasCue={cue !== null}
        hasObject={objectBall !== null}
        mode={mode}
        onMode={(next) => {
          // Switching Straight, Bank, or Kick must not drop the still.
          setMode(next);
          if (next === "bank") setRailId("auto");
          if (next === "kick") {
            setKickStart((current) => current ?? cue);
            setKickStep((current) => (current === "start" && cue ? "rail" : current));
          }
        }}
        bank={bank}
        bankIndex={bankIndex}
        bankCount={bankOptions.length}
        onNextRail={() => {
          if (!bank || bankOptions.length < 2) return;
          const index = bankOptions.findIndex((path) => path.rail === bank.rail);
          setRailId(bankOptions[(index + 1) % bankOptions.length].rail);
        }}
        bankEmpty={bankEmpty}
        showAllRails={showAllRails}
        onToggleAll={() => setShowAllRails((value) => !value)}
        diagram={diagram}
        kick={kickPath}
        kickRails={kickRails}
        onKickRails={(rails) => { setKickRails(rails); setKickIndex(0); setKickManual(false); }}
        bankRails={bankRails}
        onBankRails={setBankRails}
        kickIndex={kickShown}
        kickCount={kickManual ? 0 : kickSolutions.length}
        onNextKick={() => setKickIndex((index) => (kickSolutions.length ? (index + 1) % kickSolutions.length : 0))}
        onSolveKick={() => { setKickManual(false); setKickIndex(0); }}
        kickManual={kickManual}
        ignoreBalls={ignoreBalls}
        onIgnoreBalls={() => setIgnoreBalls((value) => !value)}
        kickStep={kickStep}
        onKickStep={setKickStep}
        pockets={pockets}
        activePocketId={mode === "kick" ? kickPocketId : (shot?.pocket.id ?? bank?.pocket.id ?? (pocketId === "auto" ? null : pocketId))}
        onPocket={(id) => {
          if (mode === "kick") {
            const pocket = pockets.find((item) => item.id === id);
            if (!pocket) return;
            remember();
            setKickEnd(pocketEndPoint(pocket, view.xIn, view.yIn));
            setKickPocketId(id);
            setKickManual(false);
            setKickIndex(0);
            setKickStep("end");
            return;
          }
          setPocketId(id);
        }}
        correction={correction}
        onCorrection={setCorrection}
        autoPocket={pocketId === "auto"}
        onAuto={() => {
          if (mode === "kick") {
            setKickEnd(null);
            setKickPocketId(null);
            setKickManual(false);
            return;
          }
          setPocketId("auto");
          setRailId("auto");
        }}
        tool={tool}
        onTool={(next) => { setTool(next); if (next !== "extra") setStepLocked(true); }}
        onUndoBalls={undoBalls}
        onResetBalls={resetBalls}
        speed={speed}
        onSpeed={setSpeed}
        spin={spin}
        onSpin={setSpin}
        onDetect={onDetect}
        detecting={detecting}
        detectNote={detectNote}
        holdingLive={source.kind === "camera" && capture.phase !== "still" && !liveTrack}
        timer={capture.timer}
        onTimer={chooseTimer}
        liveTrack={liveTrack}
        onLiveTrack={toggleTrack}
        onRetake={showRetake ? () => void retake() : undefined}
        cueOnly={cueOnly}
        onCueOnly={() => {
          setCueOnly((on) => {
            if (!on) {
              setObjectBall(null);
              setTool((step) => (step === "object" ? "pocket" : step));
            }
            return !on;
          });
        }}
        showNumbers={showNumbers}
        showDegrees={showDegrees}
        onToggleNumbers={() => {
          setShowNumbers((on) => {
            writeFlag("shotline-numbers", !on);
            return !on;
          });
        }}
        onToggleDegrees={() => {
          setShowDegrees((on) => {
            writeFlag("shotline-degrees", !on);
            return !on;
          });
        }}
        firstRail={mode === "kick" ? kickFirst : railId}
        onFirstRail={(rail) => {
          if (mode === "kick") {
            setKickFirst(rail);
            setKickManual(false);
            setKickIndex(0);
            return;
          }
          setRailId(rail);
        }}
        recording={recording}
        recordSeconds={recordSeconds}
        onRecord={toggleRecord}
        canRecord={canRecord}
        editingCorners={editCorners}
        onEditCorners={() => setEditCorners((value) => !value)}
        guide={catalog ? {
          catalog,
          selectedId: selectedBallId,
          onPickBall: chooseListedBall,
          cueArmed,
          onCue: () => {
            setCueArmed(true);
            setTool("cue");
            setStepLocked(true);
          },
          onAdd: () => {
            setCueArmed(false);
            setTool("extra");
            setStepLocked(true);
          },
          onRescan: () => void onDetect(),
          rails: mode === "straight" ? 0 : mode === "bank" ? (bank?.railCount ?? 1) : Math.max(1, railCount || guidedMin),
          minRails: mode === "straight" ? 0 : mode === "bank" ? (bankRails === "min" ? (bank?.railCount ?? 1) : 0) : guidedMin,
          onRails: changeRails,
          scanning: detecting,
        } : null}
      />
      <p className="sr" aria-live="polite">
        {sentence}
      </p>
      {setupOpen ? (
        <div className="sheet" role="presentation" onClick={() => setSetupOpen(false)}>
          <div
            className="sheet-card"
            role="dialog"
            aria-labelledby="setup-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="close-row">
              <h2 id="setup-title">Setup</h2>
              <button className="text-btn" type="button" onClick={() => setSetupOpen(false)}>
                Done
              </button>
            </div>
            <p>
              Tap the four corner pockets in order: near-left, near-right, far-right, far-left. Shot Line
              maps that quadrilateral onto a real playing surface, so the lines sit in perspective.
            </p>
            <h3>Table</h3>
            <div className="choice-row">
              {(["7", "8", "9"] as TableSizeId[]).map((size) => (
                <button key={size} type="button" aria-pressed={tableSize === size} onClick={() => setTableSize(size)}>
                  {TABLE_SPECS[size].label}
                  <small>
                    {" "}
                    {TABLE_SPECS[size].widthIn}×{TABLE_SPECS[size].lengthIn}
                  </small>
                </button>
              ))}
            </div>
            <h3>Where you're standing</h3>
            <div className="choice-row">
              <button type="button" aria-pressed={filming === "auto"} onClick={() => setFilming("auto")}>
                Auto
              </button>
              <button type="button" aria-pressed={filming === "end"} onClick={() => setFilming("end")}>
                From the end
              </button>
              <button type="button" aria-pressed={filming === "side"} onClick={() => setFilming("side")}>
                From the side
              </button>
            </div>
            <h3>Pocket opening</h3>
            <div className="choice-row">
              {POCKET_FITS.map((fit) => (
                <button key={fit} type="button" aria-pressed={pocketFit === fit} onClick={() => setPocketFit(fit)}>
                  {fit[0].toUpperCase() + fit.slice(1)}
                </button>
              ))}
            </div>
            <h3>Throw</h3>
            <div className="choice-row">
              <button type="button" aria-pressed={throwOn} onClick={() => setThrowOn((value) => !value)}>
                {throwOn ? "Compensation on" : "Compensation off"}
              </button>
            </div>
            <p>
              Off, the ghost ball is pure geometry: one ball diameter back from the object ball. On, it
              shifts a few degrees thinner to allow for cut-induced throw. Stun, follow, and draw on the
              cue ball come from the shared shot engine.
            </p>
            <button className="wide" type="button" onClick={() => { setCorners([]); resetBalls(); }}>
              Redo the four corners
            </button>
            <button
              className="wide"
              type="button"
              onClick={() => {
                setCue(null);
                setObjectBall(null);
                setExtras([]);
                setPocketId("auto");
                setRailId("auto");
                setTool("cue");
                setStepLocked(false);
              }}
            >
              Clear the balls
            </button>
            {source.kind === "camera" ? (
              <button className="wide" type="button" onClick={flipCamera}>
                Flip camera
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function speedFromInches(speed: number): Speed {
  const choices: { id: Speed; v: number }[] = [
    { id: "soft", v: 1.2 / 0.0254 },
    { id: "medium", v: 1.8 / 0.0254 },
    { id: "firm", v: 2.35 / 0.0254 },
    { id: "hard", v: 2.9 / 0.0254 },
  ];
  return choices.reduce((best, item) => (Math.abs(item.v - speed) < Math.abs(best.v - speed) ? item : best)).id;
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    if (value === "on") return true;
    if (value === "off") return false;
  } catch {
    /* Private mode keeps the default. */
  }
  return fallback;
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "on" : "off");
  } catch {
    /* The toggle still works for this visit. */
  }
}

function cornersFromImage(image: HTMLImageElement): Vec2[] | null {
  const max = 2200;
  const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(2, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const found = detectClothQuad({ width: canvas.width, height: canvas.height, data: pixels.data });
  if (!found) return null;
  const back = 1 / scale;
  return found.map((point) => ({ x: point.x * back, y: point.y * back }));
}

function fitContain(srcW: number, srcH: number, dstW: number, dstH: number) {
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

function ballRadiusPx(toImage: Mat3, xIn: number, yIn: number) {
  return Math.max(6, projectedBallRadius(toImage, { x: xIn / 2, y: yIn / 2 }));
}

function shareText(shot: ShotRead | null, bank: BankPath | null) {
  if (bank) {
    const into = Math.round(bank.intoRailDeg);
    const off = Math.round(bank.offRailDeg);
    return `${bank.pocket.name} · ${bank.railName} · into rail ${into}° · off rail ${off}° · ${bank.diamondText}`;
  }
  if (!shot) return "Shot Line · Billiard Action Time";
  const head = cutHeadline(shot);
  return `${shot.pocket.name} · ${head.deg} ${head.rest} · ${head.frac}. ${outcomeCopy(shot).text}`;
}

function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  copy.getContext("2d")?.drawImage(source, 0, 0);
  return copy;
}

function attachThumbs(frame: HTMLCanvasElement, catalog: BallCatalog): BallCatalog {
  const crop = (ball: BallCatalog["objects"][number]) => {
    const thumb = cropCircle(frame, ball.image.x, ball.image.y, Math.max(4, ball.r * 1.3));
    return thumb ? { ...ball, thumb } : ball;
  };
  return {
    cue: catalog.cue ? crop(catalog.cue) : null,
    objects: catalog.objects.map(crop),
  };
}

function cropCircle(source: HTMLCanvasElement, cx: number, cy: number, radius: number): string {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  const srcR = Math.max(4, radius);
  ctx.drawImage(source, cx - srcR, cy - srcR, srcR * 2, srcR * 2, 0, 0, size, size);
  try {
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    return "";
  }
}

function canvasRaster(source: HTMLCanvasElement): Raster | null {
  const ctx = source.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const pixels = ctx.getImageData(0, 0, source.width, source.height);
  return { width: source.width, height: source.height, data: pixels.data };
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
