import * as THREE from 'three';
import type { CornerFlagBody } from './cornerFlags';
import { GoalNetCloth } from './netCloth';
import { FW, FH, GD, GH, GW, PBH, PBT } from './physics';
import { C, type ShadowQuality, type StadiumMood, type TextureDetail } from './types';
function createGoalNetTexture(maxAniso: number): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, S, S);
  const drawStrand = (x1: number, y1: number, x2: number, y2: number) => {
    g.strokeStyle = 'rgba(203, 213, 225, 0.55)';
    g.lineWidth = 7.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
    g.strokeStyle = '#f8fafc';
    g.lineWidth = 4.2;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };
  const half = S * 0.5;
  drawStrand(0, half, half, 0);
  drawStrand(half, 0, S, half);
  drawStrand(0, half, half, S);
  drawStrand(half, S, S, half);
  drawStrand(-half, 0, 0, half);
  drawStrand(S, half, S + half, S);
  drawStrand(0, 0, half, -half);
  drawStrand(half, S, S + half, 0);
  g.fillStyle = '#ffffff';
  for (const [kx, ky] of [
    [half, 0],
    [half, S],
    [0, half],
    [S, half],
  ]) {
    g.beginPath();
    g.arc(kx, ky, 4.2, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso || 4));
  tex.needsUpdate = true;
  return tex;
}



const WS = 0.04;
const PBW = C.field.pbw;
const PSPOT = 148;
const PR = 7.5;

export interface StadiumGraphicsOptions {
  shadowQual: ShadowQuality;
  texDetail: TextureDetail;
  aoIntensity?: number;
  volumetricLight?: boolean;
  isSoftwareGl: boolean;
  maxAniso: number;
  maxTexSize?: number;
}

export interface StadiumBundle {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  rim: THREE.DirectionalLight;
  floodCones: THREE.Mesh[];
  floodBulbs: THREE.Mesh[];
  adBoards: THREE.Mesh[];
  flags: THREE.Mesh[];
  flagPivots: THREE.Group[];
  netMeshes: [THREE.Mesh, THREE.Mesh];
  netBasePos: [Float32Array, Float32Array];
  crowd: THREE.InstancedMesh;
  crowdData: { x: number; y: number; z: number; ph: number; sy: number }[];
  pitchMat: THREE.MeshPhysicalMaterial;
  postMat: THREE.MeshStandardMaterial;
  applyMood: (mood: StadiumMood) => void;
  applyGraphics: (opts: StadiumGraphicsOptions) => void;
  applyRayTracing: (enabled: boolean, mood: StadiumMood, isSoftwareGl: boolean, volumetricLight?: boolean) => void;
  syncCornerFlags: (bodies: readonly CornerFlagBody[]) => void;
  flashGoal: (colorHex: number) => void;
  stepNetCloth: (
    dt: number,
    t: number,
    ballX: number,
    ballY: number,
    ballZ: number,
    ballVx: number,
    ballVy: number,
    ballVz: number,
    ballR: number,
    prevBallX?: number,
    prevBallY?: number,
    prevBallZ?: number,
  ) => void;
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


function createBakedPitchShadowMap(maxAniso: number, mood: StadiumMood): THREE.CanvasTexture {
  const W = 1024; const H = 640;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const sh = mood === 'Night' ? 0.24 : mood === 'Dusk' ? 0.30 : 0.22;
  const addGrad = (x0: number, y0: number, x1: number, y1: number, a0: number, a1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(15,25,42,${a0})`); gr.addColorStop(1, `rgba(15,25,42,${a1})`);
    g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
  };
  addGrad(0, H * 0.72, 0, H, 0, sh, 0, H * 0.72, W, H * 0.28);
  addGrad(0, 0, 0, H * 0.16, sh * 0.65, 0, 0, 0, W, H * 0.16);
  addGrad(W * 0.80, 0, W, 0, 0, sh * 0.88, W * 0.80, 0, W * 0.20, H);
  addGrad(0, 0, W * 0.12, 0, sh * 0.55, 0, 0, 0, W * 0.12, H);
  for (const gx of [12, W - 12]) {
    const gr = g.createRadialGradient(gx, H * 0.5, 4, gx, H * 0.5, 78);
    gr.addColorStop(0, 'rgba(12,22,34,0.34)'); gr.addColorStop(1, 'rgba(12,22,34,0)');
    g.fillStyle = gr; g.fillRect(gx - 80, H * 0.5 - 88, 160, 176);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso || 2)); tex.needsUpdate = true;
  return tex;
}

function createBakedApronShadowMap(maxAniso: number, mood: StadiumMood): THREE.CanvasTexture {
  const W = 1024; const H = 640;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const sh = mood === 'Night' ? 0.52 : mood === 'Dusk' ? 0.58 : 0.48;
  const px = Math.round(W * 0.135); const py = Math.round(H * 0.145);
  const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(8,14,24,${sh})`); gr.addColorStop(0.65, `rgba(8,14,24,${sh * 0.5})`); gr.addColorStop(1, 'rgba(8,14,24,0)');
    g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
  };
  edge(0, 0, 0, py + 46, 0, 0, W, py + 46);
  edge(0, H, 0, H - py - 56, 0, H - py - 56, W, py + 56);
  edge(0, 0, px + 44, 0, 0, 0, px + 44, H);
  edge(W, 0, W - px - 54, 0, W - px - 54, 0, px + 54, H);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso || 2)); tex.needsUpdate = true;
  return tex;
}

function createPitchTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
} {
  const W = 2048;
  const H = 1280;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;

  // Rich mowed ryegrass stripes
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i & 1 ? '#226b3d' : '#17512c';
    g.fillRect(i * (W / 16), 0, W / 16 + 1, H);
  }
  // Cross-cut sheen bands
  for (let j = 0; j < 10; j++) {
    g.fillStyle = j & 1 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
    g.fillRect(0, j * (H / 10), W, H / 10);
  }
  // Fine mower brush micro-stripes
  for (let y = 0; y < H; y += 4) {
    g.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.016)' : 'rgba(0,0,0,0.02)';
    g.fillRect(0, y, W, 1.5);
  }

  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 38000; i++) {
    const px = rnd() * W;
    const py = rnd() * H;
    const mod = i % 6;
    if (mod === 0) {
      g.fillStyle = 'rgba(204,236,184,0.056)';
      g.fillRect(px, py, 1.5, 3);
    } else if (mod === 1) {
      g.fillStyle = 'rgba(138,128,74,0.048)';
      g.fillRect(px, py, 2, 1.5);
    } else if (mod === 2) {
      g.fillStyle = 'rgba(5,22,10,0.11)';
      g.fillRect(px, py, 2, 3);
    } else if (mod === 3) {
      g.fillStyle = 'rgba(46,120,62,0.075)';
      g.fillRect(px, py, 1.5, 2.5);
    } else {
      g.fillStyle = 'rgba(14,44,22,0.08)';
      g.fillRect(px, py, 2, 2);
    }
  }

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

  // Crisp realistic off-white chalk lines
  g.strokeStyle = 'rgba(244, 248, 242, 0.94)';
  g.fillStyle = 'rgba(244, 248, 242, 0.96)';
  g.lineWidth = 8.4;

  g.strokeRect(10, 10, W - 20, H - 20);
g.beginPath();
  g.moveTo(W / 2, 10);
  g.lineTo(W / 2, H - 10);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, H / 2, 110 * sx, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, H / 2, 11.5, 0, Math.PI * 2);
  g.fill();

  g.strokeRect(10, PBT * sy, PBW * sx, PBH * sy);
  g.strokeRect(W - 10 - PBW * sx, PBT * sy, PBW * sx, PBH * sy);

  const gbw = 82 * sx;
  const gbh = (GW + 78) * sy;
  g.strokeRect(10, H / 2 - gbh / 2, gbw, gbh);
  g.strokeRect(W - 10 - gbw, H / 2 - gbh / 2, gbw, gbh);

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

  // Tiled 256x256 grass blade tangent normal map (linear colorSpace)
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
    const blade = (nRnd() - 0.5) * 0.88;
    const tuft = Math.sin(x * 0.35 + y * 0.12) * 0.09;
    hData[i] = mower + blade + tuft;
  }
  const nc = document.createElement('canvas');
  nc.width = NS;
  nc.height = NS;
  const ng = nc.getContext('2d')!;
  const nImg = ng.createImageData(NS, NS);
  const strength = 2.05;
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
  normalMap.repeat.set(20, 12);
  normalMap.anisotropy = Math.min(8, maxAniso);

  const rc = document.createElement('canvas');
  rc.width = 512;
  rc.height = 320;
  const rg = rc.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    const v = i & 1 ? 200 : 230;
    rg.fillStyle = `rgb(${v},${v},${v})`;
    rg.fillRect(i * 32, 0, 33, 320);
  }
  for (let i = 0; i < 5600; i++) {
    const v = 190 + Math.floor(nRnd() * 52);
    rg.fillStyle = `rgba(${v},${v},${v},0.35)`;
    rg.fillRect(nRnd() * 512, nRnd() * 320, 2, 2);
  }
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

  // Subtle ambient occlusion around touchlines, goalmouth crease, and pitch perimeter
  const aoc = document.createElement('canvas');
  aoc.width = 256;
  aoc.height = 160;
  const ag = aoc.getContext('2d')!;
  ag.fillStyle = '#ffffff';
  ag.fillRect(0, 0, 256, 160);
  const edgeGradT = ag.createLinearGradient(0, 0, 0, 14);
  edgeGradT.addColorStop(0, '#c8d2cc');
  edgeGradT.addColorStop(1, '#ffffff');
  ag.fillStyle = edgeGradT;
  ag.fillRect(0, 0, 256, 14);
  const edgeGradB = ag.createLinearGradient(0, 146, 0, 160);
  edgeGradB.addColorStop(0, '#ffffff');
  edgeGradB.addColorStop(1, '#c8d2cc');
  ag.fillStyle = edgeGradB;
  ag.fillRect(0, 146, 256, 14);
  const goalAoL = ag.createRadialGradient(8, 80, 2, 8, 80, 30);
  goalAoL.addColorStop(0, '#b5c2ba');
  goalAoL.addColorStop(1, 'rgba(255,255,255,0)');
  ag.fillStyle = goalAoL;
  ag.fillRect(0, 48, 40, 64);
  const goalAoR = ag.createRadialGradient(248, 80, 2, 248, 80, 30);
  goalAoR.addColorStop(0, '#b5c2ba');
  goalAoR.addColorStop(1, 'rgba(255,255,255,0)');
  ag.fillStyle = goalAoR;
  ag.fillRect(216, 48, 40, 64);
  const aoMap = new THREE.CanvasTexture(aoc);

  return { map, normalMap, roughnessMap, aoMap };
}

function createOuterGroundTexture(maxAniso: number): THREE.CanvasTexture {
  // [SEAMLESS_STADIUM_PLAZA] Lantai beton arsitektural concourse luar stadion
  const S = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d1522'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(148, 163, 184, 0.08)'; g.lineWidth = 2;
  for (let k = 0; k < S; k += 64) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k, S); g.stroke();
    g.beginPath(); g.moveTo(0, k); g.lineTo(S, k); g.stroke();
  }
  let seed = 7319;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 8000; i++) {
    g.fillStyle = i & 1 ? 'rgba(255,255,255,0.02)' : 'rgba(2,6,14,0.12)';
    g.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 22); tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

function createApronTrackTexture(maxAniso: number): THREE.CanvasTexture {
  // [SEAMLESS_STADIUM_APRON] Rumput perimeter mulus + strip teknis untuk kameramen/manager/subs
  const W = 1024; const H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1a2736'; g.fillRect(0, 0, W, H);
  const padX = 112; const padY = 74;
  g.fillStyle = '#154629'; g.fillRect(padX, padY, W - padX * 2, H - padY * 2);
  g.strokeStyle = 'rgba(241, 245, 249, 0.24)'; g.lineWidth = 3;
  g.strokeRect(padX + 2, padY + 2, W - (padX + 2) * 2, H - (padY + 2) * 2);
  let seed = 9182;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 14000; i++) {
    g.fillStyle = i & 1 ? 'rgba(255,255,255,0.025)' : 'rgba(5,18,10,0.07)';
    g.fillRect(rnd() * W, rnd() * H, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, maxAniso);
  return tex;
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

  for (let i = 0; i < 4200; i++) {
    const px = (i * 73) % 512;
    const py = ((i * 197) + ((i * 13) % 31)) % 256;
    g.fillStyle = i & 1 ? 'rgba(15,23,42,0.035)' : 'rgba(255,255,255,0.06)';
    g.fillRect(px, py, 2, 2);
  }

  const pts: [number, number][] = [
    [64, 64], [192, 64], [320, 64], [448, 64],
    [128, 192], [256, 192], [384, 192], [0, 192], [512, 192], [256, 128],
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

function createAdBoardTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#07111f';
  g.fillRect(0, 0, 1024, 128);

  // Subtle metallic LED matrix sheen
  const bgGrad = g.createLinearGradient(0, 0, 0, 128);
  bgGrad.addColorStop(0, '#0b1b32');
  bgGrad.addColorStop(0.5, '#07111f');
  bgGrad.addColorStop(1, '#040912');
  g.fillStyle = bgGrad;
  g.fillRect(0, 0, 1024, 128);

  // Crisp dark LED panels with emerald/white accent framing — zero busy striping behind text
  g.fillStyle = 'rgba(16, 185, 129, 0.22)';
  g.fillRect(0, 0, 1024, 5);
  g.fillRect(0, 123, 1024, 5);

  const drawLogoSegment = (cx: number) => {
    // Divider bar between LED modules
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(cx - 255, 16, 3, 96);

    // App hex/shield badge matching TitleScreen identity
    const lx = cx - 175;
    const ly = 64;
    g.save();
    g.fillStyle = '#04130d';
    g.beginPath();
    g.moveTo(lx, ly - 38);
    g.lineTo(lx + 32, ly - 22);
    g.lineTo(lx + 26, ly + 18);
    g.lineTo(lx, ly + 38);
    g.lineTo(lx - 26, ly + 18);
    g.lineTo(lx - 32, ly - 22);
    g.closePath();
    g.fill();
    g.strokeStyle = '#34d399';
    g.lineWidth = 4;
    g.stroke();
    // Stylized pitch ring inside badge
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(lx, ly + 1, 13, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#34d399';
    g.beginPath();
    g.arc(lx, ly + 1, 5, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#f8fafc';
    g.font = '800 32px "Barlow Condensed", Impact, sans-serif';
    g.fillText('A SOCCER GAME', cx - 124, 42);

    g.fillStyle = '#34d399';
    g.font = '800 38px "Plus Jakarta Sans", sans-serif';
    g.fillText('By azkasmbd', cx - 124, 86);
  };

  drawLogoSegment(256);
  drawLogoSegment(768);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

// === PROCEDURAL_STADIUM_UPGRADE_V1 ===
const _legacyStandTexRegistry = new WeakSet<THREE.Texture>();

function _seededPrng(seedInit: number): () => number {
  let s = seedInit % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function _clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function applyBoxWorldUVs(geo: THREE.BufferGeometry, tileW = 4.0, tileH = 4.0): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (!pos || !norm || !uv) return geo;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ny >= nx && ny >= nz) uv.setXY(i, x / tileW, z / tileH);
    else if (nx >= ny && nx >= nz) uv.setXY(i, z / tileW, y / tileH);
    else uv.setXY(i, x / tileW, y / tileH);
  }
  uv.needsUpdate = true;
  if (!geo.getAttribute('uv1')) geo.setAttribute('uv1', uv);
  return geo;
}

function mergeGeosSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normParts: THREE.BufferGeometry[] = [];
  let totalVerts = 0;
  for (let i = 0; i < parts.length; i++) {
    const src = parts[i];
    const g = src.index ? src.toNonIndexed() : src;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    totalVerts += g.getAttribute('position').count;
    normParts.push(g);
  }
  const posArr = new Float32Array(totalVerts * 3);
  const nrmArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  let vOff = 0;
  for (let i = 0; i < normParts.length; i++) {
    const g = normParts[i];
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const count = pos.count;
    for (let v = 0; v < count; v++) {
      const p3 = (vOff + v) * 3;
      const p2 = (vOff + v) * 2;
      posArr[p3] = pos.getX(v); posArr[p3 + 1] = pos.getY(v); posArr[p3 + 2] = pos.getZ(v);
      nrmArr[p3] = nrm.getX(v); nrmArr[p3 + 1] = nrm.getY(v); nrmArr[p3 + 2] = nrm.getZ(v);
      if (uv) { uvArr[p2] = uv.getX(v); uvArr[p2 + 1] = uv.getY(v); }
    }
    vOff += count;
    if (g !== parts[i]) g.dispose();
    parts[i].dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  out.computeBoundingSphere();
  return out;
}

function createStandConcreteMaps(maxAniso: number): {
  map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; aoMap: THREE.CanvasTexture;
} {
  const S = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d')!;
  const bc = document.createElement('canvas'); bc.width = S; bc.height = S; const bg = bc.getContext('2d')!;
  const rc = document.createElement('canvas'); rc.width = S; rc.height = S; const rg = rc.getContext('2d')!;
  const ac = document.createElement('canvas'); ac.width = S; ac.height = S; const ag = ac.getContext('2d')!;
  g.fillStyle = '#4e5968'; g.fillRect(0, 0, S, S);
  bg.fillStyle = '#848484'; bg.fillRect(0, 0, S, S);
  rg.fillStyle = '#d4d4d4'; rg.fillRect(0, 0, S, S);
  ag.fillStyle = '#f8f9fa'; ag.fillRect(0, 0, S, S);
  const rnd = _seededPrng(8801);
  for (let py = 0; py < 2; py++) {
    for (let px = 0; px < 4; px++) {
      const sh = Math.round((rnd() - 0.5) * 14);
      g.fillStyle = `rgba(${128 + sh * 2}, ${136 + sh * 2}, ${148 + sh * 2}, 0.14)`;
      g.fillRect(px * 128, py * 256, 128, 256);
    }
  }
  for (let i = 0; i < 20000; i++) {
    const x = rnd() * S; const y = rnd() * S; const dark = i % 3 !== 0; const sz = i % 11 === 0 ? 2.5 : 1.5;
    g.fillStyle = dark ? 'rgba(20,26,34,0.11)' : 'rgba(220,228,238,0.08)'; g.fillRect(x, y, sz, sz);
    bg.fillStyle = dark ? 'rgba(65,65,65,0.28)' : 'rgba(180,180,180,0.22)'; bg.fillRect(x, y, sz, sz);
    if (i % 4 === 0) { rg.fillStyle = dark ? 'rgba(240,240,240,0.26)' : 'rgba(185,185,185,0.22)'; rg.fillRect(x, y, 2, 2); }
  }
  for (let i = 0; i < 26; i++) {
    const sg = g.createLinearGradient(0, 0, 0, S);
    sg.addColorStop(0, 'rgba(18,24,32,0.13)'); sg.addColorStop(0.55, 'rgba(18,24,32,0.04)'); sg.addColorStop(1, 'rgba(18,24,32,0)');
    g.fillStyle = sg; g.fillRect(rnd() * S, 0, 4 + rnd() * 14, S);
  }
  for (let x = 0; x < S; x += 128) {
    g.fillStyle = 'rgba(18,24,32,0.42)'; g.fillRect(x, 0, 2, S);
    g.fillStyle = 'rgba(226,232,240,0.14)'; g.fillRect(x + 2, 0, 1.5, S);
    bg.fillStyle = '#2e2e2e'; bg.fillRect(x, 0, 3, S);
    ag.fillStyle = '#9ca3af'; ag.fillRect(x, 0, 4, S);
  }
  for (let y = 0; y < S; y += 256) {
    g.fillStyle = 'rgba(18,24,32,0.46)'; g.fillRect(0, y, S, 3);
    g.fillStyle = 'rgba(226,232,240,0.16)'; g.fillRect(0, y + 3, S, 1.5);
    bg.fillStyle = '#282828'; bg.fillRect(0, y, S, 4);
    ag.fillStyle = '#8b949e'; ag.fillRect(0, y, S, 6);
  }
  for (let py = 0; py < 2; py++) {
    for (let px = 0; px < 4; px++) {
      for (const [ox, oy] of [[20, 28], [108, 28], [20, 228], [108, 228]]) {
        const tx = px * 128 + ox; const ty = py * 256 + oy;
        g.fillStyle = 'rgba(15,23,42,0.52)'; g.beginPath(); g.arc(tx, ty, 3, 0, Math.PI * 2); g.fill();
        bg.fillStyle = '#222222'; bg.beginPath(); bg.arc(tx, ty, 3.2, 0, Math.PI * 2); bg.fill();
        ag.fillStyle = '#6b7280'; ag.beginPath(); ag.arc(tx, ty, 4, 0, Math.PI * 2); ag.fill();
      }
    }
  }
  const aniso = Math.min(8, Math.max(1, maxAniso || 4));
  const mk = (cv: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(cv);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  };
  return { map: mk(c, true), bumpMap: mk(bc, false), roughnessMap: mk(rc, false), aoMap: mk(ac, false) };
}

function createStandStairMaps(maxAniso: number): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const S = 256;
  const c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d')!;
  const bc = document.createElement('canvas'); bc.width = S; bc.height = S; const bg = bc.getContext('2d')!;
  g.fillStyle = '#475569'; g.fillRect(0, 0, S, S);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, S, S);
  const rnd = _seededPrng(5117);
  for (let i = 0; i < 6000; i++) {
    g.fillStyle = i & 1 ? 'rgba(15,23,42,0.14)' : 'rgba(226,232,240,0.08)';
    g.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  for (let y = 16; y < S; y += 22) {
    g.fillStyle = 'rgba(15,23,42,0.22)'; g.fillRect(0, y, S, 3);
    bg.fillStyle = '#424242'; bg.fillRect(0, y, S, 4);
  }
  const aniso = Math.min(8, Math.max(1, maxAniso || 4));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  const bumpMap = new THREE.CanvasTexture(bc); bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping; bumpMap.anisotropy = aniso;
  return { map, bumpMap };
}

function createSeatShellMaps(maxAniso: number): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const S = 256;
  const c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d')!;
  const bc = document.createElement('canvas'); bc.width = S; bc.height = S; const bg = bc.getContext('2d')!;
  g.fillStyle = '#e8edf5'; g.fillRect(0, 0, S, S);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, S, S);
  const gr = g.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, 'rgba(255,255,255,0.26)'); gr.addColorStop(0.28, 'rgba(255,255,255,0.04)');
  gr.addColorStop(0.85, 'rgba(15,23,42,0.12)'); gr.addColorStop(1, 'rgba(15,23,42,0.24)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const rnd = _seededPrng(3141);
  for (let i = 0; i < 8000; i++) {
    const x = rnd() * S; const y = rnd() * S;
    g.fillStyle = i & 1 ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)'; g.fillRect(x, y, 1.5, 1.5);
    bg.fillStyle = i & 1 ? 'rgba(152,152,152,0.25)' : 'rgba(104,104,104,0.25)'; bg.fillRect(x, y, 1.5, 1.5);
  }
  g.fillStyle = 'rgba(15,23,42,0.25)'; g.fillRect(S * 0.42, S * 0.62, S * 0.16, 4);
  bg.fillStyle = '#252525'; bg.fillRect(S * 0.42, S * 0.62, S * 0.16, 5);
  const aniso = Math.min(8, Math.max(1, maxAniso || 4));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = aniso;
  const bumpMap = new THREE.CanvasTexture(bc); bumpMap.anisotropy = aniso;
  return { map, bumpMap };
}

function createVomitoryPortalTexture(maxAniso: number): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d')!;
  const tun = g.createLinearGradient(0, 0, 0, S);
  tun.addColorStop(0, '#020612'); tun.addColorStop(0.55, '#07111e'); tun.addColorStop(1, '#1a2538');
  g.fillStyle = tun; g.fillRect(0, 0, S, S);
  const glow = g.createRadialGradient(S * 0.5, S * 0.54, 14, S * 0.5, S * 0.54, S * 0.44);
  glow.addColorStop(0, 'rgba(251,191,36,0.42)'); glow.addColorStop(0.5, 'rgba(251,191,36,0.12)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 6; i++) {
    const sy = 310 + i * 32; const pad = 42 - i * 5;
    g.fillStyle = i & 1 ? '#293548' : '#334155'; g.fillRect(pad, sy, S - pad * 2, 24);
    g.fillStyle = '#eab308'; g.fillRect(pad, sy, S - pad * 2, 4);
  }
  g.fillStyle = '#1e293b'; g.fillRect(0, 0, S, 58);
  g.fillStyle = '#10b981'; g.fillRect(S * 0.31, 14, S * 0.38, 30);
  g.fillStyle = '#03120c'; g.font = '800 22px "Barlow Condensed", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', S * 0.5, 30);
  g.fillStyle = '#0f172a'; g.fillRect(0, 0, 26, S); g.fillRect(S - 26, 0, 26, S);
  g.fillStyle = '#94a3b8'; g.fillRect(26, 0, 5, S); g.fillRect(S - 31, 0, 5, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso || 4)); tex.needsUpdate = true;
  return tex;
}

function createSpectatorFabricBump(maxAniso: number): THREE.CanvasTexture {
  const W = 256; const H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 3) { g.fillStyle = y % 6 === 0 ? '#969696' : '#6c6c6c'; g.fillRect(0, y, W, 1.5); }
  for (let x = 0; x < W; x += 4) { g.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)'; g.fillRect(x, 0, 1.5, H); }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso || 4)); tex.needsUpdate = true;
  return tex;
}

function createSpectatorHairTexture(maxAniso: number): THREE.CanvasTexture {
  const W = 128; const H = 64;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, W, H);
  const rnd = _seededPrng(991);
  for (let x = 0; x < W; x += 2) {
    const sh = 195 + Math.floor(rnd() * 48);
    g.fillStyle = `rgb(${sh},${sh},${sh})`; g.fillRect(x, 0, 1.5, H);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso || 4)); tex.needsUpdate = true;
  return tex;
}

function createStandMaps(maxAniso: number): {
  map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; aoMap: THREE.CanvasTexture;
} {
  const mats = createStandConcreteMaps(maxAniso);
  _legacyStandTexRegistry.add(mats.map);
  _legacyStandTexRegistry.add(mats.bumpMap);
  _legacyStandTexRegistry.add(mats.aoMap);
  return { map: mats.map, bumpMap: mats.bumpMap, aoMap: mats.aoMap };
}

function createSpectatorTorsoTexture(maxAniso: number): THREE.CanvasTexture {
  const W = 256; const H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#f2f5f9'; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 16) {
    g.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.04)';
    g.fillRect(x, 0, 8, H);
  }
  g.fillStyle = 'rgba(15,23,42,0.16)'; g.fillRect(63, 0, 2, H); g.fillRect(191, 0, 2, H);
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(0, 0, W, 12);
  g.fillStyle = 'rgba(15,23,42,0.52)'; g.beginPath(); g.ellipse(128, 4, 24, 13, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(128, 4, 17, 9, 0, 0, Math.PI * 2); g.fill();
  const chest = g.createRadialGradient(128, 44, 6, 128, 44, 46);
  chest.addColorStop(0, 'rgba(255,255,255,0.18)'); chest.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = chest; g.fillRect(68, 8, 120, 84);
  const hem = g.createLinearGradient(0, 86, 0, H);
  hem.addColorStop(0, 'rgba(15,23,42,0)'); hem.addColorStop(1, 'rgba(15,23,42,0.34)');
  g.fillStyle = hem; g.fillRect(0, 86, W, H - 86);
  g.fillStyle = 'rgba(15,23,42,0.25)'; g.beginPath(); g.arc(140, 38, 4.5, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso || 4)); tex.needsUpdate = true;
  return tex;
}

function createSpectatorHeadTexture(maxAniso: number): THREE.CanvasTexture {
  const W = 256; const H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#f7e6d6'; g.fillRect(0, 0, W, H);
  const rnd = _seededPrng(4099);
  for (let i = 0; i < 4200; i++) {
    g.fillStyle = i & 1 ? 'rgba(140,80,55,0.04)' : 'rgba(255,248,240,0.05)';
    g.fillRect(rnd() * W, rnd() * H, 2, 2);
  }
  const neckAo = g.createLinearGradient(0, 96, 0, H);
  neckAo.addColorStop(0, 'rgba(60,32,20,0)'); neckAo.addColorStop(1, 'rgba(60,32,20,0.40)');
  g.fillStyle = neckAo; g.fillRect(0, 96, W, H - 96);
  for (const cx of [112, 144]) {
    const bl = g.createRadialGradient(cx, 74, 1, cx, 74, 11);
    bl.addColorStop(0, 'rgba(210,105,90,0.16)'); bl.addColorStop(1, 'rgba(210,105,90,0)');
    g.fillStyle = bl; g.beginPath(); g.arc(cx, 74, 11, 0, Math.PI * 2); g.fill();
  }
  for (const ex of [64, 192]) {
    g.fillStyle = 'rgba(120,72,48,0.22)'; g.beginPath(); g.ellipse(ex, 67, 5, 8, 0, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(32,24,18,0.78)'; g.fillRect(112, 54, 10, 3); g.fillRect(134, 54, 10, 3);
  for (const mx of [117, 139]) {
    g.fillStyle = '#f8fafc'; g.beginPath(); g.ellipse(mx, 63, 4.2, 3.0, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1b1715'; g.beginPath(); g.arc(mx, 63, 2.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.65)'; g.beginPath(); g.arc(mx - 0.8, 62.1, 0.9, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(120,68,46,0.28)'; g.beginPath(); g.ellipse(128, 73, 2.8, 4.2, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(145,76,68,0.52)'; g.beginPath(); g.ellipse(128, 84, 7.5, 2.1, 0, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso || 4)); tex.needsUpdate = true;
  return tex;
}

function createSculptedTorsoGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.145, 0.00),
    new THREE.Vector2(0.165, 0.14),
    new THREE.Vector2(0.192, 0.34),
    new THREE.Vector2(0.214, 0.46),
    new THREE.Vector2(0.185, 0.52),
    new THREE.Vector2(0.068, 0.55),
    new THREE.Vector2(0.052, 0.61),
  ];
  const body = new THREE.LatheGeometry(pts, 12, Math.PI, Math.PI * 2);
  body.scale(1.06, 1.0, 0.72);
  const pos = body.getAttribute('position');
  const uv = body.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    uv.setY(i, _clampNum(pos.getY(i) / 0.56, 0, 1));
  }
  uv.needsUpdate = true;
  const parts: THREE.BufferGeometry[] = [body];
  const upVec = new THREE.Vector3(0, 1, 0);
  const remap = (g: THREE.BufferGeometry, uBase: number) => {
    const uAttr = g.getAttribute('uv');
    for (let i = 0; i < uAttr.count; i++) uAttr.setXY(i, uBase + uAttr.getX(i) * 0.08, 0.32 + uAttr.getY(i) * 0.32);
    uAttr.needsUpdate = true;
  };
  for (const side of [-1, 1]) {
    const sh = new THREE.SphereGeometry(0.058, 7, 6);
    sh.translate(side * 0.215, 0.45, 0.0); remap(sh, side < 0 ? 0.14 : 0.78); parts.push(sh);
    const p0 = new THREE.Vector3(side * 0.222, 0.44, 0.00);
    const p1 = new THREE.Vector3(side * 0.232, 0.21, 0.06);
    const d1 = p1.clone().sub(p0);
    const ua = new THREE.CylinderGeometry(0.044, 0.052, d1.length(), 7);
    ua.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(upVec, d1.clone().normalize()));
    ua.translate((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, (p0.z + p1.z) * 0.5);
    remap(ua, side < 0 ? 0.14 : 0.78); parts.push(ua);
    const p2 = new THREE.Vector3(side * 0.155, 0.05, 0.24);
    const d2 = p2.clone().sub(p1);
    const fa = new THREE.CylinderGeometry(0.036, 0.044, d2.length(), 7);
    fa.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(upVec, d2.clone().normalize()));
    fa.translate((p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5, (p1.z + p2.z) * 0.5);
    remap(fa, side < 0 ? 0.14 : 0.78); parts.push(fa);
  }
  return mergeGeosSimple(parts);
}

function createSpectatorHeadGeometry(): THREE.BufferGeometry {
  return new THREE.SphereGeometry(0.115, 12, 10, -Math.PI / 2, Math.PI * 2);
}

function createSpectatorHairGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.121, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
  g.rotateX(-0.52);
  g.translate(0, 0.012, -0.012);
  return g;
}

function createBucketSeatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bracket = new THREE.BoxGeometry(0.14, 0.245, 0.11); bracket.translate(0, 0.1225, -0.07); parts.push(bracket);
  const pan = new THREE.BoxGeometry(0.46, 0.056, 0.40); pan.translate(0, 0.270, 0.02); parts.push(pan);
  const lip = new THREE.CylinderGeometry(0.028, 0.028, 0.46, 8); lip.rotateZ(Math.PI / 2); lip.translate(0, 0.270, 0.22); parts.push(lip);
  const back = new THREE.BoxGeometry(0.46, 0.38, 0.052); back.rotateX(-0.14); back.translate(0, 0.47, -0.175); parts.push(back);
  const cap = new THREE.CylinderGeometry(0.026, 0.026, 0.46, 8); cap.rotateZ(Math.PI / 2); cap.translate(0, 0.655, -0.201); parts.push(cap);
  return mergeGeosSimple(parts);
}

function createSeatedLegsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pelvis = new THREE.BoxGeometry(0.32, 0.13, 0.24); pelvis.translate(0, 0.065, -0.01); parts.push(pelvis);
  for (const side of [-1, 1]) {
    const thigh = new THREE.BoxGeometry(0.112, 0.098, 0.36); thigh.translate(side * 0.092, 0.051, 0.16); parts.push(thigh);
    const shin = new THREE.BoxGeometry(0.094, 0.32, 0.094); shin.translate(side * 0.092, -0.14, 0.31); parts.push(shin);
    const shoe = new THREE.BoxGeometry(0.094, 0.065, 0.19); shoe.translate(side * 0.092, -0.2675, 0.365); parts.push(shoe);
  }
  return mergeGeosSimple(parts);
}

interface ProceduralSeatSlot {
  x: number; treadY: number; z: number; occupied: boolean; scale: number; phase: number; swayBias: number;
}

interface ProceduralStandAnimPack {
  group: THREE.Group;
  torsoMesh: THREE.InstancedMesh;
  headMesh: THREE.InstancedMesh;
  hairMesh: THREE.InstancedMesh;
  slots: ProceduralSeatSlot[];
}

interface ProceduralStadiumBowl {
  primaryCrowd: THREE.InstancedMesh;
  crowdData: { x: number; y: number; z: number; ph: number; sy: number }[];
  totalSeats: number;
  totalSpectators: number;
  update: (t: number, cheer: number) => void;
  applyMood: (mood: StadiumMood) => void;
  applyRayTracing: (enabled: boolean, mood: StadiumMood) => void;
}

interface ProceduralBowlOpts {
  scene: THREE.Scene;
  groups: {
    north: THREE.Group; south: THREE.Group; west: THREE.Group; east: THREE.Group;
    nw: THREE.Group; ne: THREE.Group; sw: THREE.Group; se: THREE.Group;
  };
  legacyCrowdMeshes: THREE.Object3D[];
  keepObjects: THREE.Object3D[];
  maxAniso: number;
  isSoftwareGl: boolean;
  initialMood: StadiumMood;
}

function createProceduralStadiumBowl(opts: ProceduralBowlOpts): ProceduralStadiumBowl {
  const { groups, scene, maxAniso, initialMood } = opts;
  const sideGroups: THREE.Group[] = [
    groups.north, groups.south, groups.west, groups.east,
    groups.nw, groups.ne, groups.sw, groups.se,
  ];
  const sideGroupSet = new Set<THREE.Object3D>(sideGroups);

  const keepSet = new Set<THREE.Object3D>();
  for (let i = 0; i < opts.keepObjects.length; i++) {
    let cur: THREE.Object3D | null = opts.keepObjects[i];
    while (cur && cur !== scene) {
      if (sideGroupSet.has(cur)) break;
      keepSet.add(cur);
      cur = cur.parent;
    }
  }

  const disposedSet = new Set<THREE.Object3D>();
  for (let i = 0; i < opts.legacyCrowdMeshes.length; i++) {
    const obj = opts.legacyCrowdMeshes[i];
    if (!obj || disposedSet.has(obj)) continue;
    disposedSet.add(obj);
    obj.visible = false;
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      const im = obj as THREE.InstancedMesh;
      im.count = 0; im.geometry?.dispose();
      const mat = im.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
    obj.parent?.remove(obj);
  }

  const hasLegacyStandTex = (obj: THREE.Object3D): boolean => {
    const m = (obj as THREE.Mesh).material;
    if (!m) return false;
    const mats = Array.isArray(m) ? m : [m];
    for (let i = 0; i < mats.length; i++) {
      const std = mats[i] as THREE.MeshStandardMaterial;
      if (std.map && _legacyStandTexRegistry.has(std.map)) return true;
      if (std.bumpMap && _legacyStandTexRegistry.has(std.bumpMap)) return true;
      if (std.aoMap && _legacyStandTexRegistry.has(std.aoMap)) return true;
    }
    return false;
  };

  scene.updateMatrixWorld(true);
  const measuredBoxes = new Map<THREE.Group, THREE.Box3>();
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();

  for (let gi = 0; gi < sideGroups.length; gi++) {
    const grp = sideGroups[gi];
    const toRemove: THREE.Object3D[] = [];
    let legacyMaxY = 0;
    const unionBox = new THREE.Box3();

    for (let ci = 0; ci < grp.children.length; ci++) {
      const ch = grp.children[ci];
      if (keepSet.has(ch)) continue;
      let containsKeep = false;
      ch.traverse((node) => { if (keepSet.has(node)) containsKeep = true; });
      if (containsKeep) continue;
      if (hasLegacyStandTex(ch)) {
        tmpBox.setFromObject(ch);
        if (!tmpBox.isEmpty()) { unionBox.union(tmpBox); legacyMaxY = Math.max(legacyMaxY, tmpBox.max.y); }
        toRemove.push(ch);
      }
    }
    if (!unionBox.isEmpty()) measuredBoxes.set(grp, unionBox);

    const refMaxY = legacyMaxY > 2.5 ? legacyMaxY : 9.0;
    for (let ci = 0; ci < grp.children.length; ci++) {
      const ch = grp.children[ci];
      if (toRemove.includes(ch) || keepSet.has(ch)) continue;
      if (!(ch as THREE.Mesh).isMesh && ch.type !== 'Group') continue;
      let containsKeep = false;
      ch.traverse((node) => { if (keepSet.has(node)) containsKeep = true; });
      if (containsKeep) continue;
      if ((ch as THREE.InstancedMesh).isInstancedMesh && (ch as THREE.InstancedMesh).count >= 120) {
        toRemove.push(ch); continue;
      }
      tmpBox.setFromObject(ch);
      if (tmpBox.isEmpty()) continue;
      tmpBox.getSize(tmpSize);
      const insideInner = Math.abs(tmpBox.max.x) < 38.2 && Math.abs(tmpBox.min.x) < 38.2
        && Math.abs(tmpBox.max.z) < 26.2 && Math.abs(tmpBox.min.z) < 26.2;
      if (insideInner) continue;
      if ((tmpBox.max.y > 13.0 && tmpSize.y > 10.0) || (tmpSize.y > 6.0 && Math.min(tmpSize.x, tmpSize.z) < 2.2) || tmpBox.min.y > refMaxY - 0.1) continue;
      if (tmpBox.max.y <= refMaxY + 0.85 && (tmpSize.x >= 3.0 || tmpSize.z >= 3.0)) toRemove.push(ch);
    }
    for (let ri = 0; ri < toRemove.length; ri++) {
      const rem = toRemove[ri];
      grp.remove(rem);
      rem.traverse((node) => { const mesh = node as THREE.Mesh; if (mesh.isMesh) mesh.geometry?.dispose(); });
    }
  }

  const nBox = measuredBoxes.get(groups.north);
  const sBox = measuredBoxes.get(groups.south);
  const wBox = measuredBoxes.get(groups.west);
  const eBox = measuredBoxes.get(groups.east);

  const frontNS = 24.4;
  const frontWE = 36.6;
  const lenNS = 70.4;
  const lenWE = 46.2;
  const measuredDepth = nBox ? nBox.max.z - nBox.min.z : 8.4;
  const measuredTopY = nBox ? nBox.max.y : 5.6;

  const baseY = 1.05;
  const targetDepth = _clampNum(measuredDepth, 7.35, 11.5);
  const numRows = Math.round(_clampNum(Math.round(targetDepth / 1.05), 6, 10));
  const rowDepthM = targetDepth / numRows;
  const rowRiseM = _clampNum((measuredTopY - baseY) / Math.max(1, numRows - 1), 0.48, 0.72);
  const seatPitchX = 0.62;
  const seatPanH = 0.30;

  const concMaps = createStandConcreteMaps(maxAniso);
  const stairMaps = createStandStairMaps(maxAniso);
  const seatMaps = createSeatShellMaps(maxAniso);
  const vomTex = createVomitoryPortalTexture(maxAniso);
  const torsoTex = createSpectatorTorsoTexture(maxAniso);
  const fabricBump = createSpectatorFabricBump(maxAniso);
  const headTex = createSpectatorHeadTexture(maxAniso);
  const hairTex = createSpectatorHairTexture(maxAniso);

  const concreteMat = new THREE.MeshStandardMaterial({
    map: concMaps.map, bumpMap: concMaps.bumpMap, bumpScale: 0.045,
    roughnessMap: concMaps.roughnessMap, aoMap: concMaps.aoMap, aoMapIntensity: 0.65,
    roughness: 0.88, metalness: 0.04, envMapIntensity: 0.42,
  });
  const parapetMat = new THREE.MeshStandardMaterial({
    map: concMaps.map, bumpMap: concMaps.bumpMap, bumpScale: 0.03,
    roughness: 0.78, metalness: 0.06, color: 0xdbe2ec, envMapIntensity: 0.48,
  });
  const stairMat = new THREE.MeshStandardMaterial({
    map: stairMaps.map, bumpMap: stairMaps.bumpMap, bumpScale: 0.04,
    roughness: 0.84, metalness: 0.05, envMapIntensity: 0.4,
  });
  const nosingMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55, metalness: 0.08 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.85 });
  const portalGlowMat = new THREE.MeshBasicMaterial({ map: vomTex, transparent: true, opacity: 0.92 });
  const darkRecessMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.95, metalness: 0.02 });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: seatMaps.map, bumpMap: seatMaps.bumpMap, bumpScale: 0.015,
    roughness: 0.48, metalness: 0.08, envMapIntensity: 0.58,
  });
  const torsoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: torsoTex, bumpMap: fabricBump, bumpScale: 0.016,
    roughness: 0.78, metalness: 0.03, envMapIntensity: 0.55,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: headTex, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.48 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: hairTex, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.35 });
  const legsMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.03, envMapIntensity: 0.38 });

  const seatGeo = createBucketSeatGeometry();
  const legsGeo = createSeatedLegsGeometry();
  const torsoGeo = createSculptedTorsoGeometry();
  const headGeo = createSpectatorHeadGeometry();
  const hairGeo = createSpectatorHairGeometry();

  const SEAT_NAVY = new THREE.Color('#1d4ed8');
  const SEAT_DEEP = new THREE.Color('#1e3a8a');
  const SEAT_ACCENT = new THREE.Color('#e2e8f0');
  const SKIN_TINTS = ['#ffffff', '#f1d4be', '#deb490', '#bc8b63', '#976842', '#7c5031'].map((h) => new THREE.Color(h));
  const HAIR_TINTS = ['#1b1816', '#2d1f16', '#4b311e', '#7c562c', '#ab8549', '#4b5058', '#6c2e20'].map((h) => new THREE.Color(h));
  const PANTS_TINTS = ['#1e293b', '#0f172a', '#273449', '#334155', '#1c2a3a', '#3b3a36'].map((h) => new THREE.Color(h));
  const HOME_SHIRTS = ['#ef4444', '#dc2626', '#f8fafc', '#e2e8f0', '#b91c1c', '#334155', '#f59e0b'].map((h) => new THREE.Color(h));
  const AWAY_SHIRTS = ['#facc15', '#2563eb', '#16a34a', '#f8fafc', '#1e3a8a', '#38bdf8', '#334155'].map((h) => new THREE.Color(h));
  const MIXED_SHIRTS = ['#ef4444', '#facc15', '#2563eb', '#f8fafc', '#16a34a', '#38bdf8', '#334155', '#475569', '#9f1239'].map((h) => new THREE.Color(h));

  const dummy = new THREE.Object3D();
  const qRot = new THREE.Quaternion();
  const eu = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vOff = new THREE.Vector3();
  const vScl = new THREE.Vector3();
  const animPacks: ProceduralStandAnimPack[] = [];
  const allCrowdData: { x: number; y: number; z: number; ph: number; sy: number }[] = [];
  let totalSeats = 0;
  let totalSpectators = 0;

  const buildStandSection = (
    targetGroup: THREE.Group, originX: number, originZ: number, yawRad: number,
    lengthM: number, palette: THREE.Color[], seed: number, isCorner: boolean,
  ): THREE.InstancedMesh | null => {
    const rnd = _seededPrng(seed);
    const sub = new THREE.Group();
    sub.position.set(originX, 0, originZ);
    sub.rotation.y = yawRad;
    targetGroup.add(sub);

    const halfLen = lengthM * 0.5;
    const hasVomitory = !isCorner && lengthM >= 30 && numRows >= 6;
    const vomW = hasVomitory ? Math.min(4.2, lengthM * 0.14) : 0;
    const vomHalf = vomW * 0.5;
    const vomStartRow = 1;
    const vomEndRow = hasVomitory ? Math.min(numRows - 2, 4) : -1;
    const aisleWidth = isCorner ? 0 : (lengthM >= 56 ? 1.65 : 1.5);
    const aisles: number[] = isCorner ? [] : lengthM >= 56 ? [-lengthM * 0.27, lengthM * 0.27] : lengthM >= 32 ? [-lengthM * 0.29, lengthM * 0.29] : [];

    const isInsideAisle = (lx: number): boolean => {
      for (let i = 0; i < aisles.length; i++) if (Math.abs(lx - aisles[i]) < aisleWidth * 0.5 + 0.22) return true;
      return false;
    };
    const isInsideVom = (row: number, lx: number): boolean =>
      hasVomitory && row >= vomStartRow && row <= vomEndRow && Math.abs(lx) < vomHalf + 0.25;

    const frontWallH = baseY + 0.22;
    const fwMesh = new THREE.Mesh(applyBoxWorldUVs(new THREE.BoxGeometry(lengthM, frontWallH, 0.36), 4.0, 4.0), parapetMat);
    fwMesh.position.set(0, frontWallH * 0.5, 0.18); fwMesh.receiveShadow = true; sub.add(fwMesh);
    const topRailGeo = new THREE.CylinderGeometry(0.028, 0.028, lengthM, 6); topRailGeo.rotateZ(Math.PI / 2);
    const topRail = new THREE.Mesh(topRailGeo, railMat); topRail.position.set(0, baseY + 0.46, 0.18); sub.add(topRail);

    const addStepSlab = (xMin: number, xMax: number, zBack: number, zFront: number, topY: number) => {
      const w = xMax - xMin; const d = zFront - zBack;
      if (w < 0.05 || d < 0.05) return;
      const m = new THREE.Mesh(applyBoxWorldUVs(new THREE.BoxGeometry(w, topY, d), 4.0, 4.0), concreteMat);
      m.position.set((xMin + xMax) * 0.5, topY * 0.5, (zBack + zFront) * 0.5); m.receiveShadow = true; sub.add(m);
    };

    for (let r = 0; r < numRows; r++) {
      const treadY = baseY + r * rowRiseM;
      const zFront = -r * rowDepthM; const zBack = -(r + 1) * rowDepthM;
      if (hasVomitory && r >= vomStartRow && r <= vomEndRow) {
        addStepSlab(-halfLen, -vomHalf, zBack, zFront, treadY);
        addStepSlab(vomHalf, halfLen, zBack, zFront, treadY);
        if (r === vomStartRow) addStepSlab(-vomHalf, vomHalf, -(vomEndRow + 1) * rowDepthM, -vomStartRow * rowDepthM, treadY);
      } else {
        addStepSlab(-halfLen, halfLen, zBack, zFront, treadY);
      }
    }

    if (hasVomitory) {
      const vomFloorY = baseY + vomStartRow * rowRiseM;
      const vomH = (vomEndRow - vomStartRow + 1) * rowRiseM;
      const vomZFront = -vomStartRow * rowDepthM;
      const vomZBack = -(vomEndRow + 1) * rowDepthM;
      const vomDepth = vomZFront - vomZBack;
      const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(vomW, vomH), portalGlowMat);
      backPlane.position.set(0, vomFloorY + vomH * 0.5, vomZBack + 0.08); sub.add(backPlane);
      const ceiling = new THREE.Mesh(applyBoxWorldUVs(new THREE.BoxGeometry(vomW + 0.4, 0.28, vomDepth + 0.2), 4.0, 4.0), darkRecessMat);
      ceiling.position.set(0, vomFloorY + vomH - 0.14, (vomZFront + vomZBack) * 0.5); sub.add(ceiling);
      for (const s of [-1, 1]) {
        const pier = new THREE.Mesh(applyBoxWorldUVs(new THREE.BoxGeometry(0.24, vomH, vomDepth), 4.0, 4.0), parapetMat);
        pier.position.set(s * (vomHalf + 0.12), vomFloorY + vomH * 0.5, (vomZFront + vomZBack) * 0.5); sub.add(pier);
        const hRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, vomDepth * 0.85), railMat);
        hRail.position.set(s * (vomHalf - 0.08), vomFloorY + 0.45, (vomZFront + vomZBack) * 0.5); sub.add(hRail);
      }
    }

    const totalDepthActual = numRows * rowDepthM;
    const topTerraceY = baseY + (numRows - 1) * rowRiseM;
    const backWallH = topTerraceY + 1.5;
    const bwMesh = new THREE.Mesh(applyBoxWorldUVs(new THREE.BoxGeometry(lengthM + 0.56, backWallH, 0.48), 4.0, 4.0), concreteMat);
    bwMesh.position.set(0, backWallH * 0.5, -totalDepthActual - 0.24); bwMesh.receiveShadow = true; sub.add(bwMesh);
    for (const s of [-1, 1]) {
      const flMesh = new THREE.Mesh(applyBoxWorldUVs(new THREE.BoxGeometry(0.32, backWallH * 0.92, totalDepthActual + 0.4), 4.0, 4.0), concreteMat);
      flMesh.position.set(s * (halfLen + 0.16), backWallH * 0.46, -totalDepthActual * 0.5); sub.add(flMesh);
    }

    for (let ai = 0; ai < aisles.length; ai++) {
      const ax = aisles[ai];
      for (let r = 0; r < numRows; r++) {
        const subH = 0.08 + rowRiseM * 0.5;
        const subY = baseY + r * rowRiseM + rowRiseM * 0.5;
        const stepMesh = new THREE.Mesh(applyBoxWorldUVs(new THREE.BoxGeometry(aisleWidth, subH, rowDepthM * 0.52), aisleWidth, 1.2), stairMat);
        stepMesh.position.set(ax, subY - subH * 0.5, -(r + 0.75) * rowDepthM); stepMesh.receiveShadow = true; sub.add(stepMesh);
        for (let half = 0; half < 2; half++) {
          const noseY = baseY + r * rowRiseM + (half === 1 ? rowRiseM * 0.5 : 0) + 0.008;
          const noseZ = -(r + half * 0.5) * rowDepthM - 0.04;
          const nMesh = new THREE.Mesh(new THREE.BoxGeometry(aisleWidth - 0.08, 0.025, 0.075), nosingMat);
          nMesh.position.set(ax, noseY, noseZ); sub.add(nMesh);
        }
      }
      const railLen = Math.hypot(totalDepthActual, (numRows - 1) * rowRiseM);
      const railAng = Math.atan2((numRows - 1) * rowRiseM, totalDepthActual);
      const aRail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, railLen, 6), railMat);
      aRail.rotation.x = -(Math.PI * 0.5 - railAng);
      aRail.position.set(ax, baseY + (numRows - 1) * rowRiseM * 0.5 + 0.92, -totalDepthActual * 0.5);
      sub.add(aRail);
    }

    // Single Source of Truth: SeatSlot[]
    const slots: ProceduralSeatSlot[] = [];
    const numCols = Math.max(1, Math.floor((lengthM - 1.2) / seatPitchX));
    const startX = -((numCols - 1) * seatPitchX) * 0.5;
    for (let r = 0; r < numRows; r++) {
      const treadY = baseY + r * rowRiseM;
      const seatZ = -(r + 0.70) * rowDepthM;
      for (let c = 0; c < numCols; c++) {
        const lx = startX + c * seatPitchX;
        if (isInsideAisle(lx) || isInsideVom(r, lx)) continue;
        const cluster = Math.sin(lx * 0.38 + r * 1.15 + seed * 0.07) * 0.5 + 0.5;
        slots.push({
          x: lx, treadY, z: seatZ,
          occupied: rnd() < 0.80 + cluster * 0.16,
          scale: 0.95 + rnd() * 0.09,
          phase: rnd() * Math.PI * 2,
          swayBias: (rnd() - 0.5) * 0.09,
        });
      }
    }
    if (slots.length === 0) return null;
    totalSeats += slots.length;

    const seatMesh = new THREE.InstancedMesh(seatGeo, seatMat, slots.length);
    seatMesh.receiveShadow = true; seatMesh.castShadow = false;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      dummy.position.set(s.x, s.treadY, s.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      seatMesh.setMatrixAt(i, dummy.matrix);
      const rApprox = Math.round((s.treadY - baseY) / Math.max(0.1, rowRiseM));
      const accent = !isCorner && rApprox === Math.floor(numRows * 0.5) && Math.abs(s.x) > 4.0;
      seatMesh.setColorAt(i, accent ? SEAT_ACCENT : (rApprox & 1 ? SEAT_NAVY : SEAT_DEEP));
    }
    seatMesh.instanceMatrix.needsUpdate = true;
    if (seatMesh.instanceColor) seatMesh.instanceColor.needsUpdate = true;
    seatMesh.frustumCulled = false; sub.add(seatMesh);

    const occSlots = slots.filter((s) => s.occupied);
    if (occSlots.length === 0) return null;
    totalSpectators += occSlots.length;

    const legsMesh = new THREE.InstancedMesh(legsGeo, legsMat, occSlots.length);
    const torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, occSlots.length);
    const headMesh = new THREE.InstancedMesh(headGeo, headMat, occSlots.length);
    const hairMesh = new THREE.InstancedMesh(hairGeo, hairMat, occSlots.length);
    sub.updateMatrixWorld(true);
    const worldV = new THREE.Vector3();

    for (let i = 0; i < occSlots.length; i++) {
      const s = occSlots[i];
      const sc = s.scale;
      const sitY = s.treadY + seatPanH;
      dummy.position.set(s.x, sitY, s.z + 0.04); dummy.rotation.set(0, 0, 0);
      dummy.scale.set(_clampNum(sc, 0.96, 1.03), 1.0, _clampNum(sc, 0.96, 1.03)); dummy.updateMatrix();
      legsMesh.setMatrixAt(i, dummy.matrix);
      legsMesh.setColorAt(i, PANTS_TINTS[Math.floor(rnd() * PANTS_TINTS.length)]);

      const waistY = sitY + 0.11;
      dummy.position.set(s.x, waistY, s.z + 0.04); dummy.rotation.set(0, s.swayBias, 0);
      dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
      torsoMesh.setMatrixAt(i, dummy.matrix);
      torsoMesh.setColorAt(i, palette[Math.floor(rnd() * palette.length)]);

      dummy.position.set(s.x, waistY + 0.68 * sc, s.z + 0.04); dummy.rotation.set(0, s.swayBias, 0);
      dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix); headMesh.setColorAt(i, SKIN_TINTS[Math.floor(rnd() * SKIN_TINTS.length)]);
      hairMesh.setMatrixAt(i, dummy.matrix); hairMesh.setColorAt(i, HAIR_TINTS[Math.floor(rnd() * HAIR_TINTS.length)]);

      worldV.set(s.x, waistY, s.z + 0.04).applyMatrix4(sub.matrixWorld);
      allCrowdData.push({ x: worldV.x, y: worldV.y, z: worldV.z, ph: s.phase, sy: sc });
    }
    for (const im of [legsMesh, torsoMesh, headMesh, hairMesh]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; sub.add(im);
    }
    animPacks.push({ group: targetGroup, torsoMesh, headMesh, hairMesh, slots: occSlots });
    return torsoMesh;
  };

  const primary = buildStandSection(groups.north, 0, -frontNS, 0, lenNS, MIXED_SHIRTS, 1001, false);
  buildStandSection(groups.south, 0, frontNS, Math.PI, lenNS, MIXED_SHIRTS, 2002, false);
  buildStandSection(groups.west, -frontWE, 0, Math.PI * 0.5, lenWE, HOME_SHIRTS, 3003, false);
  buildStandSection(groups.east, frontWE, 0, -Math.PI * 0.5, lenWE, AWAY_SHIRTS, 4004, false);

  const halfNS = lenNS * 0.5; const halfWE = lenWE * 0.5;
  for (const cd of [
    { grp: groups.nw, sx: -1, sz: -1, pal: HOME_SHIRTS, seed: 5005 },
    { grp: groups.ne, sx: 1, sz: -1, pal: AWAY_SHIRTS, seed: 6006 },
    { grp: groups.sw, sx: -1, sz: 1, pal: HOME_SHIRTS, seed: 7007 },
    { grp: groups.se, sx: 1, sz: 1, pal: AWAY_SHIRTS, seed: 8008 },
  ]) {
    const pNx = cd.sx * halfNS; const pNz = cd.sz * frontNS;
    const pWx = cd.sx * frontWE; const pWz = cd.sz * halfWE;
    const mx = (pNx + pWx) * 0.5; const mz = (pNz + pWz) * 0.5;
    const dx = pNx - pWx; const dz = pNz - pWz;
    const chord = Math.hypot(dx, dz);
    let nx = -dz / (chord || 1); let nz = dx / (chord || 1);
    if (nx * -mx + nz * -mz < 0) { nx = -nx; nz = -nz; }
    buildStandSection(cd.grp, mx, mz, Math.atan2(nx, nz), Math.max(7.2, chord + 0.6), cd.pal, cd.seed, true);
  }

  // [OUTER_BOWL_ENCLOSURE]
  const outerWallMat = new THREE.MeshStandardMaterial({ color: 0x0b1320, roughness: 0.9, metalness: 0.08 });
  for (const [ox, oz, ow, od] of [[0,-34.2,92,1.2],[0,34.2,92,1.2],[-46.2,0,1.2,69.6],[46.2,0,1.2,69.6]] as [number,number,number,number][]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(ow, 7.4, od), outerWallMat);
    w.position.set(ox, 3.7, oz); w.castShadow = false; w.receiveShadow = true; scene.add(w);
  }
  const fallbackCrowd = primary ?? new THREE.InstancedMesh(torsoGeo, torsoMat, 1);

  const applyMood = (mood: StadiumMood) => {
    if (mood === 'Night') { portalGlowMat.opacity = 0.95; concreteMat.envMapIntensity = 0.42; seatMat.envMapIntensity = 0.58; torsoMat.envMapIntensity = 0.55; }
    else if (mood === 'Dusk') { portalGlowMat.opacity = 0.72; concreteMat.envMapIntensity = 0.48; seatMat.envMapIntensity = 0.62; torsoMat.envMapIntensity = 0.60; }
    else { portalGlowMat.opacity = 0.35; concreteMat.envMapIntensity = 0.55; seatMat.envMapIntensity = 0.68; torsoMat.envMapIntensity = 0.65; }
  };
  applyMood(initialMood);

  const applyRayTracing = (enabled: boolean, mood: StadiumMood) => {
    applyMood(mood);
    seatMat.roughness = enabled ? 0.36 : 0.48;
    concreteMat.roughness = enabled ? 0.80 : 0.88;
    parapetMat.roughness = enabled ? 0.70 : 0.78;
    if (enabled) { seatMat.envMapIntensity += 0.22; concreteMat.envMapIntensity += 0.16; }
  };

  let lastCalmUpdate = -10;
  const update = (t: number, cheer: number) => {
    const ch = _clampNum(cheer, 0, 1.5);
    if (ch < 0.22 && t - lastCalmUpdate < 0.05) return;
    lastCalmUpdate = t;
    for (let pi = 0; pi < animPacks.length; pi++) {
      const pack = animPacks[pi];
      if (!pack.group.visible) continue;
      const slots = pack.slots;
      const freq = 2.6 + ch * 5.2;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const sc = s.scale;
        const bounceY = ch > 0.22
          ? Math.max(0, Math.sin(t * freq + s.phase + s.x * 0.18)) * (0.035 + ch * 0.175)
          : Math.max(0, Math.sin(t * 2.1 + s.phase)) * 0.014;
        const leanX = ch > 0.22
          ? 0.04 + ch * 0.08 + Math.sin(t * (freq * 0.5) + s.phase) * 0.045
          : Math.sin(t * 1.4 + s.phase) * 0.02;
        const swayY = s.swayBias + Math.sin(t * (1.2 + ch * 1.8) + s.phase) * (0.03 + ch * 0.06);
        const wy = s.treadY + seatPanH + 0.11 + bounceY;
        eu.set(leanX, swayY, 0, 'YXZ');
        qRot.setFromEuler(eu);
        vScl.set(sc, sc, sc);
        vPos.set(s.x, wy, s.z + 0.04);
        pack.torsoMesh.setMatrixAt(i, dummy.matrix.compose(vPos, qRot, vScl));
        vOff.set(0, 0.68 * sc, 0).applyQuaternion(qRot);
        vPos.set(s.x + vOff.x, wy + vOff.y, s.z + 0.04 + vOff.z);
        dummy.matrix.compose(vPos, qRot, vScl);
        pack.headMesh.setMatrixAt(i, dummy.matrix);
        pack.hairMesh.setMatrixAt(i, dummy.matrix);
      }
      pack.torsoMesh.instanceMatrix.needsUpdate = true;
      pack.headMesh.instanceMatrix.needsUpdate = true;
      pack.hairMesh.instanceMatrix.needsUpdate = true;
    }
  };

  return { primaryCrowd: fallbackCrowd, crowdData: allCrowdData, totalSeats, totalSpectators, update, applyMood, applyRayTracing };
}









function createStadiumEnvironmentMap(renderer: THREE.WebGLRenderer, mood: StadiumMood): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const skyCol = mood === 'Night' ? 0x0b1a36 : mood === 'Dusk' ? 0x4b264e : 0x7ac0f8;
  const bounceCol = mood === 'Night' ? 0x10361f : mood === 'Dusk' ? 0x1b3019 : 0x265c32;
  envScene.background = new THREE.Color(skyCol);

  // Soft stadium bowl horizon & turf bounce card
  const domeFloor = new THREE.Mesh(
    new THREE.CircleGeometry(40, 24),
    new THREE.MeshBasicMaterial({ color: bounceCol }),
  );
  domeFloor.rotation.x = -Math.PI / 2;
  domeFloor.position.y = -4;
  envScene.add(domeFloor);

  // 4 bright emissive stadium floodlight panels so Ray Tracing produces sharp metallic/leather/turf highlights
  const panelColor = mood === 'Dusk' ? new THREE.Color(4.5, 2.9, 1.8) : mood === 'Night' ? new THREE.Color(4.2, 4.6, 5.2) : new THREE.Color(3.6, 3.5, 3.2);
  const panelMat = new THREE.MeshBasicMaterial({ color: panelColor, side: THREE.DoubleSide });
  const panelGeo = new THREE.PlaneGeometry(8, 3.5);
  for (const [px, py, pz] of [
    [-20, 14, -15],
    [20, 14, -15],
    [-20, 14, 15],
    [20, 14, 15],
  ] as [number, number, number][]) {
    const p = new THREE.Mesh(panelGeo, panelMat);
    p.position.set(px, py, pz);
    p.lookAt(0, 0, 0);
    envScene.add(p);
  }

  const target = pmrem.fromScene(envScene, 0.04);
  domeFloor.geometry.dispose();
  (domeFloor.material as THREE.Material).dispose();
  panelGeo.dispose();
  panelMat.dispose();
  pmrem.dispose();
  return target.texture;
}

function ensureUv1(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.getAttribute('uv1') && geo.getAttribute('uv')) {
    geo.setAttribute('uv1', geo.getAttribute('uv'));
  }
  return geo;
}

export function buildStadium(
  scene: THREE.Scene,
  maxAniso: number,
  isSoftwareGl: boolean,
  renderer?: THREE.WebGLRenderer,
): StadiumBundle {
  let __procBowl: ProceduralStadiumBowl | null = null;
  let __procBowlMood: StadiumMood = 'Night';

  const hemi = new THREE.HemisphereLight(0x9bd0ff, 0x1d4e2d, 0.92);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff6e0, 2.05);
  sun.position.set(16, 42, 20);
  sun.castShadow = !isSoftwareGl;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 2.0;
  {
    const sc = sun.shadow.camera;
    sc.left = -44;
    sc.right = 44;
    sc.top = 30;
    sc.bottom = -30;
    sc.near = 2;
    sc.far = 145;
    sc.updateProjectionMatrix();
  }
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x6eb5ff, 1.0);
  rim.position.set(-34, 24, -28);
  scene.add(rim);

  // Pitch surface: 2048x1280 diffuse + tiled linear normalMap + dewy mow-stripe roughnessMap + perimeter AO
  const { map: pitchMap, normalMap: pitchNormal, roughnessMap: pitchRough, aoMap: pitchAo } = createPitchTextures(maxAniso);
  const pitchMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: pitchMap,
    normalMap: pitchNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: pitchRough,
    aoMap: pitchAo,
    aoMapIntensity: 0.55,
    roughness: 0.92,
    metalness: 0.0,
    clearcoat: 0.0,
    clearcoatRoughness: 0.36,
    sheen: 0.16,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0x6ee7b7),
    envMapIntensity: 0.35,
  });
  const pitchMesh = new THREE.Mesh(
    ensureUv1(new THREE.PlaneGeometry(FW * WS, FH * WS)),
    pitchMat,
  );
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  pitchMesh.frustumCulled = true;
  scene.add(pitchMesh);

  // Wide perimeter verge + athletic tartan running track apron (120m x 82m)
  const apronTex = createApronTrackTexture(maxAniso);
  const apronMat = new THREE.MeshStandardMaterial({
    map: apronTex,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.28,
  });
  const apron = new THREE.Mesh(
    ensureUv1(new THREE.PlaneGeometry(98, 70)),
    apronMat,
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.03;
  apron.receiveShadow = true;
  apron.frustumCulled = true;
  scene.add(apron);
  // [BAKED_STADIUM_LIGHTING_V3]
  const bakedPitchAO: Record<StadiumMood, THREE.CanvasTexture> = {
    Night: createBakedPitchShadowMap(maxAniso, 'Night'),
    Dusk: createBakedPitchShadowMap(maxAniso, 'Dusk'),
    Day: createBakedPitchShadowMap(maxAniso, 'Day'),
  };
  const bakedApronAO: Record<StadiumMood, THREE.CanvasTexture> = {
    Night: createBakedApronShadowMap(maxAniso, 'Night'),
    Dusk: createBakedApronShadowMap(maxAniso, 'Dusk'),
    Day: createBakedApronShadowMap(maxAniso, 'Day'),
  };
  pitchMat.aoMap = bakedPitchAO['Night']; pitchMat.aoMapIntensity = 0.88;
  (apronMat as THREE.MeshStandardMaterial).aoMap = bakedApronAO['Night'];
  (apronMat as THREE.MeshStandardMaterial).aoMapIntensity = 0.92;


  // Outer stadium concourse & natural textured parkland horizon (640m x 520m)
  const outerTex = createOuterGroundTexture(maxAniso);
  const outerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: outerTex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(640, 520),
    outerMat,
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.1;
  outerGround.receiveShadow = true;
  outerGround.frustumCulled = true;
  scene.add(outerGround);

  // Corner flags pivoted at ground base (0,0,0 local) so physics collision tilts both pole + cloth whip realistically
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.35 });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6, side: THREE.DoubleSide });
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.055, 1.5, 8);
  poleGeo.translate(0, 0.75, 0);
  const flagGeo = new THREE.PlaneGeometry(0.56, 0.34, 4, 1);
  flagGeo.translate(0.28, 0, 0);
  const flags: THREE.Mesh[] = [];
  const flagPivots: THREE.Group[] = [];
  const corners = [
    [-FW * WS * 0.5, -FH * WS * 0.5],
    [FW * WS * 0.5, -FH * WS * 0.5],
    [-FW * WS * 0.5, FH * WS * 0.5],
    [FW * WS * 0.5, FH * WS * 0.5],
  ];
  corners.forEach(([cx, cz]) => {
    const pivot = new THREE.Group();
    pivot.position.set(cx, 0, cz);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.castShadow = false;
    pivot.add(pole);
    const fl = new THREE.Mesh(flagGeo, flagMat);
    fl.position.set(0, 1.32, 0);
    fl.castShadow = false;
    pivot.add(fl);
    scene.add(pivot);
    flagPivots.push(pivot);
    flags.push(fl);
  });

  // Side + Corner groups allow smooth occlusion hiding when camera sweeps near touchline
  const northGroup = new THREE.Group();
  const southGroup = new THREE.Group();
  const westGroup = new THREE.Group();
  const eastGroup = new THREE.Group();
  const nwCorner = new THREE.Group();
  const neCorner = new THREE.Group();
  const swCorner = new THREE.Group();
  const seCorner = new THREE.Group();
  scene.add(northGroup, southGroup, westGroup, eastGroup, nwCorner, neCorner, swCorner, seCorner);

  // Expanded LED perimeter advertising boards (pushed back around the wider track apron)
  const adTex = createAdBoardTexture(maxAniso);
  const adMat = new THREE.MeshStandardMaterial({
    map: adTex,
    emissive: 0x0f293d,
    emissiveMap: adTex,
    emissiveIntensity: 0.6,
    roughness: 0.35,
    metalness: 0.25,
  });
  const adBoards: THREE.Mesh[] = [];
  const adLongGeo = new THREE.BoxGeometry(70.6, 0.96, 0.26);
  const adShortGeo = new THREE.BoxGeometry(0.26, 0.96, 46.4);
  const northAd = new THREE.Mesh(adLongGeo, adMat);
  northAd.position.set(0, 0.48, -23.4);
  const southAd = new THREE.Mesh(adLongGeo, adMat);
  southAd.position.set(0, 0.48, 23.4);
  const westAd = new THREE.Mesh(adShortGeo, adMat);
  westAd.position.set(-39.5, 0.48, 0);
  const eastAd = new THREE.Mesh(adShortGeo, adMat);
  eastAd.position.set(39.5, 0.48, 0);
  northGroup.add(northAd);
  southGroup.add(southAd);
  westGroup.add(westAd);
  eastGroup.add(eastAd);
  adBoards.push(northAd, southAd, westAd, eastAd);

  // Dual-tier grandstands + corner bowl stands with procedural bump/ao maps for stairs, vomitory entrances & molded seats
  const { map: seatTex, bumpMap: seatBump, aoMap: seatAo } = createStandMaps(maxAniso);
  const standMat = new THREE.MeshStandardMaterial({
    map: seatTex,
    bumpMap: seatBump,
    bumpScale: 0.14,
    aoMap: seatAo,
    aoMapIntensity: 0.65,
    roughness: 0.76,
    metalness: 0.08,
  });
  const riserMat = new THREE.MeshStandardMaterial({
    map: seatTex,
    bumpMap: seatBump,
    bumpScale: 0.14,
    aoMap: seatAo,
    aoMapIntensity: 0.65,
    color: 0xdbe5f2,
    roughness: 0.72,
    metalness: 0.1,
  });
  const bowlShellMat = new THREE.MeshStandardMaterial({ color: 0x1e2c40, roughness: 0.8, metalness: 0.18 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x263b52, roughness: 0.4, metalness: 0.52 });
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x5c6e85, roughness: 0.34, metalness: 0.66 });

  const standMeshesShadow: THREE.Mesh[] = [];
  // Lower deck (4 tiers) + Upper deck (2 elevated tiers) along North/South/West/East
  for (let tier = 0; tier < 4; tier++) {
    const h = 1.65 + tier * 1.55;
    const dz = 29.0 + tier * 3.15;
    const dx = 42.5 + tier * 3.15;
    const mat = tier & 1 ? riserMat : standMat;
    const nMesh = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(86, h, 3.2)), mat);
    nMesh.position.set(0, h / 2, -dz);
    nMesh.receiveShadow = true;
    northGroup.add(nMesh);
    standMeshesShadow.push(nMesh);

    const sMesh = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(86, h, 3.2)), mat);
    sMesh.position.set(0, h / 2, dz);
    sMesh.receiveShadow = true;
    southGroup.add(sMesh);
    standMeshesShadow.push(sMesh);

    const wMesh = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.2, h, 56)), mat);
    wMesh.position.set(-dx, h / 2, 0);
    wMesh.receiveShadow = true;
    westGroup.add(wMesh);
    standMeshesShadow.push(wMesh);

    const eMesh = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.2, h, 56)), mat);
    eMesh.position.set(dx, h / 2, 0);
    eMesh.receiveShadow = true;
    eastGroup.add(eMesh);
    standMeshesShadow.push(eMesh);
  }
  // Upper bowl fascia + upper tiers
  for (let tier = 0; tier < 2; tier++) {
    const h = 2.0 + tier * 1.6;
    const baseY = 7.4 + tier * 1.6;
    const dz = 41.6 + tier * 3.15;
    const dx = 55.2 + tier * 3.15;
    const mat = tier & 1 ? riserMat : standMat;
    const nUpper = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(92, h, 3.3)), mat);
    nUpper.position.set(0, baseY + h * 0.5, -dz);
    nUpper.receiveShadow = true;
    nUpper.castShadow = true;
    northGroup.add(nUpper);
    standMeshesShadow.push(nUpper);

    const sUpper = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(92, h, 3.3)), mat);
    sUpper.position.set(0, baseY + h * 0.5, dz);
    sUpper.receiveShadow = true;
    sUpper.castShadow = true;
    southGroup.add(sUpper);
    standMeshesShadow.push(sUpper);

    const wUpper = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.3, h, 62)), mat);
    wUpper.position.set(-dx, baseY + h * 0.5, 0);
    wUpper.receiveShadow = true;
    wUpper.castShadow = true;
    westGroup.add(wUpper);
    standMeshesShadow.push(wUpper);

    const eUpper = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(3.3, h, 62)), mat);
    eUpper.position.set(dx, baseY + h * 0.5, 0);
    eUpper.receiveShadow = true;
    eUpper.castShadow = true;
    eastGroup.add(eUpper);
    standMeshesShadow.push(eUpper);
  }

  // Corner curved bowl stands connecting N/S/W/E seamlessly
  const cornerSpecs: { grp: THREE.Group; x: number; z: number; yaw: number }[] = [
    { grp: nwCorner, x: -47.5, z: -34.0, yaw: Math.PI * 0.25 },
    { grp: neCorner, x: 47.5, z: -34.0, yaw: -Math.PI * 0.25 },
    { grp: swCorner, x: -47.5, z: 34.0, yaw: Math.PI * 0.75 },
    { grp: seCorner, x: 47.5, z: 34.0, yaw: -Math.PI * 0.75 },
  ];
  cornerSpecs.forEach(({ grp, x, z, yaw }) => {
    for (let t = 0; t < 3; t++) {
      const h = 2.2 + t * 2.1;
      const box = new THREE.Mesh(ensureUv1(new THREE.BoxGeometry(16, h, 3.6)), t & 1 ? riserMat : standMat);
      const off = t * 3.2;
      box.position.set(x + Math.sin(yaw) * off * 0.4, h * 0.5, z + Math.cos(yaw) * off * 0.4);
      box.rotation.y = yaw;
      box.receiveShadow = true;
      grp.add(box);
      standMeshesShadow.push(box);
    }
    const backing = new THREE.Mesh(new THREE.BoxGeometry(20, 11, 1.4), bowlShellMat);
    backing.position.set(x * 1.07, 5.5, z * 1.07);
    backing.rotation.y = yaw;
    backing.receiveShadow = true;
    grp.add(backing);
  });

  // Instanced VIP / press tables along lower concourse ledge (frustumCulled = true with computeBoundingSphere)
  const tableTopGeo = new THREE.BoxGeometry(2.3, 0.1, 0.72);
  const tableTopMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.12 });
  const tableLegGeo = new THREE.BoxGeometry(1.9, 0.72, 0.56);
  const tableLegMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.45 });
  const tCount = 12;
  const _tm = new THREE.Matrix4();
  const _tp = new THREE.Vector3();
  const _tq = new THREE.Quaternion();
  const _ts = new THREE.Vector3(1, 1, 1);

  [-27.0, 27.0].forEach((tz, si) => {
    const grp = si === 0 ? northGroup : southGroup;
    const tops = new THREE.InstancedMesh(tableTopGeo, tableTopMat, tCount);
    const legs = new THREE.InstancedMesh(tableLegGeo, tableLegMat, tCount);
    tops.frustumCulled = true;
    legs.frustumCulled = true;
    for (let i = 0; i < tCount; i++) {
      const x = -32 + (i / (tCount - 1)) * 64;
      _tp.set(x, 1.38, tz);
      _tm.compose(_tp, _tq, _ts);
      tops.setMatrixAt(i, _tm);
      _tp.set(x, 0.98, tz);
      _tm.compose(_tp, _tq, _ts);
      legs.setMatrixAt(i, _tm);
    }
    tops.instanceMatrix.needsUpdate = true;
    legs.instanceMatrix.needsUpdate = true;
    tops.computeBoundingSphere();
    legs.computeBoundingSphere();
    grp.add(tops, legs);
  });

  // Two realistic team dugout benches + 4th-official desk along north touchline edge
  const dugoutShellMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.68 });
  const dugoutGlassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.12,
    metalness: 0.25,
    transparent: true,
    opacity: 0.4,
  });
  const benchSeatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.2 });
  [-11.5, 11.5].forEach((dx) => {
    const dug = new THREE.Group();
    dug.position.set(dx, 0, -23.1);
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
  offDesk.position.set(0, 0.44, -23.15);
  northGroup.add(offDesk);
  const offTop = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.08, 0.82), tableTopMat);
  offTop.position.set(0, 0.9, -23.15);
  northGroup.add(offTop);

  // Architectural canopy roofs along North/South/West/East stands (cast crisp grandstand shadows)
  [-41.5, 41.5].forEach((cz) => {
    const grp = cz < 0 ? northGroup : southGroup;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(96, 0.62, 14.5), roofMat);
    canopy.position.set(0, 14.8, cz);
    canopy.rotation.x = cz < 0 ? 0.09 : -0.09;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    grp.add(canopy);
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 15.0, 8), trussMat);
      col.position.set(i * 14, 7.5, cz + (cz < 0 ? -5.5 : 5.5));
      col.castShadow = true;
      grp.add(col);
    }
  });
  [-55.0, 55.0].forEach((cx) => {
    const grp = cx < 0 ? westGroup : eastGroup;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.58, 66), roofMat);
    canopy.position.set(cx, 14.2, 0);
    canopy.rotation.z = cx < 0 ? -0.08 : 0.08;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    grp.add(canopy);
  });

  // Towering floodlight masts + HDR lamp bulbs + Lightweight Ray-Traced Volumetric God-Ray Shader Cones
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x5c6e85, roughness: 0.38, metalness: 0.78 });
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

  // Zero-pass GPU volumetric god-ray cone shader (Fresnel soft falloff + depthless axial beam attenuation)
  const volUniforms = {
    uColor: { value: new THREE.Color(0xcfe8ff) },
    uOpacity: { value: 0.28 },
    uTime: { value: 0.0 },
  };
  const volumetricMat = new THREE.ShaderMaterial({
    uniforms: volUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float rim = pow(clamp(abs(dot(normalize(vNormalV), viewDir)), 0.0, 1.0), 1.65);
        float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.45);
        float shimmer = 0.92 + 0.08 * sin(uTime * 1.4 + vUv.x * 12.566);
        float alpha = uOpacity * rim * axial * shimmer;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const floodCones: THREE.Mesh[] = [];
  const volumetricBeams: THREE.Mesh[] = [];
  const floodBulbs: THREE.Mesh[] = [];
  const mastCoords: [number, number][] = [
    [-49, -35],
    [49, -35],
    [-49, 35],
    [49, 35],
  ];
  mastCoords.forEach(([mx, mz]) => {
    const grp = mz < 0 ? northGroup : southGroup;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.62, 26, 8), mastMat);
    mast.position.set(mx, 13, mz);
    mast.castShadow = true;
    grp.add(mast);

    const head = new THREE.Group();
    head.position.set(mx, 26.2, mz);
    head.lookAt(0, 0, 0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.2, 0.7), trussMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.75, 0.25), bulbMat);
    bulb.position.z = 0.28;
    head.add(frame, bulb);
    grp.add(head);
    floodBulbs.push(bulb);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(6.2, 15, 14, 1, true), coneMat);
    cone.rotation.x = -Math.PI / 2;
    cone.position.z = 7.5;
    head.add(cone);
    floodCones.push(cone);

    // Wide long-reach atmospheric volumetric beam reaching down across the stadium bowl when Ray Tracing + Volumetric Light are ON
    const beam = new THREE.Mesh(new THREE.ConeGeometry(16.5, 42, 18, 1, true), volumetricMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.z = 21.0;
    beam.visible = false;
    head.add(beam);
    volumetricBeams.push(beam);
  });

  // Articulated 2-part spectators (Sculpted textured Torso/Shoulders + Textured Head) with per-stand Frustum Culling
  const perSideCount = 280;
  const torsoGeo = createSculptedTorsoGeometry();
  const torsoTex = createSpectatorTorsoTexture(maxAniso);
  const torsoMat = new THREE.MeshStandardMaterial({
    map: torsoTex,
    roughness: 0.88,
    metalness: 0.04,
  });

  const headGeo = new THREE.SphereGeometry(0.138, 8, 7);
  const headTex = createSpectatorHeadTexture(maxAniso);
  const headMat = new THREE.MeshStandardMaterial({
    map: headTex,
    roughness: 0.72,
    metalness: 0.02,
  });

  const sideGroups = [northGroup, southGroup, westGroup, eastGroup];
  const crowdSides: THREE.InstancedMesh[] = [];
  const crowdHeads: THREE.InstancedMesh[] = [];
  const crowdSideData: { x: number; y: number; z: number; ph: number; sy: number }[][] = [[], [], [], []];
  const crowdData: { x: number; y: number; z: number; ph: number; sy: number }[] = [];
  const crowdPalette = [
    0x1e293b, 0x334155, 0x475569, 0x991b1b, 0x1e3a8a, 0x0f172a,
    0xcbd5e1, 0xdc2626, 0x0284c7, 0xeab308, 0x166534, 0x64748b,
  ];
  const skinTones = [0xf6d8c3, 0xe8be9e, 0xc8956e, 0x9d6c49, 0xf2ccb0];
  const _m = new THREE.Matrix4();
  const _c = new THREE.Color();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _yawAxis = new THREE.Vector3(0, 1, 0);

  for (let side = 0; side < 4; side++) {
    const torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, perSideCount);
    const headMesh = new THREE.InstancedMesh(headGeo, headMat, perSideCount);
    torsoMesh.frustumCulled = true;
    headMesh.frustumCulled = true;

    const faceYaw = side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? Math.PI * 0.5 : -Math.PI * 0.5;
    _q.setFromAxisAngle(_yawAxis, faceYaw);

    for (let i = 0; i < perSideCount; i++) {
      const tier = i % 6; // 4 lower tiers + 2 upper tiers
      const isUpper = tier >= 4;
      const y = isUpper ? 9.4 + (tier - 4) * 1.55 : 1.7 + tier * 1.52;
      const slot = Math.floor(i / 6) / Math.ceil(perSideCount / 6);
      let x = 0;
      let z = 0;
      const jitterA = (((i * 37) % 100) / 100 - 0.5) * 0.42;
      const jitterB = (((i * 73) % 100) / 100 - 0.5) * 0.34;
      if (side < 2) {
        x = -40 + slot * 80 + jitterA;
        const depth = isUpper ? 41.6 + (tier - 4) * 3.15 : 29.0 + tier * 3.15;
        z = (side ? 1 : -1) * (depth + jitterB);
      } else {
        z = -26 + slot * 52 + jitterA;
        const depth = isUpper ? 55.2 + (tier - 4) * 3.15 : 42.5 + tier * 3.15;
        x = (side === 3 ? 1 : -1) * (depth + jitterB);
      }
      const sy = 0.84 + ((i * 19) % 10) * 0.024;
      const item = { x, y, z, ph: ((i * 53) % 628) * 0.01, sy };
      crowdSideData[side].push(item);
      crowdData.push(item);

      const colHex =
        (i % 5) < 3
          ? crowdPalette[i % 6]
          : crowdPalette[6 + ((side + Math.floor(slot * 4)) % 6)];
      torsoMesh.setColorAt(i, _c.setHex(colHex));
      _p.set(x, y, z);
      _s.set(0.95, sy, 0.95);
      _m.compose(_p, _q, _s);
      torsoMesh.setMatrixAt(i, _m);

      headMesh.setColorAt(i, _c.setHex(skinTones[i % skinTones.length]));
      _p.set(x, y + 0.67 * sy, z);
      _s.set(1.0, 1.04, 1.0);
      _m.compose(_p, _q, _s);
      headMesh.setMatrixAt(i, _m);
    }

    torsoMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    if (torsoMesh.instanceColor) torsoMesh.instanceColor.needsUpdate = true;
    if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
    torsoMesh.computeBoundingSphere();
    headMesh.computeBoundingSphere();

    sideGroups[side].add(torsoMesh, headMesh);
    crowdSides.push(torsoMesh);
    crowdHeads.push(headMesh);
  }
  const crowd = crowdSides[0];

  // 3D Goals with metallic PBR posts & braided nylon PBD cloth nets
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.72 });
  const netTex = createGoalNetTexture(maxAniso);
  const netMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    map: netTex,
    alphaTest: 0.28,
    transparent: false,
    roughness: 0.72,
    metalness: 0.04,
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

  let baseRimColor = 0x6eb5ff;
  let baseRimInt = 1.02;
  let baseConeOp = 0.24;
  let baseAdEmissive = 0.92;
  let goalFlashT = 0;
  let rtEnabled = false;
  let volEnabled = true;
  let curAoIntensity = 0.55;
  let curMood: StadiumMood = 'Night';
  const baseRimColObj = new THREE.Color(0x6eb5ff);
  const goalFlashColObj = new THREE.Color(0x34d399);
  const envCache = new Map<StadiumMood, THREE.Texture>();

  const applyMood = (mood: StadiumMood) => {
    __procBowlMood = mood;
    pitchMat.aoMap = bakedPitchAO[mood];
    (apronMat as THREE.MeshStandardMaterial).aoMap = bakedApronAO[mood];
    __procBowl?.applyMood(mood);
    curMood = mood;
    if (mood === 'Night') {
      scene.background = new THREE.Color(0x091324);
      scene.fog = new THREE.FogExp2(0x0b182c, 0.0046);
      hemi.color.setHex(0x98ccff);
      hemi.groundColor.setHex(0x1e4d30);
      hemi.intensity = 0.92;
      sun.color.setHex(0xf6f8ff);
      sun.intensity = 2.05;
      sun.position.set(16, 44, 22);
      rim.color.setHex(0x6bb0ff);
      rim.intensity = 1.02;
      coneMat.opacity = 0.24;
      floodCones.forEach((c) => (c.visible = true));
      floodBulbs.forEach((b) => (b.material = bulbMat));
      bulbMat.color.setRGB(1.65, 1.58, 1.42);
      adMat.emissiveIntensity = 0.92;
      pitchMat.color.setHex(0xd6eadf);
      apronMat.color.setHex(0xd9e8df);
      outerMat.color.setHex(0x466350);
      volUniforms.uColor.value.setHex(0xcbe6ff);
    } else if (mood === 'Dusk') {
      scene.background = new THREE.Color(0x332040);
      scene.fog = new THREE.FogExp2(0x402646, 0.0044);
      hemi.color.setHex(0xf8b484);
      hemi.groundColor.setHex(0x283621);
      hemi.intensity = 0.95;
      sun.color.setHex(0xffb574);
      sun.intensity = 2.22;
      sun.position.set(-40, 18, 22);
      rim.color.setHex(0x88aaf8);
      rim.intensity = 0.95;
      coneMat.opacity = 0.16;
      floodCones.forEach((c) => (c.visible = true));
      bulbMat.color.setRGB(1.45, 1.26, 1.04);
      adMat.emissiveIntensity = 0.78;
      pitchMat.color.setHex(0xecd4b6);
      apronMat.color.setHex(0xe8d7c6);
      outerMat.color.setHex(0x73636c);
      volUniforms.uColor.value.setHex(0xffcc99);
    } else {
      scene.background = new THREE.Color(0x63a6de);
      scene.fog = new THREE.FogExp2(0x88bce6, 0.0029);
      hemi.color.setHex(0xe2f3ff);
      hemi.groundColor.setHex(0x285a34);
      hemi.intensity = 1.02;
      sun.color.setHex(0xfff6e5);
      sun.intensity = 2.02;
      sun.position.set(24, 46, 18);
      rim.color.setHex(0xb8e4fb);
      rim.intensity = 0.62;
      floodCones.forEach((c) => (c.visible = false));
      bulbMat.color.setRGB(0.88, 0.9, 0.94);
      adMat.emissiveIntensity = 0.34;
      pitchMat.color.setHex(0xddebd5);
      apronMat.color.setHex(0xe8eee4);
      outerMat.color.setHex(0x89aa8a);
      volUniforms.uColor.value.setHex(0xfff5dc);
    }
  };

  const captureMoodBaselines = (mood: StadiumMood) => {
    baseRimColor = mood === 'Night' ? 0x6bb0ff : mood === 'Dusk' ? 0x88aaf8 : 0xb8e4fb;
    baseRimInt = mood === 'Night' ? 1.02 : mood === 'Dusk' ? 0.95 : 0.62;
    baseConeOp = mood === 'Night' ? 0.24 : mood === 'Dusk' ? 0.16 : 0;
    baseAdEmissive = mood === 'Night' ? 0.92 : mood === 'Dusk' ? 0.78 : 0.34;
    baseRimColObj.setHex(baseRimColor);
  };

  applyMood('Night');
  captureMoodBaselines('Night');

  const syncAoMaterials = () => {
    const k = Math.min(1.5, Math.max(0, curAoIntensity * (rtEnabled ? 1.25 : 1.0)));
    pitchMat.aoMapIntensity = k * 0.92;
    standMat.aoMapIntensity = k * 1.15;
    riserMat.aoMapIntensity = k * 1.15;
  };

  const applyRayTracing = (
    enabled: boolean,
    mood: StadiumMood,
    isSoftwareGl: boolean,
    volumetricLight = volEnabled,
  ) => {
    __procBowl?.applyRayTracing(enabled, mood);
    rtEnabled = enabled;
    volEnabled = volumetricLight;
    curMood = mood;
    syncAoMaterials();

    const showVolumetric = enabled && volumetricLight;
    volUniforms.uOpacity.value = mood === 'Night' ? 0.26 : mood === 'Dusk' ? 0.22 : 0.08;
    for (let i = 0; i < volumetricBeams.length; i++) {
      volumetricBeams[i].visible = showVolumetric;
    }

    if (enabled && renderer && !isSoftwareGl) {
      let env = envCache.get(mood);
      if (!env) {
        env = createStadiumEnvironmentMap(renderer, mood);
        envCache.set(mood, env);
      }
      scene.environment = env;
      scene.environmentIntensity = mood === 'Dusk' ? 0.95 : mood === 'Night' ? 0.88 : 0.78;
      pitchMat.clearcoat = mood === 'Day' ? 0.14 : 0.3;
      pitchMat.clearcoatRoughness = mood === 'Day' ? 0.42 : 0.32;
      pitchMat.sheen = 0.42;
      pitchMat.envMapIntensity = 0.88;
      postMat.envMapIntensity = 1.45;
      rim.intensity = baseRimInt * 1.2;
    } else if (enabled && renderer) {
      let env = envCache.get(mood);
      if (!env) {
        env = createStadiumEnvironmentMap(renderer, mood);
        envCache.set(mood, env);
      }
      scene.environment = env;
      scene.environmentIntensity = 0.78;
      pitchMat.clearcoat = mood === 'Day' ? 0.12 : 0.24;
      pitchMat.sheen = 0.34;
      pitchMat.envMapIntensity = 0.74;
      postMat.envMapIntensity = 1.3;
      rim.intensity = baseRimInt * 1.15;
    } else {
      scene.environment = null;
      pitchMat.clearcoat = 0.0;
      pitchMat.sheen = 0.16;
      pitchMat.envMapIntensity = 0.35;
      postMat.envMapIntensity = 0.85;
      rim.intensity = baseRimInt;
    }
  };

  const applyMoodWithBaseline = (mood: StadiumMood) => {
    applyMood(mood);
    captureMoodBaselines(mood);
    applyRayTracing(rtEnabled, mood, false, volEnabled);
  };

  const syncCornerFlags = (bodies: readonly CornerFlagBody[]) => {
    const n = Math.min(flagPivots.length, bodies.length);
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      const pv = flagPivots[i];
      const fl = flags[i];
      pv.rotation.set(b.tiltX, 0, b.tiltZ);
      const wave = Math.sin(b.flapPhase) * (0.22 + b.whip * 0.36);
      fl.rotation.y = wave;
      fl.rotation.z = -b.tiltX * 0.2 + Math.cos(b.flapPhase * 1.3) * b.whip * 0.12;
    }
  };

  const flashGoal = (colorHex: number) => {
    goalFlashColObj.setHex(colorHex);
    goalFlashT = 1.0;
  };

  let lastCrowdT = -1;
  let lastCheer = false;
  const updateAtmosphere = (t: number, cheer: number) => {
    adTex.offset.x = (t * (cheer > 0 ? 0.14 : 0.04)) % 1;
    volUniforms.uTime.value = t;

    if (goalFlashT > 0.004) {
      const pulse = goalFlashT * (0.65 + 0.35 * Math.sin(t * 28));
      rim.color.copy(baseRimColObj).lerp(goalFlashColObj, Math.min(1, pulse * 0.85));
      rim.intensity = (rtEnabled ? baseRimInt * 1.2 : baseRimInt) + pulse * 1.45;
      coneMat.color.setHex(0xe6f2ff).lerp(goalFlashColObj, pulse * 0.65);
      coneMat.opacity = Math.min(0.62, baseConeOp + pulse * 0.28);
      adMat.emissiveIntensity = baseAdEmissive + pulse * 0.95;
      goalFlashT *= 0.955;
      if (goalFlashT <= 0.004) {
        goalFlashT = 0;
        rim.color.copy(baseRimColObj);
        rim.intensity = rtEnabled ? baseRimInt * 1.2 : baseRimInt;
        coneMat.color.setHex(0xe6f2ff);
        coneMat.opacity = baseConeOp;
        adMat.emissiveIntensity = baseAdEmissive;
      }
    }

    const isCheering = cheer > 0;
    if (isCheering !== lastCheer || Math.abs(t - lastCrowdT) >= 0.06) {
      lastCrowdT = t;
      lastCheer = isCheering;
      for (let side = 0; side < 4; side++) {
        if (!sideGroups[side].visible) continue;
        const torsoMesh = crowdSides[side];
        const headMesh = crowdHeads[side];
        const arr = crowdSideData[side];
        const torsoArr = torsoMesh.instanceMatrix.array as Float32Array;
        const headArr = headMesh.instanceMatrix.array as Float32Array;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const jump = isCheering
            ? Math.abs(Math.sin(t * 11 + c.ph)) * 0.95
            : Math.sin(t * 2.1 + c.ph) * 0.05;
          torsoArr[i * 16 + 13] = c.y + jump;
          headArr[i * 16 + 13] = c.y + 0.67 * c.sy + jump;
        }
      }
    }
    __procBowl?.update(t, cheer);
  };

  const updateOcclusion = (
    camX: number,
    camY: number,
    camZ: number,
    _targetX: number,
    _targetZ: number,
    camPreset: string,
  ) => {
    const isLow = camPreset === 'Dynamic Tele' || camY < 26;
    const hideSouth = camZ > 14 || (isLow && camZ > 7);
    const hideNorth = camZ < -16;
    const hideWest = camX < -24 || (camPreset === 'End-to-End' && camX < -10);
    const hideEast = camX > 24 || (camPreset === 'End-to-End' && camX > 10);

    southGroup.visible = !hideSouth;
    northGroup.visible = !hideNorth;
    westGroup.visible = !hideWest;
    eastGroup.visible = !hideEast;
    nwCorner.visible = !(hideNorth && hideWest);
    neCorner.visible = !(hideNorth && hideEast);
    swCorner.visible = !(hideSouth && hideWest);
    seCorner.visible = !(hideSouth && hideEast);
  };

  let curShadowSize = 2048;
  const applyGraphics = (opts: StadiumGraphicsOptions) => {
    if (typeof opts.aoIntensity === 'number') curAoIntensity = opts.aoIntensity;
    if (typeof opts.volumetricLight === 'boolean') volEnabled = opts.volumetricLight;
    syncAoMaterials();

    const useShadows = !opts.isSoftwareGl && opts.shadowQual !== 'Off';
    sun.castShadow = useShadows;
    if (useShadows) {
      const capTex = Math.max(1024, opts.maxTexSize || 2048);
      const targetSize =
        opts.shadowQual === 'Med'
          ? 1024
          : opts.shadowQual === 'Ultra'
            ? Math.min(4096, capTex)
            : Math.min(2048, capTex);
      sun.shadow.radius = opts.shadowQual === 'Med' ? 1.4 : opts.shadowQual === 'Ultra' ? 2.6 : 2.0;
      sun.shadow.bias = -0.00035;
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

    const aniso = getTargetAniso(opts.texDetail, opts.maxAniso);
    const updateTex = (t: THREE.CanvasTexture) => {
      if (t.anisotropy !== aniso) {
        t.anisotropy = aniso;
        t.needsUpdate = true;
      }
    };
    updateTex(pitchMap);
    updateTex(pitchNormal);
    updateTex(pitchRough);
    updateTex(apronTex);
    updateTex(outerTex);
    updateTex(adTex);
    updateTex(seatTex);
    updateTex(seatBump);
    updateTex(netTex);

    const ns = opts.texDetail === 'Std' ? 0.24 : opts.texDetail === 'Ultra' ? 0.68 : 0.45;
    pitchMat.normalScale.set(ns, ns);
    if (!rtEnabled) {
      pitchMat.envMapIntensity = opts.texDetail === 'Ultra' ? 0.4 : 0.35;
      applyRayTracing(false, curMood, opts.isSoftwareGl, volEnabled);
    } else {
      applyRayTracing(true, curMood, opts.isSoftwareGl, volEnabled);
    }
  };

  
  // [STATIC_SHADOW_BAKE_CULL]
  for (const grp of [northGroup, southGroup, westGroup, eastGroup, nwCorner, neCorner, swCorner, seCorner]) {
    grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  }
  for (const ab of adBoards) ab.castShadow = false;
  // === PROCEDURAL_STADIUM_UPGRADE_V1_WIRE ===
  try {
    __procBowl = createProceduralStadiumBowl({
    scene,
    groups: { north: northGroup, south: southGroup, west: westGroup, east: eastGroup, nw: nwCorner, ne: neCorner, sw: swCorner, se: seCorner },
    legacyCrowdMeshes: [torsoMesh, headMesh],
    keepObjects: [...adBoards, ...floodCones, ...floodBulbs, ...flags, ...flagPivots],
    maxAniso,
    isSoftwareGl,
    initialMood: __procBowlMood,
  });
  } catch (err) {
    console.error('[ProceduralStadiumBowl]', err);
    __procBowl = null;
  }

  return {
    sun,
    hemi,
    rim,
    floodCones,
    floodBulbs,
    adBoards,
    flags,
    flagPivots,
    netMeshes,
    netBasePos,
    crowd: __procBowl ? __procBowl.primaryCrowd : new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial(), 0),
    crowdData: __procBowl ? __procBowl.crowdData : [],
    pitchMat,
    postMat,
    applyMood: applyMoodWithBaseline,
    applyGraphics,
    applyRayTracing,
    syncCornerFlags,
    flashGoal,
    stepNetCloth: (dt, t, bx, by, bz, bvx, bvy, bvz, ballR, pbx = bx, pby = by, pbz = bz) => {
      goalCloths[0]?.step(dt, t, bx, by, bz, bvx, bvy, bvz, ballR, pbx, pby, pbz);
      goalCloths[1]?.step(dt, t, bx, by, bz, bvx, bvy, bvz, ballR, pbx, pby, pbz);
    },
    pulseGoalNet: (goalIdx, wx, wy, wz, dirX, strength) => {
      goalCloths[goalIdx]?.pulse(wx, wy, wz, dirX, strength);
    },
    updateAtmosphere,
    updateOcclusion,
  };
}

export { createBallMaps, createBallTexture };
