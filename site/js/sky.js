// 3B gökyüzü. Tüm nesneler, merkezinde gözlemcinin durduğu 1 birimlik küre üzerindedir.
import * as THREE from '../vendor/three.module.min.js';
import * as S from './shaders.js';
import { BODIES, RAD, starColor, starVec, dirFromAltAz, altAzFromDir, mul, refraction, CON } from './astro.js';

const { Vector2, Vector3, Vector4, Matrix3 } = THREE;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const table = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T[T.length - 1][1]; };
const v0 = (v) => (v.dist > 0.5 ? 70 : v.fov * 0.9); // savrulma hızının üst sınırı, derece/saniye
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Güneşin yüksekliğine göre: ekrandaki gök parlaklığı ve çıplak gözle görülebilen en sönük yıldız
const SKY_LEVEL = [[-18, 0], [-15, 0.002], [-12, 0.009], [-9, 0.03], [-6, 0.08], [-3, 0.16], [0, 0.27], [6, 0.38], [20, 0.48], [90, 0.55]];
const LIMIT = [[-18, 6.6], [-12, 5.6], [-9, 4.1], [-6, 2.1], [-3, -0.4], [0, -2.4], [10, -4.1]];

// Atmosfer tablosunun ortalama parlaklığı (gölgelendiricideki hesabın küçük bir kopyası)
function skyLum(sunAlt) {
  const Rg = 6360e3, Rt = 6460e3, sy = Math.sin(sunAlt * RAD), sz = Math.cos(sunAlt * RAD), W = [0.25, 0.6, 0.15], bR = [5.802e-6, 13.558e-6, 33.1e-6], bO = [0.4e-6, 1.17e-6, 0.05e-6], kM = [0.78, 0.5, 0.34]; let sum = 0;
  const hit = (y, z, dy, dz) => { const b = y * dy + z * dz; return -b + Math.sqrt(Math.max(0, b * b - (y * y + z * z - Rt * Rt))); };
  const dens = (h) => [Math.exp(-h / 8e3), Math.max(0, 1 - Math.abs(h - 25e3) / 15e3)];
  for (const [alt, back, w] of [[8, 1, 0.3], [30, 1, 0.35], [40, -1, 0.35]]) {
    const dy = Math.sin(alt * RAD), dz = back * Math.cos(alt * RAD), T = hit(Rg + 400, 0, dy, dz), mu = dy * sy + dz * sz; let D = 0, O = 0, t0 = 0;
    for (let i = 0; i < 18; i++) {
      const t1 = T * ((i + 1) / 18) ** 2, dt = t1 - t0, t = (t0 + t1) / 2; t0 = t1;
      const y = Rg + 400 + dy * t, z = dz * t, r = Math.hypot(y, z), [qr, qo] = dens(r - Rg); D += qr * dt / 2; O += qo * dt / 2;
      const b = y * sy + z * sz, cz = b / r, lit = b > 0 ? 1 : smooth(Rg - 1500, Rg + 4500, Math.sqrt(Math.max(0, r * r - b * b))), ms = smooth(-0.3, 0.17, cz) * 0.04; let E = 0, F = 0;
      if (lit > 0) { const L = hit(y, z, sy, sz) / 6; for (let j = 0; j < 6; j++) { const [er, eo] = dens(Math.max(0, Math.hypot(y + sy * (j + 0.5) * L, z + sz * (j + 0.5) * L) - Rg)); E += er * L; F += eo * L; } }
      for (let c = 0; c < 3; c++) sum += w * W[c] * bR[c] * qr * dt * Math.exp(-bR[c] * D - bO[c] * O) * (Math.exp(-bR[c] * E - bO[c] * F) * lit * 0.0597 * (1 + mu * mu) + Math.exp(-kM[c] * 1.8 / Math.max(0.15, cz + 0.33)) * ms);
      D += qr * dt / 2; O += qo * dt / 2;
    }
  }
  return sum + 1e-9;
}

// GLSL smoothstep ters sıralı kenarlarda tanımsızdır; her ekran kartında aynı sonuç için kendi sürümümüz
const glsl = (s) => 'float ss(float a,float b,float x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }\n' + s.replaceAll('smoothstep(', 'ss(');

export class Sky {
  constructor(canvas, labels, onTap) {
    this.canvas = canvas; this.lc = labels; this.g = labels.getContext('2d'); this.onTap = onTap;
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }));
    if (!r.capabilities.isWebGL2) throw new Error('webgl2');
    THREE.ColorManagement.enabled = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false;
    this.cam = new THREE.PerspectiveCamera(65, 1, 0.01, 100);
    this.view = { az: 160, alt: 24, fov: 66, dist: 0, depth: 0 }; this.vel = { x: 0, y: 0 };
    this.show = { lines: true, names: true, ground: true, day: false };
    this.lv = { lines: 1, names: 1, ground: 1, day: 0, dim: 1, mw: 1 }; // yumuşatılmış değerler
    this.mode = 'sky'; this.sel = null; this.anim = null; this.twinkle = 1; this.q = 1;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tri = (this.tri = new THREE.BufferGeometry()); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.fsCam = new THREE.Camera();
    const lut = () => new THREE.WebGLRenderTarget(160, 128, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.sunLut = lut(); this.moonLut = lut();
    const rw = Math.min(8192, r.capabilities.maxTextureSize), ridge = new THREE.WebGLRenderTarget(rw, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false });
    this.draw(this.pass(S.ridgeFrag, {}), ridge); this.ridge = { value: ridge.texture };
    this.atmo = this.pass(S.atmoFrag, { uS: { value: 0 } });
    this.sky = this.pass(S.skyFrag, {
      uRidge: this.ridge, uMW: { value: null }, uSunLut: { value: this.sunLut.texture }, uMoonLut: { value: this.moonLut.texture }, uSunDir: { value: new Vector3() }, uMoonDir: { value: new Vector3() },
      uAir: { value: new Vector3(0.0026, 0.0036, 0.0058) }, uEqj: { value: new Matrix3() }, uSunE: { value: 0 }, uMoonE: { value: 0 }, uMWGain: { value: 0.3 }, uLod: { value: 0 },
      uR: { value: new Vector3() }, uU: { value: new Vector3() }, uF: { value: new Vector3() }, uCam: { value: new Vector3() }, uTime: { value: 0 }, uPix: { value: 0.001 }, uGround: { value: 1 }, uGlobe: { value: 0 }, uDepth: { value: 0 }, uDay: { value: 0 }, uMoonL: { value: 0 },
    });
    this.down = this.pass(S.downFrag, { uT: { value: null }, uPx: { value: new Vector2() }, uFirst: { value: 0 } });
    this.up = this.pass(S.upFrag, { uT: { value: null }, uPx: { value: new Vector2() }, uK: { value: 1 } }, true);
    this.fin = this.pass(S.finalFrag, { uT: { value: null }, uB: { value: null }, uTime: { value: 0 }, uBloom: { value: 0.3 }, uDim: { value: 1 } });
    this.scene = new THREE.Scene(); this.controls();
    new ResizeObserver(() => this.resize()).observe(canvas); this.resize();
  }
  pass(frag, uniforms, add) {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.fullVert, fragmentShader: glsl(frag), uniforms, depthTest: false, depthWrite: false, ...(add ? { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : {}) });
    const mesh = new THREE.Mesh(this.tri, m); mesh.frustumCulled = false; const sc = new THREE.Scene(); sc.add(mesh); return { sc, u: uniforms };
  }
  draw(p, rt) { this.r.setRenderTarget(rt); this.r.render(p.sc, this.fsCam); }
  mat(vs, fs, uniforms) {
    return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: glsl(vs), fragmentShader: glsl(fs), uniforms, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  }
  add(geo, mat, order) { const m = new (mat.isPoints ? THREE.Points : THREE.Mesh)(geo, mat); m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m; }

  // --- veriler
  setTextures(mw, moon) {
    for (const t of [mw, moon]) { t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; }
    this.sky.u.uMW.value = mw; this.moonTex = moon; if (this.disks) this.disks.Moon.u.uTex.value = moon;
  }
  static depthR(ly) { return ly > 0 ? 0.05 + 0.95 * Math.log10(1 + ly / 4) / Math.log10(1 + 500) : 1.35; }
  setStars(stars, cons) {
    this.stars = stars; const n = stars.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n), seed = new Float32Array(n * 2), dep = new Float32Array(n), one = new Float32Array(n).fill(1);
    stars.forEach((s, i) => { pos.set(s.vec, i * 3); col.set(starColor(s.ci), i * 3); mag[i] = s.mag; seed[i * 2] = Math.random(); seed[i * 2 + 1] = Math.random(); dep[i] = s.depth = Sky.depthR(s.ly); });
    const g = (this.starGeo = new THREE.BufferGeometry()); const at = (k, a, z) => g.setAttribute(k, new THREE.BufferAttribute(a, z));
    at('position', pos, 3); at('aColor', col, 3); at('aMag', mag, 1); at('aSeed', seed, 2); at('aDepth', dep, 1); at('aTw', one, 1); at('aFade', one.slice(), 1);
    const shared = (this.pu = { uRidge: this.ridge, uRot: { value: new Matrix3() }, uLim: { value: 6.5 }, uTime: { value: 0 }, uDpr: { value: 1 }, uGlobe: { value: 0 }, uDepth: { value: 0 }, uGround: { value: 1 }, uScale: { value: 1 }, uTwOn: { value: 1 }, uMoonHide: { value: new Vector4(0, 0, 0, 0) } });
    const pm = (reflect, world) => { const m = this.mat(S.pointVert, S.pointFrag, { ...shared, uReflect: { value: reflect }, uWorldDir: { value: world } }); m.isPoints = true; return m; };
    this.starPts = this.add(g, pm(0, 0), 2); this.starRef = this.add(g, pm(1, 0), 3);
    // gezegenler ve Jüpiter'in uyduları
    const k = BODIES.length + 4, pg = (this.plGeo = new THREE.BufferGeometry()); const pa = (nme, z, a) => pg.setAttribute(nme, new THREE.BufferAttribute(a || new Float32Array(k * z), z));
    pa('position', 3); pa('aColor', 3); pa('aMag', 1); pa('aSeed', 2, Float32Array.from({ length: k * 2 }, Math.random)); pa('aDepth', 1, new Float32Array(k).fill(1)); pa('aTw', 1, new Float32Array(k).fill(0.12)); pa('aFade', 1);
    BODIES.forEach((b, i) => pg.attributes.aColor.setXYZ(i, ...b.color)); for (let i = BODIES.length; i < k; i++) pg.attributes.aColor.setXYZ(i, 1, 0.95, 0.85);
    this.add(pg, pm(0, 1), 5); this.plRef = this.add(pg, pm(1, 1), 3);
    // diskler
    this.disks = {}; const quad = new THREE.PlaneGeometry(2, 2);
    BODIES.forEach((b, i) => {
      const v = () => ({ value: new Vector3() }); const u = { uDir: v(), uVw: v(), uBx: v(), uBy: v(), uSun: v(), uAx: v(), uAy: v(), uAz: v(), uCol: { value: new Vector3(...b.color) }, uRad: { value: 1 }, uK: { value: b.id === 'Saturn' ? 2.4 : b.id === 'Sun' ? 3 : 1.12 }, uGain: { value: 1 }, uHalo: { value: 0 }, uPx: { value: 1 }, uRidge: this.ridge, uGround: shared.uGround, uGlobe: shared.uGlobe, uTime: shared.uTime, uType: { value: i > 6 ? 7 : i }, uTex: { value: this.moonTex || null } };
      this.disks[b.id] = { u, m: this.add(quad, this.mat(S.bodyVert, S.bodyFrag, { ...u, uReflect: { value: 0 } }), 6) };
    });
    // takımyıldız çizgileri
    const A = [], B = [], D = [], C = []; this.cons = cons.map((c, ci) => {
      const ids = new Set(), sum = [0, 0, 0];
      for (const ln of c.lines) ln.forEach((k2, i) => { ids.add(k2); if (i) { A.push(...stars[ln[i - 1]].vec); B.push(...stars[k2].vec); D.push(stars[ln[i - 1]].depth, stars[k2].depth); C.push(ci); } });
      for (const i of ids) stars[i].vec.forEach((x, j) => (sum[j] += x)); const l = Math.hypot(...sum);
      return { id: c.id, i: ci, name: CON[c.id], vec: sum.map((x) => x / l), ids: [...ids], depth: [...ids].reduce((s, i) => s + stars[i].depth, 0) / ids.size };
    });
    const lg = new THREE.InstancedBufferGeometry(), vs = [], idx = [], N = 6; for (let i = 0; i <= N; i++) vs.push(i / N, -1, 0, i / N, 1, 0); for (let i = 0; i < N; i++) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    lg.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); lg.setIndex(idx); const ia = (nm, a, z) => lg.setAttribute(nm, new THREE.InstancedBufferAttribute(new Float32Array(a), z)); ia('aA', A, 3); ia('aB', B, 3); ia('aD', D, 2); ia('aC', C, 1); lg.instanceCount = C.length;
    this.lu = { uRidge: this.ridge, uRot: shared.uRot, uRes: { value: new Vector2() }, uW: { value: 1.2 }, uGlobe: shared.uGlobe, uDepth: shared.uDepth, uGround: shared.uGround, uSel: { value: -1 }, uCol: { value: new Vector3(0.62, 0.78, 0.95) }, uAlpha: { value: 0.1 } };
    this.add(lg, this.mat(S.lineVert, S.lineFrag, this.lu), 1);
    // kayan yıldız
    const mg = new THREE.PlaneGeometry(1, 2, 24, 1); mg.translate(0.5, 0, 0); this.mu = { uA: { value: new Vector3() }, uB: { value: new Vector3() }, uRes: this.lu.uRes, uH: { value: 0 }, uI: { value: 0 } };
    this.meteor = this.add(mg, this.mat(S.meteorVert, S.meteorFrag, this.mu), 4); this.meteor.visible = false; this.nextMeteor = 9;
    // adı yazılacak yıldızlar
    this.named = stars.filter((s) => s.mag < 5.2 && (s.name || s.des)).slice(0, 1600);
  }
  setYear(year) { // öz hareket
    const p = this.starGeo.attributes.position; for (const s of this.stars) if (s.pr || s.pd) { s.vec = starVec(s, year - 2000); p.setXYZ(s.i, ...s.vec); } p.needsUpdate = true;
  }
  setSky(sky) { this.data = sky; }

  // --- kamera
  forward() { return new Vector3(...dirFromAltAz(this.view.alt, this.view.az)); }
  fly(to, ms = 1600, done) {
    const from = { ...this.view }, end = { ...this.view, ...to }; end.az = from.az + ((end.az - from.az + 540) % 360) - 180; this.vel.x = this.vel.y = 0;
    if (this.calm) ms = 0; this.anim = { from, end, t: 0, ms, done }; if (!ms) this.step(1);
  }
  step(dt) {
    const a = this.anim; if (!a) return; a.t += dt * 1000; const t = a.ms ? ease(clamp(a.t / a.ms, 0, 1)) : 1, v = this.view;
    for (const k of ['az', 'alt', 'dist', 'depth']) v[k] = lerp(a.from[k], a.end[k], t);
    const f0 = Math.log(a.from.fov), f1 = Math.log(a.end.fov), bump = Math.min(1, Math.hypot(a.end.az - a.from.az, a.end.alt - a.from.alt) / 90) * (Math.max(f0, f1) < Math.log(30) ? 1.2 : 0);
    v.fov = Math.exp(lerp(f0, f1, t) + bump * Math.sin(Math.PI * t)); if (t >= 1) { this.anim = null; a.done && a.done(); }
  }
  setMode(m) {
    if (m === this.mode) return; const was = this.mode; this.mode = m;
    if (m === 'sky') this.fly({ dist: 0, depth: 0, alt: 26, fov: 66 }, 2200);
    else { const narrow = this.w / this.h < 0.8; this.fly({ dist: m === 'depth' ? 3.1 : 2.9, depth: m === 'depth' ? 1 : 0, alt: was === 'sky' ? -20 : this.view.alt, fov: narrow ? 72 : 46 }, 2400); }
  }
  lookAt(dir, opt = {}) { // inside mode only
    const { alt, az } = altAzFromDir(dir); this.fly({ alt: clamp(alt, -89, 89), az, ...opt }, opt.ms || 1500);
  }
  controls() {
    const c = this.canvas, P = new Map(); let moved = 0, pinch = 0, last = 0;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]); if (P.size === 1) moved = 0; pinch = 0; this.vel.x = this.vel.y = 0; if (this.anim && !this.anim.done) this.anim = null; });
    c.addEventListener('pointermove', (e) => {
      const p = P.get(e.pointerId); if (!p) { this.hover = [e.offsetX, e.offsetY]; return; }
      const dx = e.offsetX - p[0], dy = e.offsetY - p[1]; P.set(e.pointerId, [e.offsetX, e.offsetY]); moved += Math.abs(dx) + Math.abs(dy);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom(pinch / d); pinch = d; moved = 99; return; }
      if (this.anim) return; const now = performance.now(), k = this.turn(dx, dy), dt = Math.max(8, now - last) / 1000; last = now; const cap = v0(this.view); this.vel.x = clamp(lerp(this.vel.x, k[0] / dt, 0.4), -cap, cap); this.vel.y = clamp(lerp(this.vel.y, k[1] / dt, 0.4), -cap, cap);
    });
    const up = (e) => { if (!P.delete(e.pointerId)) return; if (performance.now() - last > 80) this.vel.x = this.vel.y = 0; if (moved < 7 && e.type === 'pointerup') this.onTap(this.pick(e.offsetX, e.offsetY)); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('pointerleave', () => (this.hover = null));
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -90, 90) * 0.0022)); }, { passive: false });
    c.addEventListener('dblclick', (e) => { const d = this.ray(e.offsetX, e.offsetY); if (this.mode === 'sky') this.lookAt(d, { fov: Math.max(0.05, this.view.fov / 3) }); });
    c.addEventListener('keydown', (e) => {
      const s = this.view.fov * 0.12, k = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
      if (k) { this.view.az += k[0]; this.view.alt = clamp(this.view.alt + k[1], -89, 89); e.preventDefault(); } else if (e.key === '+' || e.key === '=') this.zoom(0.8); else if (e.key === '-') this.zoom(1.25);
    });
  }
  turn(dx, dy) {
    const v = this.view, out = v.dist > 0.5, k = out ? -0.24 * Math.min(1.4, v.dist - 0.9) : v.fov / this.h, x = -dx * k / (out ? 1 : Math.max(0.2, Math.cos(v.alt * RAD))), y = dy * k; // kürede yakın yüzey imleci izler
    v.az = (v.az + x + 360) % 360; v.alt = clamp(v.alt + y, -89, 89); return [x, y];
  }
  zoom(f) {
    if (this.anim) return; const v = this.view;
    if (this.mode === 'sky') v.fov = clamp(v.fov * f, 0.015, 100); else v.dist = clamp(1 + (v.dist - 1) * f, 1.25, 7);
  }

  // --- projeksiyon (etiketler ve seçim)
  project(d, depth = 1) {
    const s = lerp(1, depth, this.view.depth), v = this.pv, x = d[0] * s, y = d[1] * s, z = d[2] * s, w = v[3] * x + v[7] * y + v[11] * z + v[15];
    if (w < 0.02) return null; const X = (v[0] * x + v[4] * y + v[8] * z + v[12]) / w, Y = (v[1] * x + v[5] * y + v[9] * z + v[13]) / w;
    return Math.abs(X) > 1.15 || Math.abs(Y) > 1.15 ? null : [(X * 0.5 + 0.5) * this.w, (0.5 - Y * 0.5) * this.h, w];
  }
  ray(px, py) { const u = this.sky.u, x = px / this.w * 2 - 1, y = 1 - py / this.h * 2; const d = u.uF.value.clone().addScaledVector(u.uR.value, x).addScaledVector(u.uU.value, y).normalize(); return [d.x, d.y, d.z]; }
  world(s) { // yıldız -> ekranda göründüğü yön
    const d = mul(this.data.matrix, s.vec); if (this.view.dist > 0.5) return d; const y = Math.asin(clamp(d[1], -1, 1)) / RAD, a = (y + refraction(y)) * RAD, k = Math.cos(a) / Math.hypot(d[0], d[2]); return [d[0] * k, Math.sin(a), d[2] * k];
  }
  hidden(d) { return this.mode === 'sky' ? d[1] < 0 && this.show.ground : false; }
  behind(d, p, depth = 1) { return this.view.dist > 0.5 && this.view.depth < 0.5 && p[2] > this.view.dist; }
  pick(x, y) {
    let best = null, bs = 1e9; const T = (o, p, r, w) => { if (!p) return; const d = Math.hypot(p[0] - x, p[1] - y); if (d < r && d + w < bs) { bs = d + w; best = o; } };
    for (const b of Object.values(this.data.bodies)) { if (this.hidden(b.dir) || this.view.depth > 0.5) continue; const pr = b.angle / (this.view.fov * RAD) * this.h; T({ kind: 'body', id: b.id }, this.project(b.dir), Math.max(26, pr), -14 - pr); }
    for (const s of this.stars) { if (s.mag > this.pu.uLim.value - 0.6) break; const d = this.world(s); if (this.hidden(d)) continue; T({ kind: 'star', i: s.i }, this.project(d, s.depth), 18, s.mag * 2.2); }
    return best;
  }

  // --- kare
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; this.w = w; this.h = h; const dpr = (this.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / (w * h))) * this.q);
    this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr)); this.W = W; this.H = H;
    const ld = Math.min(devicePixelRatio || 1, 2); this.lc.width = w * ld; this.lc.height = h * ld; this.ld = ld;
    for (const t of [this.hdr, ...(this.mips || [])]) t && t.dispose(); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.hdr = new THREE.WebGLRenderTarget(W, H, o); this.mips = []; let a = W, b = H; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); }
  }
  frame(dt, time) {
    if (!this.data || !this.starGeo) return; const v = this.view, D = this.data, L = this.lv, sun = D.bodies.Sun, moon = D.bodies.Moon; this.step(dt);
    if (!this.anim && (Math.abs(this.vel.x) > 0.02 || Math.abs(this.vel.y) > 0.02) && !this.calm) { v.az = (v.az + this.vel.x * dt + 360) % 360; v.alt = clamp(v.alt + this.vel.y * dt, -89, 89); const f = Math.exp(-dt * 4.2); this.vel.x *= f; this.vel.y *= f; }
    const go = (k, t, s = 5) => (L[k] = Math.abs(t - L[k]) < 0.002 ? t : lerp(L[k], t, 1 - Math.exp(-dt * s)));
    go('lines', this.show.lines ? 1 : 0); go('names', this.show.names ? 1 : 0); go('ground', this.show.ground && this.mode === 'sky' ? 1 : 0, 4); go('day', this.show.day ? 1 : 0, 1.3); go('dim', this.dimTo ?? 1, 3);
    const globe = smooth(0.0, 0.9, v.dist), cam = this.cam, f = this.forward();
    cam.fov = v.fov; cam.aspect = this.w / this.h; cam.position.copy(f).multiplyScalar(-v.dist); const near = Math.max(globe, this.focus ? 1 : 0, 1 - smooth(8, 40, v.fov)), pad = this.pad || { x: 0, y: 0 }; this.ox = lerp(this.ox || 0, pad.x * near, 1 - Math.exp(-dt * 5)); this.oy = lerp(this.oy || 0, pad.y * lerp(0.6, 1, near), 1 - Math.exp(-dt * 5)); cam.setViewOffset(this.w, this.h, this.ox, this.oy, this.w, this.h); cam.up.set(0, 1, 0); cam.lookAt(cam.position.x + f.x, cam.position.y + f.y, cam.position.z + f.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    this.pv = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
    // ışık düzeyleri
    if (!(Math.abs(sun.trueAlt - this.sA) < 0.04) && (sun.trueAlt > -19 || !(this.sA < -19))) { this.sA = sun.trueAlt; this.atmo.u.uS.value = Math.sin(sun.trueAlt * RAD); this.draw(this.atmo, this.sunLut); this.sunN = skyLum(clamp(sun.trueAlt, -17, 90)); }
    const mA = Math.max(0.5, moon.trueAlt); if (!(Math.abs(mA - this.mA) < 0.12)) { this.mA = mA; this.atmo.u.uS.value = Math.sin(mA * RAD); this.draw(this.atmo, this.moonLut); this.moonN = skyLum(mA); }
    const level = table(SKY_LEVEL, sun.trueAlt) * L.day, mf = moon.lit ** 2.2 * smooth(-1, 12, moon.trueAlt), night = 1 - smooth(0, 0.1, level), limDay = table(LIMIT, sun.trueAlt);
    const zoomed = Math.max(0, Math.log2(66 / v.fov)), lim = lerp(6.7 - 1.1 * mf * (1 - globe), limDay, L.day * (1 - globe)) + Math.min(1.7, zoomed * 0.55) * (1 - globe);
    const u = this.sky.u, tan = Math.tan(v.fov * RAD / 2), e = cam.matrixWorld.elements, px = 2 * tan / this.H;
    u.uR.value.set(e[0], e[1], e[2]).multiplyScalar(tan * cam.aspect); u.uU.value.set(e[4], e[5], e[6]).multiplyScalar(tan); u.uF.value.copy(f).addScaledVector(u.uR.value, 2 * this.ox / this.w).addScaledVector(u.uU.value, -2 * this.oy / this.h); u.uCam.value.copy(cam.position);
    const m = D.matrix; u.uEqj.value.set(m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]); this.pu.uRot.value.set(...m);
    u.uSunDir.value.set(...sun.dir); u.uMoonDir.value.set(...moon.dir); u.uSunE.value = level / this.sunN * (1 - 0.6 * globe); u.uMoonE.value = 0.0105 * mf * night * (1 - globe) / this.moonN;
    u.uDay.value = level * 1.5; u.uMoonL.value = mf * night; u.uMWGain.value = 0.42 * L.mw * (1 - 0.55 * mf * (1 - globe)) * (1 - smooth(0.002, 0.05, level)) * lerp(1, 0.9, globe) * (1 - 0.8 * v.depth);
    const tele = lerp(1, 0.22, smooth(2, 8, zoomed)); u.uMoonE.value *= tele; u.uMWGain.value *= tele; u.uAir.value.set(0.0024, 0.0034, 0.0056).multiplyScalar(night * tele); u.uTime.value = this.calm ? 0 : time; u.uPix.value = px; u.uGround.value = L.ground; u.uGlobe.value = globe; u.uDepth.value = v.depth;
    u.uLod.value = Math.max(0, Math.log2(px * 4096 / (2 * Math.PI) * (globe > 0.5 ? v.dist : 1)));
    const p = this.pu, big = Math.min(1.25, Math.sqrt(Math.min(this.w, this.h) / 760)); p.uLim.value = lim; p.uTime.value = u.uTime.value; p.uDpr.value = this.dpr; p.uGlobe.value = globe; p.uDepth.value = v.depth; p.uGround.value = L.ground; p.uScale.value = lerp(clamp(big, 0.86, 1.25) * (1 + Math.min(0.35, zoomed * 0.05)), 0.8, globe); p.uTwOn.value = this.calm ? 0 : this.twinkle;
    p.uMoonHide.value.set(...moon.dir, globe < 0.5 ? Math.cos(moon.angle) : 0);
    this.starRef.visible = this.plRef.visible = L.ground > 0.01 && globe < 0.5;
    this.bodies(px, level, night, globe, limDay);
    const lu = this.lu; lu.uRes.value.set(this.W, this.H); lu.uW.value = 0.62 * this.dpr; lu.uAlpha.value = L.lines * lerp(lerp(lerp(0.17, 0.5, smooth(0, 0.3, level)), 0.2, globe), 0.2, v.depth) * (1 - smooth(4, 7, zoomed)); lu.uSel.value = this.selCon ?? -1;
    this.shoot(dt, night * (1 - globe));
    const r = this.r; this.draw(this.sky, this.hdr); r.render(this.scene, cam);
    // ışıma
    let src = this.hdr; this.mips.forEach((t, i) => { this.down.u.uT.value = src.texture; this.down.u.uPx.value.set(1 / src.width, 1 / src.height); this.down.u.uFirst.value = i ? 0 : 1; this.draw(this.down, t); src = t; });
    for (let i = this.mips.length - 1; i > 0; i--) { this.up.u.uT.value = this.mips[i].texture; this.up.u.uPx.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.up.u.uK.value = 0.62; this.draw(this.up, this.mips[i - 1]); }
    this.fin.u.uT.value = this.hdr.texture; this.fin.u.uB.value = this.mips[0].texture; this.fin.u.uTime.value = time; this.fin.u.uBloom.value = 0.055; this.fin.u.uDim.value = L.dim; this.draw(this.fin, null);
    this.labels(level, globe); this.adapt(dt);
  }
  adapt(dt) { // yavaş cihazlarda çözünürlüğü düşür
    this.fa = lerp(this.fa || 0.016, dt, 0.05); this.fc = (this.fc || 0) + 1; if (this.fixedQ || this.fc < 100 || document.visibilityState !== 'visible') return; this.fc = 0;
    if (this.was && this.fa > this.was * 0.88) { this.q = Math.min(1, this.q / 0.82); this.fixedQ = true; this.resize(); return; } // işe yaramadıysa geri al: sınır ekran kartı değil
    if (this.fa > 0.023 && this.q > 0.5) { this.was = this.fa; this.q *= 0.82; this.resize(); } else this.was = 0;
  }
  bodies(px, level, night, globe, limDay) {
    const g = this.plGeo.attributes; let i = 0; const top = new Vector3(0, 1, 0), zero = new Vector3();
    for (const b of BODIES) {
      const d = this.data.bodies[b.id], u = this.disks[b.id].u, dir = new Vector3(...d.dir), rp = d.angle / px, isL = b.id === 'Moon' || b.id === 'Sun', scale = globe > 0.5 && isL ? 5 : 1; // küre görünümünde Güneş ve Ay büyütülür
      g.position.setXYZ(i, ...d.dir); g.aMag.setX(i, d.mag); g.aFade.setX(i, isL ? 0 : (1 - smooth(1.2, 4, rp)) * (1 - this.view.depth));
      const vw = dir.clone().multiplyScalar(1).sub(globe > 0.02 ? this.cam.position : zero).normalize(), bx = new Vector3().crossVectors(vw, top).normalize(), by = new Vector3().crossVectors(bx, vw).normalize(); u.uVw.value.copy(vw);
      u.uDir.value.copy(dir); u.uBx.value.copy(bx); u.uBy.value.copy(by); u.uRad.value = d.angle * scale; u.uSun.value.set(...d.toSun); u.uAx.value.set(...d.axes[0]); u.uAy.value.set(...d.axes[1]); u.uAz.value.set(...d.axes[2]); u.uPx.value = rp * scale / (globe > 0.5 ? this.view.dist : 1);
      this.disks[b.id].m.visible = (isL || rp > 0.8) && this.view.depth < 0.5; const z = smooth(14, 90, rp);
      if (b.id === 'Moon') { const near = 1 - smooth(18, 70, rp * scale); u.uHalo.value = near * (0.25 + 0.75 * d.lit ** 1.5) * (globe > 0.5 ? 0.25 : 1); u.uK.value = lerp(1.12, 26, near > 0 ? 1 : 0); }
      u.uGain.value = b.id === 'Moon' ? lerp(6.5, 1.15, z) * lerp(1, 0.42, smooth(0.02, 0.3, level)) : b.id === 'Sun' ? lerp(2.2, 26, smooth(0.02, 0.25, level)) * lerp(1, 0.5, z) : smooth(0.8, 4, rp) * lerp(2, 0.95, smooth(4, 40, rp));
      if (b.id === 'Neptune' || b.id === 'Uranus') u.uGain.value *= 0.8; i++;
    }
    for (const s of this.data.moons) { g.position.setXYZ(i, ...s.dir); g.aMag.setX(i, s.mag - 0.4); g.aFade.setX(i, smooth(3.2, 1.6, this.view.fov) * (1 - globe)); i++; }
    for (const k of ['position', 'aMag', 'aFade']) g[k].needsUpdate = true;
  }
  shoot(dt, on) { // arada bir geçen göktaşı: temsilîdir
    const m = this.mu; if (this.meteor.visible) { m.uH.value += dt * 1.9; m.uI.value = 1.5 * Math.sin(clamp(m.uH.value / 1.34, 0, 1) * Math.PI) * on; if (m.uH.value > 1.34) this.meteor.visible = false; return; }
    if (this.calm || on < 0.5 || this.view.fov < 25 || (this.nextMeteor -= dt) > 0) return; this.nextMeteor = 14 + Math.random() * 26;
    const az = this.view.az + (Math.random() - 0.5) * 70, alt = clamp(this.view.alt + 8 + Math.random() * 22, 20, 80); m.uA.value.set(...dirFromAltAz(alt, az)); m.uB.value.set(...dirFromAltAz(alt - 8 - Math.random() * 14, az + (Math.random() - 0.5) * 30)); m.uH.value = 0; this.meteor.visible = true;
  }

  // --- yazılar
  labels(level, globe) {
    const g = this.g, s = this.ld, L = this.lv, D = this.data, fov = this.view.fov, inside = globe < 0.5; g.setTransform(s, 0, 0, s, 0, 0); g.clearRect(0, 0, this.w, this.h); if (this.dimTo != null && this.dimTo < 0.9) return;
    const F = '"Ysabeau Office", "Avenir Next", "Segoe UI", sans-serif', used = (this.keep || []).slice(); g.textBaseline = 'middle'; g.lineJoin = 'round';
    const put = (t, x, y, size, color, a, o = {}) => {
      g.font = `${o.w || 500} ${size}px ${F}`; const w = g.measureText(t).width, bx = o.c ? x - w / 2 : x, r = [bx - 3, y - size * 0.6, bx + w + 3, y + size * 0.6]; if (!o.force && used.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) return false;
      used.push(r); g.globalAlpha = a; g.strokeStyle = level > 0.12 ? 'rgba(20,50,90,.45)' : 'rgba(3,6,12,.75)'; g.lineWidth = 3; g.strokeText(t, bx, y); g.fillStyle = color; g.fillText(t, bx, y); return true;
    };
    const vis = (d) => !(inside && this.show.ground && d[1] < 0.004); const sel = this.sel;
    if (sel) { // seçim halkası
      const b = sel.kind === 'body' ? D.bodies[sel.id] : null, st = b ? null : this.stars[sel.i], d = b ? b.dir : this.world(st), p = vis(d) && this.project(d, st ? st.depth : 1); if (p) { const r = Math.max(13, b ? b.angle / (fov * RAD) * this.h * (b.id === 'Saturn' ? 2.5 : 1.25) : 13); if (r < 70) { g.globalAlpha = 0.95; g.strokeStyle = '#f3aca2'; g.lineWidth = 1.5; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.stroke(); } if (st) put(b ? b.name : st.name || st.des || '', p[0] + 19, p[1], 15, '#ffd9d2', 1, { force: 1 }); }
    }
    const hi = this.bright; if (hi && L.names > 0.02 && this.view.depth < 0.5) { // o anın en parlak cismi: kesikli halka ve etiket
      const b = hi.kind === 'body' ? D.bodies[hi.id] : null, st = b ? null : this.stars[hi.i], d = b ? b.dir : this.world(st), p = vis(d) && this.project(d); if (p && !this.behind(d, p)) {
        const disc = b ? b.angle / (fov * RAD) * this.h * (b.id === 'Saturn' ? 2.3 : 1) : 0, r = Math.max(17, disc * 1.3 + 8), on = sel && (b ? sel.id === hi.id : sel.i === hi.i); if (r < 90) {
          if (!on) { g.globalAlpha = 0.9 * L.names; g.strokeStyle = '#f3aca2'; g.lineWidth = 1.5; g.setLineDash([r * 0.5236, r * 0.5236]); g.lineDashOffset = r * 0.2618; g.beginPath(); g.arc(p[0], p[1], r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0; }
          const flip = p[0] + r + 90 > this.w - 8, x = (t, z) => { g.font = `600 ${z}px ${F}`; return flip ? p[0] - r - 7 - g.measureText(t).width : p[0] + r + 7; };
          if (!(on && st)) put(hi.name, x(hi.name, 16), p[1] - 5, 16, '#ffe9c9', L.names, { w: 600 }); put('En parlak', x('En parlak', 13), p[1] + 14, 13, '#f3aca2', L.names, { w: 600 }); } }
    }
    if (inside && this.show.ground) for (const [t, az, w] of [['Kuzey', 0, 1], ['Doğu', 90, 1], ['Güney', 180, 1], ['Batı', 270, 1], ['KD', 45], ['GD', 135], ['GB', 225], ['KB', 315]]) { const p = this.project(dirFromAltAz(-1.7 * Math.min(1, fov / 50), az)); if (p && fov > 8) put(t, p[0], p[1] + 6, w ? 16 : 13, '#e8eef2', w ? 0.95 : 0.6, { c: 1, w: 600 }); }
    if (!inside) for (const [t, az] of [['K', 0], ['D', 90], ['G', 180], ['B', 270]]) { const p = this.project(dirFromAltAz(0, az).map((x) => x * 1.05)); if (p) put(t, p[0], p[1], 16, '#e8eef2', 0.9 * (1 - this.view.depth * 0.6), { c: 1, w: 600 }); }
    if (L.names > 0.02) {
      const warm = '#ffe9c9'; if (this.view.depth < 0.5) for (const b of BODIES) { const d = D.bodies[b.id]; if (!vis(d.dir)) continue; if ((b.id === 'Uranus' || b.id === 'Neptune') && fov > 40 && inside && !(sel && sel.id === b.id)) continue; const p = this.project(d.dir); if (!p || this.behind(d.dir, p)) continue; const r = Math.min(this.h, d.angle / (fov * RAD) * this.h * (b.id === 'Saturn' ? 2.3 : 1)); put(b.name, p[0] + r + 9, p[1] + (r > 40 ? r * 0.4 : 0), 16, warm, L.names, { w: 600 }); }
      if (fov < 2.2 && inside) for (const m of D.moons) { const p = vis(m.dir) && this.project(m.dir); if (p) for (const dy of [14, -14, 30, -30]) if (put(m.name, p[0], p[1] + dy, 13, '#d9e2ea', 0.85 * L.names, { c: 1 })) break; }
    }
    if (L.lines > 0.02 && fov > 6) for (const c of this.cons) { if (this.view.depth > 0.5 && this.selCon !== c.i && !MAIN.has(c.id)) continue; const d = this.world(c); if (!vis(d) || (inside && this.show.ground && d[1] < 0.05)) continue; const p = this.project(d, c.depth); if (!p || this.behind(d, p)) continue; const on = this.selCon === c.i; put(c.name, p[0], p[1], on ? 17 : this.w < 600 ? 13 : 14, on ? '#ffd9d2' : '#f0b8b0', (on ? 1 : 0.72) * L.lines, { c: 1, w: on ? 600 : 500 }); }
    if (L.names > 0.02) { const max = inside ? 1.75 + Math.max(0, Math.log2(66 / fov)) * 1.25 : 1.3, lim = Math.min(max, this.pu.uLim.value - 1.9); let n = 0; for (const st of this.named) { if (st.mag > lim || n > 70) break; if (sel && sel.i === st.i) continue; if (!st.name && fov > 25) continue; const d = this.world(st); if (!vis(d)) continue; const p = this.project(d, st.depth); if (!p || this.behind(d, p)) continue; if (put(st.name || st.des, p[0] + 9, p[1], 13, '#cfdcea', 0.82 * L.names)) n++; } }
    if (!inside) { const p = this.project([0, 0, 0]); if (p) { g.globalAlpha = 1; g.fillStyle = '#f3aca2'; g.beginPath(); g.arc(p[0], p[1], 3, 0, 7); g.fill(); put(this.view.depth > 0.5 ? 'Dünya' : this.place || 'Sen', p[0] + 9, p[1], 14, '#ffd9d2', 1, { force: 1, w: 600 }); } }
    g.globalAlpha = 1;
  }
}
