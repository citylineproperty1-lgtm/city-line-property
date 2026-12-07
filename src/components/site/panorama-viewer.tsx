"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";

/**
 * Photoreal 360° panorama viewer (three.js equirectangular sphere).
 *
 * - Drag (mouse or finger) to look around, pinch / wheel to zoom.
 * - three.js is dynamically imported inside the effect, so it stays OUT of
 *   the main bundle — the homepage only pays for it when a tour is shown.
 * - Falls back to a plain <img> when WebGL is unavailable.
 * - Buttons: zoom in/out, reset view, auto-rotate toggle, fullscreen.
 */

const FOV_DEFAULT = 75;
const FOV_MIN = 45;
const FOV_MAX = 95;

function webglAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return !!(
      canvas.getContext("webgl2") || canvas.getContext("webgl")
    );
  } catch {
    return false;
  }
}

interface PanoramaViewerProps {
  src: string;
  alt: string;
  /** Accessible label for the interactive viewport. */
  label: string;
  className?: string;
}

export function PanoramaViewer({ src, alt, label, className }: PanoramaViewerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => !webglAvailable());
  const [ready, setReady] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  // Mutable view state shared between the render loop and the overlay
  // buttons — kept in a ref so buttons never re-render the canvas.
  // Start at lon 90: the AI panorama's wrap seam sits near lon ≈ 15–30,
  // so the opening frame shows clean content instead of the seam.
  const ctrl = useRef({
    lon: 90,
    lat: 0,
    targetLon: 90,
    targetLat: 0,
    fov: FOV_DEFAULT,
    targetFov: FOV_DEFAULT,
    lastInteract: 0,
  });

  useEffect(() => {
    if (failed) return;
    const mount = mountRef.current;
    if (!mount) return;

    let cancelled = false;
    let cleanup: (() => void) | null = null;

    (async () => {
      const THREE = await import("three");
      if (cancelled || !mountRef.current) return;

      const width = () => mountRef.current?.clientWidth || 1;
      const height = () => mountRef.current?.clientHeight || 1;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true });
      } catch {
        setFailed(true); // constructor failure → plain <img> fallback
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width(), height());
      mount.appendChild(renderer.domElement);
      renderer.domElement.style.touchAction = "none";
      renderer.domElement.style.cursor = "grab";
      renderer.domElement.setAttribute("aria-hidden", "true");

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        FOV_DEFAULT,
        width() / height(),
        1,
        1100
      );

      const geometry = new THREE.SphereGeometry(500, 64, 44);
      geometry.scale(-1, 1, 1);
      const material = new THREE.MeshBasicMaterial();
      const mesh = new THREE.Mesh(geometry, material);
      scene.add(mesh);

      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin("anonymous");
      let texture: InstanceType<typeof THREE.Texture> | null = null;
      loader.load(
        src,
        (t) => {
          if (cancelled) {
            t.dispose();
            return;
          }
          t.colorSpace = THREE.SRGBColorSpace;
          texture = t;
          material.map = t;
          material.needsUpdate = true;
          setReady(true);
        },
        undefined,
        () => {
          if (!cancelled) setFailed(true); // texture error → plain <img> fallback
        }
      );

      const c = ctrl.current;
      const lookTarget = new THREE.Vector3();

      // ---- pointer input (mouse + touch unified) ----
      const pointers = new Map<number, { x: number; y: number }>();
      let pinchStartDist = 0;
      let pinchStartFov = FOV_DEFAULT;

      const pinchDist = () => {
        const pts = [...pointers.values()];
        return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      };

      const onPointerDown = (e: PointerEvent) => {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        (e.target as Element).setPointerCapture?.(e.pointerId);
        if (pointers.size === 2) {
          pinchStartDist = pinchDist();
          pinchStartFov = c.targetFov;
        }
        c.lastInteract = performance.now();
        renderer.domElement.style.cursor = "grabbing";
        setInteracted(true);
      };

      const onPointerMove = (e: PointerEvent) => {
        const prev = pointers.get(e.pointerId);
        if (!prev) return;
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 1) {
          const speed = 0.115 * (c.targetFov / FOV_DEFAULT);
          c.targetLon -= dx * speed;
          c.targetLat += dy * speed;
          c.targetLat = Math.max(-85, Math.min(85, c.targetLat));
        } else if (pointers.size === 2) {
          const d = pinchDist();
          if (d > 0 && pinchStartDist > 0) {
            c.targetFov = Math.max(
              FOV_MIN,
              Math.min(FOV_MAX, pinchStartFov * (pinchStartDist / d))
            );
          }
        }
        c.lastInteract = performance.now();
      };

      const onPointerUp = (e: PointerEvent) => {
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinchStartDist = 0;
        if (pointers.size === 0) renderer.domElement.style.cursor = "grab";
        c.lastInteract = performance.now();
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        c.targetFov = Math.max(
          FOV_MIN,
          Math.min(FOV_MAX, c.targetFov + e.deltaY * 0.045)
        );
        c.lastInteract = performance.now();
      };

      renderer.domElement.addEventListener("pointerdown", onPointerDown);
      renderer.domElement.addEventListener("pointermove", onPointerMove);
      renderer.domElement.addEventListener("pointerup", onPointerUp);
      renderer.domElement.addEventListener("pointercancel", onPointerUp);
      renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

      // ---- resize ----
      const ro = new ResizeObserver(() => {
        const w = width();
        const h = height();
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      ro.observe(mount);

      // ---- render loop ----
      let raf = 0;
      const animate = () => {
        raf = requestAnimationFrame(animate);
        // gentle auto-rotate until the visitor interacts
        if (
          autoRotateRef.current &&
          performance.now() - c.lastInteract > 3500
        ) {
          c.targetLon += 0.022;
        }
        c.lon += (c.targetLon - c.lon) * 0.09;
        c.lat += (c.targetLat - c.lat) * 0.09;
        c.fov += (c.targetFov - c.fov) * 0.14;
        if (Math.abs(camera.fov - c.fov) > 0.01) {
          camera.fov = c.fov;
          camera.updateProjectionMatrix();
        }
        const phi = THREE.MathUtils.degToRad(90 - c.lat);
        const theta = THREE.MathUtils.degToRad(c.lon);
        lookTarget.set(
          500 * Math.sin(phi) * Math.cos(theta),
          500 * Math.cos(phi),
          500 * Math.sin(phi) * Math.sin(theta)
        );
        camera.lookAt(lookTarget);
        renderer.render(scene, camera);
      };
      animate();

      cleanup = () => {
        cancelled = true;
        cancelAnimationFrame(raf);
        ro.disconnect();
        renderer.domElement.removeEventListener("pointerdown", onPointerDown);
        renderer.domElement.removeEventListener("pointermove", onPointerMove);
        renderer.domElement.removeEventListener("pointerup", onPointerUp);
        renderer.domElement.removeEventListener("pointercancel", onPointerUp);
        renderer.domElement.removeEventListener("wheel", onWheel);
        texture?.dispose();
        material.dispose();
        geometry.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => {
      if (cleanup) cleanup();
      else cancelled = true;
    };
  }, [src, failed]);

  // auto-rotate toggle read by the render loop through a ref
  const autoRotateRef = useRef(autoRotate);
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  const zoom = useCallback((delta: number) => {
    const c = ctrl.current;
    c.targetFov = Math.max(FOV_MIN, Math.min(FOV_MAX, c.targetFov + delta));
    c.lastInteract = performance.now();
  }, []);

  const resetView = useCallback(() => {
    const c = ctrl.current;
    c.targetLon = 90;
    c.targetLat = 0;
    c.targetFov = FOV_DEFAULT;
    c.lastInteract = performance.now();
  }, []);

  const fullscreen = useCallback(() => {
    const mount = mountRef.current;
    if (!mount) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void mount.requestFullscreen?.();
  }, []);

  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    const c = ctrl.current;
    const step = 12;
    if (e.key === "ArrowLeft") c.targetLon += step;
    else if (e.key === "ArrowRight") c.targetLon -= step;
    else if (e.key === "ArrowUp") c.targetLat = Math.min(85, c.targetLat + step);
    else if (e.key === "ArrowDown") c.targetLat = Math.max(-85, c.targetLat - step);
    else if (e.key === "+" || e.key === "=") c.targetFov = Math.max(FOV_MIN, c.targetFov - 8);
    else if (e.key === "-") c.targetFov = Math.min(FOV_MAX, c.targetFov + 8);
    else return;
    e.preventDefault();
    c.lastInteract = performance.now();
    setInteracted(true);
  }, []);

  if (failed) {
    return (
      <div className={`relative overflow-hidden rounded-3xl ${className ?? ""}`}>
        <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />
      </div>
    );
  }

  const btn =
    "flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur transition-colors hover:bg-black/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300";

  return (
    <div
      ref={mountRef}
      role="application"
      tabIndex={0}
      aria-label={`${label} — drag to look around, pinch or use +/- to zoom`}
      onKeyDown={onKeyDown}
      className={`relative touch-none overflow-hidden rounded-3xl bg-[#0B0F0E] outline-none focus-visible:ring-2 focus-visible:ring-teal-400/70 ${className ?? ""}`}
    >
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#0B0F0E] via-[#10201C] to-[#0B0F0E]">
          <div className="flex flex-col items-center gap-3 text-white/80">
            <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-teal-300" />
            <p className="text-sm font-medium">Loading 360° view…</p>
          </div>
        </div>
      )}

      {/* Hint chip — fades once the visitor drags */}
      {!interacted && ready && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-4 py-2 text-[13px] font-medium text-white backdrop-blur">
            <Move3DIcon />
            Drag to look around
          </div>
        </div>
      )}

      {/* Overlay controls */}
      <div className="absolute bottom-3 right-3 z-10 flex flex-col gap-2">
        <button type="button" className={btn} onClick={() => zoom(-8)} aria-label="Zoom in">
          <Plus className="h-4.5 w-4.5" />
        </button>
        <button type="button" className={btn} onClick={() => zoom(8)} aria-label="Zoom out">
          <Minus className="h-4.5 w-4.5" />
        </button>
        <button type="button" className={btn} onClick={resetView} aria-label="Reset view">
          <RotateCcw className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => setAutoRotate((v) => !v)}
          aria-label={autoRotate ? "Pause auto-rotate" : "Start auto-rotate"}
          aria-pressed={autoRotate}
        >
          {autoRotate ? <Pause className="h-4.5 w-4.5" /> : <Play className="h-4.5 w-4.5" />}
        </button>
        <button type="button" className={btn} onClick={fullscreen} aria-label="Fullscreen">
          <Maximize2 className="h-4.5 w-4.5" />
        </button>
      </div>
    </div>
  );
}

/** Small hand-drawn drag glyph for the hint chip. */
function Move3DIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 3v14a2 2 0 0 0 2 2h14" />
      <path d="M2 8l3-3 3 3" />
      <path d="M9 22l3-3 3 3" />
    </svg>
  );
}
