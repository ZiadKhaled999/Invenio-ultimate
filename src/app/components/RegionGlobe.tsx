"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe from "react-globe.gl";
import { feature } from "topojson-client";
import worldTopo from "world-atlas/countries-110m.json";

export interface CountryData {
  name: string;
  lat: number;
  lng: number;
}

export interface RegionGlobeProps {
  onChange: (country: CountryData) => void;
  initialCountry?: CountryData | null;
  className?: string;
}

const RAW = `Afghanistan|33.9|67.7
Albania|41.2|20.2
Algeria|28.0|1.7
Andorra|42.5|1.6
Angola|-11.2|17.9
Antigua and Barbuda|17.1|-61.8
Argentina|-38.4|-63.6
Armenia|40.1|45.0
Australia|-25.3|133.8
Austria|47.5|14.6
Azerbaijan|40.1|47.6
Bahamas|25.0|-77.4
Bahrain|26.1|50.6
Bangladesh|23.7|90.4
Barbados|13.2|-59.5
Belarus|53.7|27.9
Belgium|50.5|4.5
Belize|17.2|-88.5
Benin|9.3|2.3
Bhutan|27.5|90.4
Bolivia|-16.3|-63.6
Bosnia and Herzegovina|43.9|17.7
Botswana|-22.3|24.7
Brazil|-14.2|-51.9
Brunei|4.5|114.7
Bulgaria|42.7|25.5
Burkina Faso|12.2|-1.6
Burundi|-3.4|29.9
Cabo Verde|16.0|-24.0
Cambodia|12.6|104.9
Cameroon|7.4|12.4
Canada|56.1|-106.3
Central African Republic|6.6|20.9
Chad|15.5|18.7
Chile|-35.7|-71.5
China|35.9|104.2
Colombia|4.6|-74.3
Comoros|-11.9|43.9
Congo (Brazzaville)|-0.2|15.8
Congo (Kinshasa)|-4.0|21.8
Costa Rica|9.7|-83.8
Croatia|45.1|15.2
Cuba|21.5|-77.8
Cyprus|35.1|33.4
Czechia|49.8|15.5
Denmark|56.3|9.5
Djibouti|11.8|42.6
Dominica|15.4|-61.4
Dominican Republic|18.7|-70.2
Ecuador|-1.8|-78.2
Egypt|26.8|30.8
El Salvador|13.8|-88.9
Equatorial Guinea|1.7|10.3
Eritrea|15.2|39.8
Estonia|58.6|25.0
Eswatini|-26.5|31.5
Ethiopia|9.1|40.5
Fiji|-17.7|178.1
Finland|61.9|25.7
France|46.2|2.2
Gabon|-0.8|11.6
Gambia|13.4|-15.3
Georgia|42.3|43.4
Germany|51.2|10.5
Ghana|7.9|-1.0
Greece|39.1|21.8
Grenada|12.1|-61.7
Guatemala|15.8|-90.2
Guinea|9.9|-9.7
Guinea-Bissau|11.8|-15.2
Guyana|4.9|-58.9
Haiti|18.9|-72.3
Honduras|15.2|-86.2
Hungary|47.2|19.5
Iceland|64.9|-19.0
India|20.6|78.9
Indonesia|-0.8|113.9
Iran|32.4|53.7
Iraq|33.2|43.7
Ireland|53.4|-8.2
Israel|31.0|34.9
Italy|41.9|12.6
Ivory Coast|7.5|-5.5
Jamaica|18.1|-77.3
Japan|36.2|138.3
Jordan|30.6|36.2
Kazakhstan|48.0|66.9
Kenya|-0.0|37.9
Kiribati|1.9|-157.4
Kosovo|42.6|20.9
Kuwait|29.3|47.5
Kyrgyzstan|41.2|74.8
Laos|19.9|102.5
Latvia|56.9|24.6
Lebanon|33.9|35.9
Lesotho|-29.6|28.2
Liberia|6.4|-9.4
Libya|26.3|17.2
Liechtenstein|47.2|9.6
Lithuania|55.2|23.9
Luxembourg|49.8|6.1
Madagascar|-18.8|46.9
Malawi|-13.3|34.3
Malaysia|4.2|102.0
Maldives|3.2|73.2
Mali|17.6|-4.0
Malta|35.9|14.4
Marshall Islands|7.1|171.2
Mauritania|21.0|-10.9
Mauritius|-20.3|57.6
Mexico|23.6|-102.6
Micronesia|7.4|150.6
Moldova|47.4|28.4
Monaco|43.7|7.4
Mongolia|46.9|103.8
Montenegro|42.7|19.4
Morocco|31.8|-7.1
Mozambique|-18.7|35.5
Myanmar|21.9|95.9
Namibia|-22.96|18.5
Nauru|-0.5|166.9
Nepal|28.4|84.1
Netherlands|52.1|5.3
New Zealand|-40.9|174.9
Nicaragua|12.9|-85.2
Niger|17.6|8.1
Nigeria|9.1|8.7
North Korea|40.3|127.5
North Macedonia|41.6|21.7
Norway|60.5|8.5
Oman|21.5|55.9
Pakistan|30.4|69.3
Palau|7.5|134.6
Palestine|31.9|35.2
Panama|8.5|-80.8
Papua New Guinea|-6.3|143.96
Paraguay|-23.4|-58.4
Peru|-9.2|-75.0
Philippines|12.9|121.8
Poland|51.9|19.1
Portugal|39.4|-8.2
Qatar|25.4|51.2
Romania|45.9|24.97
Russia|61.5|105.3
Rwanda|-1.9|29.9
Saint Kitts and Nevis|17.4|-62.8
Saint Lucia|13.9|-60.98
Saint Vincent and the Grenadines|12.98|-61.3
Samoa|-13.8|-172.1
San Marino|43.9|12.5
Sao Tome and Principe|0.2|6.6
Saudi Arabia|23.9|45.1
Senegal|14.5|-14.5
Serbia|44.0|21.0
Seychelles|-4.7|55.5
Sierra Leone|8.5|-11.8
Singapore|1.35|103.8
Slovakia|48.7|19.7
Slovenia|46.15|14.995
Solomon Islands|-9.6|160.2
Somalia|5.2|46.2
South Africa|-30.6|22.9
South Korea|35.9|127.8
South Sudan|6.9|31.3
Spain|40.5|-3.7
Sri Lanka|7.9|80.8
Sudan|12.9|30.2
Suriname|3.9|-56.0
Sweden|60.1|18.6
Switzerland|46.8|8.2
Syria|34.8|39.0
Taiwan|23.7|121.0
Tajikistan|38.9|71.3
Tanzania|-6.4|34.9
Thailand|15.9|100.99
Timor-Leste|-8.9|125.7
Togo|8.6|0.8
Tonga|-21.2|-175.2
Trinidad and Tobago|10.7|-61.2
Tunisia|33.9|9.5
Turkey|38.96|35.2
Turkmenistan|38.97|59.6
Tuvalu|-7.1|177.6
Uganda|1.4|32.3
Ukraine|48.4|31.2
United Arab Emirates|23.4|53.8
United Kingdom|55.4|-3.4
United States|37.1|-95.7
Uruguay|-32.5|-55.8
Uzbekistan|41.4|64.6
Vanuatu|-15.4|166.96
Vatican City|41.9|12.45
Venezuela|6.4|-66.6
Vietnam|14.1|108.3
Yemen|15.6|48.5
Zambia|-13.1|27.8
Zimbabwe|-19.0|29.2`;

const COUNTRIES: CountryData[] = RAW.split("\n").map((line) => {
  const [name, lat, lng] = line.split("|");
  return { name, lat: Number(lat), lng: Number(lng) };
});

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

const STARS = Array.from({ length: 46 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { x: r(1) * 100, y: r(2) * 100, s: 1 + r(3) * 1.6, o: 0.15 + r(4) * 0.4 };
});

function makeLabel(d: any) {
  const el = document.createElement("div");
  el.style.pointerEvents = "none";
  el.innerHTML = `
    <div class="rg-label">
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

export const RegionGlobe: React.FC<RegionGlobeProps> = ({ onChange, initialCountry, className = "" }) => {
  const globeRef = useRef<any>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevRef = useRef<CountryData | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [selected, setSelected] = useState<CountryData | null>(initialCountry ?? null);
  const [active, setActive] = useState<CountryData | null>(null);
  const [arcs, setArcs] = useState<Array<{ startLat: number; startLng: number; endLat: number; endLng: number }>>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);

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
    const g = globeRef.current;
    if (!g) return;
    let m: any = null;
    // @ts-ignore - Three.js internal types
    g.scene().traverse((o: any) => {
      if (o.geometry?.type === "SphereGeometry" && o.geometry.parameters?.radius === 100) m = o.material;
    });
    if (m) {
      m.color.set("#0c0c0d");
      m.emissive?.set("#000000");
      m.specular?.set("#000000");
      m.shininess = 0;
    }
    const c = g.controls();
    c.autoRotate = true;
    c.autoRotateSpeed = 0.45;
    c.enablePan = false;
    g.pointOfView({ lat: 22, lng: 25, altitude: 2.3 }, 0);
  }, [ready]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const select = useCallback(
    (c: CountryData) => {
      const prev = prevRef.current;
      prevRef.current = c;
      timers.current.forEach(clearTimeout);
      timers.current = [];

      setSelected(c);
      setActive(null);
      setQuery(c.name);
      setOpen(false);
      inputRef.current?.blur();
      onChange?.(c);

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

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const starts = COUNTRIES.filter((c) => c.name.toLowerCase().startsWith(q));
    const rest = COUNTRIES.filter(
      (c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q)
    );
    return [...starts, ...rest].slice(0, 7);
  }, [query]);

  const showList = open && results.length > 0 && query !== selected?.name;

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setHi((h) => Math.min(h + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter" && results[hi]) {
      select(results[hi]);
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const markers = useMemo(() => (active ? [active] : []), [active]);

  return (
    <div className={`rg-root ${className}`}>
      <style>{CSS}</style>

      <section className="rg-left">
        <div className="rg-search">
          <div className="rg-field">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={inputRef}
              value={query}
              placeholder="Search a country"
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
                setHi(0);
              }}
              onFocus={(e) => {
                setOpen(true);
                e.target.select();
              }}
              onBlur={() => setTimeout(() => setOpen(false), 120)}
              onKeyDown={onKeyDown}
            />
          </div>

          <ul className={`rg-list ${showList ? "is-open" : ""}`}>
            {results.map((c, i) => (
              <li
                key={c.name}
                className={i === hi ? "is-hi" : ""}
                style={{ transitionDelay: showList ? `${i * 28}ms` : "0ms" }}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  select(c);
                }}
              >
                <span className="rg-pin" />
                <span className="rg-name">
                  <Highlight text={c.name} q={query.trim()} />
                </span>
                <span className="rg-coords">
                  {c.lat.toFixed(0)}°, {c.lng.toFixed(0)}°
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div ref={wrapRef} className="rg-globe">
        {STARS.map((s, i) => (
          <i
            key={i}
            className="rg-star"
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, opacity: s.o }}
          />
        ))}
        {ready && (
          <Globe
            ref={globeRef}
            width={size.w}
            height={size.h}
            backgroundColor="rgba(0,0,0,0)"
            showAtmosphere={false}
            showGraticules
            hexPolygonsData={LAND}
            hexPolygonResolution={3}
            hexPolygonMargin={0.38}
            hexPolygonUseDots
            hexPolygonColor={() => "rgba(190,190,195,0.5)"}
            arcsData={arcs}
            arcColor={() => [RED, "#ff8a8a"]}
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
            htmlElement={makeLabel}
          />
        )}
      </div>
    </div>
  );
};

const CSS = `
.rg-root{display:flex;width:100%;height:100%;background:#070708;color:#ececec;font-family:Inter,system-ui,-apple-system,sans-serif;overflow:hidden}
.rg-left{flex:0 0 33.333%;display:flex;align-items:center;justify-content:center;padding:0 40px;border-right:1px solid rgba(255,255,255,.06);position:relative;z-index:2}
.rg-search{position:relative;width:100%;max-width:380px}
.rg-field{display:flex;align-items:center;gap:12px;height:54px;padding:0 18px;border-radius:16px;
  background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);
  -webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:rgba(255,255,255,.5);
  transition:border-color .25s ease,background .25s ease,transform .25s ease}
.rg-field:focus-within{border-color:rgba(255,59,59,.55);background:rgba(255,255,255,.06);color:#fff}
.rg-field input{flex:1;min-width:0;background:none;border:0;outline:0;color:#fff;font-size:16px;font-family:inherit}
.rg-field input::placeholder{color:rgba(255,255,255,.38)}

.rg-list{position:absolute;left:0;right:0;top:calc(100% + 10px);margin:0;padding:6px;list-style:none;border-radius:16px;
  background:rgba(18,18,20,.72);border:1px solid rgba(255,255,255,.09);
  -webkit-backdrop-filter:blur(22px);backdrop-filter:blur(22px);
  opacity:0;transform:translateY(-8px) scale(.985);visibility:hidden;pointer-events:none;
  transition:opacity .22s ease,transform .26s cubic-bezier(.2,.8,.2,1),visibility 0s linear .26s}
.rg-list.is-open{opacity:1;transform:none;visibility:visible;pointer-events:auto;transition:opacity .22s ease,transform .26s cubic-bezier(.2,.8,.2,1),visibility 0s}
.rg-list li{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:11px;cursor:pointer;font-size:15px;color:rgba(255,255,255,.62);
  opacity:0;transform:translateY(6px);transition:opacity .25s ease,transform .25s ease,background .15s ease,color .15s ease}
.rg-list.is-open li{opacity:1;transform:none}
.rg-list li.is-hi{background:rgba(255,255,255,.07);color:#fff}
.rg-list b{color:#fff;font-weight:600}
.rg-pin{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.22);flex-shrink:0;transition:background .15s}
.rg-list li.is-hi .rg-pin{background:${RED}}
.rg-name{flex:1}
.rg-coords{font-size:12px;color:rgba(255,255,255,.3);font-variant-numeric:tabular-nums}

.rg-globe{flex:1;min-width:0;position:relative;overflow:hidden}
.rg-globe canvas{position:relative;z-index:1}
.rg-star{position:absolute;border-radius:50%;background:#fff;pointer-events:none}

.rg-label{position:absolute;left:18px;top:-24px;display:flex;align-items:center;gap:10px;white-space:nowrap;
  padding:7px 12px 7px 10px;border-radius:7px;background:rgba(10,10,11,.88);border:1px solid rgba(255,255,255,.16);
  animation:rg-in .55s cubic-bezier(.2,.8,.2,1) both}
.rg-label-dot{width:9px;height:9px;border-radius:50%;background:${RED}}
.rg-label-name{font-size:12px;font-weight:600;color:#fff;line-height:1.2}
.rg-label-sub{font-size:11px;color:rgba(255,255,255,.45);line-height:1.2;margin-top:2px}
@keyframes rg-in{from{opacity:0;transform:translateX(-8px)}to{opacity:1;transform:none}}
`;