import React, { useEffect, useRef } from 'react';

export interface HalftoneFooterLink {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface HalftoneFooterColumn {
  title: string;
  links: HalftoneFooterLink[];
}

export interface HalftoneWordmarkFooterProps {
  wordmark?: string;
  label?: string;
  meta?: string;
  disclosure?: string;
  columns: HalftoneFooterColumn[];
  backToTop?: boolean;
  backToTopLabel?: string;
  onBackToTop?: () => void;
  dotGap?: number;
  radius?: number;
  crop?: number;
  grain?: number;
  interactive?: boolean;
  fontFamily?: string;
  fontWeight?: number;
  palette?: {
    background?: string;
    ink?: string;
    warm?: string;
  };
  className?: string;
}

interface ParsedPalette {
  background: string;
  ink: string;
  warm: string;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!match) return null;
  const normalized =
    match[1].length === 3
      ? match[1]
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : match[1];
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

function dotRadius(density: number, gap: number): number {
  const clamped = density < 0 ? 0 : density > 1 ? 1 : density;
  return Math.sqrt(clamped) * gap * 0.56;
}

function stepDot(
  x: number,
  y: number,
  vx: number,
  vy: number,
  homeX: number,
  homeY: number,
  pointerX: number,
  pointerY: number,
  pointerRadius: number
): [number, number, number, number] {
  const dx = x - pointerX;
  const dy = y - pointerY;
  const distSq = dx * dx + dy * dy;

  if (pointerRadius > 0 && distSq < pointerRadius * pointerRadius) {
    const dist = Math.sqrt(distSq) + 0.001;
    const force = (1 - dist / pointerRadius) * 2.6;
    vx += (dx / dist) * force;
    vy += (dy / dist) * force;
  }

  vx = (vx + (homeX - x) * 0.05) * 0.84;
  vy = (vy + (homeY - y) * 0.05) * 0.84;

  return [x + vx, y + vy, vx, vy];
}

function dotWarmth(x: number, y: number, homeX: number, homeY: number, scale: number): number {
  const dist = Math.hypot(x - homeX, y - homeY);
  return Math.min(1, dist / scale);
}

function fitWordmarkSize(measuredWidth: number, targetWidth: number): number {
  return measuredWidth > 0 ? (targetWidth / measuredWidth) * 100 : 0;
}

export const HalftoneWordmarkFooter: React.FC<HalftoneWordmarkFooterProps> = ({
  wordmark = 'INVENIO',
  label = 'INVENIO',
  meta = '© 2026 INVENIO',
  disclosure,
  columns,
  backToTop = true,
  backToTopLabel = 'Back to top ↑',
  onBackToTop,
  dotGap = 6,
  radius = 86,
  crop = 0,
  grain = 0.45,
  interactive = true,
  fontFamily = '"Archivo Black", "Outfit", "Plus Jakarta Sans", system-ui, sans-serif',
  fontWeight = 800,
  palette,
  className = '',
}) => {
  const footerRef = useRef<HTMLElement | null>(null);
  const bandRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const colors: ParsedPalette = {
    background: palette?.background || '#000000',
    ink: palette?.ink || '#e9e4da',
    warm: palette?.warm || '#E50914',
  };

  const configRef = useRef({
    colors,
    dotGap,
    radius,
    crop,
    grain,
    interactive,
    fontFamily,
    fontWeight,
    wordmark,
  });

  configRef.current = {
    colors,
    dotGap,
    radius,
    crop,
    grain,
    interactive,
    fontFamily,
    fontWeight,
    wordmark,
  };

  const depKey = [
    wordmark,
    dotGap,
    crop,
    grain,
    fontFamily,
    fontWeight,
    colors.background,
    colors.ink,
    colors.warm,
  ].join('|');

  useEffect(() => {
    const footerEl = footerRef.current;
    const bandEl = bandRef.current;
    const canvasEl = canvasRef.current;
    if (!footerEl || !bandEl || !canvasEl) return;

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let pointerX = -100000;
    let pointerY = -100000;
    let rafId = 0;
    let isVisible = true;
    let needsDraw = true;
    let shock = { x: 0, y: 0, t: -1 };
    let dots = new Float32Array(0);
    let dotCount = 0;
    let grainCanvas: HTMLCanvasElement | null = null;
    let grainPattern: CanvasPattern | null = null;

    const inkRgb = parseHexRgb(configRef.current.colors.ink) || [233, 228, 218];
    const warmRgb = parseHexRgb(configRef.current.colors.warm) || [229, 9, 20];

    const buildLayout = () => {
      const cfg = configRef.current;
      const rect = bandEl.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));

      const measureCanvas = document.createElement('canvas');
      const measureCtx = measureCanvas.getContext('2d');
      if (!measureCtx) return;

      const text = cfg.wordmark || ' ';
      measureCtx.direction = 'ltr';
      measureCtx.font = `${cfg.fontWeight} 100px ${cfg.fontFamily}`;

      const widthFit = fitWordmarkSize(measureCtx.measureText(text).width, width * 0.94);
      const fontSize = Math.max(28, Math.min(widthFit, 320));

      measureCtx.font = `${cfg.fontWeight} ${fontSize}px ${cfg.fontFamily}`;
      const metrics = measureCtx.measureText(text);
      const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.74;
      const descent = metrics.actualBoundingBoxDescent || fontSize * 0.05;
      const padTop = Math.max(10, Math.round(fontSize * 0.08));
      const padBottom = Math.max(14, Math.round(fontSize * 0.1));
      const clampedCrop = Math.max(0, Math.min(0.6, cfg.crop));

      height = Math.max(60, Math.round(padTop + ascent + descent * (1 - clampedCrop) + padBottom));
      if (Math.round(rect.height) !== height) {
        bandEl.style.height = `${height}px`;
      }

      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvasEl.width = Math.round(width * dpr);
      canvasEl.height = Math.round(height * dpr);

      const offscreen = document.createElement('canvas');
      offscreen.width = width;
      offscreen.height = height;
      const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
      if (!offCtx) return;

      offCtx.direction = 'ltr';
      offCtx.font = `${cfg.fontWeight} ${fontSize}px ${cfg.fontFamily}`;
      offCtx.fillStyle = '#000';
      offCtx.textBaseline = 'alphabetic';
      offCtx.fillText(text, (width - metrics.width) / 2, padTop + ascent);

      const pixels = offCtx.getImageData(0, 0, width, height).data;
      const gap = Math.max(3, cfg.dotGap);
      const cols = Math.ceil(width / gap);
      const rows = Math.ceil(height / gap);
      const packed: number[] = [];

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          let alphaSum = 0;
          for (let sy = 0; sy < 3; sy++) {
            for (let sx = 0; sx < 3; sx++) {
              const px = Math.min(width - 1, Math.floor(col * gap + ((sx + 0.5) * gap) / 3));
              const py = Math.min(height - 1, Math.floor(row * gap + ((sy + 0.5) * gap) / 3));
              alphaSum += pixels[(py * width + px) * 4 + 3];
            }
          }
          const density = alphaSum / (9 * 255);
          if (density < 0.06) continue;

          const homeX = col * gap + gap / 2;
          const homeY = row * gap + gap / 2;
          packed.push(homeX, homeY, 0, 0, homeX, homeY, dotRadius(density, gap));
        }
      }

      dots = new Float32Array(packed);
      dotCount = packed.length / 7;

      grainCanvas = document.createElement('canvas');
      grainCanvas.width = 256;
      grainCanvas.height = 256;
      const grainCtx = grainCanvas.getContext('2d');
      if (grainCtx) {
        const imgData = grainCtx.createImageData(256, 256);
        for (let i = 0; i < imgData.data.length; i += 4) {
          const lum = Math.random() * 255;
          imgData.data[i] = lum;
          imgData.data[i + 1] = lum;
          imgData.data[i + 2] = lum;
          imgData.data[i + 3] = Math.random() < 0.5 ? 0 : 255;
        }
        grainCtx.putImageData(imgData, 0, 0);
        grainPattern = ctx.createPattern(grainCanvas, 'repeat');
      }

      needsDraw = true;
    };

    const draw = (now: number) => {
      const cfg = configRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = cfg.colors.background;
      ctx.fillRect(0, 0, width, height);

      const effectiveRadius = cfg.interactive && !reducedMotion ? Math.max(0, cfg.radius) : 0;
      const shockElapsed = shock.t < 0 ? 1e9 : now - shock.t;
      const shockRadius = shockElapsed * 0.9;
      let anyMoving = false;

      for (let i = 0; i < dotCount; i++) {
        const idx = i * 7;
        let x = dots[idx];
        let y = dots[idx + 1];
        let vx = dots[idx + 2];
        let vy = dots[idx + 3];
        const homeX = dots[idx + 4];
        const homeY = dots[idx + 5];

        if (!reducedMotion) {
          if (shockElapsed < 900) {
            const sx = homeX - shock.x;
            const sy = homeY - shock.y;
            const dist = Math.sqrt(sx * sx + sy * sy) + 0.001;
            const band = 1 - Math.min(1, Math.abs(dist - shockRadius) / 26);
            if (band > 0) {
              const impulse = band * 3.2 * (1 - shockElapsed / 900);
              vx += (sx / dist) * impulse;
              vy += (sy / dist) * impulse;
            }
          }

          const next = stepDot(x, y, vx, vy, homeX, homeY, pointerX, pointerY, effectiveRadius);
          x = next[0];
          y = next[1];
          vx = next[2];
          vy = next[3];

          if (
            Math.abs(vx) + Math.abs(vy) > 0.02 ||
            Math.abs(x - homeX) + Math.abs(y - homeY) > 0.05
          ) {
            anyMoving = true;
          } else {
            x = homeX;
            y = homeY;
            vx = 0;
            vy = 0;
          }

          dots[idx] = x;
          dots[idx + 1] = y;
          dots[idx + 2] = vx;
          dots[idx + 3] = vy;
        }

        const warmth = dotWarmth(x, y, homeX, homeY, 28);
        if (warmth > 0.02) {
          const r = Math.round(inkRgb[0] + (warmRgb[0] - inkRgb[0]) * warmth);
          const g = Math.round(inkRgb[1] + (warmRgb[1] - inkRgb[1]) * warmth);
          const b = Math.round(inkRgb[2] + (warmRgb[2] - inkRgb[2]) * warmth);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          ctx.fillStyle = cfg.colors.ink;
        }

        ctx.beginPath();
        ctx.arc(x, y, dots[idx + 6], 0, 6.2832);
        ctx.fill();
      }

      if (grainPattern && cfg.grain > 0) {
        ctx.globalAlpha = Math.min(1, cfg.grain) * 0.09;
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }

      needsDraw = anyMoving || shockElapsed < 900 || pointerX > -10000;
    };

    const tick = (now: number) => {
      rafId = 0;
      if (isVisible) {
        draw(now);
        if (needsDraw) {
          rafId = requestAnimationFrame(tick);
        }
      }
    };

    const wake = () => {
      needsDraw = true;
      if (!rafId && isVisible) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const toLocal = (ev: PointerEvent): [number, number] => {
      const rect = canvasEl.getBoundingClientRect();
      return [ev.clientX - rect.left, ev.clientY - rect.top];
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (!configRef.current.interactive) return;
      const [lx, ly] = toLocal(ev);
      pointerX = lx;
      pointerY = ly;
      wake();
    };

    const handlePointerLeave = () => {
      pointerX = -100000;
      pointerY = -100000;
      wake();
    };

    const handlePointerDown = (ev: PointerEvent) => {
      if (!configRef.current.interactive || reducedMotion) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest('a,button')) return;
      const [lx, ly] = toLocal(ev);
      shock = { x: lx, y: ly, t: performance.now() };
      wake();
    };

    buildLayout();
    draw(performance.now());
    wake();

    footerEl.addEventListener('pointermove', handlePointerMove);
    footerEl.addEventListener('pointerleave', handlePointerLeave);
    footerEl.addEventListener('pointerdown', handlePointerDown);

    const resizeObserver = new ResizeObserver(() => {
      buildLayout();
      wake();
    });
    resizeObserver.observe(bandEl);

    const intersectionObserver = new IntersectionObserver((entries) => {
      isVisible = entries[0] ? entries[0].isIntersecting : true;
      if (isVisible) wake();
    });
    intersectionObserver.observe(footerEl);

    let mounted = true;
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        if (mounted) {
          buildLayout();
          wake();
        }
      });
    }

    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      footerEl.removeEventListener('pointermove', handlePointerMove);
      footerEl.removeEventListener('pointerleave', handlePointerLeave);
      footerEl.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [depKey]);

  const handleBackToTop = () => {
    if (onBackToTop) {
      onBackToTop();
      return;
    }

    // Scroll nearest overflowing ancestor if footer sits inside a fixed overlay (e.g. AuthScreen), plus window
    let node: HTMLElement | null = footerRef.current?.parentElement ?? null;
    while (node) {
      const style = window.getComputedStyle(node);
      if (
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollTop > 0
      ) {
        node.scrollTo({ top: 0, behavior: 'smooth' });
      }
      node = node.parentElement;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      ref={footerRef}
      className={`relative w-full bg-[#000000] text-[#e9e4da] overflow-hidden isolate antialiased border-t border-white/[0.08] ${className}`}
    >
      {/* Screen-reader accessible brand wordmark */}
      <span className="sr-only">{wordmark}</span>

      {/* Top metadata & tracked link columns */}
      <div className="relative z-10 max-w-6xl mx-auto px-5 sm:px-10 pt-8 sm:pt-10 pb-2">
        <div className="grid grid-cols-2 md:grid-cols-[minmax(0,1.45fr)_repeat(3,minmax(0,1fr))] gap-x-6 gap-y-6 font-mono text-[10.5px] tracking-[0.16em] uppercase leading-relaxed">
          <div className="col-span-2 md:col-span-1 space-y-2 pe-4">
            <strong className="block font-semibold text-[#e9e4da]">{label}</strong>
            <span className="block text-[#e9e4da]/45">{meta}</span>
            {disclosure && (
              <p className="font-sans normal-case tracking-normal text-xs text-zinc-400/90 leading-relaxed max-w-xs pt-1">
                {disclosure}
              </p>
            )}
          </div>

          {columns.map((col) => (
            <nav key={col.title} aria-label={col.title} className="space-y-1.5">
              <h3 className="m-0 font-medium text-[#e9e4da]/40">{col.title}</h3>
              <ul className="list-none m-0 p-0 space-y-1">
                {col.links.map((link) => {
                  const onTrigger = (e: React.MouseEvent) => {
                    if (link.onClick) {
                      e.preventDefault();
                      if (typeof window !== 'undefined') {
                        window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                        if (document.documentElement) document.documentElement.scrollTop = 0;
                        if (document.body) document.body.scrollTop = 0;
                      }
                      let node: HTMLElement | null = footerRef.current?.parentElement ?? null;
                      while (node) {
                        if (node.scrollTop > 0) {
                          node.scrollTop = 0;
                        }
                        node = node.parentElement;
                      }
                      link.onClick();
                    }
                  };
                  return (
                    <li key={link.label}>
                      {link.href ? (
                        <a
                          href={link.href}
                          onClick={onTrigger}
                          className="hwf-link-underline inline-block text-[#e9e4da]/80 hover:text-[#e9e4da] focus-visible:outline-1 focus-visible:outline-current focus-visible:outline-offset-2 whitespace-nowrap"
                        >
                          {link.label}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={onTrigger}
                          className="hwf-link-underline text-[#e9e4da]/80 hover:text-[#e9e4da] focus-visible:outline-1 focus-visible:outline-current focus-visible:outline-offset-2 text-start uppercase tracking-[inherit] cursor-pointer whitespace-nowrap"
                        >
                          {link.label}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </nav>
          ))}
        </div>

        {/* Hairline divider rule + Back to top */}
        <div className="mt-6 sm:mt-8 pt-3 border-t border-[#e9e4da]/15 flex items-center justify-end gap-4 font-mono text-[10.5px] tracking-[0.16em] uppercase">
          {backToTop && (
            <button
              type="button"
              onClick={handleBackToTop}
              className="hwf-link-underline text-[#e9e4da]/75 hover:text-[#e9e4da] focus-visible:outline-1 focus-visible:outline-current focus-visible:outline-offset-2 cursor-pointer whitespace-nowrap py-1"
            >
              {backToTopLabel}
            </button>
          )}
        </div>
      </div>

      {/* Dedicated full-width halftone wordmark canvas band — zero wasted gap, zero clipping */}
      <div ref={bandRef} className="relative w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full block max-w-none pointer-events-none"
        />
      </div>
    </footer>
  );
};
