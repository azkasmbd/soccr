import * as THREE from 'three';
import { FW, FH, GD, GH, GW, HH, PBH, PBT } from './physics';
import { C, type StadiumMood } from './types';

const WS = 0.04;
const PBW = C.field.pbw;
const PSPOT = 148;
const PR = 7.5;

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
  flashGoal: (colorHex: number) => void;
  updateAtmosphere: (t: number, cheer: number) => void;
  updateOcclusion: (camX: number, camY: number, camZ: number, targetX: number, targetZ: number, camPreset: string) => void;
}

function createPitchTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const g = c.getContext('2d')!;

  // Natural authentic UEFA stadium ryegrass (deep matte emerald, never overly bright or neon)
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i & 1 ? '#1e5c33' : '#164928';
    g.fillRect(i * 64, 0, 65, 640);
  }
  // Delicate cross-cut mow sheen
  for (let j = 0; j < 10; j++) {
    g.fillStyle = j & 1 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.032)';
    g.fillRect(0, j * 64, 1024, 64);
  }
  // Subtle fine horizontal mower brush lines (thin natural texture)
  for (let y = 0; y < 640; y += 4) {
    g.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.012)' : 'rgba(0,0,0,0.016)';
    g.fillRect(0, y, 1024, 1);
  }

  // Fine organic grass-blade & soil grain (delicate, visible up close without visual noise)
  for (let i = 0; i < 9000; i++) {
    const px = Math.random() * 1024;
    const py = Math.random() * 640;
    const mod = i % 5;
    g.fillStyle =
      mod === 0
        ? 'rgba(186,214,172,0.045)'
        : mod === 1
          ? 'rgba(128,118,68,0.042)'
          : mod === 2
            ? 'rgba(6,24,11,0.095)'
            : 'rgba(18,52,26,0.065)';
    g.fillRect(px, py, mod === 0 ? 1 : 2, mod === 2 ? 2 : 1);
  }

  // Subtle natural turf wear around goalmouths, penalty spots & center circle
  const wear = (x: number, y: number, r: number, a = 0.16) => {
    const gr = g.createRadialGradient(x, y, 4, x, y, r);
    gr.addColorStop(0, `rgba(118,102,56,${a})`);
    gr.addColorStop(1, 'rgba(118,102,56,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  wear(42, 320, 68, 0.24);
  wear(982, 320, 68, 0.24);
  wear(512, 320, 34, 0.14);
  wear(148 * (1024 / FW), 320, 18, 0.18);
  wear(1024 - 148 * (1024 / FW), 320, 18, 0.18);

  // Crisp realistic off-white chalk markings (high contrast without glowing glare)
  const sx = 1024 / FW;
  const sy = 640 / FH;
  g.strokeStyle = 'rgba(240, 244, 238, 0.9)';
  g.fillStyle = 'rgba(240, 244, 238, 0.94)';
  g.lineWidth = 4.4;

  g.strokeRect(5, 5, 1014, 630);
  // Technical-area coaching boxes along north touchline edge (inside texture, zero draw calls)
  g.save();
  g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  g.lineWidth = 2;
  g.setLineDash([6, 4]);
  g.strokeRect(300, 1, 130, 11);
  g.strokeRect(594, 1, 130, 11);
  g.restore();

  // Halfway line
  g.beginPath();
  g.moveTo(512, 5);
  g.lineTo(512, 635);
  g.stroke();
  // Center circle & spot
  g.beginPath();
  g.arc(512, 320, 110 * sx, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(512, 320, 6, 0, Math.PI * 2);
  g.fill();

  // Penalty boxes
  g.strokeRect(5, PBT * sy, PBW * sx, PBH * sy);
  g.strokeRect(1019 - PBW * sx, PBT * sy, PBW * sx, PBH * sy);

  // Six-yard boxes
  const gbw = 82 * sx;
  const gbh = (GW + 78) * sy;
  g.strokeRect(5, 320 - gbh / 2, gbw, gbh);
  g.strokeRect(1019 - gbw, 320 - gbh / 2, gbw, gbh);

  // Penalty spots & D-arcs
  g.beginPath();
  g.arc(PSPOT * sx, 320, 4.8, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(1024 - PSPOT * sx, 320, 4.8, 0, Math.PI * 2);
  g.fill();

  const arcA = Math.acos((PBW - PSPOT) / 92);
  g.beginPath();
  g.arc(PSPOT * sx, 320, 92 * sx, -arcA, arcA);
  g.stroke();
  g.beginPath();
  g.arc(1024 - PSPOT * sx, 320, 92 * sx, Math.PI - arcA, Math.PI + arcA);
  g.stroke();

  // Corner arcs
  const cr = 16;
  g.beginPath();
  g.arc(5, 5, cr, 0, Math.PI / 2);
  g.stroke();
  g.beginPath();
  g.arc(1019, 5, cr, Math.PI / 2, Math.PI);
  g.stroke();
  g.beginPath();
  g.arc(5, 635, cr, -Math.PI / 2, 0);
  g.stroke();
  g.beginPath();
  g.arc(1019, 635, cr, Math.PI, Math.PI * 1.5);
  g.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAniso);

  // Procedural bump map for subtle tactile turf blade micro-relief
  const bc = document.createElement('canvas');
  bc.width = 256;
  bc.height = 256;
  const bg = bc.getContext('2d')!;
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const v = 90 + Math.floor(Math.random() * 80);
    bg.fillStyle = `rgb(${v},${v},${v})`;
    bg.fillRect(Math.random() * 256, Math.random() * 256, 1, 2 + (i & 1));
  }
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(14, 9);

  return { map, bumpMap };
}

function createBallTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 256, 128);

  // Modern tournament geometric star panels
  g.fillStyle = '#0f172a';
  const pts: [number, number][] = [
    [32, 32],
    [96, 32],
    [160, 32],
    [224, 32],
    [64, 96],
    [128, 96],
    [192, 96],
    [0, 96],
    [256, 96],
    [128, 64],
  ];
  pts.forEach(([x, y]) => {
    g.beginPath();
    g.arc(x, y, 14, 0, Math.PI * 2);
    g.fill();
  });
  // Crisp emerald accent seams
  g.strokeStyle = '#10b981';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 64);
  g.lineTo(256, 64);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  return tex;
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
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.025;
  {
    const sc = sun.shadow.camera;
    sc.left = -28;
    sc.right = 28;
    sc.top = 22;
    sc.bottom = -22;
    sc.near = 2;
    sc.far = 120;
    sc.updateProjectionMatrix();
  }
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x60a5fa, 0.85);
  rim.position.set(-34, 24, -28);
  scene.add(rim);

  // Pitch surface (low envMapIntensity keeps matte grass rich and deep instead of washing out under studio reflections)
  const { map: pitchMap, bumpMap: pitchBump } = createPitchTextures(maxAniso);
  const pitchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pitchMap,
    bumpMap: pitchBump,
    bumpScale: 0.052,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.22,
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

  // Towering floodlight masts + soft local lamp glow halos (never wash out pitch)
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.78 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfffce8 });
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

    const backGeo = new THREE.PlaneGeometry(gw, gh, 12, 6);
    backGeo.rotateY(Math.PI / 2);
    const backMesh = new THREE.Mesh(backGeo, netMat);
    backMesh.position.set(gx + dOut * gd, gh / 2, 0);
    scene.add(backMesh);
    netMeshes[si] = backMesh;
    netBasePos[si] = new Float32Array(backGeo.attributes.position.array);

    const topGeo = new THREE.PlaneGeometry(gd, gw, 5, 10);
    topGeo.rotateX(Math.PI / 2);
    const topMesh = new THREE.Mesh(topGeo, netMat);
    topMesh.position.set(gx + (dOut * gd) / 2, gh, 0);
    const sideGeo = new THREE.PlaneGeometry(gd, gh, 5, 4);
    const side1 = new THREE.Mesh(sideGeo, netMat);
    side1.position.set(gx + (dOut * gd) / 2, gh / 2, -gw / 2);
    const side2 = new THREE.Mesh(sideGeo, netMat);
    side2.position.set(gx + (dOut * gd) / 2, gh / 2, gw / 2);
    scene.add(topMesh, side1, side2);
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
      adMat.emissiveIntensity = 0.82;
      pitchMat.color.setHex(0x9bb2a6);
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
      adMat.emissiveIntensity = 0.58;
      pitchMat.color.setHex(0xd6ad86);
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
      adMat.emissiveIntensity = 0.18;
      pitchMat.color.setHex(0xc8d8be);
      apronMat.color.setHex(0x153922);
      outerMat.color.setHex(0x213b31);
    }
  };

  applyMood('Night');

  let baseRimColor = 0x4b93f5;
  let baseRimInt = 0.85;
  let baseConeOp = 0.28;
  let baseAdEmissive = 0.82;
  let goalFlashT = 0;
  const baseRimColObj = new THREE.Color(0x4b93f5);
  const goalFlashColObj = new THREE.Color(0x34d399);

  const captureMoodBaselines = (mood: StadiumMood) => {
    baseRimColor = mood === 'Night' ? 0x4b93f5 : mood === 'Dusk' ? 0x6f94f0 : 0xb8e4fb;
    baseRimInt = mood === 'Night' ? 0.85 : mood === 'Dusk' ? 0.78 : 0.42;
    baseConeOp = mood === 'Night' ? 0.28 : mood === 'Dusk' ? 0.16 : 0;
    baseAdEmissive = mood === 'Night' ? 0.82 : mood === 'Dusk' ? 0.58 : 0.18;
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
    flashGoal,
    updateAtmosphere,
    updateOcclusion,
  };
}

export { createBallTexture };
