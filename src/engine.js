// Motor de perfilado. Trabaja con los puntos faciales y los píxeles de la foto,
// todo dentro del teléfono.
const SIDES = [
  { up: [107, 66, 105, 63, 70], lo: [55, 65, 52, 53, 46], inner: 133, outer: 33, ala: 98,
    lid: [133, 173, 157, 158, 159, 160, 161, 246, 33], sign: -1 },
  { up: [336, 296, 334, 293, 300], lo: [285, 295, 282, 283, 276], inner: 362, outer: 263, ala: 327,
    lid: [362, 398, 384, 385, 386, 387, 388, 466, 263], sign: 1 },
];

export const STYLES = {
  natural:    { name: 'Natural',      mix: .25, th: 1.0,  arch: .10,  drop: .05, at: .62, end: .22 },
  suave:      { name: 'Arco suave',   mix: .7,  th: 1.0,  arch: .13,  drop: .07, at: .62, end: .16 },
  alto:       { name: 'Arco alto',    mix: .85, th: .95,  arch: .21,  drop: .06, at: .66, end: .12 },
  recta:      { name: 'Recta',        mix: .9,  th: 1.08, arch: .035, drop: .05, at: .58, end: .26 },
  redondeada: { name: 'Redondeada',   mix: .85, th: .98,  arch: .15,  drop: .13, at: .5,  end: .18 },
  poblada:    { name: 'Poblada',      mix: .5,  th: 1.34, arch: .11,  drop: .05, at: .62, end: .3 },
  fina:       { name: 'Fina',         mix: .8,  th: .62,  arch: .16,  drop: .08, at: .62, end: .14 },
};

export const COLORS = {
  auto: null, negro: [38, 30, 30], cafe: [66, 45, 35], castano: [98, 67, 48],
  miel: [138, 100, 66], rubio: [168, 135, 94], cobrizo: [132, 70, 42], gris: [120, 114, 112],
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lum = (r, g, b) => .299 * r + .587 * g + .114 * b;
export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Interpola en u una lista de [u, v] ordenada.
function at(list, u) {
  if (u <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (u <= list[i][0]) {
    const [a, b] = [list[i - 1], list[i]];
    return lerp(a[1], b[1], (u - a[0]) / (b[0] - a[0] || 1));
  }
  return list[list.length - 1][1];
}

// Rellena los huecos (peso 0) difundiendo la piel de alrededor: pirámide pull-push.
function fillHoles(rgb, wt, w, h) {
  if (w <= 2 || h <= 2) {
    let s = 0, c = [0, 0, 0];
    for (let i = 0; i < w * h; i++) { s += wt[i]; for (let k = 0; k < 3; k++) c[k] += rgb[i * 3 + k] * wt[i]; }
    for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = s ? c[k] / s : 180;
    return rgb;
  }
  const w2 = (w + 1) >> 1, h2 = (h + 1) >> 1, r2 = new Float32Array(w2 * h2 * 3), t2 = new Float32Array(w2 * h2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = (y >> 1) * w2 + (x >> 1), a = wt[i];
    t2[j] += a; r2[j * 3] += rgb[i * 3] * a; r2[j * 3 + 1] += rgb[i * 3 + 1] * a; r2[j * 3 + 2] += rgb[i * 3 + 2] * a;
  }
  for (let j = 0; j < t2.length; j++) if (t2[j] > 0) { for (let k = 0; k < 3; k++) r2[j * 3 + k] /= t2[j]; t2[j] = Math.min(1, t2[j]); }
  fillHoles(r2, t2, w2, h2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = wt[i]; if (a >= 1) continue;
    const fx = clamp((x - .5) / 2, 0, w2 - 1), fy = clamp((y - .5) / 2, 0, h2 - 1);
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(w2 - 1, x0 + 1), y1 = Math.min(h2 - 1, y0 + 1), dx = fx - x0, dy = fy - y0;
    for (let k = 0; k < 3; k++) {
      const v = lerp(lerp(r2[(y0 * w2 + x0) * 3 + k], r2[(y0 * w2 + x1) * 3 + k], dx), lerp(r2[(y1 * w2 + x0) * 3 + k], r2[(y1 * w2 + x1) * 3 + k], dx), dy);
      rgb[i * 3 + k] = lerp(v, rgb[i * 3 + k], a);
    }
  }
  return rgb;
}

function boxBlur(src, w, h, r) {
  r = Math.max(1, Math.round(r));
  const pass = (a, W, H) => { const o = new Float32Array(a.length);
    for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * W + clamp(x, 0, W - 1)];
      for (let x = 0; x < W; x++) { o[x * H + y] = s / (2 * r + 1); s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)]; } }
    return o; };
  return pass(pass(src, w, h), h, w);
}

/** Analiza una foto (canvas) y sus 478 puntos en píxeles. */
export function analyze(photo, pts) {
  const rO = pts[33], lO = pts[263], roll = Math.atan2(lO.y - rO.y, lO.x - rO.x);
  const sides = SIDES.map((S, i) => analyzeSide(photo, pts, S, roll, i));
  // Iguala altura, grosor y proporciones entre ambos lados para ganar simetría.
  const [a, b] = sides;
  for (const k of ['level', 'thick', 'u0', 'u1']) {
    const m = (a[k] + b[k]) / 2; a[k] = lerp(a[k], m, .55); b[k] = lerp(b[k], m, .55);
  }
  const conf = a.conf + b.conf || 1;
  const auto = [0, 1, 2].map(k => (a.color[k] * a.conf + b.color[k] * b.conf) / conf);
  const d = (p, q) => Math.hypot(pts[p].x - pts[q].x, pts[p].y - pts[q].y);
  const long = d(10, 152) / d(234, 454), jaw = d(172, 397) / d(234, 454);
  let shape = 'ovalado', style = 'suave';
  if (long > 1.42) { shape = 'alargado'; style = 'recta'; }
  else if (jaw > .9) { shape = 'de mandíbula marcada'; style = 'redondeada'; }
  else if (long < 1.17) { shape = 'redondo'; style = 'alto'; }
  const nose = (pts[1].x - pts[234].x) / (pts[454].x - pts[234].x || 1);
  return { photo, sides, auto, face: { shape, style, turned: nose < .28 || nose > .72 }, roll };
}

function analyzeSide(photo, pts, S, roll, index) {
  const O = pts[S.inner], E = pts[S.outer], W = Math.hypot(E.x - O.x, E.y - O.y);
  const ex = { x: Math.cos(roll) * S.sign, y: Math.sin(roll) * S.sign };   // hacia afuera
  const ey = { x: Math.sin(roll), y: -Math.cos(roll) };                    // hacia arriba
  const loc = p => { const x = p.x - O.x, y = p.y - O.y; return [(x * ex.x + y * ex.y) / W, (x * ey.x + y * ey.y) / W]; };
  const byU = l => l.map(i => loc(pts[i])).sort((p, q) => p[0] - q[0]);
  const up = byU(S.up), lo = byU(S.lo), lid = byU(S.lid);
  const uIn = Math.min(up[0][0], lo[0][0]), uOut = Math.max(up.at(-1)[0], lo.at(-1)[0]);

  // Recorte de trabajo alrededor de la ceja.
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const vTop = Math.max(...up.map(p => p[1])) + .5;
  for (const [u, v] of [[-.55, -.05], [1.75, -.05], [-.55, vTop], [1.75, vTop]]) {
    const x = O.x + W * (u * ex.x + v * ey.x), y = O.y + W * (u * ex.y + v * ey.y);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  x0 = clamp(Math.floor(x0), 0, photo.width - 2); y0 = clamp(Math.floor(y0), 0, photo.height - 2);
  const w = clamp(Math.ceil(x1) - x0, 2, photo.width - x0), h = clamp(Math.ceil(y1) - y0, 2, photo.height - y0);
  const src = photo.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, w, h), px = src.data, n = w * h;

  // Zona de la ceja en coordenadas locales, con margen, sin tocar nunca el párpado.
  const zone = new Float32Array(n), core = new Uint8Array(n), seed = new Float32Array(n), under = new Float32Array(n), U = new Float32Array(n), V = new Float32Array(n), L = new Float32Array(n);
  const ring = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, dx = x + x0 + .5 - O.x, dy = y + y0 + .5 - O.y;
    const u = U[i] = (dx * ex.x + dy * ex.y) / W, v = V[i] = (dx * ey.x + dy * ey.y) / W;
    L[i] = lum(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    const top = at(up, u), bot = at(lo, u), li = at(lid, u), floor = li + .24 * Math.max(.05, bot - li);
    const m = lerp(.15, .06, smooth(uOut - .3, uOut, u)), lowEdge = Math.max(floor, bot - m), hiEdge = top + m;
    zone[i] = smooth(lowEdge - .02, lowEdge + .02, v) * (1 - smooth(hiEdge - .02, hiEdge + .03, v)) * smooth(uIn - .27, uIn - .12, u) * (1 - smooth(uOut + .01, uOut + .15, u));
    // Solo por la sien o la frente entra pelo de la cabeza; por abajo son sombras del párpado.
    seed[i] = u > uOut - .15 || v > top ? .7 : 9;
    under[i] = smooth(lowEdge - .01, lowEdge + .07, v);
    core[i] = u > uIn - .03 && u < uOut + .03 && v > bot - .02 && v < top + .02 ? 1 : 0;
    if (zone[i] < .01 && v > bot - .1 && v < top + .3 && u > uIn - .25 && u < uOut + .1) ring.push(L[i]);
  }
  ring.sort((p, q) => p - q);
  const med = ring.length ? ring[(ring.length * .6) | 0] : 150;

  // Piel estimada debajo de la ceja.
  const skin = new Float32Array(n * 3), wt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) skin[i * 3 + k] = px[i * 4 + k];
    const dark = Math.max(0, med - L[i]) / (.2 * med), li = at(lid, U[i]);
    wt[i] = zone[i] > .01 || V[i] < li + .07 ? 0 : Math.exp(-dark * dark);
    if (wt[i] < .02) wt[i] = 0;
  }
  fillHoles(skin, wt, w, h);

  // Cuánto vello hay en cada píxel, por contraste con esa piel.
  const diffs = [];
  for (let i = 0; i < n; i++) if (core[i]) diffs.push(lum(skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2]) - L[i]);
  diffs.sort((p, q) => p - q);
  const contrast = Math.max(16, diffs.length ? diffs[(diffs.length * .85) | 0] : 0);
  const hair = new Float32Array(n);
  for (let i = 0; i < n; i++) hair[i] = clamp((lum(skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2]) - L[i]) / contrast, 0, 1.2);
  const dense = boxBlur(hair, w, h, W * .02);

  // Mide la ceja real columna a columna.
  const N = 24, sum = new Float32Array(N), m1 = new Float32Array(N), m2 = new Float32Array(N);
  for (let i = 0; i < n; i++) {
    const c = ((U[i] - uIn) / (uOut - uIn) * N) | 0;
    if (c < 0 || c >= N || U[i] < uIn || zone[i] < .5) continue;
    const a = Math.max(0, dense[i] - .25) * zone[i]; sum[c] += a; m1[c] += a * V[i]; m2[c] += a * V[i] * V[i];
  }
  const cen = [], thk = [], cellArea = (uOut - uIn) / N * W * W * .06;
  let conf = 0;
  for (let c = 0; c < N; c++) {
    const u = uIn + (c + .5) / N * (uOut - uIn), lc = (at(up, u) + at(lo, u)) / 2, lt = at(up, u) - at(lo, u);
    const q = clamp(sum[c] / cellArea, 0, 1) * smooth(14, 34, contrast);
    const mv = sum[c] ? m1[c] / sum[c] : lc, sd = sum[c] ? Math.sqrt(Math.max(0, m2[c] / sum[c] - mv * mv)) : 0;
    cen.push([u, lerp(lc, clamp(mv, lc - .14, lc + .14), q * .85)]);
    thk.push([u, lerp(lt, clamp(sd * 3.4, .06, .36), q * .8)]); conf += q / N;
  }
  const sm = l => l.map((p, i) => { let s = 0, t = 0; for (let j = -3; j <= 3; j++) if (l[i + j]) { const g = 4 - Math.abs(j); s += l[i + j][1] * g; t += g; } return [p[0], s / t]; });
  const center = sm(sm(cen)), width = sm(thk);

  // Color dominante del vello.
  let cr = [0, 0, 0], ct = 0;
  for (let i = 0; i < n; i++) if (core[i] && hair[i] > .7) { for (let k = 0; k < 3; k++) cr[k] += px[i * 4 + k]; ct++; }
  const color = ct > 20 ? cr.map(c => c / ct) : [84, 60, 48];

  // Guía clásica: inicio en la aleta de la nariz, final en la línea aleta–rabillo del ojo.
  const ala = loc(pts[S.ala]), eo = loc(E), mids = center.slice(5, 19), level = mids.reduce((s, p) => s + p[1], 0) / mids.length;
  const tailV = level - .06, uTail = ala[0] + (eo[0] - ala[0]) * (tailV - ala[1]) / Math.max(.2, eo[1] - ala[1]);
  const bellies = width.slice(3, 15).map(p => p[1]).sort((p, q) => p - q);
  const s = { index, W, O, ex, ey, x0, y0, w, h, lid, center, width, level, conf, color,
    thick: clamp(bellies[bellies.length >> 1], .13, .3),
    u0: lerp(uIn, clamp(ala[0], uIn - .1, uIn + .1), .5), u1: lerp(uOut, clamp(uTail, uOut - .12, uOut + .12), .5),
    ala: pts[S.ala], outerEye: E, iris: pts[S.sign < 0 ? 468 : 473] || O, src, skin, hair, core, zone, med, uOut, seed, under, U, V };
  s.clean = cleanLayer(s);
  return s;
}

// Capa de piel que borra el vello sobrante sin tocar el resto.
function cleanLayer(s) {
  const { w, h, src, zone, core, hair, W, med } = s, px = src.data, n = w * h;
  // Pelo de la cabeza o marcos de lentes: oscuro y conectado con el exterior de la zona.
  const mane = new Uint8Array(n), stack = [];
  for (let i = 0; i < n; i++) if (zone[i] < .02 && hair[i] > s.seed[i]) { mane[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < n && !mane[j] && !core[j] && hair[j] > .58) { mane[j] = 1; stack.push(j); }
  }
  // Si el pelo tapa la sien, el borrado termina antes para no pintar piel encima.
  let dark = 0, tot = 0;
  for (let i = 0; i < n; i++) if (s.U[i] > s.uOut + .06 && s.U[i] < s.uOut + .3 && Math.abs(s.V[i] - s.level) < .25) { tot++; dark += hair[i] > .5; }
  const cover = smooth(.2, .6, dark / (tot || 1)), tail = u => 1 - cover * smooth(s.uOut - .3, s.uOut - .06, u);
  const maneSoft = boxBlur(Float32Array.from(mane), w, h, Math.max(1, W * .012));
  const grown = boxBlur(hair.map((v, i) => zone[i] > .3 && !mane[i] ? smooth(.12, .3, v) : 0), w, h, Math.max(1, W * .022));
  const hole = grown.map((v, i) => v > .12 && zone[i] > .02 ? 1 : 0);
  // Rellena con la piel que rodea justo esa zona; así los bordes coinciden y no se nota el parche.
  const ch = [0, 1, 2].map(k => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = px[i * 4 + k]; return a; });
  const L = new Float32Array(n), skin = new Float32Array(n * 3), wt = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = lum(ch[0][i], ch[1][i], ch[2][i]);
  for (let i = 0; i < n; i++) {
    const d = Math.max(0, med - L[i]) / (.34 * med); for (let k = 0; k < 3; k++) skin[i * 3 + k] = ch[k][i];
    wt[i] = hole[i] || maneSoft[i] > .05 ? 0 : Math.exp(-d * d * d * d); if (wt[i] < .15) wt[i] = 0; else if (wt[i] > .6) wt[i] = 1;
  }
  fillHoles(skin, wt, w, h);
  for (let it = 0; it < 90; it++) for (let c = it & 1, i = w + 1; i < n - w - 1; i++) if (wt[i] === 0 && ((i % w + ((i / w) | 0)) & 1) === c)
    for (let k = 0; k < 3; k++) { const j = i * 3 + k; skin[j] += 1.75 * ((skin[j - 3] + skin[j + 3] + skin[j - w * 3] + skin[j + w * 3]) / 4 - skin[j]); }
  // Textura: mide el grano real de la piel para no dejar un parche liso.
  const bl = boxBlur(L, w, h, 2), hf = [];
  for (let i = 0; i < n; i += 3) if (wt[i] === 1) hf.push(Math.abs(L[i] - bl[i]));
  hf.sort((a, b) => a - b); const grain = hf.length ? hf[hf.length >> 1] * 1.3 : 1.5;
  const R = rng(7 + s.index), noise = new Float32Array(n); for (let i = 0; i < n; i++) noise[i] = R() * 2 - 1;
  const soft = boxBlur(noise, w, h, Math.max(1, W * .006)); let e = 0; for (const v of soft) e += v * v; e = Math.sqrt(e / n) || 1;
  const alpha = boxBlur(Float32Array.from(hole), w, h, Math.max(1, W * .012));
  const c = canvas(w, h), g = c.getContext('2d'), out = g.createImageData(w, h);
  for (let i = 0; i < n; i++) {
    const t = soft[i] / e * grain; for (let k = 0; k < 3; k++) out.data[i * 4 + k] = skin[i * 3 + k] + t;
    out.data[i * 4 + 3] = 255 * clamp(alpha[i] * 1.6, 0, 1) * (1 - clamp(maneSoft[i] * 1.4, 0, 1)) * tail(s.U[i]) * s.under[i] * smooth(.05, .8, zone[i]);
  }
  g.putImageData(out, 0, 0);
  // Mapa de vello existente: los pelos nuevos se concentran en los huecos.
  const f = canvas(w, h), fg = f.getContext('2d'), fo = fg.createImageData(w, h), dn = boxBlur(hair, w, h, Math.max(1, W * .012));
  for (let i = 0; i < n; i++) fo.data[i * 4 + 3] = 255 * .72 * smooth(.35, .95, dn[i]);
  fg.putImageData(fo, 0, 0); s.full = f;
  return c;
}

function hairLayer(s, color) {
  const c = canvas(s.w, s.h), g = c.getContext('2d');
  if (!color) { g.putImageData(s.src, 0, 0); return c; }
  const out = g.createImageData(s.w, s.h), px = s.src.data, base = lum(...s.color);
  for (let i = 0; i < s.w * s.h; i++) {
    const a = clamp(s.hair[i], 0, 1), l = lum(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) - base;
    for (let k = 0; k < 3; k++) out.data[i * 4 + k] = lerp(px[i * 4 + k], color[k] + l * .95, a);
    out.data[i * 4 + 3] = 255;
  }
  g.putImageData(out, 0, 0); return c;
}

/** Curva objetivo de la ceja: lista de {t,u,c,th}. */
function target(s, o) {
  const st = STYLES[o.style], u0 = s.u0, u1 = lerp(s.u0, s.u1, o.length), arch = Math.max(0, st.arch + o.arch), P = [];
  const ideal = t => t < st.at ? arch * (1 - Math.pow(1 - t / st.at, 1.8)) : arch - (arch + st.drop) * Math.pow((t - st.at) / (1 - st.at), 1.6);
  let mean = 0; for (let i = 5; i < 19; i++) mean += ideal((i + .5) / 24) / 14;
  const tilt = .4 * clamp(at(s.center, lerp(u0, u1, .6)) - at(s.center, lerp(u0, u1, .12)), -.1, .2);
  const T = s.thick * st.th * o.thick;
  for (let i = 0; i <= 48; i++) {
    const t = i / 48, u = lerp(u0, u1, t);
    const mix = clamp(st.mix + Math.abs(o.arch) * 4, 0, 1);
    let c = lerp(at(s.center, u), s.level + ideal(t) - mean + tilt * (t - .45), mix);
    const prof = lerp(.78, 1, smooth(0, .16, t)) * lerp(1, st.end, Math.pow(smooth(st.at - .08, 1, t), .9));
    let th = lerp(at(s.width, u) * st.th * o.thick, T * prof, clamp(mix + .35, 0, 1));
    th *= lerp(1, .55, smooth(.93, 1, t));
    const min = at(s.lid, u) + .13; if (c - th / 2 < min && u < 1.05) c = min + th / 2;
    P.push({ t, u, c: c + o.height, th });
  }
  // Limpia pequeños saltos.
  for (let k = 0; k < 3; k++) for (let i = 1; i < P.length - 1; i++) P[i].c = (P[i - 1].c + 2 * P[i].c + P[i + 1].c) / 4;
  return P;
}

function shapePath(g, P, grow = 0) {
  const top = P.map(p => [p.u, p.c + p.th / 2 + grow]), bot = P.map(p => [p.u, p.c - p.th / 2 - grow]).reverse();
  g.beginPath(); [...top, ...bot].forEach(([u, v], i) => i ? g.lineTo(u, v) : g.moveTo(u, v)); g.closePath();
}

// Pelos dibujados uno a uno siguiendo la dirección natural de crecimiento.
export function strokes(g, P, { color, amount, seed = 1, scale = 1, progress = 1 }) {
  const R = rng(seed), n = P.length - 1, len = P[n].u - P[0].u, N = Math.round(300 * len * amount);
  for (let i = 0; i < N; i++) {
    const t = Math.pow(R(), .92), f = t * n, k = Math.min(n - 1, f | 0), a = P[k], b = P[k + 1], q = f - k;
    const s = (R() + R() * .5) / 1.5 * 2 - 1, th = lerp(a.th, b.th, q), u = lerp(a.u, b.u, q), v = lerp(a.c, b.c, q) + s * th * .47;
    const slope = Math.atan2(b.c - a.c, b.u - a.u);
    const lift = lerp(1.25, .5, smooth(0, .3, t)) * (1 - smooth(.55, 1, t) * .75);
    let ang = slope + lift * lerp(1, -.25, smooth(-.5, 1, s)) + (R() - .5) * .3;
    const L = Math.min(lerp(.15, .12, t) * (.7 + R() * .6), th * 1.15 + .02) * scale, bend = -lift * .35;
    const r1 = R(), r2 = R(), r3 = R(); if (t > progress) continue;
    const mx = u + Math.cos(ang) * L * .5, my = v + Math.sin(ang) * L * .5, ex = mx + Math.cos(ang + bend) * L * .5, ey = my + Math.sin(ang + bend) * L * .5;
    const hw = (.0052 + r1 * .0036) * Math.sqrt(scale), nx = -Math.sin(ang) * hw, ny = Math.cos(ang) * hw, d = (r2 - .5) * 48;
    g.fillStyle = `rgba(${color.map(c => clamp(Math.round(c * .93 + d), 0, 255)).join()},${(.42 + r3 * .45) * lerp(.55, 1, smooth(0, .1, t))})`;
    g.beginPath(); g.moveTo(u - nx, v - ny); g.quadraticCurveTo(mx - nx, my - ny, ex, ey); g.quadraticCurveTo(mx + nx, my + ny, u + nx, v + ny); g.fill();
  }
}

export const defaults = style => ({ style, thick: 1, arch: 0, length: 1, height: 0, fill: .4, color: 'auto' });

/** Dibuja el resultado completo en un canvas nuevo del tamaño de la foto. */
export function render(model, o, out = canvas(model.photo.width, model.photo.height)) {
  const g = out.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.drawImage(model.photo, 0, 0);
  const chosen = COLORS[o.color], color = chosen || model.auto;
  for (const s of model.sides) {
    const P = target(s, o), W = s.W, first = P[0], last = P[P.length - 1];
    const local = c => c.setTransform(s.ex.x * W, s.ex.y * W, s.ey.x * W, s.ey.y * W, s.O.x - s.x0, s.O.y - s.y0);
    // Máscara de la nueva forma: borde suave y nacimiento difuminado.
    const hard = canvas(s.w, s.h), hg = hard.getContext('2d'); local(hg); hg.fillStyle = '#000'; shapePath(hg, P); hg.fill();
    const mask = canvas(s.w, s.h), mg = mask.getContext('2d'); mg.filter = `blur(${Math.max(.5, W * .024)}px)`; mg.drawImage(hard, 0, 0); mg.filter = 'none';
    local(mg); mg.globalCompositeOperation = 'destination-in';
    const fade = mg.createLinearGradient(first.u - .03, 0, first.u + .26, 0); fade.addColorStop(0, 'rgba(0,0,0,.12)'); fade.addColorStop(.5, 'rgba(0,0,0,.72)'); fade.addColorStop(1, '#000');
    mg.fillStyle = fade; mg.fillRect(-2, -2, 6, 6);

    g.drawImage(s.clean, s.x0, s.y0);
    const masked = (draw, alpha, op) => { const c = canvas(s.w, s.h), cg = c.getContext('2d'); draw(cg); cg.setTransform(1, 0, 0, 1, 0, 0);
      cg.globalCompositeOperation = 'destination-in'; cg.drawImage(mask, 0, 0); g.globalAlpha = alpha; g.globalCompositeOperation = op; g.drawImage(c, s.x0, s.y0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
    // 1) conserva el vello real dentro de la forma; 2) sombra de base; 3) pelos nuevos.
    s.keep ??= {}; const keep = s.keep[o.color] ??= hairLayer(s, chosen);
    masked(c => c.drawImage(keep, 0, 0), 1, 'source-over');
    if (o.fill > 0) {
      masked(c => { c.fillStyle = `rgb(${color.map(Math.round).join()})`; c.fillRect(0, 0, s.w, s.h); }, .03 + .26 * o.fill, 'source-over');
      const h = canvas(s.w, s.h), hc = h.getContext('2d'); local(hc);
      strokes(hc, P, { color, amount: .35 + 1.15 * o.fill, seed: 11 });
      hc.setTransform(1, 0, 0, 1, 0, 0); hc.globalCompositeOperation = 'destination-out'; hc.drawImage(s.full, 0, 0);
      g.filter = `blur(${clamp(W * .0022, .3, 1.2)}px)`; g.globalAlpha = .45 + .5 * o.fill; g.drawImage(h, s.x0, s.y0); g.filter = 'none'; g.globalAlpha = 1;
    }
  }
  return out;
}

/** Forma suelta (sin foto) para las miniaturas y la portada. */
export function sampleShape(style) {
  const c = [], w = []; for (let i = 0; i <= 24; i++) { const t = i / 24; c.push([t * 1.3, .08 * Math.sin(t * 2.4)]); w.push([t * 1.3, .2]); }
  const s = { u0: 0, u1: 1.3, center: c, width: w, lid: [[0, -9], [2, -9]], level: 0, thick: .2 };
  return target(s, { ...defaults(style), });
}
export function drawSample(cv, style, { color = [51, 16, 31], amount = 1.4, progress = 1, flip = false } = {}) {
  const g = cv.getContext('2d'), P = sampleShape(style), k = cv.width / 1.62; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  g.setTransform(flip ? -k : k, 0, 0, -k, flip ? cv.width - .12 * k : .12 * k, cv.height * .56);
  strokes(g, P, { color, amount, seed: 5, progress });
}
/** Líneas de medida (nariz, arco, rabillo) para mostrar cómo se calculó la forma. */
export function guides(model) {
  return model.sides.map(s => { const P = target(s, defaults(model.face.style)), pt = p => ({ x: s.O.x + s.W * (p.u * s.ex.x + (p.c + .12) * s.ey.x), y: s.O.y + s.W * (p.u * s.ex.y + (p.c + .12) * s.ey.y) });
    return { from: s.ala, to: [P[0], P[Math.round(STYLES[model.face.style].at * 48)], P[48]].map(pt) }; });
}
