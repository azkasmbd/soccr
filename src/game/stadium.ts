import * as THREE from 'three';
import { GoalNetCloth } from './netCloth';
import { FW, FH, GD, GH, GW, HH, PBH, PBT } from './physics';
import { C, type ShadowQuality, type StadiumMood, type TextureDetail } from './types';

const WS = 0.04;
const PBW = C.field.pbw;
const PSPOT = 148;
const PR = 7.5;

export interface StadiumGraphicsOptions {
  shadowQual: ShadowQuality;
  texDetail: TextureDetail;
  isSoftwareGl: boolean;
  maxAniso: number;
  maxTexSize?: number;
  shadowResOverride?: number;
  shadowBiasOverride?: number;
  shadowRadiusOverride?: number;
  anisoOverride?: number;
}

export interface StadiumBetaVisualOptions {
  enabled: boolean;
  keyLightInt: number;
  grassMode: 'auto' | 'dry' | 'wet';
  grassRoughness: number;
  grassNormal: number;
  siSurface: 'dry_grass' | 'wet_grass';
  mood: StadiumMood;
}

export interface StadiumBundle {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  rim: THREE.DirectionalLight;
  floodCones: THREE.Mesh[];
  floodBulbs: THREE.Mesh[];
  adBoards: THREE.Mesh[];
  flags: THREE.Mesh[];
  netMeshes: [THREE.Mesh, THREE.Mesh];
  netBasePos: [Float32Array, Float32Array];
  crowd: THREE.InstancedMesh;
  crowdData: { x: number; y: number; z: number; ph: number; sy: number }[];
  applyMood: (mood: StadiumMood) => void;
  applyGraphics: (opts: StadiumGraphicsOptions) => void;
  applyBetaVisuals: (opts: StadiumBetaVisualOptions) => void;
  flashGoal: (colorHex: number) => void;
  stepNetCloth: (dt: number, t: number, ballX: number, ballY: number, ballZ: number, ballVx: number, ballVy: number, ballVz: number, ballR: number) => void;
  pulseGoalNet: (goalIdx: 0 | 1, wx: number, wy: number, wz: number, dirX: number, strength: number) => void;
  updateAtmosphere: (t: number, cheer: number) => void;
  updateOcclusion: (camX: number, camY: number, camZ: number, targetX: number, targetZ: number, camPreset: string) => void;
}

function getTargetAniso(texDetail: TextureDetail, maxAniso: number): number {
  const safeMax = Math.max(1, maxAniso || 4);
  if (texDetail === 'Std') return Math.min(2, safeMax);
  if (texDetail === 'Sharp') return Math.min(8, safeMax);
  return Math.min(16, safeMax);
}

function createPitchTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  // Crisp 2048x1280 UEFA-grade ryegrass diffuse map (stays sharp at both wide Broadcast & low Dynamic Tele angles)
  const W = 2048;
  const H = 1280;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;

  // Deep authentic mowed ryegrass stripes
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i & 1 ? '#206338' : '#164b29';
    g.fillRect(i * (W / 16), 0, W / 16 + 1, H);
  }
  // Cross-cut sheen bands
  for (let j = 0; j < 10; j++) {
    g.fillStyle = j & 1 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.036)';
    g.fillRect(0, j * (H / 10), W, H / 10);
  }
  // Subtle mower brush micro-stripes
  for (let y = 0; y < H; y += 4) {
    g.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.018)';
    g.fillRect(0, y, W, 1.5);
  }

  // Deterministic pseudo-random grass-blade grain (sharp, rich, never muddy)
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 34000; i++) {
    const px = rnd() * W;
    const py = rnd() * H;
    const mod = i % 6;
    if (mod === 0) {
      g.fillStyle = 'rgba(196,228,176,0.052)';
      g.fillRect(px, py, 1.5, 3);
    } else if (mod === 1) {
      g.fillStyle = 'rgba(132,122,70,0.045)';
      g.fillRect(px, py, 2, 1.5);
    } else if (mod === 2) {
      g.fillStyle = 'rgba(5,22,10,0.11)';
      g.fillRect(px, py, 2, 3);
    } else if (mod === 3) {
      g.fillStyle = 'rgba(42,112,56,0.07)';
      g.fillRect(px, py, 1.5, 2.5);
    } else {
      g.fillStyle = 'rgba(14,44,22,0.075)';
      g.fillRect(px, py, 2, 2);
    }
  }

  // Subtle turf wear patches near goalmouths, penalty spots & center circle
  const sx = W / FW;
  const sy = H / FH;
  const wear = (x: number, y: number, r: number, a = 0.16) => {
    const gr = g.createRadialGradient(x, y, 6, x, y, r);
    gr.addColorStop(0, `rgba(116,96,52,${a})`);
    gr.addColorStop(0.55, `rgba(92,84,46,${a * 0.45})`);
    gr.addColorStop(1, 'rgba(92,84,46,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  wear(84, H / 2, 132, 0.25);
  wear(W - 84, H / 2, 132, 0.25);
  wear(W / 2, H / 2, 68, 0.14);
  wear(PSPOT * sx, H / 2, 34, 0.2);
  wear(W - PSPOT * sx, H / 2, 34, 0.2);

  // Crisp realistic off-white chalk markings
  g.strokeStyle = 'rgba(242, 246, 240, 0.92)';
  g.fillStyle = 'rgba(242, 246, 240, 0.95)';
  g.lineWidth = 8.4;

  g.strokeRect(10, 10, W - 20, H - 20);
  // Technical-area coaching boxes along north touchline edge
  g.save();
  g.strokeStyle = 'rgba(255, 255, 255, 0.56)';
  g.lineWidth = 3.8;
  g.setLineDash([12, 8]);
  g.strokeRect(600, 2, 260, 22);
  g.strokeRect(1188, 2, 260, 22);
  g.restore();

  // Halfway line
  g.beginPath();
  g.moveTo(W / 2, 10);
  g.lineTo(W / 2, H - 10);
  g.stroke();
  // Center circle & spot
  g.beginPath();
  g.arc(W / 2, H / 2, 110 * sx, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, H / 2, 11.5, 0, Math.PI * 2);
  g.fill();

  // Penalty boxes
  g.strokeRect(10, PBT * sy, PBW * sx, PBH * sy);
  g.strokeRect(W - 10 - PBW * sx, PBT * sy, PBW * sx, PBH * sy);

  // Six-yard boxes
  const gbw = 82 * sx;
  const gbh = (GW + 78) * sy;
  g.strokeRect(10, H / 2 - gbh / 2, gbw, gbh);
  g.strokeRect(W - 10 - gbw, H / 2 - gbh / 2, gbw, gbh);

  // Penalty spots & D-arcs
  g.beginPath();
  g.arc(PSPOT * sx, H / 2, 9.2, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(W - PSPOT * sx, H / 2, 9.2, 0, Math.PI * 2);
  g.fill();

  const arcA = Math.acos((PBW - PSPOT) / 92);
  g.beginPath();
  g.arc(PSPOT * sx, H / 2, 92 * sx, -arcA, arcA);
  g.stroke();
  g.beginPath();
  g.arc(W - PSPOT * sx, H / 2, 92 * sx, Math.PI - arcA, Math.PI + arcA);
  g.stroke();

  // Corner arcs
  const cr = 32;
  g.beginPath();
  g.arc(10, 10, cr, 0, Math.PI / 2);
  g.stroke();
  g.beginPath();
  g.arc(W - 10, 10, cr, Math.PI / 2, Math.PI);
  g.stroke();
  g.beginPath();
  g.arc(10, H - 10, cr, -Math.PI / 2, 0);
  g.stroke();
  g.beginPath();
  g.arc(W - 10, H - 10, cr, Math.PI, Math.PI * 1.5);
  g.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAniso);

  // Tiled 512x512 tangent-space grass normal map (linear colorSpace!)
  const NS = 256;
  const hData = new Float32Array(NS * NS);
  let nSeed = 4242;
  const nRnd = () => {
    nSeed = (nSeed * 16807) % 2147483647;
    return (nSeed - 1) / 2147483646;
  };
  for (let i = 0; i < NS * NS; i++) {
    const x = i % NS;
    const y = (i / NS) | 0;
    const mower = Math.sin((y / NS) * Math.PI * 2 * 16) * 0.14;
    const blade = (nRnd() - 0.5) * 0.86;
    const tuft = Math.sin(x * 0.35 + y * 0.12) * 0.08;
    hData[i] = mower + blade + tuft;
  }
  const nc = document.createElement('canvas');
  nc.width = NS;
  nc.height = NS;
  const ng = nc.getContext('2d')!;
  const nImg = ng.createImageData(NS, NS);
  const strength = 1.9;
  for (let y = 0; y < NS; y++) {
    const ym = (y - 1 + NS) % NS;
    const yp = (y + 1) % NS;
    for (let x = 0; x < NS; x++) {
      const xm = (x - 1 + NS) % NS;
      const xp = (x + 1) % NS;
      const dx = (hData[y * NS + xp] - hData[y * NS + xm]) * strength;
      const dy = (hData[yp * NS + x] - hData[ym * NS + x]) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const off = (y * NS + x) * 4;
      nImg.data[off] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[off + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[off + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[off + 3] = 255;
    }
  }
  ng.putImageData(nImg, 0, 0);
  const normalMap = new THREE.CanvasTexture(nc);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(18, 11);
  normalMap.anisotropy = Math.min(8, maxAniso);

  // Linear roughnessMap: dewy mow-stripe sheen variation (0.76..0.96, authentic matte turf with subtle light play)
  const rc = document.createElement('canvas');
  rc.width = 512;
  rc.height = 320;
  const rg = rc.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    const v = i & 1 ? 208 : 232; // ~0.81 vs ~0.91 roughness
    rg.fillStyle = `rgb(${v},${v},${v})`;
    rg.fillRect(i * 32, 0, 33, 320);
  }
  for (let i = 0; i < 5200; i++) {
    const v = 196 + Math.floor(nRnd() * 48);
    rg.fillStyle = `rgba(${v},${v},${v},0.35)`;
    rg.fillRect(nRnd() * 512, nRnd() * 320, 2, 2);
  }
  // Slightly drier (rougher) worn goalmouths & penalty spots
  const drySpot = (x: number, y: number, r: number) => {
    const gr = rg.createRadialGradient(x, y, 3, x, y, r);
    gr.addColorStop(0, 'rgba(248,248,248,0.85)');
    gr.addColorStop(1, 'rgba(248,248,248,0)');
    rg.fillStyle = gr;
    rg.beginPath();
    rg.arc(x, y, r, 0, Math.PI * 2);
    rg.fill();
  };
  drySpot(22, 160, 36);
  drySpot(490, 160, 36);
  drySpot(256, 160, 18);

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.anisotropy = Math.min(8, maxAniso);

  return { map, normalMap, roughnessMap };
}

function createBallMaps(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = 512;
  bc.height = 256;
  const bg = bc.getContext('2d')!;

  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 512, 256);
  bg.fillStyle = '#d4d4d4';
  bg.fillRect(0, 0, 512, 256);

  // Subtle leather pebble grain
  for (let i = 0; i < 4200; i++) {
    const px = (i * 73) % 512;
    const py = ((i * 197) + ((i * 13) % 31)) % 256;
    g.fillStyle = i & 1 ? 'rgba(15,23,42,0.035)' : 'rgba(255,255,255,0.06)';
    g.fillRect(px, py, 2, 2);
  }

  // Modern tournament geometric star panels + recessed seam lines
  const pts: [number, number][] = [
    [64, 64],
    [192, 64],
    [320, 64],
    [448, 64],
    [128, 192],
    [256, 192],
    [384, 192],
    [0, 192],
    [512, 192],
    [256, 128],
  ];
  pts.forEach(([x, y]) => {
    g.fillStyle = '#0f172a';
    g.beginPath();
    g.arc(x, y, 28, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(248,250,252,0.35)';
    g.lineWidth = 2.5;
    g.stroke();

    bg.strokeStyle = '#383838';
    bg.lineWidth = 5;
    bg.beginPath();
    bg.arc(x, y, 28, 0, Math.PI * 2);
    bg.stroke();
  });

  // Crisp emerald accent seams
  g.strokeStyle = '#10b981';
  g.lineWidth = 5.5;
  g.beginPath();
  g.moveTo(0, 128);
  g.lineTo(512, 128);
  g.stroke();
  bg.strokeStyle = '#282828';
  bg.lineWidth = 6;
  bg.beginPath();
  bg.moveTo(0, 128);
  bg.lineTo(512, 128);
  bg.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAniso);

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.anisotropy = Math.min(4, maxAniso);
  return { map, bumpMap };
}

function createBallTexture(maxAniso: number): THREE.CanvasTexture {
  return createBallMaps(maxAniso).map;
}

function createAdBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0a1626';
  g.fillRect(0, 0, 512, 64);

  // Sleek geometric LED stripes
  const colors = ['#10b981', '#0ea5e9', '#f59e0b', '#f8fafc'];
  for (let i = 0; i < 12; i++) {
    g.fillStyle = colors[i % colors.length];
    g.beginPath();
    g.moveTo(i * 48, 64);
    g.lineTo(i * 48 + 20, 0);
    g.lineTo(i * 48 + 30, 0);
    g.lineTo(i * 48 + 10, 64);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

function createStandSeatTexture(): THREE.CanvasTexture {
  // Baked concrete walkways, aisle stairs & stadium seat rows (0 extra polygons!)
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#121e2d';
  g.fillRect(0, 0, 256, 128);

  const rowH = 32;
  for (let r = 0; r < 4; r++) {
    const y = r * rowH;
    // Concrete step lip
    g.fillStyle = '#223449';
    g.fillRect(0, y, 256, 5);
    // Individual molded stadium seats
    for (let x = 2; x < 256; x += 12) {
      // Leave crisp vertical aisle stairs every section
      if ((x > 118 && x < 138)) {
        g.fillStyle = '#334155';
        g.fillRect(x, y + 6, 10, 20);
        g.fillStyle = '#facc15';
        g.fillRect(x, y + 6, 10, 2);
        continue;
      }
      g.fillStyle = (r + Math.floor(x / 36)) % 2 === 0 ? '#1e3a5f' : '#26466d';
      g.fillRect(x, y + 8, 9, 17);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(x, y + 8, 9, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 1);
  return tex;
}

export function buildStadium(scene: THREE.Scene, maxAniso: number, isSoftwareGl: boolean): StadiumBundle {
  const hemi = new THREE.HemisphereLight(0x8ec5ff, 0x164226, 0.9);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff6e0, 1.9);
  sun.position.set(18, 42, 22);
  sun.castShadow = !isSoftwareGl;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 2.0;
  {
    const sc = sun.shadow.camera;
    // Covers full pitch width/depth (64x40) including corners and goalmouths without clipping
    sc.left = -35;
    sc.right = 35;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 2;
    sc.far = 120;
    sc.updateProjectionMatrix();
  }
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x60a5fa, 0.85);
  rim.position.set(-34, 24, -28);
  scene.add(rim);

  // Pitch surface: 2048x1280 diffuse + tiled linear normalMap + dewy mow-stripe roughnessMap
  const { map: pitchMap, normalMap: pitchNormal, roughnessMap: pitchRough } = createPitchTextures(maxAniso);
  const pitchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pitchMap,
    normalMap: pitchNormal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughnessMap: pitchRough,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  const pitchMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(FW * WS, FH * WS),
    pitchMat,
  );
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  scene.add(pitchMesh);

  // Surround apron (rich deep matte turf framing the pitch edge)
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x0b2618, roughness: 0.97, metalness: 0.0, envMapIntensity: 0.16 });
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(88, 58),
    apronMat,
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.03;
  apron.receiveShadow = true;
  scene.add(apron);

  // Outer terrain extending smoothly into horizon fog
  const outerMat = new THREE.MeshStandardMaterial({ color: 0x09131f, roughness: 0.98, metalness: 0.0, envMapIntensity: 0.12 });
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 260),
    outerMat,
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.09;
  scene.add(outerGround);

  // Corner flags swaying in breeze
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.4 });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65, side: THREE.DoubleSide });
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6);
  const flagGeo = new THREE.PlaneGeometry(0.55, 0.34, 3, 1);
  flagGeo.translate(0.275, 0, 0);
  const flags: THREE.Mesh[] = [];
  const corners = [
    [-FW * WS * 0.5, -FH * WS * 0.5],
    [FW * WS * 0.5, -FH * WS * 0.5],
    [-FW * WS * 0.5, FH * WS * 0.5],
    [FW * WS * 0.5, FH * WS * 0.5],
  ];
  corners.forEach(([cx, cz]) => {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(cx, 0.75, cz);
    scene.add(pole);
    const fl = new THREE.Mesh(flagGeo, flagMat);
    fl.position.set(cx, 1.32, cz);
    scene.add(fl);
    flags.push(fl);
  });

  // Side groups enable instant zero-cost occlusion hiding when camera looks over stands!
  const northGroup = new THREE.Group();
  const southGroup = new THREE.Group();
  const westGroup = new THREE.Group();
  const eastGroup = new THREE.Group();
  scene.add(northGroup, southGroup, westGroup, eastGroup);

  // Glowing LED perimeter advertising boards
  const adTex = createAdBoardTexture();
  const adMat = new THREE.MeshStandardMaterial({
    map: adTex,
    emissive: 0x0f293d,
    emissiveMap: adTex,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.25,
  });
  const adBoards: THREE.Mesh[] = [];
  const adLongGeo = new THREE.BoxGeometry(68, 0.92, 0.24);
  const adShortGeo = new THREE.BoxGeometry(0.24, 0.92, 44);
  const northAd = new THREE.Mesh(adLongGeo, adMat);
  northAd.position.set(0, 0.46, -22.8);
  const southAd = new THREE.Mesh(adLongGeo, adMat);
  southAd.position.set(0, 0.46, 22.8);
  const westAd = new THREE.Mesh(adShortGeo, adMat);
  westAd.position.set(-36.2, 0.46, 0);
  const eastAd = new THREE.Mesh(adShortGeo, adMat);
  eastAd.position.set(36.2, 0.46, 0);
  northGroup.add(northAd);
  southGroup.add(southAd);
  westGroup.add(westAd);
  eastGroup.add(eastAd);
  adBoards.push(northAd, southAd, westAd, eastAd);

  // Multi-tier stadium stands with baked seat-row & aisle texture + sleek canopy roof trusses
  const seatTex = createStandSeatTexture();
  const standMat = new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.84, metalness: 0.08 });
  const riserMat = new THREE.MeshStandardMaterial({ map: seatTex, color: 0xcbd5e1, roughness: 0.8, metalness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e3044, roughness: 0.45, metalness: 0.5 });
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.65 });

  for (let tier = 0; tier < 3; tier++) {
    const h = 1.65 + tier * 1.65;
    const dz = 26.2 + tier * 3.1;
    const dx = 39.2 + tier * 3.1;
    const mat = tier & 1 ? riserMat : standMat;
    const nMesh = new THREE.Mesh(new THREE.BoxGeometry(82, h, 3.2), mat);
    nMesh.position.set(0, h / 2, -dz);
    northGroup.add(nMesh);
    const sMesh = new THREE.Mesh(new THREE.BoxGeometry(82, h, 3.2), mat);
    sMesh.position.set(0, h / 2, dz);
    southGroup.add(sMesh);
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 54), mat);
    wMesh.position.set(-dx, h / 2, 0);
    westGroup.add(wMesh);
    const eMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 54), mat);
    eMesh.position.set(dx, h / 2, 0);
    eastGroup.add(eMesh);
  }

  // Lightweight instanced VIP / press spectator tables seated neatly on the lower concourse ledge (inside northGroup/southGroup for Dynamic Tele occlusion)
  const tableTopGeo = new THREE.BoxGeometry(2.3, 0.1, 0.72);
  const tableTopMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.12 });
  const tableLegGeo = new THREE.BoxGeometry(1.9, 0.72, 0.56);
  const tableLegMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.45 });
  const tCount = 10;
  const _tm = new THREE.Matrix4();
  const _tp = new THREE.Vector3();
  const _tq = new THREE.Quaternion();
  const _ts = new THREE.Vector3(1, 1, 1);

  [-24.2, 24.2].forEach((tz, si) => {
    const grp = si === 0 ? northGroup : southGroup;
    const tops = new THREE.InstancedMesh(tableTopGeo, tableTopMat, tCount);
    const legs = new THREE.InstancedMesh(tableLegGeo, tableLegMat, tCount);
    for (let i = 0; i < tCount; i++) {
      const x = -27 + (i / (tCount - 1)) * 54;
      _tp.set(x, 1.38, tz);
      _tm.compose(_tp, _tq, _ts);
      tops.setMatrixAt(i, _tm);
      _tp.set(x, 0.98, tz);
      _tm.compose(_tp, _tq, _ts);
      legs.setMatrixAt(i, _tm);
    }
    tops.instanceMatrix.needsUpdate = true;
    legs.instanceMatrix.needsUpdate = true;
    grp.add(tops, legs);
  });

  // Two realistic team dugout benches + 4th-official desk along the north touchline (inside northGroup)
  const dugoutShellMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.62 });
  const dugoutGlassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0.38,
  });
  const benchSeatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.2 });
  [-11.5, 11.5].forEach((dx) => {
    const dug = new THREE.Group();
    dug.position.set(dx, 0, -21.55);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.16, 1.85), dugoutShellMat);
    roof.position.set(0, 1.82, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.76, 0.14), dugoutGlassMat);
    back.position.set(0, 0.88, -0.86);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.48, 0.62), benchSeatMat);
    bench.position.set(0, 0.24, -0.25);
    dug.add(roof, back, bench);
    northGroup.add(dug);
  });
  const offDesk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.88, 0.72), dugoutShellMat);
  offDesk.position.set(0, 0.44, -21.58);
  northGroup.add(offDesk);
  const offTop = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.08, 0.82), tableTopMat);
  offTop.position.set(0, 0.9, -21.58);
  northGroup.add(offTop);

  // Dramatic stadium canopy overhang along north/south sides
  [-33.5, 33.5].forEach((cz) => {
    const grp = cz < 0 ? northGroup : southGroup;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(84, 0.55, 11.5), roofMat);
    canopy.position.set(0, 12.2, cz);
    canopy.rotation.x = cz < 0 ? 0.09 : -0.09;
    grp.add(canopy);
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 12.4, 8), trussMat);
      col.position.set(i * 12, 6.2, cz + (cz < 0 ? -4.5 : 4.5));
      grp.add(col);
    }
  });

  // Towering floodlight masts + HDR lamp bulbs for crisp selective bloom
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.78 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.54, 1.38), toneMapped: false });
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 64;
  haloCanvas.height = 128;
  const hg = haloCanvas.getContext('2d')!;
  const hGrad = hg.createLinearGradient(0, 0, 0, 128);
  hGrad.addColorStop(0, 'rgba(255,255,255,0.45)');
  hGrad.addColorStop(0.35, 'rgba(230,242,255,0.12)');
  hGrad.addColorStop(1, 'rgba(230,242,255,0.0)');
  hg.fillStyle = hGrad;
  hg.fillRect(0, 0, 64, 128);
  const haloTex = new THREE.CanvasTexture(haloCanvas);

  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xe6f2ff,
    map: haloTex,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const floodCones: THREE.Mesh[] = [];
  const floodBulbs: THREE.Mesh[] = [];
  const mastCoords: [number, number][] = [
    [-41, -28],
    [41, -28],
    [-41, 28],
    [41, 28],
  ];
  mastCoords.forEach(([mx, mz]) => {
    const grp = mz < 0 ? northGroup : southGroup;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 22, 8), mastMat);
    mast.position.set(mx, 11, mz);
    grp.add(mast);

    const head = new THREE.Group();
    head.position.set(mx, 22.4, mz);
    head.lookAt(0, 0, 0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.0, 0.65), trussMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.55, 0.25), bulbMat);
    bulb.position.z = 0.28;
    head.add(frame, bulb);
    grp.add(head);
    floodBulbs.push(bulb);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(5.6, 13, 14, 1, true), coneMat);
    cone.rotation.x = -Math.PI / 2;
    cone.position.z = 6.5;
    head.add(cone);
    floodCones.push(cone);
  });

  // Cohesive, tightly seated stadium crowd split per side so near-side vanishes cleanly in Dynamic Cam
  const perSideCount = 210;
  const crowdGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.68, 5);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0.0 });
  const sideGroups = [northGroup, southGroup, westGroup, eastGroup];
  const crowdSides: THREE.InstancedMesh[] = [];
  const crowdSideData: { x: number; y: number; z: number; ph: number; sy: number }[][] = [[], [], [], []];
  const crowdData: { x: number; y: number; z: number; ph: number; sy: number }[] = [];
  const crowdPalette = [
    0x1e293b, 0x334155, 0x475569, 0x991b1b, 0x1e3a8a, 0x0f172a,
    0xcbd5e1, 0xdc2626, 0x0284c7, 0xeab308, 0x166534, 0x64748b,
  ];
  const _m = new THREE.Matrix4();
  const _c = new THREE.Color();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();

  for (let side = 0; side < 4; side++) {
    const mesh = new THREE.InstancedMesh(crowdGeo, crowdMat, perSideCount);
    mesh.frustumCulled = false;
    for (let i = 0; i < perSideCount; i++) {
      const tier = i % 3;
      const y = 1.9 + tier * 1.58;
      const slot = Math.floor(i / 3) / Math.ceil(perSideCount / 3);
      let x = 0;
      let z = 0;
      if (side < 2) {
        x = -36 + slot * 72 + (Math.random() - 0.5) * 0.45;
        z = (side ? 1 : -1) * (26.0 + tier * 3.1 + (Math.random() - 0.5) * 0.4);
      } else {
        z = -23 + slot * 46 + (Math.random() - 0.5) * 0.45;
        x = (side === 3 ? 1 : -1) * (39.0 + tier * 3.1 + (Math.random() - 0.5) * 0.4);
      }
      const sy = 0.8 + Math.random() * 0.25;
      const item = { x, y, z, ph: Math.random() * Math.PI * 2, sy };
      crowdSideData[side].push(item);
      crowdData.push(item);
      const colHex =
        Math.random() < 0.62
          ? crowdPalette[i % 6]
          : crowdPalette[6 + ((side + Math.floor(slot * 3)) % 6)];
      mesh.setColorAt(i, _c.setHex(colHex));
      _p.set(x, y, z);
      _s.set(0.9, sy, 0.9);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    sideGroups[side].add(mesh);
    crowdSides.push(mesh);
  }
  const crowd = crowdSides[0];

  // 3D Goals with metallic PBR posts & rippling nets
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.68 });
  const netMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    wireframe: true,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });
  const netMeshes: [THREE.Mesh, THREE.Mesh] = [null!, null!];
  const netBasePos: [Float32Array, Float32Array] = [null!, null!];
  const goalCloths: [GoalNetCloth, GoalNetCloth] = [null!, null!];

  for (let si = 0; si < 2; si++) {
    const gx = si ? FW * WS * 0.5 : -FW * WS * 0.5;
    const dOut = si ? 1 : -1;
    const gh = GH * WS;
    const gw = GW * WS;
    const gd = GD * WS;
    const pr = PR * WS * 0.56;

    const pGeo = new THREE.CylinderGeometry(pr, pr, gh, 12);
    const barGeo = new THREE.CylinderGeometry(pr, pr, gw + pr * 2, 12);
    barGeo.rotateX(Math.PI / 2);

    const pL = new THREE.Mesh(pGeo, postMat);
    pL.position.set(gx, gh / 2, -gw / 2);
    pL.castShadow = true;
    const pR = new THREE.Mesh(pGeo, postMat);
    pR.position.set(gx, gh / 2, gw / 2);
    pR.castShadow = true;
    const bar = new THREE.Mesh(barGeo, postMat);
    bar.position.set(gx, gh, 0);
    bar.castShadow = true;
    scene.add(pL, pR, bar);

    // Back stanchions
    const stGeo = new THREE.CylinderGeometry(pr * 0.5, pr * 0.5, gh, 6);
    const sL = new THREE.Mesh(stGeo, trussMat);
    sL.position.set(gx + dOut * gd, gh / 2, -gw / 2);
    const sR = new THREE.Mesh(stGeo, trussMat);
    sR.position.set(gx + dOut * gd, gh / 2, gw / 2);
    scene.add(sL, sR);

    const clothGoal = new GoalNetCloth(gx, dOut, gw, gh, gd, netMat, scene);
    goalCloths[si] = clothGoal;
    netMeshes[si] = clothGoal.backMesh;
    netBasePos[si] = clothGoal.backRestPos;
  }

  const applyMood = (mood: StadiumMood) => {
    if (mood === 'Night') {
      scene.background = new THREE.Color(0x050b16);
      scene.fog = new THREE.FogExp2(0x071121, 0.0082);
      hemi.color.setHex(0x6ea4ea);
      hemi.groundColor.setHex(0x0a1f13);
      hemi.intensity = 0.52;
      sun.color.setHex(0xebf2ff);
      sun.intensity = 1.65;
      sun.position.set(16, 44, 22);
      rim.color.setHex(0x4b93f5);
      rim.intensity = 0.85;
      coneMat.opacity = 0.28;
      floodCones.forEach((c) => (c.visible = true));
      floodBulbs.forEach((b) => (b.material = bulbMat));
      bulbMat.color.setRGB(1.65, 1.58, 1.42);
      adMat.emissiveIntensity = 1.02;
      pitchMat.color.setHex(0xa8c0b4);
      apronMat.color.setHex(0x081c11);
      outerMat.color.setHex(0x060e19);
    } else if (mood === 'Dusk') {
      scene.background = new THREE.Color(0x2a1a35);
      scene.fog = new THREE.FogExp2(0x3a203e, 0.0076);
      hemi.color.setHex(0xf29f6d);
      hemi.groundColor.setHex(0x1b2416);
      hemi.intensity = 0.58;
      sun.color.setHex(0xffa45b);
      sun.intensity = 2.05;
      sun.position.set(-40, 17, 22);
      rim.color.setHex(0x6f94f0);
      rim.intensity = 0.78;
      coneMat.opacity = 0.16;
      floodCones.forEach((c) => (c.visible = true));
      bulbMat.color.setRGB(1.42, 1.24, 1.02);
      adMat.emissiveIntensity = 0.76;
      pitchMat.color.setHex(0xdcb48d);
      apronMat.color.setHex(0x162115);
      outerMat.color.setHex(0x1d1428);
    } else {
      scene.background = new THREE.Color(0x5d9fd8);
      scene.fog = new THREE.FogExp2(0x7fb4e2, 0.0048);
      hemi.color.setHex(0xdcf0ff);
      hemi.groundColor.setHex(0x1f4929);
      hemi.intensity = 0.76;
      sun.color.setHex(0xfff5e2);
      sun.intensity = 1.88;
      sun.position.set(24, 46, 18);
      rim.color.setHex(0xb8e4fb);
      rim.intensity = 0.42;
      floodCones.forEach((c) => (c.visible = false));
      bulbMat.color.setRGB(0.88, 0.9, 0.94);
      adMat.emissiveIntensity = 0.24;
      pitchMat.color.setHex(0xcdddc4);
      apronMat.color.setHex(0x153922);
      outerMat.color.setHex(0x213b31);
    }
  };

  applyMood('Night');

  let baseSunInt = 1.65;
  let baseRimColor = 0x4b93f5;
  let baseRimInt = 0.85;
  let baseConeOp = 0.28;
  let baseAdEmissive = 0.82;
  let goalFlashT = 0;
  const baseRimColObj = new THREE.Color(0x4b93f5);
  const goalFlashColObj = new THREE.Color(0x34d399);

  const captureMoodBaselines = (mood: StadiumMood) => {
    baseSunInt = mood === 'Night' ? 1.65 : mood === 'Dusk' ? 2.05 : 1.88;
    baseRimColor = mood === 'Night' ? 0x4b93f5 : mood === 'Dusk' ? 0x6f94f0 : 0xb8e4fb;
    baseRimInt = mood === 'Night' ? 0.85 : mood === 'Dusk' ? 0.78 : 0.42;
    baseConeOp = mood === 'Night' ? 0.28 : mood === 'Dusk' ? 0.16 : 0;
    baseAdEmissive = mood === 'Night' ? 1.02 : mood === 'Dusk' ? 0.76 : 0.24;
    baseRimColObj.setHex(baseRimColor);
  };
  captureMoodBaselines('Night');

  const applyMoodWithBaseline = (mood: StadiumMood) => {
    applyMood(mood);
    captureMoodBaselines(mood);
  };

  const flashGoal = (colorHex: number) => {
    goalFlashColObj.setHex(colorHex);
    goalFlashT = 1.0;
  };

  let lastCrowdT = -1;
  let lastCheer = false;
  const updateAtmosphere = (t: number, cheer: number) => {
    // Scroll LED board shimmer subtly (faster during goal cheer!)
    adTex.offset.x = (t * (cheer > 0 ? 0.14 : 0.04)) % 1;

    // Smooth zero-allocation celebratory floodlight & rim pulse
    if (goalFlashT > 0.004) {
      const pulse = goalFlashT * (0.65 + 0.35 * Math.sin(t * 28));
      rim.color.copy(baseRimColObj).lerp(goalFlashColObj, Math.min(1, pulse * 0.85));
      rim.intensity = baseRimInt + pulse * 1.45;
      coneMat.color.setHex(0xe6f2ff).lerp(goalFlashColObj, pulse * 0.65);
      coneMat.opacity = Math.min(0.62, baseConeOp + pulse * 0.28);
      adMat.emissiveIntensity = baseAdEmissive + pulse * 0.95;
      goalFlashT *= 0.955;
      if (goalFlashT <= 0.004) {
        goalFlashT = 0;
        rim.color.copy(baseRimColObj);
        rim.intensity = baseRimInt;
        coneMat.color.setHex(0xe6f2ff);
        coneMat.opacity = baseConeOp;
        adMat.emissiveIntensity = baseAdEmissive;
      }
    }

    // Gentle wind ripple on corner flags
    for (let i = 0; i < flags.length; i++) {
      flags[i].rotation.y = Math.sin(t * 4.2 + i * 1.1) * 0.22;
    }

    // Throttle crowd matrix uploads (~16Hz) and skip hidden sides for smooth 60+ FPS
    const isCheering = cheer > 0;
    if (isCheering !== lastCheer || Math.abs(t - lastCrowdT) >= 0.06) {
      lastCrowdT = t;
      lastCheer = isCheering;
      for (let side = 0; side < 4; side++) {
        if (!sideGroups[side].visible) continue;
        const mesh = crowdSides[side];
        const arr = crowdSideData[side];
        const matArr = mesh.instanceMatrix.array as Float32Array;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const jump = isCheering
            ? Math.abs(Math.sin(t * 11 + c.ph)) * 0.95
            : Math.sin(t * 2.1 + c.ph) * 0.05;
          matArr[i * 16 + 13] = c.y + jump;
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };

  /**
   * Immediately hides any stadium stand/canopy/crowd/ad-board sitting between
   * the camera and the pitch action (crucial for unobstructed Dynamic Tele view
   * when dribbling toward the touchline or corner!).
   */
  const updateOcclusion = (
    camX: number,
    camY: number,
    camZ: number,
    _targetX: number,
    _targetZ: number,
    camPreset: string,
  ) => {
    const isLow = camPreset === 'Dynamic Tele' || camY < 26;
    // South stands sit at z >= +22.8; hide whenever camera sits south looking across them
    southGroup.visible = !(camZ > 12 || (isLow && camZ > 6));
    // North stands sit at z <= -22.8; hide if camera sweeps north
    northGroup.visible = !(camZ < -14);
    // End-to-End / corner views: hide west/east goal-end stands behind camera
    westGroup.visible = !(camX < -22 || (camPreset === 'End-to-End' && camX < -10));
    eastGroup.visible = !(camX > 22 || (camPreset === 'End-to-End' && camX > 10));
  };

  let curShadowSize = 2048;
  const applyGraphics = (opts: StadiumGraphicsOptions) => {
    const useShadows = !opts.isSoftwareGl && opts.shadowQual !== 'Off';
    sun.castShadow = useShadows;
    if (useShadows) {
      const capTex = Math.max(1024, opts.maxTexSize || 2048);
      const targetSize =
        opts.shadowResOverride
          ? Math.min(opts.shadowResOverride, capTex)
          : opts.shadowQual === 'Med'
            ? 1024
            : opts.shadowQual === 'Ultra'
              ? Math.min(4096, capTex)
              : Math.min(2048, capTex);
      sun.shadow.radius =
        opts.shadowRadiusOverride !== undefined
          ? opts.shadowRadiusOverride
          : opts.shadowQual === 'Med' ? 1.4 : opts.shadowQual === 'Ultra' ? 2.6 : 2.0;
      sun.shadow.bias =
        opts.shadowBiasOverride !== undefined ? opts.shadowBiasOverride : -0.00035;
      sun.shadow.normalBias = 0.018;
      if (targetSize !== curShadowSize) {
        curShadowSize = targetSize;
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
        sun.shadow.mapSize.set(targetSize, targetSize);
        sun.shadow.needsUpdate = true;
      }
    }

    const aniso = opts.anisoOverride
      ? Math.min(Math.max(1, opts.maxAniso || 4), opts.anisoOverride)
      : getTargetAniso(opts.texDetail, opts.maxAniso);
    const updateTex = (t: THREE.CanvasTexture) => {
      if (t.anisotropy !== aniso) {
        t.anisotropy = aniso;
        t.needsUpdate = true;
      }
    };
    updateTex(pitchMap);
    updateTex(pitchNormal);
    updateTex(pitchRough);
    updateTex(adTex);
    updateTex(seatTex);

    const ns = opts.texDetail === 'Std' ? 0.2 : opts.texDetail === 'Ultra' ? 0.62 : 0.42;
    pitchMat.normalScale.set(ns, ns);
    pitchMat.envMapIntensity = opts.texDetail === 'Ultra' ? 0.28 : 0.24;
  };

  const applyBetaVisuals = (opts: StadiumBetaVisualOptions) => {
    if (!opts.enabled) {
      sun.intensity = baseSunInt;
      rim.intensity = baseRimInt;
      pitchMat.roughness = 1.0;
      return;
    }
    sun.intensity = opts.keyLightInt;
    rim.intensity = baseRimInt * (opts.mood === 'Night' ? 1.15 : 1.0);
    const isWet = opts.grassMode === 'wet' || (opts.grassMode === 'auto' && opts.siSurface === 'wet_grass');
    const targetRough =
      opts.grassMode === 'auto' ? (isWet ? 0.34 : 0.85) : opts.grassRoughness;
    // roughnessMap average value is ~0.86; divide so slider reflects effective PBR roughness
    pitchMat.roughness = Math.min(1.0, Math.max(0.25, targetRough / 0.86));
    pitchMat.normalScale.set(opts.grassNormal, opts.grassNormal);
    pitchMat.envMapIntensity = isWet ? 0.72 : 0.24;
  };

  return {
    sun,
    hemi,
    rim,
    floodCones,
    floodBulbs,
    adBoards,
    flags,
    netMeshes,
    netBasePos,
    crowd,
    crowdData,
    applyMood: applyMoodWithBaseline,
    applyGraphics,
    applyBetaVisuals,
    flashGoal,
    stepNetCloth: (dt, t, bx, by, bz, bvx, bvy, bvz, ballR) => {
      goalCloths[0]?.step(dt, t, bx, by, bz, bvx, bvy, bvz, ballR);
      goalCloths[1]?.step(dt, t, bx, by, bz, bvx, bvy, bvz, ballR);
    },
    pulseGoalNet: (goalIdx, wx, wy, wz, dirX, strength) => {
      goalCloths[goalIdx]?.pulse(wx, wy, wz, dirX, strength);
    },
    updateAtmosphere,
    updateOcclusion,
  };
}

export { createBallMaps, createBallTexture };
