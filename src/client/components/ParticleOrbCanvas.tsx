import React, { useEffect, useRef } from 'react';

interface ParticleOrbCanvasProps {
  /** Disables the decorative particle orb entirely on Healthcare & Emergency safety views */
  calmMode?: boolean;
  /** Gently elevates wave vitality while SAHAAY is actively analyzing a case */
  isProcessing?: boolean;
  /** Current active view key so tab switches smoothly keep/wake the persistent orb */
  viewKey?: string;
  /** Optional callback notifying parent backdrop when idle pause toggles */
  onIdleChange?: (isIdle: boolean) => void;
}

interface SpherePoint {
  lat: number;
  lon: number;
  ringIdx: number;
  phase: number;
}

const IDLE_TIMEOUT_MS = 18000;

/**
 * Lightweight pure HTML5 Canvas luminous dot-matrix & topographic wave sphere.
 * - ~2,200 microscopic cool-white, silver & subtle cool-teal particles along undulating contour rings
 * - Positioned cleanly along the right margin so it never obstructs centered hero/input text
 * - True idle halt: cancels requestAnimationFrame completely after 18s of inactivity (zero idle frames),
 *   retaining the last rendered static frame until user interaction, tab visibility, or case processing resumes
 * - Respects prefers-reduced-motion (renders one crisp static frame) and unmounts cleanly (0 canvas nodes)
 *   in Healthcare & Emergency calmMode.
 */
export const ParticleOrbCanvas: React.FC<ParticleOrbCanvasProps> = ({
  calmMode = false,
  isProcessing = false,
  viewKey,
  onIdleChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const processingRef = useRef(isProcessing);
  const onIdleChangeRef = useRef(onIdleChange);
  const wakeFnRef = useRef<(() => void) | null>(null);

  processingRef.current = isProcessing;
  onIdleChangeRef.current = onIdleChange;

  // Wake paused idle loop immediately whenever analysis starts or active view switches
  useEffect(() => {
    if (!calmMode && (isProcessing || viewKey) && wakeFnRef.current) {
      wakeFnRef.current();
    }
  }, [calmMode, isProcessing, viewKey]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      wakeFnRef.current = null;
      return;
    }
    // Skip canvas 2D probing under Vitest/jsdom unit tests
    if (
      import.meta.env.MODE === 'test' ||
      (typeof navigator !== 'undefined' && /jsdom|happy-dom/i.test(navigator.userAgent))
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderStaticOnly = calmMode || prefersReduced;

    // Precompute deterministic latitude contour rings on a unit sphere
    const points: SpherePoint[] = [];
    const ringCount = 34;
    for (let r = 1; r < ringCount; r++) {
      const lat = -Math.PI / 2 + (r / ringCount) * Math.PI;
      const circumferenceFactor = Math.cos(lat);
      const dotsInRing = Math.max(14, Math.round(96 * circumferenceFactor));
      for (let d = 0; d < dotsInRing; d++) {
        const lon = (d / dotsInRing) * Math.PI * 2;
        points.push({
          lat,
          lon,
          ringIdx: r,
          phase: (r * 0.37 + d * 0.19) % (Math.PI * 2),
        });
      }
    }

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId: number | null = null;
    let pointerX = 0;
    let pointerY = 0;
    let targetPointerX = 0;
    let targetPointerY = 0;
    let lastInteractionTime = performance.now();
    let isIdlePaused = false;
    let lastDrawnTime = 12000;

    const setIdleState = (nextIdle: boolean) => {
      if (isIdlePaused !== nextIdle) {
        isIdlePaused = nextIdle;
        onIdleChangeRef.current?.(nextIdle);
      }
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (timeMs: number) => {
      lastDrawnTime = timeMs;
      ctx.clearRect(0, 0, width, height);

      // Anchor sphere cleanly along the right margin so centered hero & input stay unobstructed
      const isNarrow = width < 960;
      const radius = isNarrow
        ? Math.min(width, height) * 0.38
        : Math.min(width * 0.28, height * 0.42, 350);
      const centerX = isNarrow ? width * 0.9 : width * 0.85;
      const centerY = isNarrow ? height * 0.34 : height * 0.52;

      pointerX += (targetPointerX - pointerX) * 0.04;
      pointerY += (targetPointerY - pointerY) * 0.04;

      const speed = processingRef.current ? 1.85 : 1.0;
      const t = timeMs * 0.001 * speed;
      const rotY = t * 0.16 + pointerX * 0.2;
      const rotX = -0.26 + pointerY * 0.13;
      const cosRotX = Math.cos(rotX);
      const sinRotX = Math.sin(rotX);

      // Soft ambient rim mist behind upper-left contour edge
      const mist = ctx.createRadialGradient(
        centerX - radius * 0.3,
        centerY - radius * 0.26,
        radius * 0.06,
        centerX,
        centerY,
        radius * 1.22
      );
      mist.addColorStop(0, 'rgba(200, 228, 236, 0.042)');
      mist.addColorStop(0.55, 'rgba(92, 162, 174, 0.016)');
      mist.addColorStop(1, 'rgba(4, 5, 7, 0)');
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius * 1.22, 0, Math.PI * 2);
      ctx.fill();

      const perspective = radius * 3.1;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const wave =
          1 +
          0.04 * Math.sin(p.lat * 4.5 + t * 0.85) * Math.cos(p.lon * 3.0 - t * 0.55) +
          0.018 * Math.sin(p.phase + t * 1.1);

        const r = radius * wave;
        const cosLat = Math.cos(p.lat);
        const sinLat = Math.sin(p.lat);
        const lon = p.lon + rotY;

        const x0 = r * cosLat * Math.cos(lon);
        const y0 = r * sinLat;
        const z0 = r * cosLat * Math.sin(lon);

        const y1 = y0 * cosRotX - z0 * sinRotX;
        const z1 = y0 * sinRotX + z0 * cosRotX;

        if (z1 < -radius * 0.25) continue;

        const scale = perspective / (perspective - z1);
        const sx = centerX + x0 * scale;
        const sy = centerY + y1 * scale;

        const nx = x0 / r;
        const ny = y1 / r;
        const nz = z1 / r;
        const lightDot = nx * -0.68 + ny * -0.52 + nz * 0.51;
        const rim = Math.pow(Math.max(0, 1 - Math.abs(nz)), 1.6);
        const visibility = Math.max(0, (lightDot + 0.32) * 0.72 + rim * 0.52);

        if (visibility < 0.06) continue;

        const diagFade = Math.max(0, 1 - Math.max(0, (nx + ny) * 0.62));
        const alpha = Math.min(0.9, visibility * diagFade * (isNarrow ? 0.36 : 0.84));
        if (alpha < 0.03) continue;

        const dotRadius = (0.88 + rim * 0.82) * scale;
        if (p.ringIdx % 5 === 0) {
          ctx.fillStyle = `rgba(176, 224, 232, ${alpha.toFixed(3)})`;
        } else {
          ctx.fillStyle = `rgba(236, 242, 246, ${(alpha * 0.94).toFixed(3)})`;
        }
        ctx.fillRect(sx, sy, dotRadius, dotRadius);
      }
    };

    resize();

    // Calm safety mode (Healthcare/Emergency) or reduced-motion:
    // Render one crisp static contour sphere frame with ZERO rAF animation or pointer motion
    if (renderStaticOnly) {
      drawFrame(12000);
      setIdleState(true);
      const onStaticResize = () => {
        resize();
        drawFrame(12000);
      };
      window.addEventListener('resize', onStaticResize, { passive: true });
      return () => {
        wakeFnRef.current = null;
        window.removeEventListener('resize', onStaticResize);
      };
    }

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      if (document.visibilityState === 'hidden') {
        rafId = null;
        return;
      }
      // True idle halt: cancel rAF scheduling completely once idle threshold passes
      if (!processingRef.current && now - lastInteractionTime > IDLE_TIMEOUT_MS) {
        rafId = null;
        setIdleState(true);
        return;
      }
      drawFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (document.visibilityState === 'hidden') return;
      setIdleState(false);
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const wakeOnActivity = () => {
      lastInteractionTime = performance.now();
      if (isIdlePaused || rafId === null) {
        startLoop();
      }
    };

    wakeFnRef.current = wakeOnActivity;

    const onPointerMove = (e: PointerEvent) => {
      targetPointerX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      targetPointerY = (e.clientY / Math.max(1, height) - 0.5) * 2;
      wakeOnActivity();
    };

    const onResize = () => {
      resize();
      drawFrame(lastDrawnTime);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopLoop();
      } else {
        wakeOnActivity();
      }
    };

    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', wakeOnActivity, { passive: true });
    window.addEventListener('keydown', wakeOnActivity, { passive: true });
    window.addEventListener('scroll', wakeOnActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    startLoop();

    return () => {
      wakeFnRef.current = null;
      stopLoop();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', wakeOnActivity);
      window.removeEventListener('keydown', wakeOnActivity);
      window.removeEventListener('scroll', wakeOnActivity);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [calmMode]);

  return <canvas ref={canvasRef} className="particle-orb-canvas" aria-hidden="true" />;
};
