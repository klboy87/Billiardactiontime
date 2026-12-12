import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { clothById, cueById, type ClothId, type CueId } from "../catalog";
import { BALL_R, HALF_L, HALF_W, HEAD_STRING, POCKETS, RAILS, type Rail } from "../sim/table";
import type { Ball } from "../sim/types";
import { makeBallTexture, makeCarbon, makeFelt, makeShadowBlob, makeWood } from "./textures";

export type CamMode = "angle" | "top";

export interface Guide {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  ghost: { x: number; z: number } | null;
  tx1: number;
  tz1: number;
  tx2: number;
  tz2: number;
  showTarget: boolean;
  targetColor: string;
  rx1: number;
  rz1: number;
  rx2: number;
  rz2: number;
  showReflect: boolean;
}

export interface CuePose {
  x: number;
  z: number;
  y: number;
  dirX: number;
  dirZ: number;
  gap: number;
  ex: number;
  ey: number;
  visible: boolean;
}

interface CamWish {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  up: THREE.Vector3;
}

function wish(mode: CamMode, aspect: number): CamWish {
  if (mode === "top") {
    const fov = 32;
    const rad = (fov * Math.PI) / 180 / 2;
    const distL = (HALF_L * 2 * 1.34) / (2 * Math.tan(rad));
    const distW = (HALF_W * 2 * 1.46) / (2 * Math.tan(rad) * Math.max(aspect, 0.35));
    return {
      pos: new THREE.Vector3(0, Math.max(distL, distW), 0.02),
      look: new THREE.Vector3(0, 0, 0),
      fov,
      up: new THREE.Vector3(1, 0, 0),
    };
  }
  if (aspect < 0.9) {
    return {
      pos: new THREE.Vector3(-2.05, 2.2, 0.62),
      look: new THREE.Vector3(0.12, 0, -0.03),
      fov: 40,
      up: new THREE.Vector3(0, 1, 0),
    };
  }
  if (aspect < 1.4) {
    return {
      pos: new THREE.Vector3(-1.62, 1.52, 1.22),
      look: new THREE.Vector3(0.08, 0, 0),
      fov: 40,
      up: new THREE.Vector3(0, 1, 0),
    };
  }
  return {
    pos: new THREE.Vector3(-1.7, 1.95, 1.95),
    look: new THREE.Vector3(0.02, 0, 0),
    fov: 38,
    up: new THREE.Vector3(0, 1, 0),
  };
}

function railFrame(rail: Rail, outwardDist: number, y: number): { q: THREE.Quaternion; pos: THREE.Vector3; len: number } {
  const dx = rail.x2 - rail.x1;
  const dz = rail.z2 - rail.z1;
  const len = Math.hypot(dx, dz) || 1;
  const xAxis = new THREE.Vector3(dx / len, 0, dz / len);
  const zAxis = new THREE.Vector3(-rail.nx, 0, -rail.nz);
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
  const pos = new THREE.Vector3(
    (rail.x1 + rail.x2) / 2 + zAxis.x * outwardDist,
    y,
    (rail.z1 + rail.z2) / 2 + zAxis.z * outwardDist,
  );
  return { q, pos, len };
}

function layoutLine(mesh: THREE.Mesh, x1: number, z1: number, x2: number, z2: number, y: number): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.02) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
  mesh.scale.set(len, 1, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(dx / len, 0, dz / len));
}

export interface World {
  resize(): void;
  render(): void;
  sync(balls: Ball[]): void;
  setCloth(id: ClothId): void;
  setCue(id: CueId): void;
  setCamera(mode: CamMode): void;
  updateCamera(dt: number): void;
  setCuePose(pose: CuePose): void;
  setGuides(g: Guide | null): void;
  setRing(x: number, z: number, ok: boolean, visible: boolean): void;
  pointerToTable(clientX: number, clientY: number): { x: number; z: number } | null;
  settled: boolean;
}

export function createWorld(canvas: HTMLCanvasElement): World {
  RectAreaLightUniformsLib.init();
  const mobile = Math.min(window.innerWidth, window.innerHeight) < 760;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x070b10, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0c1218, 11, 22);
  const camera = new THREE.PerspectiveCamera(37, 1, 0.05, 40);

  const env = buildEnv(renderer);
  scene.environment = env;

  const hemi = new THREE.HemisphereLight(0xd4e0ee, 0x5a4636, 0.55);
  scene.add(hemi);
  scene.add(new THREE.AmbientLight(0xfff3e0, 0.16));
  const dir = new THREE.DirectionalLight(0xfff1d8, 3.1);
  dir.position.set(0.4, 3.8, 0.28);
  dir.castShadow = true;
  const shadow = mobile ? 1024 : 2048;
  dir.shadow.mapSize.set(shadow, shadow);
  const extent = 1.9;
  dir.shadow.camera.left = -extent;
  dir.shadow.camera.right = extent;
  dir.shadow.camera.top = extent;
  dir.shadow.camera.bottom = -extent;
  dir.shadow.camera.near = 0.5;
  dir.shadow.camera.far = 9;
  dir.shadow.bias = -0.00018;
  dir.shadow.normalBias = 0.03;
  dir.shadow.camera.updateProjectionMatrix();
  scene.add(dir);
  scene.add(dir.target);

  const rect = new THREE.RectAreaLight(0xfff4e2, 9, 1.7, 0.42);
  rect.position.set(0, 1.7, 0);
  rect.lookAt(0, 0, 0);
  scene.add(rect);

  const woodMap = makeWood();
  const carbonMap = makeCarbon();
  const cloth = clothById("blue");
  const felt = makeFelt(cloth.color);
  const feltMat = new THREE.MeshPhysicalMaterial({
    map: felt.map,
    normalMap: felt.normal,
    roughnessMap: felt.rough,
    roughness: 0.84,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(cloth.sheen),
    envMapIntensity: 0.08,
  });
  const cushionMat = new THREE.MeshPhysicalMaterial({
    map: felt.map,
    normalMap: felt.normal,
    roughness: 0.78,
    metalness: 0,
    color: new THREE.Color(cloth.color).multiplyScalar(0.72),
    sheen: 0.45,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(cloth.sheen),
  });
  const woodMat = new THREE.MeshPhysicalMaterial({
    map: woodMap,
    color: new THREE.Color("#6a3a22"),
    roughness: 0.46,
    metalness: 0.04,
    clearcoat: 0.35,
    clearcoatRoughness: 0.4,
    envMapIntensity: 0.35,
  });
  woodMap.repeat.set(1.5, 0.4);
  const apronMat = woodMat.clone();
  apronMat.color = new THREE.Color("#4a2818");
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1a0d09, roughness: 0.72, metalness: 0.02 });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x3c4248, roughness: 0.7, metalness: 0.08 });

  buildRoom(scene, woodMap);
  buildTable(scene, feltMat, cushionMat, woodMat, apronMat, leatherMat, slateMat);
  const lamp = buildLamp(scene);

  const sphere = new THREE.SphereGeometry(BALL_R, 48, 32);
  sphere.rotateY(Math.PI);
  const ballMeshes: THREE.Mesh[] = [];
  const blobs: THREE.Mesh[] = [];
  const blobMap = makeShadowBlob();
  const blobGeo = new THREE.PlaneGeometry(BALL_R * 2.5, BALL_R * 2.5);
  for (let id = 0; id < 16; id++) {
    const mat = new THREE.MeshPhysicalMaterial({
      map: makeBallTexture(id),
      roughness: id === 0 ? 0.16 : 0.2,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.15,
      envMapIntensity: 0.9,
      envMap: env,
    });
    const mesh = new THREE.Mesh(sphere, mat);
    mesh.castShadow = true;
    mesh.position.y = BALL_R;
    scene.add(mesh);
    ballMeshes.push(mesh);
    const blob = new THREE.Mesh(
      blobGeo,
      new THREE.MeshBasicMaterial({ map: blobMap, transparent: true, depthWrite: false, toneMapped: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.004;
    blob.renderOrder = 1;
    scene.add(blob);
    blobs.push(blob);
  }

  const cue = buildCue(carbonMap, woodMap);
  scene.add(cue.group);

  const guideMat = new THREE.MeshBasicMaterial({ color: 0xfff4d2, transparent: true, opacity: 0.92, depthWrite: false });
  const targetMat = new THREE.MeshBasicMaterial({ color: 0xf0d01a, transparent: true, opacity: 0.85, depthWrite: false });
  const reflectMat = new THREE.MeshBasicMaterial({ color: 0xc5d4e4, transparent: true, opacity: 0.35, depthWrite: false });
  const guide = new THREE.Mesh(new THREE.BoxGeometry(1, 0.003, 0.008), guideMat);
  const target = new THREE.Mesh(new THREE.BoxGeometry(1, 0.003, 0.006), targetMat);
  const reflect = new THREE.Mesh(new THREE.BoxGeometry(1, 0.003, 0.005), reflectMat);
  for (const m of [guide, target, reflect]) {
    m.renderOrder = 2;
    m.frustumCulled = false;
    scene.add(m);
  }
  const ghost = new THREE.Mesh(
    sphere,
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.36,
      roughness: 0.05,
      clearcoat: 1,
      depthWrite: false,
      envMap: env,
      envMapIntensity: 0.6,
    }),
  );
  ghost.renderOrder = 3;
  scene.add(ghost);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(BALL_R * 1.35, 0.0035, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xf3c34a }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.visible = false;
  scene.add(ring);

  let mode: CamMode = "angle";
  let targetCam = wish("angle", 1);
  const look = new THREE.Vector3();
  let settled = false;

  function applyCloth(id: ClothId): void {
    const spec = clothById(id);
    const maps = makeFelt(spec.color);
    feltMat.map = maps.map;
    feltMat.normalMap = maps.normal;
    feltMat.roughnessMap = maps.rough;
    feltMat.sheenColor = new THREE.Color(spec.sheen);
    feltMat.needsUpdate = true;
    cushionMat.map = maps.map;
    cushionMat.normalMap = maps.normal;
    cushionMat.color = new THREE.Color(spec.color).multiplyScalar(0.72);
    cushionMat.sheenColor = new THREE.Color(spec.sheen);
    cushionMat.needsUpdate = true;
  }

  function resize(): void {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    targetCam = wish(mode, aspect);
    camera.fov = targetCam.fov;
    camera.updateProjectionMatrix();
  }

  function setCamera(next: CamMode): void {
    mode = next;
    lamp.visible = next !== "top";
    resize();
    settled = false;
  }

  function updateCamera(dt: number): void {
    const k = 1 - Math.exp(-10 * dt);
    camera.up.copy(targetCam.up);
    camera.position.lerp(targetCam.pos, k);
    look.lerp(targetCam.look, k);
    camera.lookAt(look);
    if (Math.abs(camera.fov - targetCam.fov) > 0.05) {
      camera.fov += (targetCam.fov - camera.fov) * k;
      camera.updateProjectionMatrix();
    }
    settled = camera.position.distanceTo(targetCam.pos) < 0.02;
  }

  resize();
  camera.position.copy(targetCam.pos);
  look.copy(targetCam.look);
  camera.up.copy(targetCam.up);
  camera.lookAt(look);
  settled = true;

  return {
    resize,
    render: () => renderer.render(scene, camera),
    get settled() {
      return settled;
    },
    pointerToTable(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
      return { x: hit.x, z: hit.z };
    },
    sync(balls: Ball[]) {
      for (const b of balls) {
        const mesh = ballMeshes[b.id];
        const blob = blobs[b.id];
        mesh.visible = !b.pocketed;
        blob.visible = !b.pocketed && b.y > 0;
        if (!mesh.visible) continue;
        mesh.position.set(b.x, b.y, b.z);
        mesh.quaternion.set(b.qx, b.qy, b.qz, b.qw);
        blob.position.set(b.x, 0.004 + Math.max(0, -b.y) * 0.02, b.z);
        const fade = b.falling ? Math.max(0, b.y / BALL_R) : 1;
        (blob.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
      }
    },
    setCloth: applyCloth,
    setCue: (id) => cue.apply(id),
    setCamera,
    updateCamera,
    setCuePose(pose: CuePose) {
      cue.group.visible = pose.visible;
      if (!pose.visible) return;
      const sideX = -pose.dirZ;
      const sideZ = pose.dirX;
      const tipX = pose.x - pose.dirX * pose.gap + sideX * pose.ex * BALL_R * 0.5;
      const tipZ = pose.z - pose.dirZ * pose.gap + sideZ * pose.ex * BALL_R * 0.5;
      const tipY = pose.y + pose.ey * BALL_R * 0.5;
      cue.group.position.set(tipX, tipY, tipZ);
      // Object3D.lookAt points +Z at the target. The stick mesh is built along
      // local -Z, so aim +Z down the shot and the shaft trails behind the ball.
      cue.group.lookAt(tipX + pose.dirX, tipY - 0.05, tipZ + pose.dirZ);
    },
    setGuides(g: Guide | null) {
      if (!g) {
        guide.visible = target.visible = reflect.visible = ghost.visible = false;
        return;
      }
      layoutLine(guide, g.x1, g.z1, g.x2, g.z2, 0.008);
      target.visible = g.showTarget;
      if (g.showTarget) {
        targetMat.color.set(g.targetColor);
        layoutLine(target, g.tx1, g.tz1, g.tx2, g.tz2, 0.008);
      }
      reflect.visible = g.showReflect;
      if (g.showReflect) layoutLine(reflect, g.rx1, g.rz1, g.rx2, g.rz2, 0.008);
      ghost.visible = !!g.ghost;
      if (g.ghost) ghost.position.set(g.ghost.x, BALL_R, g.ghost.z);
    },
    setRing(x, z, ok, visible) {
      ring.visible = visible;
      ring.position.set(x, 0.008, z);
      (ring.material as THREE.MeshBasicMaterial).color.set(ok ? 0xf3c34a : 0xe23a32);
    },
  };
}

function buildEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x12161c);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.72), new THREE.MeshBasicMaterial({ color: 0xfff6e4 }));
  panel.position.set(0, 1.7, 0);
  panel.lookAt(0, 0, 0);
  envScene.add(panel);
  const bounce = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0x6d5338 }));
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = -0.4;
  envScene.add(bounce);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(envScene, 0.03).texture;
  pmrem.dispose();
  return tex;
}

function buildRoom(scene: THREE.Scene, woodMap: THREE.Texture): void {
  const floorMap = woodMap.clone();
  floorMap.repeat.set(5, 5);
  floorMap.needsUpdate = true;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshStandardMaterial({ map: floorMap, color: 0x2a1c12, roughness: 0.86, metalness: 0.02 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.7;
  floor.receiveShadow = true;
  scene.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x10161e, roughness: 1 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), wallMat);
  back.position.set(0, 1.4, -4.2);
  scene.add(back);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(12, 5), wallMat);
  side.position.set(-4.6, 1.4, 0);
  side.rotation.y = Math.PI / 2;
  scene.add(side);
  for (const x of [-2.4, 2.4]) {
    const sconce = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe1b0 }),
    );
    sconce.position.set(x, 1.7, -4.05);
    scene.add(sconce);
    const p = new THREE.PointLight(0xffd7a2, 0.35, 4, 2);
    p.position.copy(sconce.position);
    scene.add(p);
  }
}

function buildTable(
  scene: THREE.Scene,
  felt: THREE.Material,
  cushion: THREE.Material,
  wood: THREE.Material,
  apron: THREE.Material,
  leather: THREE.Material,
  slate: THREE.Material,
): void {
  const bed = new THREE.Mesh(new THREE.BoxGeometry(HALF_L * 2 + 0.02, 0.028, HALF_W * 2 + 0.02), felt);
  bed.position.y = -0.014;
  bed.receiveShadow = true;
  scene.add(bed);
  const slateBed = new THREE.Mesh(new THREE.BoxGeometry(HALF_L * 2 + 0.08, 0.02, HALF_W * 2 + 0.08), slate);
  slateBed.position.y = -0.036;
  slateBed.receiveShadow = true;
  scene.add(slateBed);

  const line = new THREE.Mesh(
    new THREE.BoxGeometry(0.004, 0.001, HALF_W * 2 - 0.04),
    new THREE.MeshBasicMaterial({ color: 0x081018, transparent: true, opacity: 0.28 }),
  );
  line.position.set(HEAD_STRING, 0.001, 0);
  scene.add(line);
  const spotGeo = new THREE.CircleGeometry(0.011, 16);
  for (const x of [(-HALF_L + HEAD_STRING) / 2, 0, HALF_L / 2]) {
    const spot = new THREE.Mesh(spotGeo, new THREE.MeshBasicMaterial({ color: 0xd7e4f5, transparent: true, opacity: 0.28 }));
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(x, 0.0015, 0);
    scene.add(spot);
  }

  for (const rail of RAILS) {
    const cush = railFrame(rail, 0.02, 0.02);
    const cMesh = new THREE.Mesh(new THREE.BoxGeometry(cush.len, 0.036, 0.04), cushion);
    cMesh.quaternion.copy(cush.q);
    cMesh.position.copy(cush.pos);
    cMesh.castShadow = true;
    cMesh.receiveShadow = true;
    scene.add(cMesh);
    const noseF = railFrame(rail, 0.002, 0.034);
    const noseGeo = new THREE.CylinderGeometry(0.0075, 0.0075, noseF.len * 0.98, 12);
    noseGeo.rotateZ(Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, cushion);
    nose.quaternion.copy(noseF.q);
    nose.position.copy(noseF.pos);
    nose.castShadow = true;
    scene.add(nose);
    const woodF = railFrame(rail, 0.094, 0.046);
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(woodF.len, 0.078, 0.108), wood);
    wMesh.quaternion.copy(woodF.q);
    wMesh.position.copy(woodF.pos);
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    scene.add(wMesh);
  }

  const diamond = new THREE.Shape();
  diamond.moveTo(0, 0.016);
  diamond.lineTo(0.006, 0);
  diamond.lineTo(0, -0.016);
  diamond.lineTo(-0.006, 0);
  const dGeo = new THREE.ShapeGeometry(diamond);
  dGeo.rotateX(-Math.PI / 2);
  const dMat = new THREE.MeshPhysicalMaterial({
    color: 0xf6f1e6,
    roughness: 0.18,
    metalness: 0.05,
    clearcoat: 0.6,
    emissive: 0x2a2418,
    emissiveIntensity: 0.15,
  });
  const placeDiamond = (x: number, z: number) => {
    const m = new THREE.Mesh(dGeo, dMat);
    m.position.set(x, 0.086, z);
    scene.add(m);
  };
  for (const x of [-0.952, -0.635, -0.317, 0.317, 0.635, 0.952]) {
    placeDiamond(x, HALF_W + 0.1);
    placeDiamond(x, -(HALF_W + 0.1));
  }
  for (const z of [-0.317, 0, 0.317]) {
    placeDiamond(HALF_L + 0.1, z);
    placeDiamond(-(HALF_L + 0.1), z);
  }

  for (const p of POCKETS) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.18, 22), new THREE.MeshStandardMaterial({ color: 0x070504, roughness: 1, side: THREE.BackSide }));
    well.position.set(p.x, -0.09, p.z);
    scene.add(well);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.04, 16), new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(p.x, -0.175, p.z);
    scene.add(floor);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.008, 8, 20), leather);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(p.x, 0.006, p.z);
    scene.add(rim);
  }

  const skirtY = -0.08;
  const skirtH = 0.12;
  const outerX = HALF_L + 0.16;
  const outerZ = HALF_W + 0.16;
  const skirts = [
    new THREE.Mesh(new THREE.BoxGeometry(outerX * 2 + 0.08, skirtH, 0.045), apron),
    new THREE.Mesh(new THREE.BoxGeometry(outerX * 2 + 0.08, skirtH, 0.045), apron),
    new THREE.Mesh(new THREE.BoxGeometry(0.045, skirtH, outerZ * 2), apron),
    new THREE.Mesh(new THREE.BoxGeometry(0.045, skirtH, outerZ * 2), apron),
  ];
  skirts[0].position.set(0, skirtY, outerZ);
  skirts[1].position.set(0, skirtY, -outerZ);
  skirts[2].position.set(outerX, skirtY, 0);
  skirts[3].position.set(-outerX, skirtY, 0);
  for (const s of skirts) {
    s.castShadow = true;
    scene.add(s);
  }
  const legGeo = new THREE.BoxGeometry(0.075, 0.62, 0.075);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, apron);
      leg.position.set(sx * (outerX - 0.04), -0.38, sz * (outerZ - 0.04));
      leg.castShadow = true;
      scene.add(leg);
    }
  }
}

function buildLamp(scene: THREE.Scene): THREE.Group {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2e22, roughness: 0.5, metalness: 0.25 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc6a15a, roughness: 0.32, metalness: 0.62 });
  const rails = [
    new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.045, 0.035), frameMat),
    new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.045, 0.035), frameMat),
    new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.4), frameMat),
    new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.4), frameMat),
  ];
  rails[0].position.set(0, 1.78, 0.19);
  rails[1].position.set(0, 1.78, -0.19);
  rails[2].position.set(0.71, 1.78, 0);
  rails[3].position.set(-0.71, 1.78, 0);
  for (const r of rails) g.add(r);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.01, 0.42), brass);
  trim.position.y = 1.755;
  g.add(trim);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.3), new THREE.MeshBasicMaterial({ color: 0xfff6e4 }));
  glow.rotation.x = Math.PI / 2;
  glow.position.y = 1.76;
  g.add(glow);
  for (const x of [-0.46, 0.46]) {
    const chain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.55, 6),
      new THREE.MeshStandardMaterial({ color: 0x8d8d92, metalness: 0.8, roughness: 0.3 }),
    );
    chain.position.set(x, 2.08, 0);
    g.add(chain);
  }
  scene.add(g);
  return g;
}

interface CueRig {
  group: THREE.Group;
  apply(id: CueId): void;
}

function buildCue(carbonMap: THREE.Texture, woodMap: THREE.Texture): CueRig {
  const group = new THREE.Group();
  const woodish = (color: string) =>
    new THREE.MeshPhysicalMaterial({
      map: woodMap,
      color: new THREE.Color(color),
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.4,
      clearcoatRoughness: 0.35,
    });
  const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.48, 18), woodish("#c4893c"));
  const wrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0145, 0.014, 0.22, 18),
    new THREE.MeshStandardMaterial({ color: 0x6b3a22, roughness: 0.85 }),
  );
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.007, 0.78, 18), woodish("#e4c48a"));
  const ferrule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0056, 0.0055, 0.02, 16),
    new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.35 }),
  );
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0052, 0.0054, 0.01, 16),
    new THREE.MeshStandardMaterial({ color: 0xd8c4a4, roughness: 0.7 }),
  );
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0136, 0.0136, 0.012, 16),
    new THREE.MeshStandardMaterial({ color: 0xd4af67, metalness: 0.75, roughness: 0.28 }),
  );
  const parts = [butt, wrap, shaft, ferrule, tip, ring];
  const centers = [-1.12, -0.98, -0.45, -0.03, -0.008, -0.86];
  parts.forEach((mesh, i) => {
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.z = centers[i];
    mesh.castShadow = true;
    group.add(mesh);
  });
  const apply = (id: CueId) => {
    const spec = cueById(id);
    const buttMat = butt.material as THREE.MeshPhysicalMaterial;
    const shaftMat = shaft.material as THREE.MeshPhysicalMaterial;
    buttMat.color.set(spec.butt);
    buttMat.map = spec.carbon ? carbonMap : woodMap;
    shaftMat.color.set(spec.carbon ? "#ffffff" : spec.shaft);
    shaftMat.map = spec.carbon ? carbonMap : woodMap;
    shaftMat.roughness = spec.carbon ? 0.28 : 0.4;
    (wrap.material as THREE.MeshStandardMaterial).color.set(spec.wrap);
    (tip.material as THREE.MeshStandardMaterial).color.set(spec.tip);
    (ring.material as THREE.MeshStandardMaterial).color.set(spec.ring);
  };
  apply("maple");
  return { group, apply };
}
