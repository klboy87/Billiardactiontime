import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { openRearCamera } from "./camera.ts";
import { drawOverlay } from "./draw.ts";
import { bankShotRead, banksForTarget, type BankPath, type RailId } from "./engine/bank.ts";
import { detectBalls, type Raster } from "./engine/detect.ts";
import { cutHeadline, outcomeCopy } from "./engine/format.ts";
import { applyH, calibrationHomography, isConvexQuad, type Mat3 } from "./engine/homography.ts";
import { tableInches } from "./engine/orient.ts";
import { choosePocket, solveShot, type ShotRead, type Speed, type Spin } from "./engine/shot.ts";
import {
  BALL_RADIUS_IN,
  buildPockets,
  clampToTable,
  viewSize,
  type Filming,
  type PocketFit,
  type TableSizeId,
} from "./engine/table.ts";
import { stepAfterPlace, tapTarget } from "./selection.ts";
import { dist, type Vec2 } from "./engine/vec.ts";
import { IconBack, IconSave, IconSliders } from "./icons.tsx";
import { Panel, type ShotMode, type Tool } from "./Panel.tsx";

export type Source =
  | { kind: "camera"; stream: MediaStream }
  | { kind: "image"; url: string }
  | { kind: "sample" };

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

type Drag = { kind: "cue" } | { kind: "object" } | { kind: "extra"; index: number } | { kind: "corner"; index: number };
type PointerDrag = { id: number; x: number; y: number; moved: boolean; drag: Drag | null; grab: Drag | null };

const POCKET_FITS: PocketFit[] = ["tight", "standard", "easy"];
const RECORD_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

export function Session({
  source,
  initialSize,
  onBack,
}: {
  source: Source;
  initialSize: TableSizeId;
  onBack: () => void;
}) {
  const [tableSize, setTableSize] = useState<TableSizeId>(initialSize);
  const [filming, setFilming] = useState<Filming | "auto">("auto");
  const [pocketFit, setPocketFit] = useState<PocketFit>("standard");
  const [corners, setCorners] = useState<Vec2[]>([]);
  const [cue, setCue] = useState<Vec2 | null>(null);
  const [objectBall, setObjectBall] = useState<Vec2 | null>(null);
  const [extras, setExtras] = useState<Vec2[]>([]);
  const [pocketId, setPocketId] = useState<string | "auto">("auto");
  const [mode, setMode] = useState<ShotMode>("straight");
  const [railId, setRailId] = useState<RailId | "auto">("auto");
  const [correction, setCorrection] = useState(0);
  const [speed, setSpeed] = useState<Speed>("medium");
  const [spin, setSpin] = useState<Spin>({ x: 0, y: 0 });
  const [throwOn, setThrowOn] = useState(false);
  const [tool, setTool] = useState<Tool>("cue");
  const [stepLocked, setStepLocked] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [detectNote, setDetectNote] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [stageOnly, setStageOnly] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const canRecord =
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype &&
    RECORD_TYPES.some((type) => MediaRecorder.isTypeSupported(type));
  const calError =
    corners.length < 4 || isConvexQuad(corners, 80)
      ? ""
      : "Those taps don't make a table. Undo, and go around the four corners in order.";

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const snapRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(source.kind === "camera" ? source.stream : null);
  const frozenRef = useRef(false);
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
  const historyRef = useRef<{ cue: Vec2 | null; object: Vec2 | null; extras: Vec2[]; pocketId: string | "auto"; tool: Tool; locked: boolean }[]>([]);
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
  const calibrated = mapping !== null;

  const straightShot = useMemo<ShotRead | null>(() => {
    if (!cue || !objectBall || !calibrated) return null;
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
  }, [cue, objectBall, extras, view.xIn, view.yIn, pockets, speed, spin, throwOn, pocketId, calibrated]);

  const bankOptions = useMemo<BankPath[]>(() => {
    if (mode !== "bank" || !objectBall || !calibrated) return [];
    const pocket = pocketId === "auto" ? "auto" : (pockets.find((item) => item.id === pocketId) ?? pockets[0]);
    return banksForTarget({
      object: objectBall,
      cue,
      extras,
      pocket,
      pockets,
      xIn: view.xIn,
      yIn: view.yIn,
      correctionDeg: correction,
      speed,
      spin,
    });
  }, [mode, objectBall, cue, extras, pocketId, pockets, view.xIn, view.yIn, correction, speed, spin, calibrated]);
  const bank = bankOptions.find((path) => path.rail === railId) ?? bankOptions[0] ?? null;
  const shot = mode === "bank" ? (bank ? bankShotRead(bank) : null) : straightShot;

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
    };
    image.onerror = () => setLoadError("That picture couldn't be opened.");
    if (source.kind === "sample") {
      fetch(`${import.meta.env.BASE_URL}sample/table.json`)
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
          image.src = `${import.meta.env.BASE_URL}sample/${data.image}`;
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
    const { cssW, cssH, dpr } = sizeRef.current;
    if (cssW < 2 || cssH < 2) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    } else if (image) {
      ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h);
    }

    const project = (point: Vec2) => {
      const matrix = frameRef.current.toImage;
      if (!matrix) return { x: Number.NaN, y: Number.NaN };
      return imageToCss(applyH(matrix, point));
    };
    drawOverlay(ctx, {
      project,
      cornersCss: cornersRef.current.map(imageToCss),
      calibrating: !frameRef.current.toImage,
      xIn: frameRef.current.xIn,
      yIn: frameRef.current.yIn,
      pockets,
      selectedId: shot?.pocket.id ?? bank?.pocket.id ?? null,
      cue,
      objectBall,
      extras,
      shot,
      bank: mode === "bank" ? bank : null,
      viewW: cssW,
      viewH: cssH,
    });
  }
  paintRef.current = paint;

  function mediaSize() {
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
    const edge = projectTable({ x: at.x + BALL_RADIUS_IN * 2.35, y: at.y });
    if (!center || !edge || !Number.isFinite(center.x) || !Number.isFinite(edge.x)) return 44;
    return Math.max(44, Math.hypot(edge.x - center.x, edge.y - center.y));
  }

  function hitBall(x: number, y: number): Drag | null {
    const marks: { drag: Drag; at: Vec2 }[] = [];
    if (cue) marks.push({ drag: { kind: "cue" }, at: cue });
    if (objectBall) marks.push({ drag: { kind: "object" }, at: objectBall });
    extras.forEach((ball, index) => marks.push({ drag: { kind: "extra", index }, at: ball }));
    let best: { drag: Drag; distance: number } | null = null;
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
  }

  function hitCorner(x: number, y: number): number | null {
    let bestIndex: number | null = null;
    let bestDistance = 44;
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
    const corner = hitCorner(point.x, point.y);
    pointerRef.current = {
      id: event.pointerId,
      x: point.x,
      y: point.y,
      moved: false,
      drag: null,
      grab: corner != null ? { kind: "corner", index: corner } : calibrated ? hitBall(point.x, point.y) : null,
    };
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
    if (Math.hypot(point.x - pointer.x, point.y - pointer.y) > 14) pointer.moved = true;
    if (pointer.moved && !pointer.drag && pointer.grab) {
      pointer.drag = pointer.grab;
      remember();
    }
    if (!pointer.drag) return;
    if (pointer.drag.kind === "corner") {
      const image = cssToImage(point.x, point.y, true);
      if (!image) return;
      const index = pointer.drag.index;
      setCorners((list) => list.map((corner, i) => (i === index ? image : corner)));
      return;
    }
    const offset = event.pointerType === "touch" ? 46 : 0;
    const table = cssToTable(point.x, point.y - offset);
    if (!table) return;
    const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
    if (pointer.drag.kind === "cue") setCue(next);
    else if (pointer.drag.kind === "object") setObjectBall(next);
    else if (pointer.drag.kind === "extra") {
      const index = pointer.drag.index;
      setExtras((list) => list.map((ball, i) => (i === index ? next : ball)));
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    const pinch = pinchRef.current;
    const wasPinch = (pinch?.pointers.size ?? 0) >= 2;
    pinch?.pointers.delete(event.pointerId);
    if (pinch && pinch.pointers.size === 0) pinchRef.current = null;
    const pointer = pointerRef.current;
    if (pointer?.id === event.pointerId) pointerRef.current = null;
    if (wasPinch || !pointer || pointer.id !== event.pointerId) return;
    const point = localPoint(event);
    if (pointer.moved && pointer.drag) return;
    if (!calibrated) {
      if (pointer.drag?.kind === "corner") return;
      const image = cssToImage(point.x, point.y);
      if (!image || cornersRef.current.length >= 4) return;
      setCorners((list) => (list.length >= 4 ? list : [...list, image]));
      return;
    }
    if (pointer.grab?.kind === "corner") return;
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
      const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
      setExtras((list) => [...list, next].slice(0, 6));
      return;
    }
    const target = tapTarget(step, cueRef.current != null, lockedRef.current);
    if (target === "pocket") {
      const pocket = hitPocket(point.x, point.y);
      if (!pocket) return;
      remember();
      setPocketId(pocket);
      setRailId("auto");
      return;
    }
    if (target === "object" && cueRef.current) {
      const cueAt = projectTable(cueRef.current);
      if (cueAt && Math.hypot(cueAt.x - point.x, cueAt.y - point.y) < ballHitRadius(cueRef.current)) return;
    }
    const table = cssToTable(point.x, point.y);
    if (!table) return;
    const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
    remember();
    if (target === "cue") setCue(next);
    else setObjectBall(next);
    if (!lockedRef.current) setTool(stepAfterPlace(target));
  }

  function cleanFrame(): HTMLCanvasElement | null {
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

  function toggleFreeze() {
    if (frozenRef.current) {
      frozenRef.current = false;
      setFrozen(false);
      videoRef.current?.play().catch(() => {});
      return;
    }
    const copy = cleanFrame();
    if (!copy) return;
    snapRef.current = copy;
    frozenRef.current = true;
    videoRef.current?.pause();
    setFrozen(true);
  }

  async function onDetect() {
    if (!mapping) {
      setDetectNote("Calibrate the four corners first.");
      return;
    }
    setDetecting(true);
    setDetectNote("");
    await new Promise((resolve) => setTimeout(resolve, 40));
    try {
      const frame = cleanFrame();
      if (!frame) {
        setDetectNote("The picture isn't ready yet.");
        return;
      }
      const ctx = frame.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      const pixels = ctx.getImageData(0, 0, frame.width, frame.height);
      const raster: Raster = { width: frame.width, height: frame.height, data: pixels.data };
      const radius = ballRadiusPx(mapping.toImage, view.xIn, view.yIn);
      const found = detectBalls(raster, corners, radius);
      const placed: Vec2[] = [];
      const seen: Vec2[] = [];
      const ranked = [...found].sort((a, b) => Number(b.cueLikely) - Number(a.cueLikely) || b.luma - a.luma);
      for (const ball of ranked) {
        const table = applyH(mapping.toTable, ball.image);
        if (!Number.isFinite(table.x) || table.x < 0 || table.y < 0 || table.x > view.xIn || table.y > view.yIn) {
          continue;
        }
        const next = clampToTable(table, view.xIn, view.yIn);
        if (seen.some((other) => dist(other, next) < BALL_RADIUS_IN * 1.4)) continue;
        seen.push(next);
        placed.push(next);
      }
      if (placed.length === 0) {
        setDetectNote("Nothing round stood out. Tap the cue ball yourself.");
        return;
      }
      setCue(placed[0] ?? null);
      setObjectBall(placed[1] ?? null);
      setExtras(placed.slice(2, 6));
      setPocketId("auto");
      setRailId("auto");
      setTool(placed[1] ? "pocket" : "object");
      setStepLocked(false);
      setDetectNote(
        placed.length === 1
          ? "Found one ball and called it the cue. Drag it if that's wrong."
          : `Found ${placed.length}. Drag any ring that missed.`,
      );
    } finally {
      setDetecting(false);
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
      if (frozenRef.current) {
        frozenRef.current = false;
        setFrozen(false);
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

  const coach = !mediaReady
    ? source.kind === "camera"
      ? "Starting the camera…"
      : "Opening the picture…"
    : !calibrated
      ? "Tap the four corner pockets, near-left first."
      : !cue
        ? "Tap the cue ball."
        : !objectBall
          ? "Tap the object ball."
          : (shot?.coaching ?? "");

  const bankIndex = bank ? bankOptions.findIndex((path) => path.rail === bank.rail) + 1 : 0;
  const sentence = bank
    ? `${bank.pocket.name}. Bank off the ${bank.railName.toLowerCase()}. Into rail ${Math.round(bank.intoRailDeg)} degrees. Off rail ${Math.round(bank.offRailDeg)} degrees. ${bank.diamondText}.`
    : shot
      ? `${shot.pocket.name}. ${cutHeadline(shot).deg} ${cutHeadline(shot).rest}, ${cutHeadline(shot).frac}. ${outcomeCopy(shot).text}.`
      : coach;

  return (
    <div className={`session ${stageOnly ? "stage-only" : ""}`} data-ready={shot && mediaReady ? "yes" : "no"} data-testid="session" data-step={tool}>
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
        {!shot && !loadError && coach ? <p className="coach">{coach}</p> : null}
        {frozen ? <p className="hold-chip">Held</p> : null}
        {recording ? <p className="hold-chip" style={{ left: 12, right: "auto" }}>Rec {recordSeconds}s</p> : null}
      </div>
      <Panel
        calibrated={calibrated}
        corners={corners.length}
        calError={calError}
        onUndo={() => setCorners((list) => list.slice(0, -1))}
        onResetCorners={() => setCorners([])}
        filming={filming}
        onFilming={(value) => { setFilming(value); setRailId("auto"); }}
        tableSize={tableSize}
        onTableSize={(value) => { setTableSize(value); setRailId("auto"); }}
        shot={shot}
        hasCue={cue !== null}
        hasObject={objectBall !== null}
        mode={mode}
        onMode={(next) => {
          setMode(next);
          if (next === "bank") setRailId("auto");
        }}
        bank={bank}
        bankIndex={bankIndex}
        bankCount={bankOptions.length}
        onNextRail={() => {
          if (!bank || bankOptions.length < 2) return;
          const index = bankOptions.findIndex((path) => path.rail === bank.rail);
          setRailId(bankOptions[(index + 1) % bankOptions.length].rail);
        }}
        pockets={pockets}
        activePocketId={shot?.pocket.id ?? bank?.pocket.id ?? (pocketId === "auto" ? null : pocketId)}
        onPocket={(id) => { setPocketId(id); setRailId("auto"); }}
        correction={correction}
        onCorrection={setCorrection}
        autoPocket={pocketId === "auto"}
        onAuto={() => {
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
        frozen={frozen}
        onFreeze={toggleFreeze}
        onDetect={onDetect}
        detecting={detecting}
        detectNote={detectNote || (calibrated && source.kind === "camera" ? "If the frame slips off the rails, open setup and switch end or side." : "")}
        recording={recording}
        recordSeconds={recordSeconds}
        onRecord={toggleRecord}
        canRecord={canRecord}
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
                  {size} ft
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
              shifts a few degrees thinner to allow for cut-induced throw. The stun line is still the 90°
              tangent. Pocket widths, spin, and distance are coaching estimates.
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

function fitContain(srcW: number, srcH: number, dstW: number, dstH: number) {
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

function ballRadiusPx(toImage: Mat3, xIn: number, yIn: number) {
  const center = { x: xIn / 2, y: yIn / 2 };
  const origin = applyH(toImage, center);
  let sum = 0;
  for (const deg of [0, 90, 180, 270]) {
    const angle = (deg * Math.PI) / 180;
    const point = applyH(toImage, {
      x: center.x + Math.cos(angle) * BALL_RADIUS_IN,
      y: center.y + Math.sin(angle) * BALL_RADIUS_IN,
    });
    sum += Math.hypot(point.x - origin.x, point.y - origin.y);
  }
  return Math.max(6, sum / 4);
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

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
