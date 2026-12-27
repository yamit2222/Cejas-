import { Capacitor, registerPlugin, SystemBars } from '@capacitor/core';
import { App } from '@capacitor/app';
import { analyze, render, guides, drawSample, defaults, canvas, STYLES, COLORS } from './engine.js';

const $ = id => document.getElementById(id), native = Capacitor.isNativePlatform(), Galeria = registerPlugin('Galeria');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = ms => new Promise(r => setTimeout(r, ms));
const TIP = $('msg').textContent;
let model, opts, result, box, wide = false, holding = false, saved = true, job = 0;

// ---- Detección facial (modelo incluido en la app) ----
let mesh, ready;
const limit = (p, ms) => Promise.race([p, wait(ms).then(() => { throw Error('El análisis tardó demasiado'); })]);
// La vista previa web no sirve los archivos .data ni .binarypb: ahí llegan dentro de datos.json.
async function webFiles() {
  if (native || !window.claude?.use) return {};
  const d = await (await fetch('ia/datos.json')).json();
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, URL.createObjectURL(new Blob([Uint8Array.from(atob(v), c => c.charCodeAt(0))]))]));
}
function loadModel() {
  return ready ??= (async () => {
    const extra = await webFiles();
    mesh = new window.FaceMesh({ locateFile: f => extra[f] || 'ia/' + f });
    mesh.setOptions({ maxNumFaces: 1, refineLandmarks: true, minDetectionConfidence: .5, minTrackingConfidence: .5 });
    await limit(mesh.initialize(), 60000);
  })().catch(e => { ready = null; throw e; });
}
async function landmarks(img) {
  await loadModel(); mesh.reset();
  let found; mesh.onResults(r => { found = r.multiFaceLandmarks?.[0]; });
  await limit(mesh.send({ image: img }), 60000);
  return found?.map(p => ({ x: p.x * img.width, y: p.y * img.height }));
}

async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = url; await i.decode();
    const k = Math.min(1, 2400 / Math.max(i.naturalWidth, i.naturalHeight)), c = canvas(i.naturalWidth * k, i.naturalHeight * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url); if (native) Galeria.limpiar().catch(() => {}); }
}

const bounds = (pts, padX, padT, padB) => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  return { x: Math.min(...xs) - w * padX, y: Math.min(...ys) - h * padT, w: w * (1 + 2 * padX), h: h * (1 + padT + padB) }; };

async function open(file) {
  if (!file) return;
  const id = ++job; model = null; result = null; wide = true; saved = true;
  $('msg').className = ''; $('msg').textContent = TIP; $('lines').innerHTML = ''; $('lines').style.opacity = 1;
  show('edit'); $('panel').hidden = true; busy('Abriendo tu foto…'); controls(false);
  try {
    let photo; try { photo = await readPhoto(file); } catch { throw Error('No se pudo abrir esa imagen. Prueba con una foto JPG o PNG.'); }
    if (id !== job) return;
    box = { face: { x: 0, y: 0, w: photo.width, h: photo.height } }; paint(photo); busy('Midiendo tu rostro…'); await wait(60);
    let pts; try { pts = await landmarks(photo); } catch (e) { console.error(e); throw Error('No se pudo iniciar el análisis. Actualiza "Android System WebView" en Play Store y vuelve a intentarlo.'); }
    if (id !== job) return;
    if (!pts) throw Error('No encontramos un rostro. Usa una foto de frente donde se vean bien las dos cejas.');
    if (Math.hypot(pts[33].x - pts[133].x, pts[33].y - pts[133].y) < 28) throw Error('El rostro se ve muy pequeño. Acércate un poco más a la cámara.');
    const m = analyze(photo, pts);
    box = { face: bounds(pts, .22, .28, .14), brows: bounds([...m.sides.flatMap(s => s.center.map(([u, v]) => ({ x: s.O.x + s.W * (u * s.ex.x + v * s.ey.x), y: s.O.y + s.W * (u * s.ex.y + v * s.ey.y) }))), pts[145], pts[374]], .12, .6, .7) };
    paint(photo); drawGuides(m); if (!calm) await wait(1500); if (id !== job) return;
    model = m; opts = defaults(m.face.style); $('panel').hidden = false; controls(true); busy('');
    $('advice').textContent = m.face.turned ? 'Tu rostro está algo girado. Con una foto de frente el resultado será más exacto.'
      : `Tu rostro parece ${m.face.shape}. Te recomendamos la forma ${STYLES[m.face.style].name.toLowerCase()}.`;
    saved = false; $('lines').style.opacity = 0; wide = false; sync(); update();
  } catch (e) { if (id !== job) return; close(); $('msg').textContent = e.message; $('msg').className = 'bad'; }
}
function close() { job++; model = result = null; box = null; $('view').width = 1; saved = true; show('home'); $('msg').textContent = TIP; $('msg').className = ''; }
function show(s) { $('home').hidden = s !== 'home'; $('edit').hidden = s !== 'edit'; if (native) SystemBars.setStyle({ style: s === 'edit' ? 'DARK' : 'LIGHT' }).catch(() => {}); }
function busy(t) { $('busy').textContent = t; $('busy').hidden = !t; }
function controls(on) { for (const b of ['save', 'share']) $(b).disabled = !on; $('zoom').hidden = $('before').hidden = !on; }

// ---- Vista ----
let queued;
function update() { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; if (!model) return; result = render(model, opts, result || undefined); paint(); }); }
function paint(src = holding ? model.photo : result) {
  if (!src || !box) return;
  const v = $('view'), r = $('stage').getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1);
  v.width = r.width * d; v.height = r.height * d;
  const b = !wide && box.brows || box.face, k = Math.min(v.width / b.w, v.height / b.h), ox = v.width / 2 - (b.x + b.w / 2) * k, oy = v.height / 2 - (b.y + b.h / 2) * k;
  const g = v.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, ox, oy, src.width * k, src.height * k); paint.map = p => ({ x: (p.x * k + ox) / d, y: (p.y * k + oy) / d });
}
function drawGuides(m) {
  $('lines').innerHTML = guides(m).flatMap(({ from, to }) => to.map(t => { const a = paint.map(from), b = paint.map(t); return `<line pathLength="1" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`; })).join('');
}

// ---- Controles ----
const SL = ['thick', 'arch', 'length', 'height', 'fill'];
function sync() {
  for (const k of SL) $(k).value = opts[k];
  for (const b of $('styles').children) b.setAttribute('aria-pressed', b.dataset.k === opts.style);
  for (const b of $('colors').children) b.setAttribute('aria-pressed', b.dataset.k === opts.color);
  $('styles').querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  $('zoom').textContent = wide ? 'Ver cejas' : 'Ver rostro'; $('colors').querySelector('i').style.background = `rgb(${model.auto.map(Math.round)})`;
}
const change = f => { f(); saved = false; sync(); update(); };
for (const [k, s] of Object.entries(STYLES)) {
  const b = document.createElement('button'), c = canvas(312, 186); b.dataset.k = k; b.append(c, s.name); drawSample(c, k); b.onclick = () => change(() => { opts.style = k; }); $('styles').append(b);
}
const NAMES = { auto: 'El tuyo', negro: 'Negro', cafe: 'Café', castano: 'Castaño', miel: 'Miel', rubio: 'Rubio', cobrizo: 'Cobrizo', gris: 'Gris' };
for (const k of Object.keys(COLORS)) {
  const b = document.createElement('button'), i = document.createElement('i'); b.dataset.k = k; if (COLORS[k]) i.style.background = `rgb(${COLORS[k]})`; b.append(i, NAMES[k]); b.onclick = () => change(() => { opts.color = k; }); $('colors').append(b);
}
for (const k of SL) $(k).oninput = e => { opts[k] = +e.target.value; saved = false; update(); };
$('reset').onclick = () => change(() => { opts = defaults(model.face.style); });
document.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => {
  document.querySelectorAll('[data-tab]').forEach(o => { const on = o === t; o.setAttribute('aria-selected', on); $('p-' + o.dataset.tab).hidden = !on; }); paint(); });
$('zoom').onclick = () => { wide = !wide; sync(); paint(); };
const hold = on => e => { e?.preventDefault?.(); if (!model || holding === on) return; holding = on; $('before').textContent = on ? 'Así eran antes' : 'Mantén para ver el antes'; paint(); };
for (const el of [$('before'), $('view')]) { el.onpointerdown = hold(true); el.onpointerup = el.onpointercancel = el.onpointerleave = hold(false); el.oncontextmenu = e => e.preventDefault(); }
$('before').onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') hold(true)(e); }; $('before').onkeyup = hold(false);

$('take').onclick = () => $('cam').click(); $('pick').onclick = () => $('gal').click();
for (const i of [$('cam'), $('gal')]) i.onchange = () => { const f = i.files[0]; i.value = ''; open(f); };

// ---- Guardar, compartir, salir ----
let tt; function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); }
const fileName = () => `Cejalia_${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}.jpg`;
const jpeg = () => render(model, opts).toDataURL('image/jpeg', .94);
async function exportWith(btn, fn) { if (!model) return; btn.disabled = true; try { await fn(jpeg(), fileName()); } catch (e) { if (e?.name !== 'AbortError') { console.error(e); toast('No se pudo completar. Revisa el espacio libre e inténtalo de nuevo.'); } } finally { btn.disabled = false; } }
$('save').onclick = () => exportWith($('save'), async (url, name) => {
  if (native) await Galeria.guardar({ datos: url.split(',')[1], nombre: name });
  else if (window.claude?.use) {
    const d = await window.claude.use('downloads'); if (!d) { toast('Aquí no se puede descargar la foto'); return; }
    await d.save({ filename: name, data: new Blob([Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0))], { type: 'image/jpeg' }) }); saved = true; return toast('Foto lista');
  } else Object.assign(document.createElement('a'), { href: url, download: name }).click();
  saved = true; toast('Guardada en tu galería'); });
$('share').onclick = () => exportWith($('share'), async (url, name) => {
  if (native) return Galeria.compartir({ datos: url.split(',')[1], nombre: name });
  const f = new File([await (await fetch(url)).blob()], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else toast('Este navegador no permite compartir imágenes'); });
function goBack() {
  const d = document.querySelector('dialog[open]'); if (d) return d.close();
  if ($('edit').hidden) return native && App.exitApp();
  if (saved || !model) close(); else $('leave').showModal();
}
if (!native && window.claude?.use) $('share').hidden = true; // La vista previa web no permite compartir.
$('back').onclick = goBack; $('discard').onclick = () => { $('leave').close(); close(); };
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => $(b.dataset.open).showModal());
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
if (native) App.addListener('backButton', goBack);
addEventListener('resize', () => { if (model) paint(); });

// ---- Portada: dos cejas que crecen pelo a pelo ----
(function hero() {
  const h = $('hero'), g = h.getContext('2d'), a = canvas(500, 400), b = canvas(500, 400), t0 = performance.now();
  (function frame(t) {
    const p = calm ? 1 : Math.min(1, (t - t0) / 1400), o = { progress: 1 - (1 - p) ** 3, amount: 2.1 };
    drawSample(a, 'alto', { ...o, flip: true }); drawSample(b, 'alto', o);
    g.clearRect(0, 0, h.width, h.height); g.drawImage(a, 20, 90); g.drawImage(b, 560, 90);
    if (p < 1) requestAnimationFrame(frame);
  })(t0);
})();
if (native) setTimeout(() => loadModel().catch(() => {}), 800);
show('home');
