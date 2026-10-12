"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe from "react-globe.gl";
import { feature } from "topojson-client";
import worldTopo from "world-atlas/countries-110m.json";
import { COUNTRIES, type CountryData } from "../lib/countries.js";

export type { CountryData } from "../lib/countries.js";

export interface RegionGlobeProps {
  onChange?: (country: CountryData) => void;
  initialCountry?: CountryData | null;
  /** Hide the built-in country list and render the globe only. */
  showList?: boolean;
  /** Externally controlled selection; flies the globe when it changes. */
  selection?: CountryData | null;
  /** Visual theme for the globe: 'dark' (default) or 'light' (for onboarding) */
  theme?: 'dark' | 'light';
  className?: string;
}


const isSliver = (poly: number[][][]) => {
  const xs = poly[0].map((c) => c[0]);
  const ys = poly[0].map((c) => c[1]);
  return Math.max(...xs) - Math.min(...xs) < 0.01 || Math.max(...ys) - Math.min(...ys) < 0.01;
};

// @ts-ignore - topojson types are complex but runtime works fine
const landFeatures = feature(worldTopo, worldTopo.objects.countries) as { features: Array<{ properties: { name: string }; geometry: { type: string; coordinates: number[][][][] } }> };

const LAND = landFeatures.features
  .filter((f) => f.properties.name !== "Antarctica")
  .map((f) => {
    const g = f.geometry;
    const polys = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).filter((p: any) => !isSliver(p));
    return { ...f, geometry: { type: "MultiPolygon" as const, coordinates: polys } };
  })
  .filter((f) => f.geometry.coordinates.length > 0);

const RED = "#ff3b3b";
const FLY_MS = 1600;
const ARRIVE_MS = 1500;
const ARC_MS = 2400;

// Solid gray 1x1 PNG data URI for the globe sphere in light theme (#cbd5e1 slate-300 gray)
const GRAY_GLOBE_TEXTURE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4ffUhAATwAoLSC4yKAAAAAElFTkSuQmCC";

const STARS = Array.from({ length: 46 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { x: r(1) * 100, y: r(2) * 100, s: 1 + r(3) * 1.6, o: 0.15 + r(4) * 0.4 };
});

function makeLabel(d: any, theme: 'dark' | 'light' = 'dark') {
  const el = document.createElement("div");
  el.style.pointerEvents = "none";
  el.innerHTML = `
    <div class="rg-label rg-label-${theme}">
      <span class="rg-label-dot"></span>
      <div>
        <div class="rg-label-name"></div>
        <div class="rg-label-sub"></div>
      </div>
    </div>`;
  el.querySelector(".rg-label-name")!.textContent = d.name;
  el.querySelector(".rg-label-sub")!.textContent = `${d.lat.toFixed(1)}°, ${d.lng.toFixed(1)}°`;
  return el;
}

function Highlight({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <b>{text.slice(i, i + q.length)}</b>
      {text.slice(i + q.length)}
    </>
  );
}

export const RegionGlobe: React.FC<RegionGlobeProps> = ({
  onChange,
  initialCountry,
  showList = true,
  selection,
  theme = 'dark',
  className = "",
}) => {
  const globeRef = useRef<any>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef<CountryData | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [selected, setSelected] = useState<CountryData | null>(initialCountry ?? null);
  const [active, setActive] = useState<CountryData | null>(null);
  const [arcs, setArcs] = useState<Array<{ startLat: number; startLng: number; endLat: number; endLng: number }>>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  const ready = size.w > 0;
  useEffect(() => {
    const updateMaterial = () => {
      const g = globeRef.current;
      if (!g) return;
      try {
        const scene = g.scene ? g.scene() : null;
        if (scene) {
          scene.traverse((o: any) => {
            if (o.isMesh && (o.geometry?.type === "SphereGeometry" || o.name === 'globe')) {
              if (o.material) {
                if (theme === 'light') {
                  o.material.color?.set("#cbd5e1");
                  o.material.emissive?.set("#cbd5e1");
                } else {
                  o.material.color?.set("#000000");
                  o.material.emissive?.set("#000000");
                }
                o.material.specular?.set("#000000");
                o.material.shininess = 0;
                o.material.needsUpdate = true;
              }
            }
          });
        }
      } catch {}
    };

    updateMaterial();
    const t1 = setTimeout(updateMaterial, 60);
    const t2 = setTimeout(updateMaterial, 250);
    const t3 = setTimeout(updateMaterial, 700);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [ready, theme]);

  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    const c = g.controls();
    c.autoRotate = true;
    c.autoRotateSpeed = 0.45;
    c.enablePan = false;
    g.pointOfView({ lat: 22, lng: 25, altitude: 2.3 }, 0);
  }, [ready]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const select = useCallback(
    (c: CountryData, opts?: { silent?: boolean }) => {
      const silent = opts?.silent === true;
      const prev = prevRef.current;
      prevRef.current = c;
      timers.current.forEach(clearTimeout);
      timers.current = [];

      setSelected(c);
      setActive(null);
      setQuery(c.name);
      if (!silent) onChange?.(c);

      const g = globeRef.current;
      if (!g) return;
      g.controls().autoRotate = false;
      g.pointOfView({ lat: c.lat, lng: c.lng, altitude: 1.7 }, FLY_MS);

      if (prev && prev.name !== c.name) {
        setArcs([{ startLat: prev.lat, startLng: prev.lng, endLat: c.lat, endLng: c.lng }]);
      } else {
        setArcs([]);
      }
      timers.current.push(setTimeout(() => setActive(c), ARRIVE_MS));
      timers.current.push(setTimeout(() => setArcs([]), ARC_MS));
    },
    [onChange]
  );

  // Follow an externally controlled selection without emitting onChange back.
  useEffect(() => {
    if (!selection) return;
    if (prevRef.current?.name === selection.name && selected?.name === selection.name) return;
    select(selection, { silent: true });
  }, [selection, select]);

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    const starts = COUNTRIES.filter((c) => c.name.toLowerCase().startsWith(q));
    const rest = COUNTRIES.filter(
      (c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q)
    );
    return [...starts, ...rest];
  }, [query]);

  const markers = useMemo(() => (active ? [active] : []), [active]);

  return (
    <div className={`rg-root rg-${theme} ${className}`}>
      <style>{CSS}</style>

      {showList && (
      <section className="rg-left">
        <div className="rg-search">
          <div className="rg-search-header">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="text"
              value={query}
              placeholder="Search countries..."
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
              className="rg-search-input"
            />
          </div>
          <div className="rg-countries-list">
            {filteredCountries.map((c) => (
              <button
                key={c.name}
                onClick={() => select(c)}
                className={`rg-country-item ${selected?.name === c.name ? "is-selected" : ""}`}
              >
                <span className="rg-country-name">
                  <Highlight text={c.name} q={query.trim()} />
                </span>
                <span className="rg-country-coords">
                  {c.lat.toFixed(0)}°, {c.lng.toFixed(0)}°
                </span>
                {selected?.name === c.name && <span className="rg-check">✓</span>}
              </button>
            ))}
          </div>
        </div>
      </section>
      )}

      <div ref={wrapRef} className="rg-globe">
        {STARS.map((s, i) => (
          <i
            key={i}
            className={`rg-star ${theme === 'light' ? 'rg-star-light' : 'rg-star-dark'}`}
            style={{
              left: `${s.x}%`,
              top: `${s.y}%`,
              width: s.s,
              height: s.s,
              opacity: theme === 'light' ? s.o * 0.35 : s.o,
            }}
          />
        ))}
        {ready && (
          <Globe
            ref={globeRef}
            width={size.w}
            height={size.h}
            backgroundColor="rgba(0,0,0,0)"
            globeImageUrl={theme === 'light' ? GRAY_GLOBE_TEXTURE : undefined}
            showAtmosphere={false}
            showGraticules
            hexPolygonsData={LAND}
            hexPolygonResolution={3}
            hexPolygonMargin={0.38}
            hexPolygonUseDots
            hexPolygonColor={() => (theme === 'light' ? "rgba(71,85,105,0.9)" : "rgba(190,190,195,0.5)")}
            arcsData={arcs}
            arcColor={() => (theme === 'light' ? [RED, "#ff4d4d"] : [RED, "#ff8a8a"])}
            arcStroke={0.55}
            arcAltitudeAutoScale={0.45}
            arcDashLength={0.32}
            arcDashGap={0.22}
            arcDashAnimateTime={1100}
            arcsTransitionDuration={0}
            ringsData={markers}
            ringColor={() => (t: number) => `rgba(255,59,59,${Math.pow(1 - t, 1.4)})`}
            ringMaxRadius={7}
            ringPropagationSpeed={3}
            ringRepeatPeriod={900}
            pointsData={markers}
            pointColor={() => RED}
            pointAltitude={0.012}
            pointRadius={0.42}
            pointsMerge={false}
            htmlElementsData={markers}
            htmlLat="lat"
            htmlLng="lng"
            htmlAltitude={0.02}
            htmlElement={(d) => makeLabel(d, theme)}
          />
        )}
      </div>
    </div>
  );
};

const CSS = `
.rg-root{display:flex;width:100%;height:100%;font-family:Inter,system-ui,-apple-system,sans-serif;overflow:hidden;border:none!important;outline:none!important}
.rg-root.rg-dark{background:#000000;color:#ececec}
.rg-root.rg-light{background:#ffffff;color:#0f172a}
.rg-left{flex:0 0 33.333%;display:flex;flex-direction:column;padding:0 24px;border-right:1px solid rgba(255,255,255,.06);position:relative;z-index:2;overflow:hidden}
.rg-search{width:100%;max-width:380px;height:100%;display:flex;flex-direction:column}
.rg-search-header{display:flex;align-items:center;gap:12px;height:54px;padding:0 18px;border-radius:16px;
  background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);
  -webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:rgba(255,255,255,.5);
  transition:border-color .25s ease,background .25s ease}
.rg-search-header:focus-within{border-color:rgba(255,59,59,.55);background:rgba(255,255,255,.06);color:#fff}
.rg-search-input{flex:1;min-width:0;background:none;border:0;outline:0;color:#fff;font-size:16px;font-family:inherit}
.rg-search-input::placeholder{color:rgba(255,255,255,.38)}

.rg-countries-list{flex:1;overflow-y:auto;margin-top:12px;padding-right:4px}
.rg-countries-list::-webkit-scrollbar{width:6px}
.rg-countries-list::-webkit-scrollbar-track{background:transparent}
.rg-countries-list::-webkit-scrollbar-thumb{background:rgba(255,255,255,.1);border-radius:3px}
.rg-countries-list::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,.2)}

.rg-country-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:12px;cursor:pointer;font-size:15px;color:rgba(255,255,255,.7);
  background:transparent;border:1px solid transparent;transition:all .15s ease;text-align:left;width:100%}
.rg-country-item:hover{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.1);color:#fff}
.rg-country-item.is-selected{background:rgba(229,9,20,.15);border-color:rgba(229,9,20,.4);color:#fff}
.rg-country-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rg-country-name b{color:#fff;font-weight:600}
.rg-country-coords{font-size:12px;color:rgba(255,255,255,.35);font-variant-numeric:tabular-nums;white-space:nowrap;flex-shrink:0}
.rg-check{color:${RED};font-weight:700;font-size:16px;flex-shrink:0}

.rg-globe{flex:1;min-width:0;position:relative;overflow:hidden;border:none!important;outline:none!important}
.rg-globe canvas{position:relative;z-index:1;border:none!important;outline:none!important}
.rg-globe canvas:focus{border:none!important;outline:none!important}
.rg-star{position:absolute;border-radius:50%;pointer-events:none}
.rg-star-dark{background:#fff}
.rg-star-light{background:#64748b}

.rg-label{position:absolute;left:18px;top:-24px;display:flex;align-items:center;gap:10px;white-space:nowrap;
  padding:7px 12px 7px 10px;border-radius:7px;
  animation:rg-in .55s cubic-bezier(.2,.8,.2,1) both}
.rg-label-dark{background:rgba(10,10,11,.88);border:1px solid rgba(255,255,255,.16);color:#fff}
.rg-label-dark .rg-label-name{font-size:12px;font-weight:600;color:#fff;line-height:1.2}
.rg-label-dark .rg-label-sub{font-size:11px;color:rgba(255,255,255,.45);line-height:1.2;margin-top:2px}

.rg-label-light{background:rgba(255,255,255,.96);border:1px solid rgba(0,0,0,.12);box-shadow:0 6px 20px rgba(0,0,0,.1);color:#0f172a}
.rg-label-light .rg-label-name{font-size:12px;font-weight:600;color:#0f172a;line-height:1.2}
.rg-label-light .rg-label-sub{font-size:11px;color:rgba(15,23,42,.55);line-height:1.2;margin-top:2px}

.rg-label-dot{width:9px;height:9px;border-radius:50%;background:${RED}}
@keyframes rg-in{from{opacity:0;transform:translateX(-8px)}to{opacity:1;transform:none}}
`;