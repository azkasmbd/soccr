import * as THREE from 'three';
import type { KitPattern, TeamDef } from './types';

export const HUMAN_RIG_PROPORTIONS = {
  totalHeightM: 1.82,
  headHeightM: 0.235,
  headToBodyRatio: 1.82 / 0.235, // ~7.74 heads tall (real athletic human anatomy)
  hipHeightM: 0.92,
  thighLengthM: 0.43,
  shinLengthM: 0.42,
  shoulderHalfWidthM: 0.225,
  upperArmLengthM: 0.29,
  foreArmLengthM: 0.25,
  handLengthM: 0.14,
} as const;

export interface PlayerVisualRig {
  root: THREE.Group;
  hipPivot: THREE.Group;
  pelvisGroup: THREE.Group;
  torsoPivot: THREE.Group;
  neckPivot: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  hipL: THREE.Group;
  hipR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  bootL: THREE.Group;
  bootR: THREE.Group;
  cardMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  footShadowL: THREE.Mesh;
  footShadowR: THREE.Mesh;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  chevMesh: THREE.Mesh;
  chevMat: THREE.MeshBasicMaterial;
  jerseyMat: THREE.MeshStandardMaterial;
  sleeveMat: THREE.MeshStandardMaterial;
  shortsMat: THREE.MeshStandardMaterial;
  sockMat: THREE.MeshStandardMaterial;
}

export interface SharedCharacterAssets {
  torsoGeo: THREE.BufferGeometry;
  collarGeo: THREE.BufferGeometry;
  pelvisGeo: THREE.BufferGeometry;
  thighGeo: THREE.BufferGeometry;
  kneeCapGeo: THREE.BufferGeometry;
  shinGeo: THREE.BufferGeometry;
  ankleGeo: THREE.BufferGeometry;
  bootBaseGeo: THREE.BufferGeometry;
  bootToeGeo: THREE.BufferGeometry;
  bootHeelGeo: THREE.BufferGeometry;
  bootSoleGeo: THREE.BufferGeometry;
  shoulderCapGeo: THREE.BufferGeometry;
  upperArmGeo: THREE.BufferGeometry;
  foreArmGeo: THREE.BufferGeometry;
  handPalmGeo: THREE.BufferGeometry;
  handThumbGeo: THREE.BufferGeometry;
  gloveGeo: THREE.BufferGeometry;
  neckGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  jawGeo: THREE.BufferGeometry;
  earGeo: THREE.BufferGeometry;
  noseGeo: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  browGeo: THREE.BufferGeometry;
  hairShortGeo: THREE.BufferGeometry;
  hairQuiffGeo: THREE.BufferGeometry;
  hairCurlyGeo: THREE.BufferGeometry;
  hairBandGeo: THREE.BufferGeometry;
  cardGeo: THREE.BufferGeometry;
  shadowGeo: THREE.BufferGeometry;
  footShadowGeo: THREE.BufferGeometry;
  ringGeo: THREE.BufferGeometry;
  chevGeo: THREE.BufferGeometry;
  blobMat: THREE.MeshBasicMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  bootMat: THREE.MeshStandardMaterial;
  soleMat: THREE.MeshStandardMaterial;
  gloveMat: THREE.MeshStandardMaterial;
  cardMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createBlobShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 3, 32, 32, 30);
  grad.addColorStop(0, 'rgba(2, 6, 12, 0.95)');
  grad.addColorStop(0.55, 'rgba(2, 6, 12, 0.45)');
  grad.addColorStop(1, 'rgba(2, 6, 12, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createJerseyTexture(
  primary: string,
  secondary: string,
  pattern: KitPattern,
  number: number,
  isGk: boolean,
  isRef = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;

  g.fillStyle = primary;
  g.fillRect(0, 0, 256, 256);

  if (isRef) {
    // Charcoal referee shirt with subtle vertical woven stripes, two chest pockets, crest & collar piping
    g.fillStyle = 'rgba(255,255,255,0.045)';
    for (let x = 0; x < 256; x += 24) {
      g.fillRect(x, 0, 10, 256);
    }
    // Collar placket
    g.fillStyle = '#0b0f17';
    g.fillRect(114, 0, 28, 72);
    g.strokeStyle = secondary;
    g.lineWidth = 3;
    g.strokeRect(114, 0, 28, 72);
    // Two authentic chest pockets
    g.fillStyle = '#111827';
    g.fillRect(36, 74, 46, 54);
    g.fillRect(174, 74, 46, 54);
    g.strokeStyle = secondary;
    g.lineWidth = 2.5;
    g.strokeRect(36, 74, 46, 54);
    g.strokeRect(174, 74, 46, 54);
    g.fillStyle = secondary;
    g.fillRect(36, 74, 46, 10);
    g.fillRect(174, 74, 46, 10);
    // Official match emblem on left chest pocket
    g.fillStyle = '#facc15';
    g.beginPath();
    g.arc(59, 104, 10, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f8fafc';
    g.lineWidth = 2;
    g.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  if (!isGk) {
    g.fillStyle = secondary;
    if (pattern === 'stripe') {
      for (let x = 0; x < 256; x += 48) {
        g.fillRect(x, 0, 22, 256);
      }
    } else if (pattern === 'sash') {
      g.beginPath();
      g.moveTo(0, 22);
      g.lineTo(54, 0);
      g.lineTo(256, 200);
      g.lineTo(256, 256);
      g.lineTo(192, 256);
      g.lineTo(0, 68);
      g.closePath();
      g.fill();
    } else if (pattern === 'split') {
      g.fillRect(128, 0, 128, 256);
    } else {
      g.fillRect(0, 0, 22, 256);
      g.fillRect(234, 0, 22, 256);
      g.fillRect(0, 0, 256, 16);
    }
  } else {
    g.fillStyle = 'rgba(255,255,255,0.14)';
    for (let i = -256; i < 512; i += 34) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 14, 0);
      g.lineTo(i - 90, 256);
      g.lineTo(i - 104, 256);
      g.closePath();
      g.fill();
    }
  }

  g.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 256; y += 6) {
    g.fillRect(0, y, 256, 2);
  }

  const lum = hexLuminance(primary);
  const numColor = isGk ? '#f8fafc' : lum > 0.6 ? '#0f172a' : '#f8fafc';
  const strokeColor = lum > 0.6 ? 'rgba(255,255,255,0.65)' : 'rgba(7,13,22,0.75)';

  g.font = '800 92px "Barlow Condensed", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = strokeColor;
  g.strokeText(String(number), 128, 128);
  g.fillStyle = numColor;
  g.fillText(String(number), 128, 128);

  g.fillStyle = secondary;
  g.beginPath();
  g.arc(36, 74, 12, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = numColor;
  g.lineWidth = 2;
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function createSharedCharacterAssets(maxAniso: number): SharedCharacterAssets {
  // Proportional athletic torso (waist 0.14m -> ribcage/pecs 0.195m -> broad shoulders -> trapezius)
  const torsoPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.142, 0.02),
    new THREE.Vector2(0.152, 0.16),
    new THREE.Vector2(0.196, 0.36),
    new THREE.Vector2(0.202, 0.43),
    new THREE.Vector2(0.172, 0.475),
    new THREE.Vector2(0.074, 0.505),
    new THREE.Vector2(0.0, 0.505),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 14);
  torsoGeo.scale(0.76, 1.0, 1.18); // realistic chest depth (~0.30m) & shoulder breadth (~0.47m)

  const collarGeo = new THREE.TorusGeometry(0.078, 0.018, 6, 14);
  collarGeo.rotateX(Math.PI / 2);

  // Athletic shorts/pelvis block
  const pelvisGeo = new THREE.CylinderGeometry(0.155, 0.165, 0.17, 12);
  pelvisGeo.scale(0.80, 1.0, 1.14);

  // Sculpted thigh with natural quadriceps fullness (0.43m)
  const thighPts = [
    new THREE.Vector2(0.0, -0.43),
    new THREE.Vector2(0.056, -0.42),
    new THREE.Vector2(0.068, -0.26),
    new THREE.Vector2(0.084, -0.10),
    new THREE.Vector2(0.088, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const thighGeo = new THREE.LatheGeometry(thighPts, 10);
  thighGeo.scale(1.06, 1.0, 0.96);

  const kneeCapGeo = new THREE.SphereGeometry(0.054, 8, 6);
  kneeCapGeo.scale(0.95, 0.92, 0.88);

  // Sculpted lower leg with upper-third gastrocnemius calf muscle curve (0.42m)
  const shinPts = [
    new THREE.Vector2(0.0, -0.42),
    new THREE.Vector2(0.038, -0.41),
    new THREE.Vector2(0.044, -0.29),
    new THREE.Vector2(0.064, -0.15),
    new THREE.Vector2(0.058, -0.05),
    new THREE.Vector2(0.055, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const shinGeo = new THREE.LatheGeometry(shinPts, 10);

  // Articulated ankle collar + readable football cleat (heel counter, midfoot, tapered toe box, studded sole)
  const ankleGeo = new THREE.SphereGeometry(0.042, 8, 6);
  ankleGeo.scale(1.05, 0.92, 0.88);
  const bootBaseGeo = new THREE.BoxGeometry(0.155, 0.056, 0.088);
  bootBaseGeo.translate(0.036, -0.028, 0);
  const bootToeGeo = new THREE.BoxGeometry(0.105, 0.040, 0.080);
  bootToeGeo.translate(0.145, -0.036, 0);
  const bootHeelGeo = new THREE.BoxGeometry(0.068, 0.068, 0.086);
  bootHeelGeo.translate(-0.038, -0.018, 0);
  const bootSoleGeo = new THREE.BoxGeometry(0.258, 0.018, 0.094);
  bootSoleGeo.translate(0.064, -0.063, 0);

  // Proportional shoulder deltoid cap + upper arm (0.29m) + muscular forearm (0.25m)
  const shoulderCapGeo = new THREE.SphereGeometry(0.058, 9, 7);
  shoulderCapGeo.scale(0.98, 0.92, 0.94);

  const upperArmPts = [
    new THREE.Vector2(0.0, -0.28),
    new THREE.Vector2(0.041, -0.27),
    new THREE.Vector2(0.052, -0.13),
    new THREE.Vector2(0.054, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const upperArmGeo = new THREE.LatheGeometry(upperArmPts, 9);

  const foreArmPts = [
    new THREE.Vector2(0.0, -0.25),
    new THREE.Vector2(0.030, -0.24),
    new THREE.Vector2(0.042, -0.08),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const foreArmGeo = new THREE.LatheGeometry(foreArmPts, 9);

  // Anatomical sculpted human hand (flat palm + fingers taper + opposable thumb)
  const handPalmGeo = new THREE.BoxGeometry(0.072, 0.125, 0.030);
  handPalmGeo.translate(0.004, -0.305, 0);
  const handThumbGeo = new THREE.BoxGeometry(0.030, 0.055, 0.022);
  handThumbGeo.translate(0.036, -0.278, 0);

  const gloveGeo = new THREE.BoxGeometry(0.095, 0.14, 0.065);
  gloveGeo.translate(0.012, -0.31, 0);

  // Muscular human neck angled subtly forward (0.105m)
  const neckGeo = new THREE.CylinderGeometry(0.048, 0.060, 0.105, 9);
  neckGeo.translate(0.006, 0.045, 0);

  // Natural human head (~0.235m height, cranial curve + cheekbones + tapered jaw)
  const headPts = [
    new THREE.Vector2(0.0, 0.075),
    new THREE.Vector2(0.048, 0.082), // chin/jawline base
    new THREE.Vector2(0.069, 0.118), // lower jaw
    new THREE.Vector2(0.079, 0.165), // cheekbones
    new THREE.Vector2(0.085, 0.215), // temples / cranium
    new THREE.Vector2(0.078, 0.268), // upper cranium
    new THREE.Vector2(0.052, 0.298), // crown slope
    new THREE.Vector2(0.0, 0.308),   // top of crown (0.308 - 0.075 = 0.233m head!)
  ];
  const headGeo = new THREE.LatheGeometry(headPts, 14);
  headGeo.scale(1.12, 1.0, 0.92); // longer front-to-back (~0.19m) than ear-to-ear (~0.156m)
  headGeo.translate(0.008, 0.0, 0);

  // Subtle jaw / chin forward projection for realistic side profile
  const jawGeo = new THREE.BoxGeometry(0.072, 0.062, 0.078);
  jawGeo.translate(0.055, 0.114, 0);

  // Subtle brow ridge & nose bridge
  const browGeo = new THREE.BoxGeometry(0.030, 0.020, 0.095);
  browGeo.translate(0.086, 0.212, 0);

  const earGeo = new THREE.SphereGeometry(0.022, 6, 6);
  earGeo.scale(0.55, 1.15, 0.45);

  const noseGeo = new THREE.ConeGeometry(0.015, 0.042, 5);
  noseGeo.rotateZ(-Math.PI / 2);
  noseGeo.translate(0.106, 0.174, 0);

  const eyeGeo = new THREE.SphereGeometry(0.012, 6, 6);

  // Scaled hairstyles matching the natural cranium dimensions
  const hairShortGeo = new THREE.SphereGeometry(0.091, 12, 8, 0, Math.PI * 2, 0, 1.62);
  hairShortGeo.scale(1.10, 1.08, 0.93);
  hairShortGeo.translate(-0.002, 0.210, 0);

  const hairQuiffGeo = new THREE.BoxGeometry(0.125, 0.058, 0.115);
  hairQuiffGeo.translate(0.018, 0.296, 0);

  const hairCurlyGeo = new THREE.DodecahedronGeometry(0.098, 0);
  hairCurlyGeo.scale(1.08, 0.92, 0.98);
  hairCurlyGeo.translate(-0.004, 0.244, 0);

  const hairBandGeo = new THREE.TorusGeometry(0.088, 0.012, 6, 14);
  hairBandGeo.rotateX(Math.PI / 2);
  hairBandGeo.translate(0.006, 0.242, 0);

  const cardGeo = new THREE.BoxGeometry(0.04, 0.20, 0.14);

  const shadowGeo = new THREE.PlaneGeometry(1.35, 1.35);
  shadowGeo.rotateX(-Math.PI / 2);

  const footShadowGeo = new THREE.PlaneGeometry(0.38, 0.24);
  footShadowGeo.rotateX(-Math.PI / 2);

  const ringGeo = new THREE.RingGeometry(0.64, 0.84, 28);
  ringGeo.rotateX(-Math.PI / 2);

  const chevGeo = new THREE.ConeGeometry(0.20, 0.38, 4);
  chevGeo.rotateX(Math.PI);

  const blobTex = createBlobShadowTexture();
  blobTex.anisotropy = Math.min(4, maxAniso);

  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.72, depthWrite: false });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.34, metalness: 0.18, envMapIntensity: 0.9 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.42, metalness: 0.1, envMapIntensity: 0.85 });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.56,
    metalness: 0.04,
    emissive: new THREE.Color(0xe2e8f0),
    emissiveIntensity: 0.1,
    envMapIntensity: 0.85,
  });
  const cardMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  return {
    torsoGeo,
    collarGeo,
    pelvisGeo,
    thighGeo,
    kneeCapGeo,
    shinGeo,
    ankleGeo,
    bootBaseGeo,
    bootToeGeo,
    bootHeelGeo,
    bootSoleGeo,
    shoulderCapGeo,
    upperArmGeo,
    foreArmGeo,
    handPalmGeo,
    handThumbGeo,
    gloveGeo,
    neckGeo,
    headGeo,
    jawGeo,
    earGeo,
    noseGeo,
    eyeGeo,
    browGeo,
    hairShortGeo,
    hairQuiffGeo,
    hairCurlyGeo,
    hairBandGeo,
    cardGeo,
    shadowGeo,
    footShadowGeo,
    ringGeo,
    chevGeo,
    blobMat,
    eyeMat,
    bootMat,
    soleMat,
    gloveMat,
    cardMat,
    dispose() {
      [
        torsoGeo,
        collarGeo,
        pelvisGeo,
        thighGeo,
        kneeCapGeo,
        shinGeo,
        ankleGeo,
        bootBaseGeo,
        bootToeGeo,
        bootHeelGeo,
        bootSoleGeo,
        shoulderCapGeo,
        upperArmGeo,
        foreArmGeo,
        handPalmGeo,
        handThumbGeo,
        gloveGeo,
        neckGeo,
        headGeo,
        jawGeo,
        earGeo,
        noseGeo,
        eyeGeo,
        browGeo,
        hairShortGeo,
        hairQuiffGeo,
        hairCurlyGeo,
        hairBandGeo,
        cardGeo,
        shadowGeo,
        footShadowGeo,
        ringGeo,
        chevGeo,
      ].forEach((g) => g.dispose());
      blobTex.dispose();
      [blobMat, eyeMat, bootMat, soleMat, gloveMat, cardMat].forEach((m) => m.dispose());
    },
  };
}

export function buildPlayerRig(
  assets: SharedCharacterAssets,
  team: TeamDef,
  number: number,
  isGk: boolean,
  skinHex: number,
  hairHex: number,
  hairStyle: number,
  scene: THREE.Scene,
  maxAniso: number,
  isRef = false,
): PlayerVisualRig {
  const jTex = createJerseyTexture(
    isRef ? '#181c24' : isGk ? team.gk : team.primary,
    isRef ? '#38bdf8' : isGk ? '#ffffff' : team.secondary,
    team.pattern,
    number,
    isGk,
    isRef,
  );
  jTex.anisotropy = Math.min(4, maxAniso);

  const primaryHex = isRef ? '#252c38' : isGk ? team.gk : team.primary;
  const shortsHex = isRef ? '#18202c' : isGk ? '#1e293b' : team.shorts;
  const socksHex = isRef ? '#222b3a' : isGk ? team.gk : team.socks;
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jTex,
    roughness: 0.48,
    metalness: 0.05,
    emissive: new THREE.Color(primaryHex),
    emissiveIntensity: 0.16,
    envMapIntensity: 0.9,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: primaryHex,
    roughness: 0.5,
    metalness: 0.04,
    emissive: new THREE.Color(primaryHex),
    emissiveIntensity: 0.15,
    envMapIntensity: 0.88,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: shortsHex,
    roughness: 0.64,
    metalness: 0.02,
    emissive: new THREE.Color(shortsHex),
    emissiveIntensity: 0.1,
    envMapIntensity: 0.78,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: socksHex,
    roughness: 0.68,
    metalness: 0.02,
    emissive: new THREE.Color(socksHex),
    emissiveIntensity: 0.09,
    envMapIntensity: 0.74,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.48,
    metalness: 0.02,
    emissive: new THREE.Color(skinHex),
    emissiveIntensity: 0.14,
    envMapIntensity: 0.82,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairHex,
    roughness: 0.76,
    metalness: 0.02,
    emissive: new THREE.Color(hairHex),
    emissiveIntensity: 0.06,
    envMapIntensity: 0.65,
  });

  const root = new THREE.Group();

  // Hip center grounded accurately to proportional leg length (~0.92m)
  const hipPivot = new THREE.Group();
  hipPivot.position.y = HUMAN_RIG_PROPORTIONS.hipHeightM;
  root.add(hipPivot);

  const pelvisGroup = new THREE.Group();
  hipPivot.add(pelvisGroup);

  const pelvis = new THREE.Mesh(assets.pelvisGeo, shortsMat);
  pelvis.position.y = 0.04;
  pelvisGroup.add(pelvis);

  // Articulated two-segment human legs: thigh (0.43m) -> knee (0.42m shin) -> cleat
  const buildLeg = (sideZ: number) => {
    const hip = new THREE.Group();
    hip.position.set(0, -0.01, sideZ);
    const thigh = new THREE.Mesh(assets.thighGeo, shortsMat);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -HUMAN_RIG_PROPORTIONS.thighLengthM, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(assets.kneeCapGeo, skinMat);
    kneeCap.position.set(0.01, 0, 0);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(assets.shinGeo, sockMat);
    knee.add(shin);

    const boot = new THREE.Group();
    boot.position.set(0, -HUMAN_RIG_PROPORTIONS.shinLengthM, 0);
    const ankleJoint = new THREE.Mesh(assets.ankleGeo, sockMat);
    const bootUpper = new THREE.Mesh(assets.bootBaseGeo, assets.bootMat);
    const bootToe = new THREE.Mesh(assets.bootToeGeo, assets.bootMat);
    const bootHeel = new THREE.Mesh(assets.bootHeelGeo, assets.soleMat);
    const bootSole = new THREE.Mesh(assets.bootSoleGeo, assets.soleMat);
    boot.add(ankleJoint, bootUpper, bootToe, bootHeel, bootSole);
    knee.add(boot);

    pelvisGroup.add(hip);
    return { hip, knee, boot };
  };

  const legL = buildLeg(-0.105);
  const legR = buildLeg(0.105);

  // Lumbar / Spine Pivot for natural upper-body counter-rotation & pitch/roll
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 0.10;
  hipPivot.add(torsoPivot);

  const torso = new THREE.Mesh(assets.torsoGeo, jerseyMat);
  torsoPivot.add(torso);

  const collar = new THREE.Mesh(assets.collarGeo, sockMat);
  collar.position.set(0, 0.50, 0);
  torsoPivot.add(collar);

  // Proportional two-segment arms + sculpted anatomical hands/gloves
  const buildArm = (sideZ: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.435, sideZ);
    const deltoid = new THREE.Mesh(assets.shoulderCapGeo, sleeveMat);
    shoulder.add(deltoid);
    const upper = new THREE.Mesh(assets.upperArmGeo, sleeveMat);
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -HUMAN_RIG_PROPORTIONS.upperArmLengthM, 0);
    shoulder.add(elbow);

    const fore = new THREE.Mesh(assets.foreArmGeo, isGk ? sleeveMat : skinMat);
    elbow.add(fore);

    if (isGk) {
      const glove = new THREE.Mesh(assets.gloveGeo, assets.gloveMat);
      elbow.add(glove);
    } else {
      const palm = new THREE.Mesh(assets.handPalmGeo, skinMat);
      const thumb = new THREE.Mesh(assets.handThumbGeo, skinMat);
      elbow.add(palm, thumb);
    }

    torsoPivot.add(shoulder);
    return { shoulder, elbow };
  };

  const armL = buildArm(-HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM);
  const armR = buildArm(HUMAN_RIG_PROPORTIONS.shoulderHalfWidthM);

  // Independent Neck & Natural Human Head (~0.235m tall)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.495, 0);
  torsoPivot.add(neckPivot);

  neckPivot.add(new THREE.Mesh(assets.neckGeo, skinMat));
  neckPivot.add(new THREE.Mesh(assets.headGeo, skinMat));
  neckPivot.add(new THREE.Mesh(assets.jawGeo, skinMat));
  neckPivot.add(new THREE.Mesh(assets.browGeo, skinMat));
  neckPivot.add(new THREE.Mesh(assets.noseGeo, skinMat));

  const earL = new THREE.Mesh(assets.earGeo, skinMat);
  earL.position.set(-0.004, 0.184, -0.076);
  const earR = new THREE.Mesh(assets.earGeo, skinMat);
  earR.position.set(-0.004, 0.184, 0.076);
  neckPivot.add(earL, earR);

  const eyeL = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
  eyeL.position.set(0.090, 0.196, -0.032);
  const eyeR = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
  eyeR.position.set(0.090, 0.196, 0.032);
  neckPivot.add(eyeL, eyeR);

  const baseHair = new THREE.Mesh(
    hairStyle % 4 === 2 ? assets.hairCurlyGeo : assets.hairShortGeo,
    hairMat,
  );
  neckPivot.add(baseHair);
  if (hairStyle % 4 === 1) {
    const quiff = new THREE.Mesh(assets.hairQuiffGeo, hairMat);
    quiff.rotation.z = 0.18;
    neckPivot.add(quiff);
  } else if (hairStyle % 4 === 3) {
    const band = new THREE.Mesh(assets.hairBandGeo, sockMat);
    neckPivot.add(band);
  }

  const cardMesh = new THREE.Mesh(assets.cardGeo, assets.cardMat);
  cardMesh.position.set(0.0, 0.96, 0.28);
  cardMesh.visible = false;
  torsoPivot.add(cardMesh);

  // Only primary body silhouette meshes cast shadows (~12 vs ~38 draw calls per player = ~68% less shadow pass cost)
  const shadowCasters = [
    pelvis,
    torso,
    legL.hip.children[0],
    legL.knee.children[1],
    legL.boot.children[1],
    legR.hip.children[0],
    legR.knee.children[1],
    legR.boot.children[1],
    armL.shoulder.children[1],
    armL.elbow.children[0],
    armR.shoulder.children[1],
    armR.elbow.children[0],
    neckPivot.children[1],
  ];
  for (let i = 0; i < shadowCasters.length; i++) {
    const m = shadowCasters[i];
    if (m && (m as THREE.Mesh).isMesh) m.castShadow = true;
  }
  scene.add(root);

  const shadowMesh = new THREE.Mesh(assets.shadowGeo, assets.blobMat);
  shadowMesh.position.y = 0.025;
  scene.add(shadowMesh);

  const footShadowL = new THREE.Mesh(assets.footShadowGeo, assets.blobMat);
  footShadowL.position.y = 0.028;
  const footShadowR = new THREE.Mesh(assets.footShadowGeo, assets.blobMat);
  footShadowR.position.y = 0.028;
  scene.add(footShadowL, footShadowR);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(assets.ringGeo, ringMat);
  ringMesh.position.y = 0.04;
  ringMesh.visible = false;
  scene.add(ringMesh);

  const chevMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const chevMesh = new THREE.Mesh(assets.chevGeo, chevMat);
  chevMesh.visible = false;
  scene.add(chevMesh);

  return {
    root,
    hipPivot,
    pelvisGroup,
    torsoPivot,
    neckPivot,
    shoulderL: armL.shoulder,
    shoulderR: armR.shoulder,
    elbowL: armL.elbow,
    elbowR: armR.elbow,
    hipL: legL.hip,
    hipR: legR.hip,
    kneeL: legL.knee,
    kneeR: legR.knee,
    bootL: legL.boot,
    bootR: legR.boot,
    cardMesh,
    shadowMesh,
    footShadowL,
    footShadowR,
    ringMesh,
    ringMat,
    chevMesh,
    chevMat,
    jerseyMat,
    sleeveMat,
    shortsMat,
    sockMat,
  };
}

export function updateRigTeamColors(
  rig: PlayerVisualRig,
  team: TeamDef,
  number: number,
  isGk: boolean,
  maxAniso: number,
): void {
  const prevMap = rig.jerseyMat.map;
  const nextMap = createJerseyTexture(
    isGk ? team.gk : team.primary,
    isGk ? '#ffffff' : team.secondary,
    team.pattern,
    number,
    isGk,
  );
  nextMap.anisotropy = Math.min(4, maxAniso);
  rig.jerseyMat.map = nextMap;
  rig.jerseyMat.needsUpdate = true;
  prevMap?.dispose();

  const pHex = isGk ? team.gk : team.primary;
  const sHex = isGk ? '#1e293b' : team.shorts;
  const kHex = isGk ? team.gk : team.socks;
  rig.jerseyMat.emissive.set(pHex);
  rig.sleeveMat.color.set(pHex);
  rig.sleeveMat.emissive.set(pHex);
  rig.shortsMat.color.set(sHex);
  rig.shortsMat.emissive.set(sHex);
  rig.sockMat.color.set(kHex);
  rig.sockMat.emissive.set(kHex);
}

const REF_KIT_DEF: TeamDef = {
  id: 99,
  code: 'REF',
  name: 'Match Official',
  primary: '#181c24',
  secondary: '#38bdf8',
  shorts: '#0f172a',
  socks: '#181c24',
  gk: '#181c24',
  pattern: 'solid',
  roster: [],
};

export function buildRefereeRig(
  assets: SharedCharacterAssets,
  skinHex: number,
  hairHex: number,
  hairStyle: number,
  scene: THREE.Scene,
  maxAniso: number,
): PlayerVisualRig {
  return buildPlayerRig(assets, REF_KIT_DEF, 0, false, skinHex, hairHex, hairStyle, scene, maxAniso, true);
}

