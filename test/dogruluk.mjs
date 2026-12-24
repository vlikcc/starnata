// Konumları bağımsız kaynaklarla karşılaştırır: node test/dogruluk.mjs
//  - Güneş, Ay, gezegenler: NASA JPL Horizons
//  - Yıldızlar: ABD Deniz Gözlemevi (USNO) gök seyrüsefer servisi
import fs from 'fs'; import vm from 'vm';
const root = new URL('../site/', import.meta.url);
vm.runInThisContext('var self=globalThis,window=globalThis;' + fs.readFileSync(new URL('vendor/astronomy.browser.min.js', root), 'utf8'));
const a = await import(new URL('js/astro.js', root));
const CASES = [
  ['İstanbul', 41.014, 28.95, '1968-07-21T20:15:00Z'], ['İzmir', 38.413, 27.138, '1992-03-14T01:25:00Z'],
  ['Sidney', -33.868, 151.207, '2005-12-01T11:40:00Z'], ['Reykjavik', 64.135, -21.895, '2021-02-10T23:05:00Z'], ['Quito', -0.23, -78.525, '1935-10-08T06:30:00Z'],
];
const ID = { Sun: 10, Moon: 301, Mercury: 199, Venus: 299, Mars: 499, Jupiter: 599, Saturn: 699, Uranus: 799, Neptune: 899 };
const sep = (u, v) => Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])) / a.RAD * 60;
const csv = fs.readFileSync(new URL('data/stars.csv', root), 'utf8');
let worstP = 0, worstS = 0, nP = 0, nS = 0, dm = 0;
const get = (u) => fetch(u, { signal: AbortSignal.timeout(15000) });
const CX = CASES.map(([name, lat, lon, iso]) => ({ name, lat, lon, iso, date: new Date(iso), sky: a.computeSky(new Date(iso), lat, lon) }));
// İki kaynak aynı anda sorgulanır; her sunucuya yine tek tek istek gider (JPL'nin kuralı)
async function planets() {
  for (const { name, lat, lon, iso, date, sky } of CX) {
    const jd = date / 864e5 + 2440587.5, out = [];
    for (const [id, code] of Object.entries(ID)) {
      const q = new URLSearchParams({ format: 'text', COMMAND: `'${code}'`, OBJ_DATA: 'NO', EPHEM_TYPE: 'OBSERVER', CENTER: "'coord@399'", COORD_TYPE: 'GEODETIC', SITE_COORD: `'${lon},${lat},0'`, TLIST: `'${jd.toFixed(8)}'`, QUANTITIES: "'4,9'", CSV_FORMAT: 'YES', ANG_FORMAT: 'DEG', APPARENT: 'AIRLESS' });
      const t = await (await get('https://ssd.jpl.nasa.gov/api/horizons.api?' + q)).text();
      const row = t.split('$$SOE')[1]?.split('$$EOE')[0].trim().split(',').map((x) => x.trim());
      if (!row) { console.log('Horizons yanıtı yok', id, t.slice(0, 300)); continue; }
      const mag = +row[5], b = sky.bodies[id], s = sep(a.dirFromAltAz(+row[4], +row[3]), a.dirFromAltAz(b.trueAlt, b.az));
      worstP = Math.max(worstP, s); nP++; if (id !== 'Sun' && isFinite(mag)) dm = Math.max(dm, Math.abs(mag - b.mag));
      out.push(`${b.name} ${s.toFixed(2)}′`);
    }
    console.log(`${name} ${iso}\n   ${out.join('  ')}`);
  }
}
async function starsCheck() {
  for (const { name, lat, lon, iso, date, sky } of CX) {
    const j = await (await get(`https://aa.usno.navy.mil/api/celnav?date=${iso.slice(0, 10)}&time=${iso.slice(11, 16)}&coords=${lat},${lon}`)).json().catch(() => null);
    const by = {}, so = []; for (const s of a.parseStars(csv, date.getUTCFullYear())) { const n = csvName[s.i]; if (n) by[n] = s; }
    for (const d of j?.properties?.data || []) {
      const s = by[d.object.toLowerCase()]; if (!s) continue; // gezegenler ve Koç noktası atlanır
      const x = sep(a.mul(sky.matrix, s.vec), a.dirFromAltAz(d.almanac_data.hc, d.almanac_data.zn)); worstS = Math.max(worstS, x); nS++; so.push(x);
    }
    console.log(`${name} yıldızları: ${so.length}, en büyük fark ${so.length ? Math.max(...so).toFixed(2) + '′' : 'veri yok'}`);
  }
}
const csvName = csv.split('\n').slice(1).map((l) => l.split(',')[7].toLowerCase());
await Promise.all([planets(), starsCheck()]);
console.log(`\nGezegen/Ay/Güneş: ${nP} karşılaştırma, en büyük fark ${worstP.toFixed(2)}′ (yay dakikası), parlaklık farkı en çok ${dm.toFixed(2)} kadir`);
console.log(`Yıldız: ${nS} karşılaştırma, en büyük fark ${worstS.toFixed(2)}′`);
