// Lucian UX/UI Prompt #226 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#226
import { useEffect, useRef, type ReactNode } from 'react';

interface HeroGridBeamsProps {
  children: ReactNode;
  className?: string;
}

interface Beam {
  vertical: boolean;
  line: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  len: number;
  color: string;
}

const GRID_STEP = 36;
// Amber Dark beam palette: Amber Gold, Warm Amber, Pale Amber
const BEAM_COLORS = ['227,175,53', '245,158,11', '253,230,138'];

export function HeroGridBeams({ children, className = '' }: HeroGridBeamsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const cv = canvasRef.current;
    if (!root || !cv) return;
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;

    let cx: CanvasRenderingContext2D | null = null;
    try {
      cx = cv.getContext('2d');
    } catch {
      return;
    }
    if (!cx) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = Math.max(360, root.clientWidth || 960);
    let height = Math.max(240, root.clientHeight || 360);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let beams: Beam[] = [];
    let acc = 0;
    let raf = 0;
    let last = 0;
    let visible = true;

    function syncSize() {
      if (!root || !cv || !cx) return;
      width = Math.max(360, root.clientWidth || 960);
      height = Math.max(240, root.clientHeight || 360);
      cv.width = width * dpr;
      cv.height = height * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawn() {
      const vertical = Math.random() < 0.55;
      const maxTracks = Math.max(2, Math.floor((vertical ? width : height) / GRID_STEP));
      const line = (1 + Math.floor(Math.random() * (maxTracks - 1))) * GRID_STEP;
      const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      beams.push({
        vertical,
        line,
        pos: dir > 0 ? -64 : (vertical ? height : width) + 64,
        dir,
        speed: 95 + Math.random() * 85,
        len: 54 + Math.random() * 44,
        color: BEAM_COLORS[Math.floor(Math.random() * BEAM_COLORS.length)] ?? '227,175,53',
      });
    }

    function draw() {
      if (!cx) return;
      cx.clearRect(0, 0, width, height);
      for (const b of beams) {
        const x0 = b.vertical ? b.line : b.pos - b.dir * b.len;
        const y0 = b.vertical ? b.pos - b.dir * b.len : b.line;
        const x1 = b.vertical ? b.line : b.pos;
        const y1 = b.vertical ? b.pos : b.line;
        const g = cx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, `rgba(${b.color},0)`);
        g.addColorStop(1, `rgba(${b.color},0.9)`);
        cx.strokeStyle = g;
        cx.lineWidth = 1.5;
        cx.beginPath();
        cx.moveTo(x0 + 0.5, y0 + 0.5);
        cx.lineTo(x1 + 0.5, y1 + 0.5);
        cx.stroke();

        cx.fillStyle = `rgba(${b.color},1)`;
        cx.shadowColor = `rgba(${b.color},0.85)`;
        cx.shadowBlur = 8;
        cx.beginPath();
        cx.arc(x1 + 0.5, y1 + 0.5, 1.8, 0, Math.PI * 2);
        cx.fill();
        cx.shadowBlur = 0;
      }
    }

    function frame(now: number) {
      raf = 0;
      if (!root?.isConnected || !visible) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      acc += dt;
      if (acc > 0.45 && beams.length < 10) {
        acc = 0;
        spawn();
      }
      for (const b of beams) b.pos += b.dir * b.speed * dt;
      beams = beams.filter((b) => {
        const lim = (b.vertical ? height : width) + 75;
        return b.dir > 0 ? b.pos < lim : b.pos > -75;
      });
      draw();
      raf = requestAnimationFrame(frame);
    }

    function run() {
      if (!raf && visible && !reducedMotion) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }

    syncSize();
    for (let i = 0; i < 4; i++) {
      spawn();
      const b = beams[i];
      if (b) b.pos = (b.vertical ? height : width) * (0.18 + i * 0.2);
    }
    draw();
    run();

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncSize);
      resizeObserver.observe(root);
    }

    let io: IntersectionObserver | undefined;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        run();
      });
      io.observe(root);
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      io?.disconnect();
    };
  }, []);

  return (
    <section
      ref={rootRef}
      onPointerMove={(e) => {
        const el = rootRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
        el.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
      }}
      onPointerLeave={() => {
        const el = rootRef.current;
        if (!el) return;
        el.style.setProperty('--mx', '-260px');
        el.style.setProperty('--my', '-260px');
      }}
      className={`lx-hero-grid rounded-2xl border border-white/10 ${className}`}
    >
      <div className="lx-hero-gd" aria-hidden="true" />
      <div className="lx-hero-gl" aria-hidden="true" />
      <canvas ref={canvasRef} className="lx-hero-cv" aria-hidden="true" />
      <div className="relative z-10">{children}</div>
    </section>
  );
}
