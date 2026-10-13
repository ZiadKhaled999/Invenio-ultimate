const KEY = 'invenio:country';
const TTL = 24 * 60 * 60 * 1000;

export async function detectCountry(): Promise<string> {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && Date.now() - c.t < TTL) return c.v;
  } catch {}

  const save = (v: string) => {
    try { localStorage.setItem(KEY, JSON.stringify({ v, t: Date.now() })); } catch {}
    return v;
  };

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch('https://api.country.is/', { signal: ctrl.signal });
    clearTimeout(timer);
    const { country } = await res.json();
    if (/^[A-Z]{2}$/.test(country)) return save(country);
  } catch {}

  const region = navigator.language?.split('-')[1]?.toUpperCase();
  return /^[A-Z]{2}$/.test(region || '') ? region! : 'US';
}
