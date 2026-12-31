import * as THREE from 'three';

interface NetConstraint {
  a: number;
  b: number;
  rest: number;
  stiff: number;
}

interface NetPanel {
  cols: number; // segments along u
  rows: number; // segments along v
  nx: number;   // cols + 1
  ny: number;   // rows + 1
  offset: number;
  mesh: THREE.Mesh;
  posAttr: THREE.BufferAttribute;
}

interface SeamPair {
  a: number;
  b: number;
}

/**
 * Generates a crisp procedural braided diamond/hexagonal nylon net texture
 * with alpha cutouts so goals render like woven match netting rather than flat wireframe.
 */
export function createGoalNetTexture(maxAniso: number): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, S, S);

  // Outer soft cord halo + bright braided core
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

  // Seamless repeating diamond mesh cell (2x2 diagonal braid per tile)
  const half = S * 0.5;
  drawStrand(0, half, half, 0);
  drawStrand(half, 0, S, half);
  drawStrand(0, half, half, S);
  drawStrand(half, S, S, half);

  // Extra corner wraps for seamless tiling
  drawStrand(-half, 0, 0, half);
  drawStrand(S, half, S + half, S);
  drawStrand(0, 0, half, -half);
  drawStrand(half, S, S + half, 0);

  // Woven knot highlights at intersections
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

/**
 * Verlet Position-Based Dynamics cloth simulator for one 3D goal net.
 * Uses 4 seamlessly stitched high-density panels (Back 18x9, Top 7x18, SideL 7x9, SideR 7x9)
 * with structural, shear, and 2-hop bend constraints, swept ball-segment collision,
 * dynamic surface normals, frustum culling, and zero heap allocations per frame.
 */
export class GoalNetCloth {
  public readonly backMesh: THREE.Mesh;
  public readonly backRestPos: Float32Array;
  public readonly meshes: THREE.Mesh[] = [];

  private readonly frontX: number;
  private readonly backX: number;
  private readonly dOut: number;
  private readonly gw: number;
  private readonly gh: number;
  private readonly gd: number;

  private readonly count: number;
  private readonly pos: Float32Array;
  private readonly prev: Float32Array;
  private readonly rest: Float32Array;
  private readonly pinned: Uint8Array;
  private readonly constraints: NetConstraint[] = [];
  private readonly seams: SeamPair[] = [];
  private readonly panels: NetPanel[] = [];
  private asleep = false;
  private energyTimer = 0;

  constructor(
    frontX: number,
    dOut: number,
    gw: number,
    gh: number,
    gd: number,
    material: THREE.Material,
    scene: THREE.Scene,
  ) {
    this.frontX = frontX;
    this.dOut = dOut;
    this.backX = frontX + dOut * gd;
    this.gw = gw;
    this.gh = gh;
    this.gd = gd;

    const C_W = 32;
    const C_H = 16;
    const C_D = 12;

    const specs = [
      { cols: C_W, rows: C_H }, // 0: Back  (u = z, v = y)
      { cols: C_D, rows: C_W }, // 1: Top   (u = x, v = z)
      { cols: C_D, rows: C_H }, // 2: SideL (u = x, v = y, z = -gw/2)
      { cols: C_D, rows: C_H }, // 3: SideR (u = x, v = y, z = +gw/2)
    ];

    let total = 0;
    const offsets: number[] = [];
    for (const s of specs) {
      offsets.push(total);
      total += (s.cols + 1) * (s.rows + 1);
    }

    this.count = total;
    this.pos = new Float32Array(total * 3);
    this.prev = new Float32Array(total * 3);
    this.rest = new Float32Array(total * 3);
    this.pinned = new Uint8Array(total);

    const halfW = gw * 0.5;
    const midX = (this.frontX + this.backX) * 0.5;
    const cullRadius = Math.hypot(gd * 0.5, gh * 0.5, halfW) + 1.35;
    const cellM = 0.145; // physical nylon diamond cell size (~14.5 cm)

    const buildPanel = (
      pIdx: number,
      cols: number,
      rows: number,
      uSpanM: number,
      vSpanM: number,
      coordFn: (iu: number, iv: number) => [number, number, number],
      pinFn: (iu: number, iv: number) => boolean,
    ): NetPanel => {
      const nx = cols + 1;
      const ny = rows + 1;
      const offset = offsets[pIdx];
      const geo = new THREE.BufferGeometry();
      const verts = new Float32Array(nx * ny * 3);
      const uvs = new Float32Array(nx * ny * 2);

      for (let iv = 0; iv < ny; iv++) {
        for (let iu = 0; iu < nx; iu++) {
          const localIdx = iv * nx + iu;
          const gIdx = offset + localIdx;
          const [x, y, z] = coordFn(iu, iv);
          this.pos[gIdx * 3] = x;
          this.pos[gIdx * 3 + 1] = y;
          this.pos[gIdx * 3 + 2] = z;
          this.prev[gIdx * 3] = x;
          this.prev[gIdx * 3 + 1] = y;
          this.prev[gIdx * 3 + 2] = z;
          this.rest[gIdx * 3] = x;
          this.rest[gIdx * 3 + 1] = y;
          this.rest[gIdx * 3 + 2] = z;
          this.pinned[gIdx] = pinFn(iu, iv) ? 1 : 0;

          verts[localIdx * 3] = x;
          verts[localIdx * 3 + 1] = y;
          verts[localIdx * 3 + 2] = z;
          uvs[localIdx * 2] = (iu / cols) * (uSpanM / cellM);
          uvs[localIdx * 2 + 1] = (iv / rows) * (vSpanM / cellM);
        }
      }

      const indices: number[] = [];
      for (let iv = 0; iv < rows; iv++) {
        for (let iu = 0; iu < cols; iu++) {
          const a = iv * nx + iu;
          const b = a + 1;
          const c = a + nx;
          const d = c + 1;
          indices.push(a, b, d, a, d, c);
        }
      }

      const posAttr = new THREE.BufferAttribute(verts, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      // Pre-expand bounding sphere to cover full inflated bulge range so frustum culling never clips early
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(midX, gh * 0.5, 0), cullRadius);

      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = true;
      scene.add(mesh);
      this.meshes.push(mesh);

      const addC = (aLocal: number, bLocal: number, stiff: number) => {
        const ga = offset + aLocal;
        const gb = offset + bLocal;
        const dx = this.rest[gb * 3] - this.rest[ga * 3];
        const dy = this.rest[gb * 3 + 1] - this.rest[ga * 3 + 1];
        const dz = this.rest[gb * 3 + 2] - this.rest[ga * 3 + 2];
        this.constraints.push({ a: ga, b: gb, rest: Math.hypot(dx, dy, dz), stiff });
      };

      for (let iv = 0; iv < ny; iv++) {
        for (let iu = 0; iu < nx; iu++) {
          const id = iv * nx + iu;
          // Structural constraints
          if (iu + 1 < nx) addC(id, id + 1, 0.72);
          if (iv + 1 < ny) addC(id, id + nx, 0.72);
          // Shear constraints
          if (iu + 1 < nx && iv + 1 < ny) {
            addC(id, id + nx + 1, 0.45);
            addC(id + 1, id + nx, 0.45);
          }
          // 2-hop bend constraints for smooth realistic folds instead of sharp zigzags
          if (iu + 2 < nx) addC(id, id + 2, 0.22);
          if (iv + 2 < ny) addC(id, id + nx * 2, 0.22);
        }
      }

      return { cols, rows, nx, ny, offset, mesh, posAttr };
    };

    const pBack = buildPanel(
      0, C_W, C_H, gw, gh,
      (iu, iv) => [this.backX, (iv / C_H) * gh, (iu / C_W - 0.5) * gw],
      (iu, iv) => ((iu === 0 || iu === C_W) && (iv === 0 || iv === C_H)) || (iv === 0 && iu % 3 === 0),
    );
    const pTop = buildPanel(
      1, C_D, C_W, gd, gw,
      (iu, iv) => [frontX + dOut * (iu / C_D) * gd, gh, (iv / C_W - 0.5) * gw],
      (iu, iv) => iu === 0 || (iu === C_D && (iv === 0 || iv === C_W)),
    );
    const pSideL = buildPanel(
      2, C_D, C_H, gd, gh,
      (iu, iv) => [frontX + dOut * (iu / C_D) * gd, (iv / C_H) * gh, -halfW],
      (iu, iv) => iu === 0 || (iu === C_D && (iv === 0 || iv === C_H)) || (iv === 0 && iu % 2 === 0),
    );
    const pSideR = buildPanel(
      3, C_D, C_H, gd, gh,
      (iu, iv) => [frontX + dOut * (iu / C_D) * gd, (iv / C_H) * gh, halfW],
      (iu, iv) => iu === 0 || (iu === C_D && (iv === 0 || iv === C_H)) || (iv === 0 && iu % 2 === 0),
    );
    this.panels.push(pBack, pTop, pSideL, pSideR);

    // Exact 1:1 seam stitching between adjacent panels
    const idxBack = (iz: number, iy: number) => pBack.offset + iy * pBack.nx + iz;
    const idxTop = (ix: number, iz: number) => pTop.offset + iz * pTop.nx + ix;
    const idxSideL = (ix: number, iy: number) => pSideL.offset + iy * pSideL.nx + ix;
    const idxSideR = (ix: number, iy: number) => pSideR.offset + iy * pSideR.nx + ix;

    for (let iz = 0; iz <= C_W; iz++) this.seams.push({ a: idxBack(iz, C_H), b: idxTop(C_D, iz) });
    for (let iy = 0; iy <= C_H; iy++) {
      this.seams.push({ a: idxBack(0, iy), b: idxSideL(C_D, iy) });
      this.seams.push({ a: idxBack(C_W, iy), b: idxSideR(C_D, iy) });
    }
    for (let ix = 0; ix <= C_D; ix++) {
      this.seams.push({ a: idxTop(ix, 0), b: idxSideL(ix, C_H) });
      this.seams.push({ a: idxTop(ix, C_W), b: idxSideR(ix, C_H) });
    }

    this.backMesh = pBack.mesh;
    this.backRestPos = new Float32Array(pBack.posAttr.array as Float32Array);
  }

  public pulse(wx: number, wy: number, wz: number, dirX: number, strength: number): void {
    this.asleep = false;
    this.energyTimer = Math.max(this.energyTimer, 2.3);
    const radius = 2.1;
    const r2 = radius * radius;
    for (let i = 0; i < this.count; i++) {
      if (this.pinned[i]) continue;
      const o = i * 3;
      const dx = this.pos[o] - wx;
      const dy = this.pos[o + 1] - wy;
      const dz = this.pos[o + 2] - wz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < r2) {
        // [VERLET_NET_PHYSICS_V3]
        const w = (1 - Math.sqrt(d2) / radius) * strength * 0.145;
        this.prev[o] -= dirX * w;
        this.prev[o + 1] -= w * 0.16;
        this.prev[o + 2] -= dz * w * 0.28;
      }
    }
  }

  public step(
    dtRaw: number,
    t: number,
    ballX: number,
    ballY: number,
    ballZ: number,
    ballVx: number,
    ballVy: number,
    ballVz: number,
    ballR: number,
    prevBallX = ballX,
    prevBallY = ballY,
    prevBallZ = ballZ,
  ): void {
    const dt = Math.min(0.033, Math.max(0.001, dtRaw));

    const segMinX = Math.min(ballX, prevBallX);
    const segMaxX = Math.max(ballX, prevBallX);
    const segMinZ = Math.min(ballZ, prevBallZ);
    const segMaxZ = Math.max(ballZ, prevBallZ);
    const segMinY = Math.min(ballY, prevBallY);

    const minX = Math.min(this.frontX, this.backX) - 0.72;
    const maxX = Math.max(this.frontX, this.backX) + 0.72;
    const halfW = this.gw * 0.5;
    const ballNear =
      segMaxX >= minX &&
      segMinX <= maxX &&
      segMinY <= this.gh + 0.68 &&
      segMaxZ >= -(halfW + 0.68) &&
      segMinZ <= halfW + 0.68;

    if (ballNear) {
      this.asleep = false;
      this.energyTimer = 3.2;
    } else if (this.energyTimer > 0) {
      this.energyTimer -= dt;
    }

    if (!ballNear && this.energyTimer <= 0) {
      if (this.asleep) return;
      let maxDeltaSq = 0;
      for (let i = 0; i < this.count; i++) {
        const o = i * 3;
        const dx = this.pos[o] - this.rest[o];
        const dy = this.pos[o + 1] - this.rest[o + 1];
        const dz = this.pos[o + 2] - this.rest[o + 2];
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > maxDeltaSq) maxDeltaSq = dSq;
      }
      if (maxDeltaSq < 0.00018) {
        this.pos.set(this.rest);
        this.prev.set(this.rest);
        for (let pIdx = 0; pIdx < this.panels.length; pIdx++) {
          const p = this.panels[pIdx];
          const arr = p.posAttr.array as Float32Array;
          const srcStart = p.offset * 3;
          arr.set(this.pos.subarray(srcStart, srcStart + arr.length), 0);
          p.posAttr.needsUpdate = true;
          p.mesh.geometry.computeVertexNormals();
        }
        this.asleep = true;
        return;
      }
    }

    const breezeActive = !this.asleep && this.energyTimer > 0;
    const invDt = 1 / dt;
    const sVx = (ballX - prevBallX) * invDt;
    const sVy = (ballY - prevBallY) * invDt;
    const sVz = (ballZ - prevBallZ) * invDt;
    const curSpd = Math.hypot(ballVx, ballVy, ballVz);
    const swpSpd = Math.hypot(sVx, sVy, sVz);
    const effVx = curSpd >= swpSpd ? ballVx : sVx;
    const effVy = curSpd >= swpSpd ? ballVy : sVy;
    const effVz = curSpd >= swpSpd ? ballVz : sVz;
    const bSpd = Math.max(curSpd, swpSpd);
    const windAmp = breezeActive ? 0.55 : 0.07;
    const gravY = -6.4;
    const damping = 0.964;
    const dt2 = dt * dt;

    // Swept ball segment (prevBall -> curBall) prevents high-velocity shots from tunneling past net cloth vertices
    const segDx = ballX - prevBallX;
    const segDy = ballY - prevBallY;
    const segDz = ballZ - prevBallZ;
    const segLenSq = segDx * segDx + segDy * segDy + segDz * segDz;
    const effR = ballR + 0.62;
    const effR2 = effR * effR;

    // 1. Verlet Integration + Swept Ball-Segment Collision
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      if (this.pinned[i]) {
        this.pos[o] = this.rest[o];
        this.pos[o + 1] = this.rest[o + 1];
        this.pos[o + 2] = this.rest[o + 2];
        this.prev[o] = this.rest[o];
        this.prev[o + 1] = this.rest[o + 1];
        this.prev[o + 2] = this.rest[o + 2];
        continue;
      }

      const px = this.pos[o];
      const py = this.pos[o + 1];
      const pz = this.pos[o + 2];
      const vx = (px - this.prev[o]) * damping;
      const vy = (py - this.prev[o + 1]) * damping;
      const vz = (pz - this.prev[o + 2]) * damping;
      this.prev[o] = px;
      this.prev[o + 1] = py;
      this.prev[o + 2] = pz;

      // Softer elastic suspension toward frame + natural downward cloth drape
      const rx = this.rest[o] - px;
      const ry = this.rest[o + 1] - py;
      const rz = this.rest[o + 2] - pz;
      const wx = Math.sin(t * 2.3 + pz * 1.15 + py * 0.8) * windAmp * this.dOut;
      const wz = Math.cos(t * 1.9 + px * 1.25 + py * 0.4) * windAmp * 0.35;

      const restK = this.energyTimer > 0.6 ? 1.45 : 3.4;
      let nx = px + vx + (wx + rx * restK) * dt2;
      let ny = py + vy + (gravY * 0.24 + ry * (restK + 1.4)) * dt2;
      let nz = pz + vz + (wz + rz * restK) * dt2;

      if (ballNear && bSpd > 0.35) {
        let proj = 1.0;
        if (segLenSq > 1e-6) {
          proj = ((nx - prevBallX) * segDx + (ny - prevBallY) * segDy + (nz - prevBallZ) * segDz) / segLenSq;
          if (proj < 0) proj = 0;
          else if (proj > 1) proj = 1;
        }
        const cx = prevBallX + segDx * proj;
        const cy = prevBallY + segDy * proj;
        const cz = prevBallZ + segDz * proj;
        const dx = nx - cx;
        const dy = ny - cy;
        const dz = nz - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < effR2) {
          const d = Math.sqrt(d2);
          const w = 1 - d / effR;
          const push = w * w * Math.min(0.62, bSpd * dt * 1.85);
          const bxN = ballVx / bSpd;
          const byN = ballVy / bSpd;
          const bzN = ballVz / bSpd;
          nx += bxN * push + (d > 0.01 ? (dx / d) * w * 0.11 : 0);
          ny += byN * push * 0.7;
          nz += bzN * push + (d > 0.01 ? (dz / d) * w * 0.11 : 0);
        }
      }

      const disp = Math.hypot(nx - this.rest[o], ny - this.rest[o + 1], nz - this.rest[o + 2]);
      if (disp > 1.38) {
        const k = 1.38 / disp;
        nx = this.rest[o] + (nx - this.rest[o]) * k;
        ny = this.rest[o + 1] + (ny - this.rest[o + 1]) * k;
        nz = this.rest[o + 2] + (nz - this.rest[o + 2]) * k;
      }
      if (ny < 0.02) ny = 0.02;

      this.pos[o] = nx;
      this.pos[o + 1] = ny;
      this.pos[o + 2] = nz;
    }

    // 2. PBD Structural, Shear & Bend Constraints + Seam Stitching (4 iterations for smooth waves)
    for (let it = 0; it < 6; it++) {
      for (let ci = 0; ci < this.constraints.length; ci++) {
        const c = this.constraints[ci];
        const oa = c.a * 3;
        const ob = c.b * 3;
        const pa = this.pinned[c.a];
        const pb = this.pinned[c.b];
        if (pa && pb) continue;
        const dx = this.pos[ob] - this.pos[oa];
        const dy = this.pos[ob + 1] - this.pos[oa + 1];
        const dz = this.pos[ob + 2] - this.pos[oa + 2];
        const d = Math.hypot(dx, dy, dz);
        if (d < 1e-5) continue;
        const diff = (d - c.rest) / d;
        const stiff = c.stiff;
        if (pa) {
          this.pos[ob] -= dx * diff * stiff;
          this.pos[ob + 1] -= dy * diff * stiff;
          this.pos[ob + 2] -= dz * diff * stiff;
        } else if (pb) {
          this.pos[oa] += dx * diff * stiff;
          this.pos[oa + 1] += dy * diff * stiff;
          this.pos[oa + 2] += dz * diff * stiff;
        } else {
          const h = diff * 0.5 * stiff;
          this.pos[oa] += dx * h;
          this.pos[oa + 1] += dy * h;
          this.pos[oa + 2] += dz * h;
          this.pos[ob] -= dx * h;
          this.pos[ob + 1] -= dy * h;
          this.pos[ob + 2] -= dz * h;
        }
      }
      for (let si = 0; si < this.seams.length; si++) {
        const s = this.seams[si];
        const oa = s.a * 3;
        const ob = s.b * 3;
        const pa = this.pinned[s.a];
        const pb = this.pinned[s.b];
        if (pa && pb) continue;
        if (pa) {
          this.pos[ob] = this.pos[oa];
          this.pos[ob + 1] = this.pos[oa + 1];
          this.pos[ob + 2] = this.pos[oa + 2];
        } else if (pb) {
          this.pos[oa] = this.pos[ob];
          this.pos[oa + 1] = this.pos[ob + 1];
          this.pos[oa + 2] = this.pos[ob + 2];
        } else {
          const mx = (this.pos[oa] + this.pos[ob]) * 0.5;
          const my = (this.pos[oa + 1] + this.pos[ob + 1]) * 0.5;
          const mz = (this.pos[oa + 2] + this.pos[ob + 2]) * 0.5;
          this.pos[oa] = mx; this.pos[oa + 1] = my; this.pos[oa + 2] = mz;
          this.pos[ob] = mx; this.pos[ob + 1] = my; this.pos[ob + 2] = mz;
        }
      }
    }

    // 3. Upload vertex buffers & refresh shading normals for crisp light reflection on net billows
    for (let pIdx = 0; pIdx < this.panels.length; pIdx++) {
      const p = this.panels[pIdx];
      const arr = p.posAttr.array as Float32Array;
      const srcStart = p.offset * 3;
      arr.set(this.pos.subarray(srcStart, srcStart + arr.length), 0);
      p.posAttr.needsUpdate = true;
      p.mesh.geometry.computeVertexNormals();
    }
  }
}
