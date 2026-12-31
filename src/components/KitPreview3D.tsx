import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw } from 'lucide-react';
import {
  buildPlayerRig,
  createSharedCharacterAssets,
  updateRigTeamColors,
  type PlayerVisualRig,
  type SharedCharacterAssets,
} from '../game/characterRig';
import { HAIR_COLORS, SKIN_TONES, type TeamDef } from '../game/types';

interface KitPreview3DProps {
  team: TeamDef;
  isGk: boolean;
  onToggleGk: (gk: boolean) => void;
}

function isSoftwareRenderer(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const ren = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|software|mesa offscreen|angle.*warp/i.test(ren)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function KitPreview3D({ team, isGk, onToggleGk }: KitPreview3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [glFailed, setGlFailed] = useState(false);

  const stateRef = useRef<{
    yaw: number;
    targetYaw: number;
    dragging: boolean;
    lastX: number;
    dirty: boolean;
    team: TeamDef;
    isGk: boolean;
    outfieldRig: PlayerVisualRig | null;
    gkRig: PlayerVisualRig | null;
    maxAniso: number;
  }>({
    yaw: 0.28,
    targetYaw: 0.28,
    dragging: false,
    lastX: 0,
    dirty: true,
    team,
    isGk,
    outfieldRig: null,
    gkRig: null,
    maxAniso: 4,
  });

  stateRef.current.team = team;
  stateRef.current.isGk = isGk;
  stateRef.current.dirty = true;

  // Sync live kit changes cleanly without rebuilding Three.js scene
  useEffect(() => {
    const st = stateRef.current;
    if (st.outfieldRig) {
      updateRigTeamColors(st.outfieldRig, team, 10, false, st.maxAniso);
    }
    if (st.gkRig) {
      updateRigTeamColors(st.gkRig, team, 1, true, st.maxAniso);
    }
    if (st.outfieldRig && st.gkRig) {
      st.outfieldRig.root.visible = !isGk;
      st.outfieldRig.shadowMesh.visible = !isGk;
      st.gkRig.root.visible = isGk;
      st.gkRig.shadowMesh.visible = isGk;
    }
    st.dirty = true;
  }, [team, isGk]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const soft = isSoftwareRenderer();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !soft,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setGlFailed(true);
      return;
    }

    const w0 = Math.max(240, container.clientWidth || 300);
    const h0 = Math.max(280, container.clientHeight || 360);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, soft ? 1 : 2));
    renderer.setSize(w0, h0, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.shadowMap.enabled = !soft;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.42;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, w0 / h0, 0.1, 40);
    camera.position.set(0, 1.16, 3.65);
    camera.lookAt(0, 0.94, 0);

    // Balanced studio lighting with rich fabric & skin tonal separation
    const hemi = new THREE.HemisphereLight(0xcbe8ff, 0x1a3324, 0.68);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff8eb, 1.28);
    key.position.set(2.4, 4.2, 3.4);
    key.castShadow = !soft;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0004;
    key.shadow.camera.left = -1.6;
    key.shadow.camera.right = 1.6;
    key.shadow.camera.top = 2.4;
    key.shadow.camera.bottom = -0.6;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 12;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x60a5fa, 0.72);
    rim.position.set(-2.6, 2.5, -2.8);
    scene.add(rim);

    // Studio turf-rim pedestal
    const pedGeo = new THREE.CylinderGeometry(0.92, 1.0, 0.08, 40);
    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x0f2521,
      roughness: 0.72,
      metalness: 0.16,
    });
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.position.y = -0.04;
    ped.receiveShadow = true;
    scene.add(ped);

    const trimGeo = new THREE.TorusGeometry(0.93, 0.015, 8, 48);
    trimGeo.rotateX(Math.PI / 2);
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.5,
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.y = 0.005;
    scene.add(trim);

    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy?.() || 2);
    const charAssets: SharedCharacterAssets = createSharedCharacterAssets(maxAniso);

    const stage = new THREE.Group();
    scene.add(stage);

    const initialTeam = stateRef.current.team;
    const outfieldRig = buildPlayerRig(
      charAssets,
      initialTeam,
      10,
      false,
      SKIN_TONES[1],
      HAIR_COLORS[0],
      1,
      scene,
      maxAniso,
    );
    const gkRig = buildPlayerRig(
      charAssets,
      initialTeam,
      1,
      true,
      SKIN_TONES[2],
      HAIR_COLORS[2],
      0,
      scene,
      maxAniso,
    );

    const setupAthleticStance = (rig: PlayerVisualRig) => {
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.set(0, -Math.PI / 2, 0);
      stage.add(rig.root);
      rig.shadowMesh.position.set(0, 0.012, 0);
      rig.shadowMesh.scale.set(0.95, 1, 0.95);
      stage.add(rig.shadowMesh);
      rig.footShadowL.visible = false;
      rig.footShadowR.visible = false;
      rig.ringMesh.visible = false;
      rig.chevMesh.visible = false;
      rig.cardMesh.visible = false;

      // Confident athletic showcase pose (slight knee bend + natural arms + subtle stance angle)
      rig.hipL.rotation.set(0.06, 0, -0.08);
      rig.kneeL.rotation.set(0, 0, 0.14);
      rig.hipR.rotation.set(-0.06, 0, 0.06);
      rig.kneeR.rotation.set(0, 0, 0.10);
      rig.shoulderL.rotation.set(0.24, 0, -0.14);
      rig.elbowL.rotation.z = -0.32;
      rig.shoulderR.rotation.set(-0.24, 0, 0.14);
      rig.elbowR.rotation.z = -0.32;
    };

    setupAthleticStance(outfieldRig);
    setupAthleticStance(gkRig);

    const st = stateRef.current;
    st.outfieldRig = outfieldRig;
    st.gkRig = gkRig;
    st.maxAniso = maxAniso;
    outfieldRig.root.visible = !st.isGk;
    outfieldRig.shadowMesh.visible = !st.isGk;
    gkRig.root.visible = st.isGk;
    gkRig.shadowMesh.visible = st.isGk;

    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e) return;
      const rw = Math.max(180, Math.round(e.contentRect.width));
      const rh = Math.max(220, Math.round(e.contentRect.height));
      camera.aspect = rw / rh;
      camera.updateProjectionMatrix();
      renderer.setSize(rw, rh, false);
      st.dirty = true;
    });
    ro.observe(container);

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let startMs = performance.now();

    const drawFrame = (nowMs: number) => {
      const t = (nowMs - startMs) * 0.001;
      const yawDiff = st.targetYaw - st.yaw;
      st.yaw += yawDiff * (st.dragging ? 0.45 : 0.16);
      stage.rotation.y = st.yaw;

      const activeRig = st.isGk ? gkRig : outfieldRig;
      const breath = Math.sin(t * 2.2) * 0.015;
      activeRig.torsoPivot.scale.set(1 + breath * 0.5, 1 + breath * 0.3, 1 + breath * 0.5);
      activeRig.neckPivot.rotation.y = Math.sin(t * 0.9) * 0.06;

      renderer.render(scene, camera);
      st.dirty = Math.abs(yawDiff) > 0.001;
    };

    const tick = (nowMs: number) => {
      if (disposed) return;
      if (soft) {
        if (st.dirty) drawFrame(nowMs);
        timerId = window.setTimeout(() => tick(performance.now()), 90);
      } else {
        drawFrame(nowMs);
        rafId = requestAnimationFrame(tick);
      }
    };

    drawFrame(startMs);
    if (soft) timerId = window.setTimeout(() => tick(performance.now()), 90);
    else rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      ro.disconnect();
      st.outfieldRig = null;
      st.gkRig = null;
      [outfieldRig, gkRig].forEach((r) => {
        r.jerseyMat.map?.dispose();
        r.jerseyMat.dispose();
        r.sleeveMat.dispose();
        r.shortsMat.dispose();
        r.sockMat.dispose();
        r.ringMat.dispose();
        r.chevMat.dispose();
      });
      charAssets.dispose();
      pedGeo.dispose();
      pedMat.dispose();
      trimGeo.dispose();
      trimMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const rotateTo = (rad: number) => {
    stateRef.current.targetYaw = rad;
    stateRef.current.dirty = true;
  };

  return (
    <div className="relative w-full h-[300px] sm:h-[340px] bg-gradient-to-b from-[#0f2238] via-[#091423] to-[#050a12] border border-white/15 overflow-hidden select-none">
      {glFailed ? (
        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 px-4 text-center">
          3D Preview unavailable on this browser context. Kit colors still save directly to match models.
        </div>
      ) : (
        <div
          ref={mountRef}
          data-testid="kit-preview-3d"
          onPointerDown={(e) => {
            stateRef.current.dragging = true;
            stateRef.current.lastX = e.clientX;
            stateRef.current.dirty = true;
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          }}
          onPointerMove={(e) => {
            if (!stateRef.current.dragging) return;
            const dx = e.clientX - stateRef.current.lastX;
            stateRef.current.lastX = e.clientX;
            stateRef.current.targetYaw += dx * 0.013;
            stateRef.current.dirty = true;
          }}
          onPointerUp={(e) => {
            stateRef.current.dragging = false;
            try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
          }}
          onPointerCancel={() => {
            stateRef.current.dragging = false;
          }}
          className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
        />
      )}

      {/* Top Overlay: Role Toggle + Quick View Angle */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center bg-[#060c15]/90 border border-white/15">
          <button
            type="button"
            data-testid="kit-preview-outfield"
            onClick={() => onToggleGk(false)}
            className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              !isGk ? 'bg-emerald-400 text-[#04130d]' : 'text-slate-300 hover:text-white'
            }`}
          >
            Outfield #10
          </button>
          <button
            type="button"
            data-testid="kit-preview-gk"
            onClick={() => onToggleGk(true)}
            className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              isGk ? 'bg-emerald-400 text-[#04130d]' : 'text-slate-300 hover:text-white'
            }`}
          >
            GK #1
          </button>
        </div>
        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => rotateTo(stateRef.current.targetYaw + Math.PI)}
            title="Flip Back/Front"
            className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider bg-[#060c15]/90 border border-white/15 text-slate-200 hover:border-emerald-400/60 cursor-pointer"
          >
            180°
          </button>
          <button
            type="button"
            aria-label="Reset 3D view"
            onClick={() => rotateTo(0.28)}
            className="p-1 bg-[#060c15]/90 border border-white/15 text-slate-300 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Drag Hint */}
      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 bg-[#060c15]/85 border border-white/12 text-[10px] font-semibold uppercase tracking-widest text-slate-300 whitespace-nowrap">
        Drag to Rotate 360°
      </div>
    </div>
  );
}
