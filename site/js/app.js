import * as THREE from '../vendor/three.module.min.js';
import { Sky } from './sky.js';
import * as A from './astro.js';
import { parseCities, search, exact, cityLabel, nearest } from './places.js';

const $ = (id) => document.getElementById(id);
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const IST = { name: 'İstanbul', prov: '', cc: 'TR', country: 'Türkiye', lat: 41.014, lon: 28.95, tz: 'Europe/Istanbul' };
const NF = (n, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null)); return e; };

let sky, stars = [], cities = [], place = null, birth = null, offset = 0, playing = false, ready = false, lastKey = '';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- form
$('f-month').append(el('option', { value: '', textContent: 'Ay', disabled: true, selected: true }), ...MONTHS.map((m, i) => el('option', { value: i + 1, textContent: m })));
const formState = () => ({ d: $('f-day').value, m: $('f-month').value, y: $('f-year').value, t: $('f-time').value, u: $('f-unknown').checked, p: $('f-place').value, place, lat: $('f-lat').value, lon: $('f-lon').value, co: !$('coords').hidden, open: document.body.classList.contains('result'), offset });
function fill(s) {
  if (!s) return; $('f-day').value = s.d || ''; $('f-month').value = s.m || ''; $('f-year').value = s.y || ''; if (s.t) $('f-time').value = s.t; $('f-unknown').checked = !!s.u; $('f-time').disabled = !!s.u;
  $('f-place').value = s.p || ''; place = s.place || null; $('f-lat').value = s.lat || ''; $('f-lon').value = s.lon || ''; coords(!!s.co);
}
const remember = () => { try { localStorage.setItem('gokyuzu', JSON.stringify(formState())); } catch {} };
function coords(on) { $('coords').hidden = !on; $('f-place').hidden = on; $('coords-toggle').textContent = on ? 'Şehir adıyla gir' : 'Enlem ve boylamla gir'; }
$('coords-toggle').onclick = () => coords($('coords').hidden);
$('f-unknown').onchange = (e) => { $('f-time').disabled = e.target.checked; if (e.target.checked) $('f-time').value = '22:00'; };
$('f-day').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, ''); if (e.target.value.length === 2) $('f-month').focus(); };
$('f-year').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, ''); };

const list = $('places'), box = $('f-place'); let hits = [], cur = -1;
function openList() { hits = search(cities, box.value); cur = -1; list.replaceChildren(...hits.map((c, i) => { const li = el('li', { id: 'pl' + i, role: 'option', textContent: c.name }, el('small', { textContent: c.sub })); li.onpointerdown = (e) => { e.preventDefault(); choose(c); }; return li; })); show(hits.length > 0); }
function show(on) { list.hidden = !on; box.setAttribute('aria-expanded', on); if (!on) box.removeAttribute('aria-activedescendant'); }
function choose(c) { place = c; box.value = cityLabel(c); show(false); }
box.oninput = () => { place = null; openList(); };
box.onfocus = () => { box.select(); openList(); };
box.onblur = () => { show(false); if (!place && box.value.trim()) { const h = exact(cities, box.value); if (h && h !== 'many') choose(h); } };
box.onkeydown = (e) => {
  if (e.key === 'Escape') return show(false); if (e.key === 'Enter' && !list.hidden && !place) { e.preventDefault(); return choose(hits[Math.max(0, cur)]); }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); if (list.hidden) openList(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
  [...list.children].forEach((li, i) => { li.setAttribute('aria-selected', i === cur); if (i === cur) { li.scrollIntoView({ block: 'nearest' }); box.setAttribute('aria-activedescendant', li.id); } });
};

function read() {
  const d = +$('f-day').value, m = +$('f-month').value, y = +$('f-year').value, [h, mi] = ($('f-time').value || '').split(':').map(Number);
  if (!d || !m || !y) return ['Doğum tarihini gün, ay ve yıl olarak gir.', d ? (m ? 'f-year' : 'f-month') : 'f-day'];
  if (y < 1900 || y > 2099) return ['Yıl 1900 ile 2099 arasında olmalı.', 'f-year'];
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return [`${MONTHS[m - 1]} ${y} ayında ${d}. gün yok.`, 'f-day'];
  if (Number.isNaN(h) || h === undefined) return ['Doğum saatini gir ya da “Saatimi bilmiyorum” kutusunu işaretle.', 'f-time'];
  let p = place;
  if (!$('coords').hidden) {
    const lat = parseFloat($('f-lat').value.replace(',', '.')), lon = parseFloat($('f-lon').value.replace(',', '.'));
    if (!(Math.abs(lat) <= 90)) return ['Enlem −90 ile 90 arasında bir sayı olmalı.', 'f-lat']; if (!(Math.abs(lon) <= 180)) return ['Boylam −180 ile 180 arasında bir sayı olmalı.', 'f-lon'];
    const n = nearest(cities, lat, lon) || IST; p = { name: `${n.name} yakını`, prov: '', cc: 'TR', lat, lon, tz: n.tz };
  } else if (!p) { p = exact(cities, box.value); if (p === 'many') return [`Birden fazla “${box.value.trim()}” var. Listeden doğru ili seç.`, 'f-place']; if (!p) return [box.value.trim() ? `“${box.value.trim()}” listede yok. Listeden yakındaki daha büyük bir yeri seç; 50 km’lik fark gökyüzünü yarım dereceden az değiştirir.` : 'Doğum yerini gir. Gökyüzü yere göre değişir.', 'f-place']; choose(p); }
  return { date: A.localToUtc(y, m, d, h, mi, p.tz), place: p, unknown: $('f-unknown').checked, year: y };
}
$('form').onsubmit = (e) => { e.preventDefault(); if (!ready) return; const r = read(); if (Array.isArray(r)) { $('err').textContent = r[0]; $(r[1]).focus(); return; } $('err').textContent = ''; document.activeElement?.blur(); remember(); reveal(r); };

// ---------- sonuç
const now = () => new Date(birth.date.getTime() + offset * 60000);
const fmt = (d, o) => new Intl.DateTimeFormat('tr-TR', { timeZone: birth.place.tz, ...o }).format(d);
const hm = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
function setTime(min, ui = true, live) { offset = min; sky.setSky(A.computeSky(now(), birth.place.lat, birth.place.lon)); if (ui) refresh(live); }

function reveal(r, instant) {
  birth = r; offset = 0; sky.setYear(r.year); sky.place = r.place.name; sky.sel = null; sky.selCon = null; $('card').hidden = true; stopPlay(); setLayer('day', false); setLayer('ground', true); setMode('sky'); sky.dimTo = 1;
  document.body.className = 'result'; $('intro').hidden = true; for (const k of ['head', 'side', 'dock']) $(k).hidden = false;
  $('h-date').textContent = fmt(r.date, { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }) + ', ' + fmt(r.date, hm);
  const p = r.place; $('h-place').textContent = `${cityLabel(p)}. ${NF(Math.abs(p.lat), 2)}° ${p.lat < 0 ? 'G' : 'K'}, ${NF(Math.abs(p.lon), 2)}° ${p.lon < 0 ? 'B' : 'D'}. Yerel saat ${A.offsetLabel(r.date, p.tz)}.`;
  setTime(0); track(); const s = sky.data, sun = s.bodies.Sun.alt; if (innerWidth < 860) shut(true);
  birth.night = sun > 0 ? A.nightBest(r.date, p.lat, p.lon, stars) : null; lastKey = ''; refresh();
  // en güzel yöne bak: o anın en parlak cismi (Güneş dışında), Ay ya da parlak gezegen, yoksa Samanyolu'nun yüksek olduğu güney
  const top = A.brightest(s, stars, true), cand = top && top.alt > 5 && top.alt < 78 ? top : ['Moon', 'Jupiter', 'Venus', 'Saturn', 'Mars'].map((k) => s.bodies[k]).filter((b) => b.alt > 8 && b.alt < 62)[0];
  const az = cand ? cand.az : p.lat < 0 ? 0 : 180, tall = innerHeight > innerWidth; sky.anim = null; sky.focus = false; Object.assign(sky.view, { az, alt: Math.max(tall ? 15 : 19, cand ? cand.alt - (tall ? 24 : 16) : 0), fov: 72, dist: 0, depth: 0 }); // yüksekteyse bakışı kaldır, kadrajda kalsın
  const day = sun > -6; $('note').hidden = true; clearTimeout(reveal.t);
  const settle = () => {
    if (day) { note(sun > -0.8 ? `Doğduğunda gündüzdü, Güneş ${Math.max(0, Math.round(sun))}° yüksekteydi. Yıldızlar yine buradaydı; görebilmen için gün ışığını kaldırdım.${r.night ? ` O gecenin en parlak gök cismi: ${r.night.name}.` : ''}` : 'Doğduğunda alacakaranlıktı. Yıldızlar seçilsin diye kalan gün ışığını kaldırdım.', true); }
    else if (r.unknown) note('Saat bilinmediği için o akşam 22:00’yi gösteriyorum. Alttaki çubukla gecenin tamamını gezebilirsin.');
  };
  if (day) { sky.show.day = true; sky.lv.day = 1; }
  if (instant || calm) { if (day) { sky.show.day = false; sky.lv.day = 0; } settle(); return; }
  sky.bright = null; spin = { t: 0, from: 300, ms: 3200, done: () => { if (day) reveal.t = setTimeout(() => { if (!$('dock').dataset.day) sky.show.day = false; settle(); }, 900); else settle(); } };
}
let spin = null;
function note(t, night) { $('note').firstElementChild.textContent = t; $('to-night').hidden = !night; $('note').hidden = false; if (innerWidth < 860) shut(true); }
$('to-night').onclick = () => { const n = A.nightOffset(birth.date, birth.place.lat, birth.place.lon); $('note').hidden = true; if (n === null) return note('O tarihte bu enlemde gökyüzü hiç tam kararmıyordu.'); glide(n); };
function glide(to, done) { const from = offset; stopPlay(); if (calm) { setTime(to); done && done(); return; } spin = { t: 0, a: from, b: to, ms: 1800, done }; }

const where = (b) => (b.alt > 0 ? `${A.compass(b.az)}, ${Math.round(b.alt)}° yüksekte` : 'ufkun altında');
function moonIcon(b, waxing) { // Ay evresi simgesi
  const c = el('canvas', { width: 64, height: 64 }), g = c.getContext('2d'), k = Math.cos(Math.acos(1 - 2 * b.lit)); const south = birth.place.lat < 0; g.translate(32, 32); if (waxing === south) g.scale(-1, 1);
  g.fillStyle = '#253344'; g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fill(); g.fillStyle = '#f4efe4'; g.beginPath(); g.arc(0, 0, 26, -Math.PI / 2, Math.PI / 2); g.ellipse(0, 0, Math.abs(k) * 26, 26, 0, Math.PI / 2, -Math.PI / 2, k > 0); g.fill(); return c;
}
const DOT = { Sun: ['#ffe9b8', 20], Mercury: ['#cfc4b4', 9], Venus: ['#fff6dd', 14], Mars: ['#e8794a', 11], Jupiter: ['#efd9b6', 17], Saturn: ['#e6cd92', 15], Uranus: ['#a9e3ea', 10], Neptune: ['#7fa8f0', 10] };
function row(b, icon, sub) { const x = el('button', { type: 'button', className: b.alt > 0 ? '' : 'low' }, icon, el('span', {}, el('b', { textContent: b.name }), el('small', { textContent: sub }))); x.onclick = () => { select({ kind: 'body', id: b.id }, true); if (innerWidth < 860) shut(true); }; return x; }
const dot = (id) => { const i = el('i'); i.style.cssText = `width:${DOT[id][1]}px;height:${DOT[id][1]}px;background:${DOT[id][0]}`; return i; };
const star0 = () => { const i = el('i'); i.style.cssText = 'width:9px;height:9px;background:#e4ecff'; return i; };
function ageStar() { // ışığı kişiyle yaşıt yıldız
  const age = (Date.now() - birth.date) / 31557600000; if (age < 4.2) return null; const L = stars.filter((s) => s.mag < 6.2 && s.ly && (s.name || s.des) && !/ [B-D]$/.test(s.name));
  const near = L.filter((s) => Math.abs(s.ly - age) < Math.max(0.6, age * 0.025)).sort((a, b) => a.mag - (a.name ? 1 : 0) - b.mag + (b.name ? 1 : 0))[0]; return near || L.sort((a, b) => Math.abs(a.ly - age) - Math.abs(b.ly - age))[0];
}
function refresh(live) { // akış sırasında listeyi saniyede birkaç kez yenile
  if (live && performance.now() - (refresh.t || 0) < 220) { $('t').value = offset; return; } refresh.t = performance.now();
  const s = sky.data, B = s.bodies, P = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'].map((k) => B[k]), up = P.filter((b) => b.alt > 0).sort((a, b) => a.mag - b.mag), low = P.filter((b) => b.alt <= 0);
  $('t').value = offset; $('reset').disabled = offset === 0; $('t-out').textContent = fmt(now(), { day: 'numeric', month: 'short', ...hm }).replace(' ', ' ');
  $('t').setAttribute('aria-valuetext', $('t-out').textContent);
  const hi = sky.bright = A.brightest(s, stars), isHi = (b) => hi && hi.kind === 'body' && hi.id === b.id; $('h-bright').textContent = hi ? `En parlak gök cismi: ${hi.name}` : ''; $('h-bright').onclick = () => select(hi, true);
  const k = [birth.date.getTime(), birth.place.lat, Math.round(offset / 4), playing, hi && hi.name].join(); if (k === lastKey) { if (sky.sel) card(); return; } lastKey = k;
  const faint = (b) => (b.mag > 5.8 ? ', dürbünle görünür' : ''), body = $('side-body'), top = body.scrollTop, star = refresh.age?.k === birth.date.getTime() ? refresh.age.s : (refresh.age = { k: birth.date.getTime(), s: ageStar() }).s;
  const line = (b) => (b.id === 'Moon' ? row(b, moonIcon(b, s.moonPhase < 180), `${A.phaseName(s.moonPhase)}, %${Math.round(b.lit * 100)} aydınlık; ${where(b)}`) : row(b, dot(b.id), where(b) + faint(b)));
  const kids = [];
  if (hi) { // en parlak cisim başta durur, aşağıda yinelenmez
    const x = hi.kind === 'body' ? line(B[hi.id]) : row({ ...hi, id: null }, star0(), where(hi)); x.className = 'top'; x.querySelector('b').prepend(el('em', { textContent: 'En parlak gök cismi' })); x.onclick = () => { select(hi, true); if (innerWidth < 860) shut(true); }; kids.push(x);
    const n = birth.night; if (n && isHi(B.Sun)) { const y = row(n, n.kind === 'star' ? star0() : n.id === 'Moon' ? moonIcon(B.Moon, s.moonPhase < 180) : dot(n.id), `Saat ${fmt(new Date(birth.date.getTime() + n.offset * 60000), hm)} sularında ${where(n)}`); y.className = 'top'; y.querySelector('b').prepend(el('em', { textContent: 'O gecenin en parlağı' })); y.onclick = () => { $('note').hidden = true; if (innerWidth < 860) shut(true); glide(n.offset, () => select(n, true)); }; kids.push(y); }
  }
  kids.push(...[B.Moon, B.Sun, ...up].filter((b) => !isHi(b)).map(line), el('p', { textContent: `Tam tependeki takımyıldız: ${A.CON[s.zenith]}` }));
  if (low.length) { const d = el('div', { className: 'lows' }, el('span', { textContent: 'Ufkun altında kalanlar' })); for (const b of low) { const x = el('button', { type: 'button' }, dot(b.id), b.name); x.onclick = () => { select({ kind: 'body', id: b.id }, true); if (innerWidth < 860) shut(true); }; d.append(x); } kids.push(d); };
  if (star) { const b = el('button', { type: 'button', className: 'age' }, el('span', {}, el('b', { textContent: `Işığı seninle yaşıt: ${A.starTitle(star)}` }), el('small', { textContent: `Yaklaşık ${NF(star.ly)} ışık yılı uzakta. Bugün gördüğün ışığı, sen doğduğun sıralarda yola çıktı.` }))); b.onclick = () => { select({ kind: 'star', i: star.i }, true); if (innerWidth < 860) shut(true); }; kids.push(b); }
  body.replaceChildren(...kids); body.scrollTop = top; if (sky.sel) card();
}
function track() { // çubuğun rengi: gecesi ve gündüzüyle o 24 saat
  const stops = [], X = globalThis.Astronomy, obs = new X.Observer(birth.place.lat, birth.place.lon, 0); for (let i = 0; i <= 48; i++) { const t = X.MakeTime(new Date(birth.date.getTime() + (i / 48 - 0.5) * 864e5)), e = X.Equator('Sun', t, obs, true, true), h = X.Horizon(t, obs, e.ra, e.dec).altitude; stops.push((h > 5 ? '#6fb0dd' : h > -1 ? '#e9b29a' : h > -7 ? '#7a6c9a' : h > -14 ? '#243d66' : '#0c1a30') + ' ' + (i / 48 * 100).toFixed(1) + '%'); }
  $('t').style.setProperty('--track', `linear-gradient(90deg,${stops.join(',')})`);
}

// ---------- seçim kartı
function select(o, fly) {
  sky.sel = o; if (!o || fly) sky.focus = !!o; /* listeden seçilen cisim panellerin boş bıraktığı alanın ortasına gelsin */ if (!o) { sky.selCon = null; $('card').hidden = true; return; }
  const b = o.kind === 'body' ? sky.data.bodies[o.id] : null, st = b ? null : stars[o.i]; const con = b ? b.con : st.con; sky.selCon = b ? null : sky.cons.findIndex((c) => c.id === con);
  if (fly) { const d = b ? b.dir : sky.world(st); if (sky.mode !== 'sky') setMode('sky'); if (d[1] < 0.01 && sky.show.ground) setLayer('ground', false); setTimeout(() => { const e = b ? sky.data.bodies[o.id].dir : sky.world(st); sky.lookAt(e, { fov: Math.min(sky.view.fov, 60), dist: 0, depth: 0 }); }, sky.view.dist > 0.5 ? 60 : 0); }
  card();
}
const dl = (rows) => { const d = el('dl'); for (const [k, v] of rows) if (v) d.append(el('dt', { textContent: k }), el('dd', { textContent: v })); return d; };
function card() {
  const o = sky.sel, c = $('card'), s = sky.data; if (!o) return; const x = el('button', { type: 'button', className: 'x', textContent: '×', ariaLabel: 'Kapat' }); x.onclick = () => select(null); const acts = el('div', { className: 'do' }); let kids;
  const zoomBtn = (label, f0) => { const fov = f0 * Math.max(1, Math.min(1.8, innerHeight / innerWidth * 0.8)), near = sky.view.fov < fov * 1.6; const b = el('button', { type: 'button', textContent: near ? 'Uzaklaş' : label }); b.onclick = () => { const d = o.kind === 'body' ? sky.data.bodies[o.id].dir : sky.world(stars[o.i]); if (sky.mode !== 'sky') setMode('sky'); if (d[1] < 0.004 && sky.show.ground) setLayer('ground', false); sky.lookAt(d, { fov: near ? 60 : fov, dist: 0, depth: 0, ms: 2600 }); setTimeout(card, calm ? 50 : 2700); }; acts.append(b); };
  if (o.kind === 'body') {
    const b = s.bodies[o.id], km = b.dist * 149597870.7, light = b.dist * 499.005; const lt = light < 60 ? `${NF(light, 1)} saniye` : light < 3600 ? `${NF(light / 60)} dakika` : `${NF(light / 3600, 1)} saat`;
    const text = b.id === 'Moon' ? `${A.phaseName(s.moonPhase)}, yüzünün %${Math.round(b.lit * 100)} kadarı aydınlık.` : b.id === 'Sun' ? 'Takvimdeki burçlar yaklaşık iki bin yıl önceki gökyüzüne göredir. Dünyanın ekseni o günden beri kaydığı için Güneş’in önünde durduğu takımyıldız burcundan farklı olabilir.' : b.mag > 5.8 ? 'Çıplak gözle zor seçilir, dürbün gerekir.' : `Işığı sana ${lt} önce yola çıkmış hâliyle ulaşıyordu.`;
    kids = [x, el('h3', { textContent: b.name }), el('p', { textContent: text }), dl([['Yeri', b.alt > 0 ? where(b) : `ufkun ${Math.round(-b.alt)}° altında`], ['Takımyıldızı', A.CON[b.con]], ['Uzaklığı', b.id === 'Moon' ? `${NF(km)} km` : `${NF(km / 1e6)} milyon km`], ['Parlaklığı', b.id === 'Sun' ? '' : `${NF(b.mag, 1)} kadir`], ['Aydınlık kısmı', ['Venus', 'Mercury', 'Mars'].includes(b.id) ? `%${Math.round(b.lit * 100)}` : '']])];
    if (b.id !== 'Sun') zoomBtn('Teleskopla bak', (b.angle / A.RAD) * (b.id === 'Saturn' ? 9 : b.id === 'Moon' ? 3.4 : b.id === 'Jupiter' ? 11 : 7));
    if (b.id === 'Jupiter') zoomMoons(acts, b);
  } else {
    const st = stars[o.i], d = sky.world(st), h = A.altAzFromDir(d), y = birth.date.getUTCFullYear(), left = y - Math.round(st.ly);
    kids = [x, el('h3', { textContent: A.starTitle(st) }), st.ly ? el('p', { textContent: st.ly < 1500 ? `Doğduğun an görünen ışığı, yaklaşık ${left > 0 ? left + ' yılında' : 'MÖ ' + (1 - left) + ' yılında'} yola çıkmıştı.` : 'Işığı sana ulaşana kadar binlerce yıl yol aldı.' }) : null, dl([['Yeri', h.alt > 0 ? where(h) : 'ufkun altında'], ['Takımyıldızı', A.CON[st.con]], ['Uzaklığı', st.ly ? `${NF(st.ly, st.ly < 100 ? 1 : 0)} ışık yılı` : ''], ['Parlaklığı', `${NF(st.mag, 1)} kadir`]])].filter(Boolean);
  }
  if (acts.children.length) kids.push(acts); c.replaceChildren(...kids); c.hidden = false; if (innerWidth < 860) shut(true);
}
function zoomMoons(acts, b) { const m = el('button', { type: 'button', textContent: 'Uydularını göster' }); m.onclick = () => { if (sky.mode !== 'sky') setMode('sky'); if (b.alt < 0.3) setLayer('ground', false); sky.lookAt(sky.data.bodies.Jupiter.dir, { fov: 0.5, dist: 0, depth: 0, ms: 2600 }); setTimeout(card, 2700); }; acts.append(m); }

// ---------- denetimler
function setLayer(k, on) { sky.show[k] = on; const b = document.querySelector(`[data-layer=${k}]`); b.setAttribute('aria-pressed', on); if (k === 'day') on ? ($('dock').dataset.day = 1) : delete $('dock').dataset.day; }
document.querySelectorAll('[data-layer]').forEach((b) => (b.onclick = () => { clearTimeout(reveal.t); setLayer(b.dataset.layer, !sky.show[b.dataset.layer]); if (b.dataset.layer === 'day') $('note').hidden = true; }));
function setMode(m) { sky.setMode(m); document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', b.dataset.mode === m)); const g = document.querySelector('[data-layer=ground]'); g.disabled = m !== 'sky'; if (m !== 'sky') $('note').hidden = true; if (m === 'depth') note('Her yıldız Dünya’ya olan gerçek uzaklığında. Sürükleyip döndür; bir yıldıza dokunursan takımyıldızı belirir.'); }
document.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
document.querySelector('.seg').onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const L = [...document.querySelectorAll('[data-mode]')], i = (L.indexOf(document.activeElement) + d + 3) % 3; L[i].focus(); L[i].click(); };
new ResizeObserver(() => document.body.style.setProperty('--dock', $('dock').offsetHeight + 'px')).observe($('dock'));
function layout() { // yazıların ve gök merkezinin panellerden kaçınması için
  if (!sky) return; const on = document.body.classList.contains('result'), R = (e) => { const r = e.getBoundingClientRect(); return r.width ? [r.left, r.top, r.right, r.bottom] : null; };
  sky.keep = on ? [$('head').firstElementChild, $('edit'), $('save'), $('side'), $('dock'), $('note'), $('card')].map(R).filter(Boolean) : []; if (!on) { sky.pad = { x: 0, y: 0 }; return; }
  const wide = innerWidth >= 860, box = (id) => ($(id).hidden ? null : R($(id))), card = box('card'), side = $('side').classList.contains('shut') ? null : box('side'), nt = box('note'); // açık kalan alanın ortası
  const l = wide && card ? card[2] : 0, r = wide && side ? side[0] : innerWidth, t = R($('head').firstElementChild)?.[3] || 0, b = Math.min(box('dock')?.[1] ?? innerHeight, ...(wide ? [] : [card, side, nt].filter(Boolean).map((q) => q[1])));
  sky.pad = { x: (innerWidth - l - r) / 2, y: (innerHeight - t - b) / 2 };
}
setInterval(layout, 250);
const shut = (on) => { $('side').classList.toggle('shut', on); $('side-toggle').setAttribute('aria-expanded', !on); if (!on && innerWidth < 860) { $('card').hidden = true; $('note').hidden = true; } };
$('side-toggle').onclick = () => shut(!$('side').classList.contains('shut'));
$('t').oninput = (e) => { stopPlay(); spin = null; setTime(+e.target.value); };
$('t').onchange = remember;
$('reset').onclick = () => glide(0);
function stopPlay() { if (playing) { playing = false; offset = Math.round(offset); refresh(); } $('play').setAttribute('aria-pressed', false); $('play').textContent = 'Zamanı akıt'; }
$('play').onclick = () => { if (playing) return stopPlay(); if (offset >= 720) setTime(-720); playing = true; $('play').setAttribute('aria-pressed', true); $('play').textContent = 'Durdur'; };
$('edit').onclick = () => { stopPlay(); select(null); document.body.className = 'intro'; for (const k of ['head', 'side', 'dock', 'note']) $(k).hidden = true; $('intro').hidden = false; setMode('sky'); sky.dimTo = 0.75; remember(); };
for (const id of ['about', 'privacy']) { document.querySelectorAll(`.${id}-open`).forEach((b) => (b.onclick = () => $(id).showModal())); $(id + '-close').onclick = () => $(id).close(); }
addEventListener('keydown', (e) => { if (e.key === 'Escape' && sky?.sel && !document.querySelector('dialog[open]')) select(null); });

// ---------- görüntü kaydetme
let saver = window.claude?.use ? null : async (blob, filename) => { const a = el('a', { href: URL.createObjectURL(blob), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
if (!saver) { $('save').hidden = true; window.claude.use('downloads').then((d) => { if (d) { saver = (data, filename) => d.save({ filename, data }); $('save').hidden = false; } }).catch(() => {}); }
$('save').onclick = async () => {
  const sel = sky.sel; sky.sel = null; sky.frame(0, performance.now() / 1000); const W = $('sky').width, H = $('sky').height, k = Math.min(W, H) / 900, c = el('canvas', { width: W, height: H + Math.round(178 * k) }), g = c.getContext('2d');
  g.fillStyle = '#060b13'; g.fillRect(0, 0, c.width, c.height); g.drawImage($('sky'), 0, 0); g.drawImage($('labels'), 0, 0, W, H); sky.sel = sel; g.fillStyle = '#eaf0f4'; g.textAlign = 'center'; const F = '"Ysabeau Office", sans-serif';
  const fit = (t, w, s, y) => { while (s > 8) { g.font = `${w} ${s}px ${F}`; if (g.measureText(t).width < W * 0.92) break; s *= 0.94; } g.fillText(t, W / 2, H + y * k); };
  fit(fmt(now(), { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }) + ', ' + fmt(now(), hm), 300, 46 * k, 70); g.fillStyle = '#afbecb'; fit($('h-place').textContent, 400, 22 * k, 112); g.fillStyle = '#f3aca2'; fit('Starnata', 500, 20 * k, 150);
  const b = $('save'); b.textContent = 'Hazırlanıyor'; c.toBlob(async (blob) => { try { await saver(blob, `starnata-${new Intl.DateTimeFormat('en-CA', { timeZone: birth.place.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now())}.png`); b.textContent = 'Kaydedildi'; } catch { b.textContent = 'Kaydedilmedi'; } setTimeout(() => (b.textContent = 'Görüntüyü kaydet'), 2500); }, 'image/png');
};

// ---------- yükleme: gerçek ilerlemeyi göster
const SIZE = { 'data/stars.csv': 1.95e6, 'data/constellations.json': 1.6e4, 'data/cities.csv': 7.8e5, 'img/milkyway.jpg': 3.4e6, 'img/moon.jpg': 1.7e5 }; let got = 0; const total = Object.values(SIZE).reduce((a, b) => a + b);
async function load(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); if (!r.body) { got += SIZE[url]; return r.blob(); } const rd = r.body.getReader(), parts = [];
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (!ready) $('go').textContent = `Yükleniyor, %${Math.min(99, Math.round(got / total * 100))}`; } return new Blob(parts, { type: url.endsWith('.jpg') ? 'image/jpeg' : 'text/plain' });
}
const text = async (u) => (await load(u)).text();
// decode() sekme arka plandayken bitmeyebiliyor: resim yüklendiyse en çok 1,5 sn bekle
async function texture(u) {
  const src = URL.createObjectURL(await load(u)), img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error(u)); img.src = src; });
  await Promise.race([img.decode().catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))]); return new THREE.Texture(img);
}

async function boot(hot) {
  let saved = hot && hot.y !== undefined ? hot : null; if (!saved) try { saved = JSON.parse(localStorage.getItem('gokyuzu')); } catch {} fill(saved);
  try {
    if (!globalThis.Astronomy) throw new Error('astronomy');
    sky = new Sky($('sky'), $('labels'), (o) => { if (document.body.classList.contains('result')) select(o); });
    const [sc, cj, cc, mw, mn] = await Promise.all([text('data/stars.csv'), text('data/constellations.json'), text('data/cities.csv'), texture('img/milkyway.jpg'), texture('img/moon.jpg')]);
    stars = A.parseStars(sc); cities = parseCities(cc); sky.setTextures(mw, mn); sky.setStars(stars, JSON.parse(cj)); if (!place && !box.value) choose(cities.find((c) => c.name === 'İstanbul') || IST);
    // açılış: bu akşamın gökyüzü
    const p = A.localToUtc, d = new Date(), q = new Intl.DateTimeFormat('en-CA', { timeZone: IST.tz }).format(d).split('-').map(Number); sky.setSky(A.computeSky(p(q[0], q[1], q[2], 22, 0, IST.tz), IST.lat, IST.lon)); sky.dimTo = 0.75; sky.view.az = 175; sky.view.alt = 27; $('backdrop').textContent = 'Arkadaki gökyüzü bu akşam 22:00’de İstanbul.';
    ready = true; $('go').disabled = false; $('go').textContent = 'Gökyüzünü göster'; requestAnimationFrame(loop);
    if (hot?.open) { const r = read(); if (!Array.isArray(r)) { reveal(r, true); if (hot.offset) setTime(hot.offset); } }
  } catch (e) { console.error(e); $('go').textContent = 'Açılamadı'; $('err').textContent = /webgl/i.test(String(e && e.message)) ? 'Bu tarayıcı 3B çizimi (WebGL2) desteklemiyor. Güncel bir tarayıcıyla dene.' : 'Gökyüzü verisi yüklenemedi. Bağlantını kontrol edip sayfayı yenile.'; }
}
let last = 0;
function loop(t) {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (t - last) / 1000 || 0.016); last = t;
  if (document.body.classList.contains('intro')) { if (!calm && !sky.anim) sky.view.az = (sky.view.az + dt * 0.45) % 360; }
  else if (spin) { // gökyüzünü doğum anına kadar geri sar
    spin.t += dt * 1000; const k = Math.min(1, spin.t / spin.ms), e = 1 - (1 - k) ** 3; const a = spin.a ?? spin.from, b = spin.b ?? 0; setTime(a + (b - a) * e, k >= 1 || spin.b !== undefined); if (k >= 1) { const f = spin.done; spin = null; offset = Math.round(offset); refresh(); f && f(); }
  } else if (playing) { const n = offset + dt * 24; setTime(n >= 720 ? 720 : n, true, true); if (n >= 720) stopPlay(); }
  if (sky.sel && sky.mode === 'sky' && sky.view.fov < 5 && !sky.anim && (playing || spin)) { const o = sky.sel, h = A.altAzFromDir(o.kind === 'body' ? sky.data.bodies[o.id].dir : sky.world(stars[o.i])); sky.view.az = h.az; sky.view.alt = h.alt; } // yakınken cismi takip et
  sky.frame(dt, t / 1000);
}
const hot = window.claude?.hot; hot?.snapshot?.(() => formState()); hot?.ready ? hot.ready(boot) : boot(hot?.data ?? {});
