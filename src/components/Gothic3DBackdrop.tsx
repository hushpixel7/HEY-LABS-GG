import React, { useEffect, useRef } from 'react';

interface Gothic3DBackdropProps {
  active?: boolean;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function rotatePoint(p: Vec3, rx: number, ry: number): Vec3 {
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const x1 = p.x * cosY - p.z * sinY;
  const z1 = p.x * sinY + p.z * cosY;

  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const y2 = p.y * cosX - z1 * sinX;
  const z2 = p.y * sinX + z1 * cosX;

  return { x: x1, y: y2, z: z2 };
}

function projectPoint(
  p: Vec3,
  cx: number,
  cy: number,
  fov: number,
  cameraZ: number
): { x: number; y: number; scale: number } | null {
  const depth = cameraZ + p.z;
  if (depth <= 0.25) return null;
  const scale = fov / depth;
  return {
    x: cx + p.x * scale,
    y: cy + p.y * scale,
    scale,
  };
}

export const Gothic3DBackdrop: React.FC<Gothic3DBackdropProps> = ({ active = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let angle = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointerRef.current = { x: nx, y: ny };
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // 3D Gothic spire/octahedron geometry
    const spireVerts: Vec3[] = [
      { x: 0, y: -1.85, z: 0 },
      { x: 0, y: 1.85, z: 0 },
      { x: 0.95, y: 0, z: 0 },
      { x: -0.95, y: 0, z: 0 },
      { x: 0, y: 0, z: 0.95 },
      { x: 0, y: 0, z: -0.95 },
    ];
    const spireEdges: Array<[number, number]> = [
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
      [1, 2],
      [1, 3],
      [1, 4],
      [1, 5],
      [2, 4],
      [4, 3],
      [3, 5],
      [5, 2],
    ];

    const drawFrame = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      // Subtle atmospheric gothic cathedral glow
      const bgGlow = ctx.createRadialGradient(
        w * 0.5,
        h * 0.28,
        20,
        w * 0.5,
        h * 0.4,
        Math.max(w, h) * 0.72
      );
      bgGlow.addColorStop(0, activeRef.current ? 'rgba(153, 27, 27, 0.16)' : 'rgba(127, 29, 29, 0.09)');
      bgGlow.addColorStop(0.45, 'rgba(32, 22, 46, 0.18)');
      bgGlow.addColorStop(1, 'rgba(7, 6, 9, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5 + pointerRef.current.x * 18;
      const cy = h * 0.44 + pointerRef.current.y * 12;
      const fov = Math.min(w, h) * 0.85;

      // 3D Gothic pointed cathedral arches receding in depth
      const archCount = 5;
      for (let i = 0; i < archCount; i++) {
        const z = 1.4 + i * 1.5;
        const alpha = Math.max(0.04, 0.22 - i * 0.036);
        ctx.strokeStyle = `rgba(186, 152, 92, ${alpha})`;
        ctx.lineWidth = 1;

        const archHalfW = 2.6;
        const baseBottom = 2.4;
        const springY = -0.35;
        const apexY = -2.35;
        const steps = 12;

        ctx.beginPath();
        // Left pillar up to spring line
        const pBL = projectPoint({ x: -archHalfW, y: baseBottom, z }, cx, cy, fov, 4.2);
        const pSL = projectPoint({ x: -archHalfW, y: springY, z }, cx, cy, fov, 4.2);
        if (pBL && pSL) {
          ctx.moveTo(pBL.x, pBL.y);
          ctx.lineTo(pSL.x, pSL.y);
        }
        // Left gothic lancet curve to apex
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const x = -archHalfW * Math.pow(1 - t, 1.35);
          const y = springY + (apexY - springY) * Math.sin((t * Math.PI) / 2);
          const pt = projectPoint({ x, y, z }, cx, cy, fov, 4.2);
          if (pt) ctx.lineTo(pt.x, pt.y);
        }
        // Right gothic lancet curve down to spring line
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const x = archHalfW * Math.pow(t, 1.35);
          const y = apexY + (springY - apexY) * (1 - Math.cos((t * Math.PI) / 2));
          const pt = projectPoint({ x, y, z }, cx, cy, fov, 4.2);
          if (pt) ctx.lineTo(pt.x, pt.y);
        }
        const pBR = projectPoint({ x: archHalfW, y: baseBottom, z }, cx, cy, fov, 4.2);
        if (pBR) ctx.lineTo(pBR.x, pBR.y);
        ctx.stroke();
      }

      // Rotating 3D Gothic Obsidian Sound Monolith
      const rx = 0.28 + pointerRef.current.y * 0.14;
      const ry = angle + pointerRef.current.x * 0.25;
      const transformed = spireVerts.map((v) => rotatePoint(v, rx, ry));
      const projected = transformed.map((v) => projectPoint(v, cx, cy, fov, 6.2));

      ctx.lineWidth = 1.25;
      ctx.strokeStyle = activeRef.current
        ? 'rgba(220, 38, 38, 0.36)'
        : 'rgba(212, 175, 55, 0.2)';

      for (const [a, b] of spireEdges) {
        const pa = projected[a];
        const pb = projected[b];
        if (!pa || !pb) continue;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      // 3D Orbital Acoustic Halo Ring
      const ringSegments = 36;
      ctx.beginPath();
      ctx.strokeStyle = activeRef.current
        ? 'rgba(239, 68, 68, 0.26)'
        : 'rgba(161, 140, 191, 0.15)';
      ctx.lineWidth = 1;
      for (let s = 0; s <= ringSegments; s++) {
        const theta = (s / ringSegments) * Math.PI * 2;
        const r = 1.55;
        const pt3 = rotatePoint(
          { x: Math.cos(theta) * r, y: Math.sin(theta * 3 + angle * 2) * 0.08, z: Math.sin(theta) * r },
          0.42 + pointerRef.current.y * 0.12,
          -angle * 0.7
        );
        const pt2 = projectPoint(pt3, cx, cy, fov, 6.2);
        if (!pt2) continue;
        if (s === 0) ctx.moveTo(pt2.x, pt2.y);
        else ctx.lineTo(pt2.x, pt2.y);
      }
      ctx.stroke();

      if (!prefersReduced) {
        angle += activeRef.current ? 0.011 : 0.0038;
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0 opacity-90"
    />
  );
};
