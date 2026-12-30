import * as THREE from 'three';

interface NetConstraint {
  a: number;
  b: number;
  rest: number;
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
 * Lightweight Verlet Position-Based Dynamics cloth simulator for one 3D goal net.
 * Uses 4 seamlessly stitched panels (Back 12x6, Top 5x12, SideL 5x6, SideR 5x6)
 * with exact 1:1 edge vertex counts -> watertight corners, zero heap allocations per frame.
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

    const specs = [
      { cols: 12, rows: 6 }, // 0: Back  (u = z, v = y)
      { cols: 5, rows: 12 }, // 1: Top   (u = x, v = z)
      { cols: 5, rows: 6 },  // 2: SideL (u = x, v = y, z = -gw/2)
      { cols: 5, rows: 6 },  // 3: SideR (u = x, v = y, z = +gw/2)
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
    const buildPanel = (
      pIdx: number,
      cols: number,
      rows: number,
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
          uvs[localIdx * 2] = iu / cols;
          uvs[localIdx * 2 + 1] = iv / rows;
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
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.meshes.push(mesh);

      // Structural & shear distance constraints
      const addC = (aLocal: number, bLocal: number) => {
        const ga = offset + aLocal;
        const gb = offset + bLocal;
        const dx = this.rest[gb * 3] - this.rest[ga * 3];
        const dy = this.rest[gb * 3 + 1] - this.rest[ga * 3 + 1];
        const dz = this.rest[gb * 3 + 2] - this.rest[ga * 3 + 2];
        this.constraints.push({ a: ga, b: gb, rest: Math.hypot(dx, dy, dz) });
      };
      for (let iv = 0; iv < ny; iv++) {
        for (let iu = 0; iu < nx; iu++) {
          const id = iv * nx + iu;
          if (iu + 1 < nx) addC(id, id + 1);
          if (iv + 1 < ny) addC(id, id + nx);
          if (iu + 1 < nx && iv + 1 < ny) {
            addC(id, id + nx + 1);
            addC(id + 1, id + nx);
          }
        }
      }

      return { cols, rows, nx, ny, offset, mesh, posAttr };
    };

    const pBack = buildPanel(
      0, 12, 6,
      (iu, iv) => [this.backX, (iv / 6) * gh, (iu / 12 - 0.5) * gw],
      (iu, iv) => (iu === 0 || iu === 12) && (iv === 0 || iv === 6),
    );
    const pTop = buildPanel(
      1, 5, 12,
      (iu, iv) => [frontX + dOut * (iu / 5) * gd, gh, (iv / 12 - 0.5) * gw],
      (iu, iv) => iu === 0 || (iu === 5 && (iv === 0 || iv === 12)),
    );
    const pSideL = buildPanel(
      2, 5, 6,
      (iu, iv) => [frontX + dOut * (iu / 5) * gd, (iv / 6) * gh, -halfW],
      (iu, iv) => iu === 0 || (iu === 5 && (iv === 0 || iv === 6)),
    );
    const pSideR = buildPanel(
      3, 5, 6,
      (iu, iv) => [frontX + dOut * (iu / 5) * gd, (iv / 6) * gh, halfW],
      (iu, iv) => iu === 0 || (iu === 5 && (iv === 0 || iv === 6)),
    );
    this.panels.push(pBack, pTop, pSideL, pSideR);

    // Exact 1:1 seam stitching between panels
    const idxBack = (iz: number, iy: number) => pBack.offset + iy * pBack.nx + iz;
    const idxTop = (ix: number, iz: number) => pTop.offset + iz * pTop.nx + ix;
    const idxSideL = (ix: number, iy: number) => pSideL.offset + iy * pSideL.nx + ix;
    const idxSideR = (ix: number, iy: number) => pSideR.offset + iy * pSideR.nx + ix;

    for (let iz = 0; iz <= 12; iz++) this.seams.push({ a: idxBack(iz, 6), b: idxTop(5, iz) });
    for (let iy = 0; iy <= 6; iy++) {
      this.seams.push({ a: idxBack(0, iy), b: idxSideL(5, iy) });
      this.seams.push({ a: idxBack(12, iy), b: idxSideR(5, iy) });
    }
    for (let ix = 0; ix <= 5; ix++) {
      this.seams.push({ a: idxTop(ix, 0), b: idxSideL(ix, 6) });
      this.seams.push({ a: idxTop(ix, 12), b: idxSideR(ix, 6) });
    }

    this.backMesh = pBack.mesh;
    this.backRestPos = new Float32Array(pBack.posAttr.array as Float32Array);
  }

  public pulse(wx: number, wy: number, wz: number, dirX: number, strength: number): void {
    this.asleep = false;
    this.energyTimer = Math.max(this.energyTimer, 1.8);
    const radius = 1.9;
    const r2 = radius * radius;
    for (let i = 0; i < this.count; i++) {
      if (this.pinned[i]) continue;
      const o = i * 3;
      const dx = this.pos[o] - wx;
      const dy = this.pos[o + 1] - wy;
      const dz = this.pos[o + 2] - wz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < r2) {
        const w = (1 - Math.sqrt(d2) / radius) * strength * 0.045;
        this.prev[o] -= dirX * w;
        this.prev[o + 1] -= w * 0.12;
        this.prev[o + 2] -= dz * w * 0.25;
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
  ): void {
    const dt = Math.min(0.033, Math.max(0.001, dtRaw));

    // Check if ball is near or hitting this goal net
    const minX = Math.min(this.frontX, this.backX) - 0.65;
    const maxX = Math.max(this.frontX, this.backX) + 0.65;
    const halfW = this.gw * 0.5;
    const ballNear =
      ballX >= minX &&
      ballX <= maxX &&
      ballY <= this.gh + 0.6 &&
      Math.abs(ballZ) <= halfW + 0.6;

    if (ballNear) {
      this.asleep = false;
      this.energyTimer = 2.0;
    } else if (this.energyTimer > 0) {
      this.energyTimer -= dt;
    }

    // Put settled nets to sleep when ball is far away and breeze energy has decayed (0 GPU uploads during midfield play)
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
      if (maxDeltaSq < 0.00015) {
        this.pos.set(this.rest);
        this.prev.set(this.rest);
        for (let pIdx = 0; pIdx < this.panels.length; pIdx++) {
          const p = this.panels[pIdx];
          const arr = p.posAttr.array as Float32Array;
          const srcStart = p.offset * 3;
          arr.set(this.pos.subarray(srcStart, srcStart + arr.length), 0);
          p.posAttr.needsUpdate = true;
        }
        this.asleep = true;
        return;
      }
    }

    const breezeActive = !this.asleep && this.energyTimer > 0;
    const bSpd = Math.hypot(ballVx, ballVy, ballVz);
    const windAmp = breezeActive ? 0.55 : 0.04;
    const gravY = -5.2; // light realistic nylon net drape
    const damping = 0.945;
    const dt2 = dt * dt;

    // 1. Verlet Integration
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

      // Gentle restoring tension toward rest shape so cloth holds authentic box-net tension
      const rx = this.rest[o] - px;
      const ry = this.rest[o + 1] - py;
      const rz = this.rest[o + 2] - pz;
      const wx = Math.sin(t * 2.1 + pz * 0.9 + py * 0.6) * windAmp * this.dOut;
      const wz = Math.cos(t * 1.7 + px * 1.1) * windAmp * 0.35;

      let nx = px + vx + (wx + rx * 14.0) * dt2;
      let ny = py + vy + (gravY * 0.25 + ry * 16.0) * dt2;
      let nz = pz + vz + (wz + rz * 14.0) * dt2;

      // 2. 3D Ball-vs-Net impulse bulge right at exact impact spot
      if (ballNear && bSpd > 0.4) {
        const dx = nx - ballX;
        const dy = ny - ballY;
        const dz = nz - ballZ;
        const d = Math.hypot(dx, dy, dz);
        const effR = ballR + 0.58;
        if (d < effR) {
          const w = 1 - d / effR;
          const push = w * w * Math.min(0.42, bSpd * dt * 1.45);
          const bxN = ballVx / bSpd;
          const byN = ballVy / bSpd;
          const bzN = ballVz / bSpd;
          nx += bxN * push + (d > 0.01 ? (dx / d) * w * 0.08 : 0);
          ny += byN * push * 0.65;
          nz += bzN * push + (d > 0.01 ? (dz / d) * w * 0.08 : 0);
        }
      }

      // Clamp displacement & keep hem cleanly above grass
      const disp = Math.hypot(nx - this.rest[o], ny - this.rest[o + 1], nz - this.rest[o + 2]);
      if (disp > 0.92) {
        const k = 0.92 / disp;
        nx = this.rest[o] + (nx - this.rest[o]) * k;
        ny = this.rest[o + 1] + (ny - this.rest[o + 1]) * k;
        nz = this.rest[o + 2] + (nz - this.rest[o + 2]) * k;
      }
      if (ny < 0.02) ny = 0.02;

      this.pos[o] = nx;
      this.pos[o + 1] = ny;
      this.pos[o + 2] = nz;
    }

    // 3. PBD Distance Constraints + Seam Stitching (3 iterations -> rock-solid, crisp ripple)
    for (let it = 0; it < 3; it++) {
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
        const stiff = 0.78;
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

    // 4. Upload vertex arrays directly into GPU buffers
    for (let pIdx = 0; pIdx < this.panels.length; pIdx++) {
      const p = this.panels[pIdx];
      const arr = p.posAttr.array as Float32Array;
      const srcStart = p.offset * 3;
      arr.set(this.pos.subarray(srcStart, srcStart + arr.length), 0);
      p.posAttr.needsUpdate = true;
    }
  }
}
