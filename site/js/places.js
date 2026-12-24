// Şehir arama. Veri: GeoNames (CC BY 4.0)
const region = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['tr'], { type: 'region' }) : null;
export const fold = (s) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function parseCities(csv) {
  return csv.split('\n').slice(1).map((l) => {
    const [name, prov, cc, lat, lon, tz, pop, ascii] = l.split(',');
    let country = cc; try { country = region ? region.of(cc) : cc; } catch {}
    return { name, prov, cc, country, lat: +lat, lon: +lon, tz, pop: +pop, key: [name, ascii, prov].map((x) => fold(x || '')), sub: [prov, country].filter(Boolean).join(', ') };
  });
}
export const cityLabel = (c) => (c.prov ? `${c.name}, ${c.prov}` : c.cc === 'TR' ? c.name : `${c.name}, ${c.country}`);
export function search(cities, q, n = 8) {
  const f = fold(q.split(',')[0].trim()); if (!f) return cities.filter((c) => c.cc === 'TR').slice(0, n);
  const a = [], b = [], d = [], x = [];
  for (const c of cities) { // liste nüfusa göre sıralı
    if (c.key[0] === f || c.key[1] === f) a.push(c); else if (c.key[0].startsWith(f) || c.key[1].startsWith(f)) b.push(c); else if (c.key[2].startsWith(f) || (f.length > 2 && fold(c.country).startsWith(f))) d.push(c); else if (f.length > 3 && c.cc === 'TR' && c.key[0].includes(f)) x.push(c);
  }
  const tr = (l) => [...l.filter((c) => c.cc === 'TR'), ...l.filter((c) => c.cc !== 'TR')];
  return [...a, ...tr(b), ...x, ...tr(d)].slice(0, n);
}
// Yazılan ad tek bir yeri gösteriyorsa onu, birden çok yer olabilirse 'many', yoksa null döndürür
export function exact(cities, q) {
  const [n, r] = q.split(',').map((x) => fold(x.trim())); if (!n) return null;
  let h = cities.filter((c) => c.key[0] === n || c.key[1] === n); if (r) h = h.filter((c) => c.key[2] === r || fold(c.country) === r);
  if (h.length < 2) return h[0] || null; h.sort((a, b) => b.pop - a.pop); const abroad = h[0].cc !== 'TR' && h.some((c) => c.cc === 'TR'); return !abroad && h[0].pop >= 50000 && h[0].pop >= h[1].pop * 8 ? h[0] : 'many';
}
export function nearest(cities, lat, lon) {
  let best = null, bd = 1e9; const k = Math.cos((lat * Math.PI) / 180);
  for (const c of cities) { let dx = Math.abs(c.lon - lon); if (dx > 180) dx = 360 - dx; const d = (c.lat - lat) ** 2 + (dx * k) ** 2; if (d < bd) { bd = d; best = c; } }
  return best;
}
