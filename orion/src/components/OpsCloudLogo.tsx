import { useEffect, useRef } from 'react';

interface OpsCloudLogoProps {
  variant?: 'hero' | 'badge' | 'inline';
  size?: number;
  isThinking?: boolean;
  reducedMotion?: boolean;
  showText?: boolean;
  className?: string;
}

interface RibbonConfig {
  amp1: number;
  freq1: number;
  speed1: number;
  amp2: number;
  freq2: number;
  speed2: number;
  phase: number;
  normalOffset: number;
  lineWidth: number;
  alpha: number;
  highlightAlpha: number;
}

// Overlapping cloud puffs (cx, cy, radius) whose smooth outer envelope forms a true cloud
const CLOUD_PUFFS: Array<{ cx: number; cy: number; r: number }> = [
  { cx: 0.02, cy: -0.30, r: 0.46 },  // Tall central-top dome
  { cx: -0.44, cy: -0.10, r: 0.34 }, // Upper-left puff
  { cx: -0.66, cy: 0.16, r: 0.30 },  // Far-left puff
  { cx: 0.46, cy: -0.08, r: 0.35 },  // Upper-right puff
  { cx: 0.66, cy: 0.16, r: 0.30 },   // Far-right puff
  { cx: -0.32, cy: 0.22, r: 0.31 },  // Bottom-left puff
  { cx: 0.32, cy: 0.22, r: 0.31 },   // Bottom-right puff
  { cx: 0.0, cy: 0.18, r: 0.30 },    // Bottom-center puff
];

const RIBBONS: RibbonConfig[] = [
  { amp1: 0.036, freq1: 3, speed1: 0.5, amp2: 0.018, freq2: 5, speed2: -0.32, phase: 0.0, normalOffset: -0.03, lineWidth: 10, alpha: 0.09, highlightAlpha: 0.42 },
  { amp1: 0.032, freq1: 4, speed1: -0.42, amp2: 0.016, freq2: 6, speed2: 0.38, phase: 1.3, normalOffset: 0.015, lineWidth: 8, alpha: 0.11, highlightAlpha: 0.56 },
  { amp1: 0.04, freq1: 2, speed1: 0.35, amp2: 0.02, freq2: 4, speed2: -0.44, phase: 2.6, normalOffset: 0.04, lineWidth: 12, alpha: 0.075, highlightAlpha: 0.30 },
  { amp1: 0.028, freq1: 5, speed1: -0.56, amp2: 0.015, freq2: 7, speed2: 0.30, phase: 3.8, normalOffset: -0.01, lineWidth: 6, alpha: 0.14, highlightAlpha: 0.72 },
  { amp1: 0.034, freq1: 3, speed1: 0.46, amp2: 0.018, freq2: 5, speed2: -0.38, phase: 5.0, normalOffset: 0.025, lineWidth: 9, alpha: 0.095, highlightAlpha: 0.46 },
];

// Ray-circle distance from origin along unit direction (dx, dy)
function rayCircleDist(dx: number, dy: number, cx: number, cy: number, r: number): number {
  const b = dx * cx + dy * cy;
  const c = cx * cx + cy * cy - r * r;
  const disc = b * b - c;
  if (disc < 0) return 0;
  return b + Math.sqrt(disc);
}

function sampleCloudLoop(steps: number): Array<{ x: number; y: number; nx: number; ny: number }> {
  const raw: Array<{ x: number; y: number }> = [];
  const k = 16; // Smoothness factor between adjacent cloud puffs

  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);

    const dists = CLOUD_PUFFS.map((p) => rayCircleDist(dx, dy, p.cx, p.cy, p.r));
    const maxD = Math.max(...dists);
    const sumExp = dists.reduce((acc, d) => acc + Math.exp(k * (d - maxD)), 0);
    const smoothR = maxD + Math.log(sumExp) / k;

    raw.push({
      x: dx * smoothR,
      y: dy * smoothR,
    });
  }

  return raw.map((pt, i) => {
    const prev = raw[(i - 1 + steps) % steps];
    const next = raw[(i + 1) % steps];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    return { x: pt.x, y: pt.y, nx: ty / len, ny: -tx / len };
  });
}

const BASE_CLOUD_HIGH = sampleCloudLoop(180);
const BASE_CLOUD_LOW = sampleCloudLoop(84);

export default function OpsCloudLogo({
  variant = 'hero',
  size,
  isThinking = false,
  reducedMotion = false,
  showText,
  className = '',
}: OpsCloudLogoProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const width =
    size ??
    (variant === 'hero' ? 290 : variant === 'badge' ? 42 : 34);
  const height = Math.round(width * 0.64);
  const shouldShowText = showText ?? variant === 'hero';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const staticMode = reducedMotion || prefersReduced;

    const baseLoop = width < 80 ? BASE_CLOUD_LOW : BASE_CLOUD_HIGH;
    const steps = baseLoop.length;

    let rafId = 0;
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      const elapsed = staticMode ? 1.4 : (now - startTime) / 1000;
      const speedMultiplier = isThinking ? 2.4 : 1.0;
      const t = elapsed * speedMultiplier;

      ctx.clearRect(0, 0, width, height);

      const isLightTheme =
        typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-theme') === 'light';
      const rgb = isLightTheme ? '24, 24, 27' : '255, 255, 255';

      const cx = width * 0.5;
      const cy = height * 0.58;
      const scaleX = width * 0.42;
      const scaleY = height * 0.50;
      const strokeScale = Math.max(0.26, width / 290);
      const lumBoost = isThinking ? 1.25 : 1.0;

      const tilt = staticMode ? 0 : Math.sin(t * 0.35) * 0.015;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      RIBBONS.forEach((ribbon) => {
        ctx.beginPath();

        for (let i = 0; i <= steps; i++) {
          const sample = baseLoop[i % steps];
          const theta = (i / steps) * Math.PI * 2;

          const wave =
            ribbon.amp1 * Math.sin(ribbon.freq1 * theta + t * ribbon.speed1 + ribbon.phase) +
            ribbon.amp2 * Math.cos(ribbon.freq2 * theta + t * ribbon.speed2 - ribbon.phase * 0.7);

          const disp = ribbon.normalOffset + wave;
          const pxNorm = sample.x + sample.nx * disp;
          const pyNorm = sample.y + sample.ny * disp;

          const rx = pxNorm * cosT - pyNorm * sinT;
          const ry = pxNorm * sinT + pyNorm * cosT;

          const x = cx + rx * scaleX;
          const y = cy + ry * scaleY;

          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.closePath();

        // 1. Soft translucent smoke veil
        const veilGrad = ctx.createLinearGradient(0, 0, width, height);
        veilGrad.addColorStop(0, `rgba(${rgb}, ${Math.min(0.42, ribbon.alpha * 1.35 * lumBoost)})`);
        veilGrad.addColorStop(0.5, `rgba(${rgb}, ${ribbon.alpha * 0.7 * lumBoost})`);
        veilGrad.addColorStop(1, `rgba(${rgb}, ${Math.min(0.42, ribbon.alpha * 1.25 * lumBoost)})`);

        ctx.strokeStyle = veilGrad;
        ctx.lineWidth = Math.max(1.2, ribbon.lineWidth * strokeScale);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();

        // 2. Crisp silver-white silk crest
        const crestGrad = ctx.createRadialGradient(
          cx - scaleX * 0.12,
          cy - scaleY * 0.65,
          scaleX * 0.1,
          cx,
          cy,
          scaleX * 1.35
        );
        crestGrad.addColorStop(0, `rgba(${rgb}, ${Math.min(0.95, ribbon.highlightAlpha * lumBoost)})`);
        crestGrad.addColorStop(0.55, `rgba(${rgb}, ${ribbon.highlightAlpha * 0.45 * lumBoost})`);
        crestGrad.addColorStop(1, `rgba(${rgb}, ${ribbon.highlightAlpha * 0.75 * lumBoost})`);

        ctx.strokeStyle = crestGrad;
        ctx.lineWidth = Math.max(0.65, 1.3 * strokeScale);
        ctx.stroke();
      });

      if (!staticMode) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(startTime);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [width, height, isThinking, reducedMotion]);

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${className}`}
      style={{ width, height }}
      aria-label="OPSai"
    >
      <canvas
        ref={canvasRef}
        style={{ width, height }}
        className="block pointer-events-none"
      />
      {shouldShowText && (
        <span
          className="absolute inset-0 flex items-center justify-center font-semibold pointer-events-none"
          style={{
            color: 'var(--logo-text, #FFFFFF)',
            fontSize: Math.max(10, Math.round(width * 0.112)),
            fontFamily: "'Space Grotesk', 'Plus Jakarta Sans', sans-serif",
            textShadow: '0 0 14px rgba(255,255,255,0.22)',
            paddingTop: Math.round(height * 0.10),
          }}
        >
          <span className="font-semibold tracking-[0.1em]">OPS</span>
          <span className="font-normal tracking-[0.04em] ml-[1px]">ai</span>
        </span>
      )}
    </div>
  );
}
