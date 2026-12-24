// Gökyüzü hesapları. Ekranla ilgili hiçbir şey içermez; Node ile de test edilir.
// Dünya eksenleri: x = doğu, y = yukarı, z = güney.
const A = () => globalThis.Astronomy;
export const RAD = Math.PI / 180;
const AU_KM = 149597870.7;

export const BODIES = [
  { id: 'Sun', name: 'Güneş', km: 695700, color: [1, 0.96, 0.9] },
  { id: 'Moon', name: 'Ay', km: 1737.4, color: [1, 0.97, 0.92] },
  { id: 'Mercury', name: 'Merkür', km: 2439.7, color: [1, 0.93, 0.85] },
  { id: 'Venus', name: 'Venüs', km: 6051.8, color: [1, 0.98, 0.92] },
  { id: 'Mars', name: 'Mars', km: 3389.5, color: [1, 0.62, 0.38] },
  { id: 'Jupiter', name: 'Jüpiter', km: 69911, color: [1, 0.94, 0.84] },
  { id: 'Saturn', name: 'Satürn', km: 58232, color: [1, 0.9, 0.7] },
  { id: 'Uranus', name: 'Uranüs', km: 25362, color: [0.72, 0.93, 1] },
  { id: 'Neptune', name: 'Neptün', km: 24622, color: [0.55, 0.72, 1] },
];

// Atmosferin ışığı kırması: gerçek yükseklik (derece) -> eklenecek derece (Saemundsson)
export function refraction(alt) {
  const h = Math.max(alt, -1);
  let r = 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD) / 60;
  if (alt < -1) r *= (alt + 90) / 89;
  return r;
}
export function dirFromAltAz(alt, az) {
  const c = Math.cos(alt * RAD);
  return [c * Math.sin(az * RAD), Math.sin(alt * RAD), -c * Math.cos(az * RAD)];
}
export function altAzFromDir([x, y, z]) {
  return { alt: Math.asin(Math.max(-1, Math.min(1, y))) / RAD, az: (Math.atan2(x, -z) / RAD + 360) % 360 };
}
export function apparent(dir) {
  const { alt, az } = altAzFromDir(dir);
  return dirFromAltAz(alt + refraction(alt), az);
}
export const eqToVec = (raDeg, dec) => {
  const c = Math.cos(dec * RAD);
  return [c * Math.cos(raDeg * RAD), c * Math.sin(raDeg * RAD), Math.sin(dec * RAD)];
};
// m: satır öncelikli 3x3
export const mul = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
export const mulT = (m, v) => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// J2000 ekvator koordinatlarından bu yer ve andaki dünya eksenlerine dönüşüm
// (presesyon, nütasyon ve yıldız zamanı dahil)
export function skyMatrix(time, observer) {
  const r = A().Rotation_EQJ_HOR(time, observer).rot; // kuzey, batı, yukarı
  const n = [r[0][0], r[1][0], r[2][0]], w = [r[0][1], r[1][1], r[2][1]], u = [r[0][2], r[1][2], r[2][2]];
  return [-w[0], -w[1], -w[2], u[0], u[1], u[2], -n[0], -n[1], -n[2]];
}

export function computeSky(date, lat, lon) {
  const X = A();
  const time = X.MakeTime(date), obs = new X.Observer(lat, lon, 0);
  const m = skyMatrix(time, obs);
  const sunGeo = X.GeoVector('Sun', time, true);
  const bodies = {};
  for (const b of BODIES) {
    const eq = X.Equator(b.id, time, obs, true, true);
    const hor = X.Horizon(time, obs, eq.ra, eq.dec);
    const j = X.Equator(b.id, time, obs, false, true);
    const ill = X.Illumination(b.id, time);
    // cisimden Güneş'e yön: faz ve gölge için
    const g = b.id === 'Sun' ? null : X.GeoVector(b.id, time, true);
    const toSun = g ? mul(m, norm([sunGeo.x - g.x, sunGeo.y - g.y, sunGeo.z - g.z])) : [0, 1, 0];
    // cismin kendi eksenleri: Ay'ın hangi yüzünün göründüğü, bantların eğimi
    const ax = X.RotationAxis(b.id, time);
    const pole = norm([ax.north.x, ax.north.y, ax.north.z]);
    const a0 = ax.ra * 15 * RAD, W = ax.spin * RAD;
    const q = [-Math.sin(a0), Math.cos(a0), 0], p = cross(pole, q);
    const px = q.map((v, i) => v * Math.cos(W) + p[i] * Math.sin(W));
    const py = cross(pole, px);
    const app = hor.altitude + refraction(hor.altitude);
    bodies[b.id] = {
      ...b, alt: app, trueAlt: hor.altitude, az: hor.azimuth, dir: dirFromAltAz(app, hor.azimuth),
      ra: j.ra, dec: j.dec, dist: eq.dist, mag: ill.mag, lit: ill.phase_fraction,
      angle: Math.asin(b.km / (eq.dist * AU_KM)), toSun,
      axes: [mul(m, px), mul(m, py), mul(m, pole)],
      con: X.Constellation(j.ra, j.dec).symbol,
    };
  }
  // Jüpiter'in dört büyük uydusu
  const jv = X.GeoVector('Jupiter', time, true);
  const jm = X.JupiterMoons(time.AddDays(-bodies.Jupiter.dist / 173.1446));
  const moons = [['io', 'Io', 5], ['europa', 'Europa', 5.3], ['ganymede', 'Ganymede', 4.6], ['callisto', 'Callisto', 5.7]].map(([k, name, mag]) => {
    const s = jm[k];
    return { name, mag, dir: apparent(mul(m, norm([jv.x + s.x, jv.y + s.y, jv.z + s.z]))) };
  });
  const z = mulT(m, [0, 1, 0]);
  const zra = ((Math.atan2(z[1], z[0]) / RAD + 360) % 360) / 15;
  return {
    date, lat, lon, matrix: m, bodies, moons,
    moonPhase: X.MoonPhase(time),
    zenith: X.Constellation(zra, Math.asin(z[2]) / RAD).symbol,
  };
}

export function phaseName(deg) {
  if (deg < 6 || deg > 354) return 'Yeni ay';
  if (deg < 84) return 'Büyüyen hilal';
  if (deg < 96) return 'İlk dördün';
  if (deg < 174) return 'Büyüyen şişkin ay';
  if (deg <= 186) return 'Dolunay';
  if (deg < 264) return 'Küçülen şişkin ay';
  if (deg <= 276) return 'Son dördün';
  return 'Küçülen hilal';
}

// Ana en yakın karanlık: dakika olarak uzaklığı (en çok ±12 saat). Önce izleyen akşam, o uzaksa önceki gece.
export function nightOffset(date, lat, lon) {
  const X = A(), obs = new X.Observer(lat, lon, 0), t0 = X.MakeTime(date), min = (t) => (t.date - date) / 60000;
  for (const h of [-18, -12, -6]) {
    const dusk = X.SearchAltitude('Sun', obs, -1, t0, 0.5, h);
    if (dusk) return Math.min(720, Math.round(min(dusk)) + 30);
    const dawn = X.SearchAltitude('Sun', obs, 1, t0, -0.5, h);
    if (dawn) return Math.max(-720, Math.round(min(dawn)) - 30);
  }
  return null;
}

// Göze görünen parlaklık: ufka yaklaşan ışık atmosferde söner. Katsayı çizimdekiyle aynı (shaders.js, extinct).
const seen = (mag, s) => mag + 0.103 * (1 / (s + 0.025 * Math.exp(-11 * s)) - 1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// O an ufkun üstünde göze en parlak görünen cisim. stars parlaktan söneğe sıralıdır.
export function brightest(sky, stars, noSun) {
  const B = sky.bodies; let best = null;
  const test = (mag, dir, o) => { if (dir[1] <= 0) return; const v = seen(mag, dir[1]); if (!best || v < best.seen) best = { ...o, seen: v, ...altAzFromDir(dir) }; };
  for (const b of Object.values(B)) {
    if (b.id === 'Sun' && noSun) continue;
    if (b.id === 'Moon' && dot(b.dir, B.Sun.dir) > Math.cos(7 * RAD)) continue; // Güneş'e bu kadar yakın Ay görülmez
    test(b.mag, b.dir, { kind: 'body', id: b.id, name: b.name });
  }
  for (const s of stars) {
    if (best && s.mag - 0.3 > best.seen) break; // Alfa Erboğa gözle ayrılmayan bir çift: katalogda iki yıldız, gökte tek ışık (−0,27)
    test(s.name === 'Alfa Erboğa' ? -0.27 : s.mag, apparent(mul(sky.matrix, s.vec)), { kind: 'star', i: s.i, name: starTitle(s) });
  }
  return best;
}
// O gecenin (Güneş ufkun 6° altındayken) en parlak cismi ve en iyi göründüğü an
export function nightBest(date, lat, lon, stars) {
  const n = nightOffset(date, lat, lon); if (n === null) return null; let best = null;
  for (const step of [15, -15]) for (let t = step > 0 ? n : n - 15; Math.abs(t) <= 720; t += step) {
    const s = computeSky(new Date(date.getTime() + t * 60000), lat, lon); if (s.bodies.Sun.alt > -6) break;
    const b = brightest(s, stars); if (b && (!best || b.seen < best.seen)) best = { ...b, offset: t };
  }
  return best;
}

const DIRS = ['kuzeyde', 'kuzeydoğuda', 'doğuda', 'güneydoğuda', 'güneyde', 'güneybatıda', 'batıda', 'kuzeybatıda'];
export const compass = (az) => DIRS[Math.round(az / 45) % 8];

// --- Yerel saat <-> UTC. Tarihsel yaz saati kuralları tarayıcının saat dilimi veritabanından gelir.
const fmts = {};
export function tzOffsetMs(ms, tz) {
  const f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }));
  const p = {};
  for (const x of f.formatToParts(ms)) p[x.type] = +x.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
export function localToUtc(y, mo, d, h, mi, tz) {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let t = wall - tzOffsetMs(wall, tz);
  t = wall - tzOffsetMs(t, tz);
  return new Date(t);
}
export function offsetLabel(date, tz) {
  const m = Math.round(tzOffsetMs(date.getTime(), tz) / 60000), a = Math.abs(m);
  return 'UTC' + (m < 0 ? '−' : '+') + Math.floor(a / 60) + (a % 60 ? ':' + String(a % 60).padStart(2, '0') : '');
}

export const CON = {
  And: 'Andromeda', Ant: 'Pompa', Aps: 'Cennetkuşu', Aqr: 'Kova', Aql: 'Kartal', Ara: 'Sunak', Ari: 'Koç', Aur: 'Arabacı', Boo: 'Çoban',
  Cae: 'Çelikkalem', Cam: 'Zürafa', Cnc: 'Yengeç', CVn: 'Av Köpekleri', CMa: 'Büyük Köpek', CMi: 'Küçük Köpek', Cap: 'Oğlak', Car: 'Karina',
  Cas: 'Kraliçe (Cassiopeia)', Cen: 'Erboğa', Cep: 'Kral (Cepheus)', Cet: 'Balina', Cha: 'Bukalemun', Cir: 'Pergel', Col: 'Güvercin',
  Com: 'Berenis’in Saçı', CrA: 'Güney Tacı', CrB: 'Kuzey Tacı', Crv: 'Karga', Crt: 'Kupa', Cru: 'Güneyhaçı', Cyg: 'Kuğu', Del: 'Yunus',
  Dor: 'Kılıçbalığı', Dra: 'Ejderha', Equ: 'Tay', Eri: 'Irmak', For: 'Ocak', Gem: 'İkizler', Gru: 'Turna', Her: 'Herkül', Hor: 'Saat',
  Hya: 'Suyılanı', Hyi: 'Küçük Suyılanı', Ind: 'Hintli', Lac: 'Kertenkele', Leo: 'Aslan', LMi: 'Küçük Aslan', Lep: 'Tavşan', Lib: 'Terazi',
  Lup: 'Kurt', Lyn: 'Vaşak', Lyr: 'Çalgı', Men: 'Masa', Mic: 'Mikroskop', Mon: 'Tekboynuz', Mus: 'Sinek', Nor: 'Gönye', Oct: 'Oktant',
  Oph: 'Yılancı', Ori: 'Avcı (Orion)', Pav: 'Tavus', Peg: 'Kanatlı At', Per: 'Kahraman', Phe: 'Anka', Pic: 'Ressam', Psc: 'Balıklar',
  PsA: 'Güneybalığı', Pup: 'Pupa', Pyx: 'Pusula', Ret: 'Ağcık', Sge: 'Okçuk', Sgr: 'Yay', Sco: 'Akrep', Scl: 'Yontucu', Sct: 'Kalkan',
  Ser: 'Yılan', Sex: 'Altılık', Tau: 'Boğa', Tel: 'Teleskop', Tri: 'Üçgen', TrA: 'Güneyüçgeni', Tuc: 'Tukan', UMa: 'Büyük Ayı',
  UMi: 'Küçük Ayı', Vel: 'Yelken', Vir: 'Başak', Vol: 'Uçanbalık', Vul: 'Tilkicik',
};
const TR_STAR = { Polaris: 'Kutup Yıldızı', Sirius: 'Akyıldız (Sirius)', 'Rigil Kentaurus': 'Alfa Erboğa', Alcyone: 'Alcyone (Ülker)' };
const GREEK = { Alp: 'α', Bet: 'β', Gam: 'γ', Del: 'δ', Eps: 'ε', Zet: 'ζ', Eta: 'η', The: 'θ', Iot: 'ι', Kap: 'κ', Lam: 'λ', Mu: 'μ', Nu: 'ν', Xi: 'ξ', Omi: 'ο', Pi: 'π', Rho: 'ρ', Sig: 'σ', Tau: 'τ', Ups: 'υ', Phi: 'φ', Chi: 'χ', Psi: 'ψ', Ome: 'ω' };

export function parseStars(csv, year = 2000) {
  const L = csv.split('\n'), n = L.length - 1, stars = new Array(n), dy = year - 2000;
  for (let i = 0; i < n; i++) {
    const f = L[i + 1].split(',');
    let ra = +f[0], dec = +f[1];
    const s = { i, ra, dec, pr: +f[2] || 0, pd: +f[3] || 0, mag: +f[4], ci: +f[5], ly: +f[6] || 0, con: f[9], spect: f[10] };
    s.name = TR_STAR[f[7]] || f[7];
    if (f[8]) {
      const [g, k] = f[8].split('-');
      s.des = (GREEK[g] || g) + (k || '');
    }
    s.vec = starVec(s, dy);
    stars[i] = s;
  }
  return stars;
}
// Yıldızın öz hareketi (mas/yıl) işlenmiş yönü
export function starVec(s, dy) {
  const dec = s.dec + (s.pd * dy) / 3.6e6;
  return eqToVec(s.ra + (s.pr * dy) / 3.6e6 / Math.cos(s.dec * RAD), dec);
}
export const starTitle = (s) => s.name || (s.des ? `${s.des} ${CON[s.con] || ''}`.trim() : 'Adsız yıldız');

// B−V renk ölçüsü -> sıcaklık -> doğrusal RGB
export function starColor(bv) {
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), k = Math.max(1500, Math.min(30000, t)) / 100;
  let r = k <= 66 ? 255 : 329.7 * (k - 60) ** -0.1332;
  let g = k <= 66 ? 99.47 * Math.log(k) - 161.12 : 288.12 * (k - 60) ** -0.0755;
  let b = k >= 66 ? 255 : k <= 19 ? 0 : 138.52 * Math.log(k - 10) - 305.04;
  const c = [r, g, b].map((v) => (Math.max(0, Math.min(255, v)) / 255) ** 2.2);
  const mx = Math.max(...c);
  return c.map((v) => v / mx);
}
