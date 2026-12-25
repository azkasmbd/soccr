import * as THREE from 'three';
import type { KitPattern, TeamDef } from './types';

export interface PlayerVisualRig {
  root: THREE.Group;
  hipPivot: THREE.Group;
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
  shinGeo: THREE.BufferGeometry;
  bootBaseGeo: THREE.BufferGeometry;
  bootSoleGeo: THREE.BufferGeometry;
  upperArmGeo: THREE.BufferGeometry;
  foreArmGeo: THREE.BufferGeometry;
  handGeo: THREE.BufferGeometry;
  gloveGeo: THREE.BufferGeometry;
  neckGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  earGeo: THREE.BufferGeometry;
  noseGeo: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  hairShortGeo: THREE.BufferGeometry;
  hairQuiffGeo: THREE.BufferGeometry;
  hairCurlyGeo: THREE.BufferGeometry;
  hairBandGeo: THREE.BufferGeometry;
  cardGeo: THREE.BufferGeometry;
  shadowGeo: THREE.BufferGeometry;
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
  grad.addColorStop(0, 'rgba(2, 6, 12, 0.74)');
  grad.addColorStop(0.55, 'rgba(2, 6, 12, 0.34)');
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
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;

  g.fillStyle = primary;
  g.fillRect(0, 0, 256, 256);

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
      // subtle side athletic panels
      g.fillRect(0, 0, 22, 256);
      g.fillRect(234, 0, 22, 256);
      g.fillRect(0, 0, 256, 16);
    }
  } else {
    // subtle diagonal keeper weave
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

  // Subtle fabric texture
  g.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 256; y += 6) {
    g.fillRect(0, y, 256, 2);
  }

  // Contrast-aware number color
  const lum = hexLuminance(primary);
  const numColor = isGk ? '#f8fafc' : lum > 0.6 ? '#0f172a' : '#f8fafc';
  const strokeColor = lum > 0.6 ? 'rgba(255,255,255,0.65)' : 'rgba(7,13,22,0.75)';

  // Back number (visible on wrap around torso)
  g.font = '800 92px "Barlow Condensed", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = strokeColor;
  g.strokeText(String(number), 128, 128);
  g.fillStyle = numColor;
  g.fillText(String(number), 128, 128);

  // Subtle crest badge on front/chest side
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
  // Sculpted athletic V-taper torso
  const torsoPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.21, 0.02),
    new THREE.Vector2(0.23, 0.22),
    new THREE.Vector2(0.29, 0.48),
    new THREE.Vector2(0.25, 0.59),
    new THREE.Vector2(0.11, 0.62),
    new THREE.Vector2(0.0, 0.62),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 14);
  torsoGeo.scale(0.84, 1, 1.18); // narrower front-to-back, broader shoulder-to-shoulder (Z axis)

  const collarGeo = new THREE.TorusGeometry(0.115, 0.026, 6, 14);
  collarGeo.rotateX(Math.PI / 2);

  const pelvisGeo = new THREE.CylinderGeometry(0.225, 0.245, 0.28, 12);
  pelvisGeo.scale(0.82, 1, 1.14);

  const thighGeo = new THREE.CylinderGeometry(0.11, 0.088, 0.36, 9);
  thighGeo.translate(0, -0.18, 0);

  const shinGeo = new THREE.CylinderGeometry(0.082, 0.06, 0.38, 9);
  shinGeo.translate(0, -0.19, 0);

  // Sculpted cleat/boot pointing along +X (forward facing direction)
  const bootBaseGeo = new THREE.BoxGeometry(0.28, 0.11, 0.13);
  bootBaseGeo.translate(0.065, -0.02, 0);
  const bootSoleGeo = new THREE.BoxGeometry(0.29, 0.03, 0.135);
  bootSoleGeo.translate(0.065, -0.08, 0);

  const upperArmGeo = new THREE.CylinderGeometry(0.072, 0.06, 0.28, 8);
  upperArmGeo.translate(0, -0.13, 0);

  const foreArmGeo = new THREE.CylinderGeometry(0.056, 0.046, 0.26, 8);
  foreArmGeo.translate(0, -0.13, 0);

  const handGeo = new THREE.SphereGeometry(0.054, 8, 6);
  handGeo.scale(1.1, 1.15, 0.85);
  handGeo.translate(0, -0.27, 0);

  const gloveGeo = new THREE.BoxGeometry(0.11, 0.15, 0.13);
  gloveGeo.translate(0.02, -0.28, 0);

  const neckGeo = new THREE.CylinderGeometry(0.072, 0.088, 0.14, 8);
  neckGeo.translate(0, 0.06, 0);

  const headGeo = new THREE.SphereGeometry(0.19, 14, 12);
  headGeo.scale(1.04, 1.12, 0.96);
  headGeo.translate(0.01, 0.27, 0);

  const earGeo = new THREE.SphereGeometry(0.042, 6, 6);
  earGeo.scale(0.65, 1.0, 0.55);

  const noseGeo = new THREE.ConeGeometry(0.028, 0.085, 5);
  noseGeo.rotateZ(-Math.PI / 2);
  noseGeo.translate(0.21, 0.25, 0);

  const eyeGeo = new THREE.SphereGeometry(0.022, 6, 6);

  // Distinct hairstyles for visual personality
  const hairShortGeo = new THREE.SphereGeometry(0.198, 12, 8, 0, Math.PI * 2, 0, 1.65);
  hairShortGeo.scale(1.03, 1.1, 0.97);
  hairShortGeo.translate(-0.015, 0.285, 0);

  const hairQuiffGeo = new THREE.BoxGeometry(0.24, 0.12, 0.25);
  hairQuiffGeo.translate(0.03, 0.43, 0);

  const hairCurlyGeo = new THREE.DodecahedronGeometry(0.205, 0);
  hairCurlyGeo.scale(1.02, 0.95, 1.04);
  hairCurlyGeo.translate(-0.02, 0.34, 0);

  const hairBandGeo = new THREE.TorusGeometry(0.185, 0.024, 6, 14);
  hairBandGeo.rotateX(Math.PI / 2);
  hairBandGeo.translate(0.01, 0.34, 0);

  const cardGeo = new THREE.BoxGeometry(0.04, 0.22, 0.15);

  const shadowGeo = new THREE.PlaneGeometry(1.5, 1.5);
  shadowGeo.rotateX(-Math.PI / 2);

  const ringGeo = new THREE.RingGeometry(0.66, 0.86, 28);
  ringGeo.rotateX(-Math.PI / 2);

  const chevGeo = new THREE.ConeGeometry(0.22, 0.42, 4);
  chevGeo.rotateX(Math.PI);

  const blobTex = createBlobShadowTexture();
  blobTex.anisotropy = Math.min(4, maxAniso);

  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.36, metalness: 0.2 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.45, metalness: 0.1 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65, metalness: 0.05 });
  const cardMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  return {
    torsoGeo,
    collarGeo,
    pelvisGeo,
    thighGeo,
    shinGeo,
    bootBaseGeo,
    bootSoleGeo,
    upperArmGeo,
    foreArmGeo,
    handGeo,
    gloveGeo,
    neckGeo,
    headGeo,
    earGeo,
    noseGeo,
    eyeGeo,
    hairShortGeo,
    hairQuiffGeo,
    hairCurlyGeo,
    hairBandGeo,
    cardGeo,
    shadowGeo,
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
        shinGeo,
        bootBaseGeo,
        bootSoleGeo,
        upperArmGeo,
        foreArmGeo,
        handGeo,
        gloveGeo,
        neckGeo,
        headGeo,
        earGeo,
        noseGeo,
        eyeGeo,
        hairShortGeo,
        hairQuiffGeo,
        hairCurlyGeo,
        hairBandGeo,
        cardGeo,
        shadowGeo,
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
): PlayerVisualRig {
  const jTex = createJerseyTexture(isGk ? team.gk : team.primary, isGk ? '#ffffff' : team.secondary, team.pattern, number, isGk);
  jTex.anisotropy = Math.min(4, maxAniso);

  const primaryHex = isGk ? team.gk : team.primary;
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jTex,
    roughness: 0.58,
    metalness: 0.06,
    emissive: new THREE.Color(primaryHex),
    emissiveIntensity: 0.09,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: primaryHex,
    roughness: 0.6,
    metalness: 0.05,
    emissive: new THREE.Color(primaryHex),
    emissiveIntensity: 0.08,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: isGk ? '#0f172a' : team.shorts,
    roughness: 0.78,
    metalness: 0.02,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: isGk ? team.gk : team.socks,
    roughness: 0.82,
    metalness: 0.02,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.56,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairHex,
    roughness: 0.85,
    metalness: 0.02,
  });

  const root = new THREE.Group();

  // Hip pivot grounded at athletic leg length ~0.88m
  const hipPivot = new THREE.Group();
  hipPivot.position.y = 0.88;
  root.add(hipPivot);

  // Pelvis / Shorts
  const pelvis = new THREE.Mesh(assets.pelvisGeo, shortsMat);
  pelvis.position.y = 0.04;
  hipPivot.add(pelvis);

  // Helper for two-segment articulated legs (thigh -> knee -> shin -> boot)
  const buildLeg = (sideZ: number) => {
    const hip = new THREE.Group();
    hip.position.set(0, -0.04, sideZ);
    const thigh = new THREE.Mesh(assets.thighGeo, shortsMat);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.34, 0);
    hip.add(knee);
    const shin = new THREE.Mesh(assets.shinGeo, sockMat);
    knee.add(shin);
    const boot = new THREE.Group();
    boot.position.set(0, -0.39, 0);
    const bootUpper = new THREE.Mesh(assets.bootBaseGeo, assets.bootMat);
    const bootSole = new THREE.Mesh(assets.bootSoleGeo, assets.soleMat);
    boot.add(bootUpper, bootSole);
    knee.add(boot);
    hipPivot.add(hip);
    return { hip, knee, boot };
  };

  const legL = buildLeg(-0.125);
  const legR = buildLeg(0.125);

  // Upper Torso Pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 0.14;
  hipPivot.add(torsoPivot);

  const torso = new THREE.Mesh(assets.torsoGeo, jerseyMat);
  torsoPivot.add(torso);

  const collar = new THREE.Mesh(assets.collarGeo, sockMat);
  collar.position.set(0, 0.61, 0);
  torsoPivot.add(collar);

  // Two-segment articulated arms
  const buildArm = (sideZ: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.51, sideZ);
    const upper = new THREE.Mesh(assets.upperArmGeo, sleeveMat);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.25, 0);
    shoulder.add(elbow);
    const fore = new THREE.Mesh(assets.foreArmGeo, isGk ? sleeveMat : skinMat);
    elbow.add(fore);
    const hand = new THREE.Mesh(isGk ? assets.gloveGeo : assets.handGeo, isGk ? assets.gloveMat : skinMat);
    elbow.add(hand);
    torsoPivot.add(shoulder);
    return { shoulder, elbow };
  };

  const armL = buildArm(-0.305);
  const armR = buildArm(0.305);

  // Articulated Neck & Sculpted Head
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.60, 0);
  torsoPivot.add(neckPivot);

  neckPivot.add(new THREE.Mesh(assets.neckGeo, skinMat));
  neckPivot.add(new THREE.Mesh(assets.headGeo, skinMat));
  neckPivot.add(new THREE.Mesh(assets.noseGeo, skinMat));

  const earL = new THREE.Mesh(assets.earGeo, skinMat);
  earL.position.set(0, 0.25, -0.18);
  const earR = new THREE.Mesh(assets.earGeo, skinMat);
  earR.position.set(0, 0.25, 0.18);
  neckPivot.add(earL, earR);

  const eyeL = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
  eyeL.position.set(0.18, 0.28, -0.068);
  const eyeR = new THREE.Mesh(assets.eyeGeo, assets.eyeMat);
  eyeR.position.set(0.18, 0.28, 0.068);
  neckPivot.add(eyeL, eyeR);

  // Individual hair styles for distinct squad silhouettes
  const baseHair = new THREE.Mesh(
    hairStyle % 4 === 2 ? assets.hairCurlyGeo : assets.hairShortGeo,
    hairMat,
  );
  neckPivot.add(baseHair);
  if (hairStyle % 4 === 1) {
    const quiff = new THREE.Mesh(assets.hairQuiffGeo, hairMat);
    quiff.rotation.z = 0.22;
    neckPivot.add(quiff);
  } else if (hairStyle % 4 === 3) {
    const band = new THREE.Mesh(assets.hairBandGeo, sockMat);
    neckPivot.add(band);
  }

  // Yellow card indicator above shoulder
  const cardMesh = new THREE.Mesh(assets.cardGeo, assets.cardMat);
  cardMesh.position.set(0.0, 1.15, 0.38);
  cardMesh.visible = false;
  torsoPivot.add(cardMesh);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
    }
  });
  scene.add(root);

  // Grounded radial contact shadow
  const shadowMesh = new THREE.Mesh(assets.shadowGeo, assets.blobMat);
  shadowMesh.position.y = 0.025;
  scene.add(shadowMesh);

  // Active player ring & overhead chevron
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
  const nextMap = createJerseyTexture(isGk ? team.gk : team.primary, isGk ? '#ffffff' : team.secondary, team.pattern, number, isGk);
  nextMap.anisotropy = Math.min(4, maxAniso);
  rig.jerseyMat.map = nextMap;
  rig.jerseyMat.needsUpdate = true;
  prevMap?.dispose();

  const pHex = isGk ? team.gk : team.primary;
  rig.jerseyMat.emissive.set(pHex);
  rig.sleeveMat.color.set(pHex);
  rig.sleeveMat.emissive.set(pHex);
  rig.shortsMat.color.set(isGk ? '#0f172a' : team.shorts);
  rig.sockMat.color.set(isGk ? team.gk : team.socks);
}
