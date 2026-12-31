// Page logic: 3D view, cuts, settings, AI advice and export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MF, free, initCore, sizeOf, tidy } from './core/mesh.js';
import { PIN, cutAll, depthOf, dowelMesh, planCuts, usable } from './core/cut.js';
import { detach, findTips, windowAt, windowFrame } from './core/tips.js';
import { analyse } from './core/analyse.js';
import { FILAMENTS, LAYERS, LIM, PATTERNS, SEAMS, STYLES, SUPPORTS, nearestLayer, parseAI, recommend, sanitize } from './core/settings.js';
import { pack } from './core/pack.js';
import { bambuConfig, build3mf } from './core/project.js';
import { sampleSolid } from './core/sample.js';
import { getLang, setLang, t } from './i18n.js';
import { modelPrompt, settingsPrompt } from './prompts.js';
/* global PROFILES, WASM64, READER */

const $ = id => document.getElementById(id), AX = [0, 1, 2];
const num = (x, d = 1) => x.toLocaleString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: d }), cm = x => num(x / 10);
const MACH = { A2L: { size: [330, 320, 325] }, A1: { size: [256, 256, 256] }, 'A1 mini': { size: [180, 180, 180] } };
const S = { solid: null, name: 'Totem', body: null, wins: [], off: [], sel: -1, cuts: [[], [], []], res: null, set: null, style: 'fine', filament: 'PLA Basic' };
const P = () => MACH[$('printer').value], prof = () => PROFILES[$('printer').value];
// Messages are kept as functions, so they follow the language when it changes.
const said = {};
const say = (id, f, err) => { const e = $(id), m = f ? f() : ''; said[id] = f && [f, err]; e.hidden = !m; e.textContent = m; e.classList.toggle('err', !!err); };
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem('atelier-' + k); localStorage.setItem('atelier-' + k, v); } catch (e) { return null; } };

/* ----- 3D view ----- */
const stage = $('stage'), rd = new THREE.WebGLRenderer({ antialias: true, alpha: true }), sc = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(35, 1, 1, 20000); cam.up.set(0, 0, 1);
rd.setPixelRatio(Math.min(2, devicePixelRatio)); stage.prepend(rd.domElement);
const oc = new OrbitControls(cam, rd.domElement); oc.addEventListener('change', () => draw());
sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a50, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-1, -1.4, 1.6); sc.add(sun);
const body = new THREE.Group(), planes = new THREE.Group(); sc.add(body, planes);
let pend = 0; const draw = () => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; rd.render(sc, cam); }); };
const fit = () => { const w = stage.clientWidth, h = stage.clientHeight; rd.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(); };
const stageRO = new ResizeObserver(fit); stageRO.observe(stage);
// After a graphics reset the browser hands back an empty context: rebuild the scene.
rd.domElement.addEventListener('webglcontextrestored', () => setTimeout(() => { if (S.solid) show(); }, 0));
const geo = m => { const g = m.getMesh(), b = new THREE.BufferGeometry(); let p = g.vertProperties;
  if (g.numProp > 3) { const q = new Float32Array(p.length / g.numProp * 3); for (let i = 0; i < q.length / 3; i++) for (let j = 0; j < 3; j++) q[i * 3 + j] = p[i * g.numProp + j]; p = q; }
  b.setAttribute('position', new THREE.BufferAttribute(p, 3)); b.setIndex(new THREE.BufferAttribute(g.triVerts, 1)); return b; };
const COL = [0xffffff, 0x2f6fed, 0xe8323f, 0x222026, 0xff8fb8, 0x3fb7c9];
const clear = g => { for (const c of [...g.children]) { c.geometry.dispose(); c.material.dispose(); g.remove(c); } };
function recentre() {
  const s = sizeOf(S.solid), R = Math.hypot(...s) * 0.62 * (S.res && S.res.pieces.length > 1 ? 1 + $('explode').value / 260 : 1), f = Math.tan(cam.fov / 2 * Math.PI / 180) * Math.min(1, cam.aspect), D = R / f;
  oc.target.set(0, 0, s[2] / 2); cam.position.set(-D * 0.42, -D * 0.86, s[2] / 2 + D * 0.26); oc.update(); draw();
}
function spread() {
  if (!S.res) return; const e = $('explode').value / 100, z = sizeOf(S.solid);
  body.children.forEach((c, i) => { const { k, n } = S.res.pieces[i]; c.position.set((k[0] - S.cuts[0].length / 2) * z[0] * 0.35 * e, (k[1] - S.cuts[1].length / 2) * z[1] * 0.35 * e, (k[2] - S.cuts[2].length / 2) * z[2] * 0.2 * e); if (n) c.position.add(new THREE.Vector3(...n).multiplyScalar(Math.max(...z) * 0.18 * e)); }); draw();
}
function show() {
  clear(body); clear(planes);
  const list = S.res ? S.res.pieces.map(p => p.m) : [S.body, ...S.off];
  list.forEach((m, i) => body.add(new THREE.Mesh(geo(m), new THREE.MeshStandardMaterial({ color: S.res ? COL[i % COL.length] : i ? 0xe8323f : 0xffffff, roughness: 0.75, flatShading: true }))));
  $('exbox').style.visibility = S.res && S.res.pieces.length > 1 ? 'visible' : 'hidden';
  if (!S.res) showPlanes(); showWins(); spread(); draw();
}
function showPlanes() {
  clear(planes); const b = S.body.boundingBox(), s = sizeOf(S.body);
  S.cuts.forEach((l, a) => l.forEach((at, i) => {
    const [u, v] = [0, 1, 2].filter(x => x !== a), g = new THREE.PlaneGeometry(1, 1), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xd3202f, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    if (a === 0) m.rotation.y = Math.PI / 2; if (a === 1) m.rotation.x = Math.PI / 2;
    m.scale.set((a === 0 ? s[2] : s[0]) * 1.12, (a === 2 ? s[1] : a === 1 ? s[2] : s[1]) * 1.12, 1);
    m.position.setComponent(a, at); m.position.setComponent(u, (b.min[u] + b.max[u]) / 2); m.position.setComponent(v, (b.min[v] + b.max[v]) / 2);
    m.userData = { a, i }; planes.add(m);
  })); draw();
}
// Drag a cut directly on the artwork
const ray = new THREE.Raycaster(); let drag = null;
const mouse = e => { const r = rd.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); };
const along = (a, o) => { // point of axis a closest to the mouse ray
  const d = new THREE.Vector3().setComponent(a, 1), w = o.clone().sub(ray.ray.origin), k = d.dot(ray.ray.direction), n = 1 - k * k;
  return n < 1e-4 ? null : (k * w.dot(ray.ray.direction) - w.dot(d)) / n; };
rd.domElement.addEventListener('pointerdown', e => {
  if (S.res || gizmo.axis) return; mouse(e);
  if (S.pick) { e.stopImmediatePropagation(); pickAt(); return; }
  const h = ray.intersectObjects([...planes.children, ...winG.children.filter(c => c.userData.win !== undefined)])[0]; if (!h) return;
  if (h.object.userData.win !== undefined) { if (h.object.userData.win !== S.sel) { e.stopImmediatePropagation(); select(h.object.userData.win); } return; }
  const { a, i } = h.object.userData, t = along(a, h.point); if (t === null) return;
  drag = { a, i, o: h.point.clone(), t, from: S.cuts[a][i] }; oc.enabled = false; rd.domElement.setPointerCapture(e.pointerId); e.stopImmediatePropagation();
}, true);
rd.domElement.addEventListener('pointermove', e => { if (!drag) return; mouse(e); const t = along(drag.a, drag.o); if (t !== null) { setCut(drag.a, drag.i, drag.from + t - drag.t); listCuts(); } });
for (const n of ['pointerup', 'pointercancel']) rd.domElement.addEventListener(n, () => { if (drag) { drag = null; oc.enabled = true; } });

/* ----- Cuts ----- */
const plan = () => tidy(() => planCuts(S.body, P()));
const setCut = (a, i, v) => { S.own = true; const b = S.body.boundingBox(); S.cuts[a][i] = Math.min(b.max[a] - 3, Math.max(b.min[a] + 3, v)); showPlanes(); };
const dropRes = () => { if (S.res) free(...S.res.pieces.flatMap(p => [p.m, p.flat]).filter(m => m && m !== S.body && m !== S.solid)); S.res = null; };
const reset = () => { if (S.res) { dropRes(); show(); } $('pieces').innerHTML = ''; say('cutmsg'); refresh(); };
const tooBig = () => { const b = S.body.boundingBox(), U = usable(P()); return [0, 1, 2].map(a => { const l = [b.min[a], ...[...S.cuts[a]].sort((x, y) => x - y), b.max[a]]; return l.some((v, i) => i && v - l[i - 1] > U[a] + 0.01); }); };
function listCuts(rebuild) {
  const b = S.body.boundingBox(), bad = tooBig();
  const n = S.cuts.flat().length, s = sizeOf(S.body), U = usable(P());
  setPick(S.pick); $('cutinfo').textContent = bad.some(Boolean) ? t('tooLong', AX.filter(a => bad[a]).map(a => t('axis')[a]).join(t('and')), cm(Math.min(...AX.filter(a => bad[a]).map(a => U[a]))))
    : n ? t('nCuts', n) : t('fits', s.map(cm).join(' × '));
  if (rebuild || !drag || $('cuts').childElementCount !== n) {
    $('cuts').innerHTML = S.cuts.flatMap((l, a) => l.map((_, i) => `<div class="cut"><label for="c${a}-${i}"><b></b></label><button data-del="${a},${i}" aria-label="${t('removeLabel')}">${t('remove')}</button><input type="range" id="c${a}-${i}" data-cut="${a},${i}" min="0" max="1000" step="1"></div>`)).join('');
  }
  S.cuts.forEach((l, a) => l.forEach((v, i) => { const e = $(`c${a}-${i}`), d = e.closest('.cut'); e.value = (v - b.min[a]) / (b.max[a] - b.min[a]) * 1000; d.querySelector('b').textContent = t('cutAt', t('axis')[a], cm(v - b.min[a])); d.classList.toggle('bad', bad[a]); }));
  $('docut').disabled = !n && !S.off.length; $('docut').textContent = t(S.res ? 'editCuts' : 'cut');
  $('autocut').disabled = $('addcut').disabled = !!S.res;
  $('cuts').querySelectorAll('input,button').forEach(e => { e.disabled = !!S.res; });
  listWins();
}
$('cuts').addEventListener('input', e => { const [a, i] = e.target.dataset.cut.split(',').map(Number), b = S.body.boundingBox(); setCut(a, i, b.min[a] + e.target.value / 1000 * (b.max[a] - b.min[a])); listCuts(); });
$('cuts').addEventListener('click', e => { const d = e.target.dataset.del; if (!d) return; const [a, i] = d.split(',').map(Number); S.own = true; S.cuts[a].splice(i, 1); showPlanes(); listCuts(); });
$('addcut').onclick = () => { // split the longest segment
  const b = S.body.boundingBox(); let best = [0, 0, 0];
  [2, 0, 1].forEach(a => { const l = [b.min[a], ...[...S.cuts[a]].sort((x, y) => x - y), b.max[a]]; l.forEach((v, i) => { if (i && v - l[i - 1] > best[0] + 0.01) best = [v - l[i - 1], a, (v + l[i - 1]) / 2]; }); });
  S.own = true; S.cuts[best[1]].push(best[2]); showPlanes(); listCuts(); };
$('autocut').onclick = () => { S.own = false; S.cuts = plan(); showPlanes(); listCuts(); };
const work = (key, fn) => new Promise(r => { $('busy').textContent = t(key); $('busy').hidden = false; setTimeout(async () => { try { r(await fn()); } catch (e) { console.error(e); r({ error: e }); } finally { $('busy').hidden = true; } }, 40); });
async function cut() {
  const r = await work('wCut', () => tidy(() => {
    const dia = +$('dowel').value, tips = [], dowels = {}; let m = S.solid, weak = 0;
    for (const w of S.wins) { // the same windows again, this time with connectors
      const d = detach(m, w, dia, S.cuts); m = d.rest; weak += d.weak;
      for (const [k, n] of Object.entries(d.dowels)) dowels[k] = (dowels[k] || 0) + n;
      for (const p of d.pieces) tips.push({ m: p.piece, flat: p.flat, n: w.n, k: AX.map(a => S.cuts[a].filter(c => c < w.q[a]).length) });
    }
    const r = cutAll(m, S.cuts, dia), U = usable(P()); let no = r.pieces.length;
    for (const [k, n] of Object.entries(dowels)) r.dowels[k] = (r.dowels[k] || 0) + n;
    for (const p of tips) { p.no = ++no; if (sizeOf(p.flat).some((v, i) => v > U[i])) p.flat = p.m; r.pieces.push(p); }
    r.weak += weak; return r;
  }));
  if (r.error) { say('cutmsg', () => t('eCut'), true); return false; }
  S.res = r; show(); showPieces(); refresh(); recentre(); return true;
}
function showPieces() {
  const U = usable(P()); $('pieces').innerHTML = '';
  S.res.pieces.forEach(p => { const s = sizeOf(p.flat || p.m), li = document.createElement('li'), big = s.some((v, i) => v > U[i] + 0.05); li.className = big ? 'err' : ''; for (const x of [t(p.n ? 'tipPiece' : 'piece', p.no), s.map(cm).join(' × ') + ' cm' + (big ? t('tooBig') : '')]) li.append(Object.assign(document.createElement('span'), { textContent: x })); $('pieces').append(li); });
  const { dowels, weak, dust } = S.res;
  say('cutmsg', () => {
    const d = Object.entries(dowels).filter(([k]) => parseFloat(k) !== PIN).map(([k, n]) => t('nDowels', n, num(parseFloat(k)), k.endsWith('D'))).join(', ');
    return [d && t('added', d), dowels[PIN] && t('pins', dowels[PIN], 2 * depthOf(PIN) - 1), weak && t('weak', weak), dust && t('dust', dust)].filter(Boolean).join(' ');
  });
}
$('docut').onclick = () => S.res ? reset() : cut();
$('dowel').onchange = () => { store('dowel', $('dowel').value); reset(); };

/* ----- Extremities: cutting windows that can be moved, turned and resized ----- */
const winG = new THREE.Group(); sc.add(winG);
const gizmo = new TransformControls(cam, rd.domElement); gizmo.setSpace('local'); gizmo.setSize(0.75); sc.add(gizmo.getHelper());
gizmo.addEventListener('change', () => draw());
gizmo.addEventListener('dragging-changed', e => { oc.enabled = !e.value; if (!e.value) applyWins(); });
gizmo.addEventListener('objectChange', () => { // the window follows the handles
  const w = S.wins[S.sel], o = gizmo.object; if (!w || !o) return; const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  new THREE.Matrix4().makeRotationFromQuaternion(o.quaternion).extractBasis(x, y, z); w.q = o.position.toArray(); w.u = x.toArray(); w.n = z.toArray();
  w.w = Math.max(2, Math.abs(o.scale.x)); w.h = Math.max(2, Math.abs(o.scale.y)); o.scale.set(w.w, w.h, 1); placeArrow(); listWins();
});
const arrow = new THREE.Vector3(0, 1, 0);
function placeArrow() { const w = S.wins[S.sel], c = winG.children.find(o => o.userData.arrow); if (!w || !c) return; const n = new THREE.Vector3(...w.n), l = Math.max(w.w, w.h) * 0.3; c.position.set(...w.q).addScaledVector(n, l * 0.5); c.quaternion.setFromUnitVectors(arrow, n); c.scale.setScalar(l); }
function showWins() {
  gizmo.detach(); clear(winG); $('wintools').hidden = !!S.res || S.sel < 0; if (S.res) return;
  S.wins.forEach((w, i) => {
    const f = windowFrame(w), on = i === S.sel, col = w.state === 'ok' ? 0xd3202f : 0x222026;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: on ? 0.5 : 0.28, side: THREE.DoubleSide, depthWrite: false }));
    p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.u), new THREE.Vector3(...f.v), new THREE.Vector3(...w.n))); p.position.set(...w.q); p.scale.set(w.w, w.h, 1); p.userData.win = i;
    winG.add(p); if (on) { gizmo.attach(p); winG.add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 20), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 }))); winG.children.at(-1).userData.arrow = true; }
  });
  placeArrow(); draw();
}
const select = i => { S.sel = i; showWins(); listWins(); };
function setMode(m) { gizmo.setMode(m); gizmo.showZ = m !== 'scale'; document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m)); draw(); }
document.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
// Applies every window without connectors, for the preview.
async function applyWins() {
  // The selected window is applied last, on top of the others, which are kept as they are.
  const cur = S.wins[S.sel], rest = S.wins.filter(w => w !== cur), key = JSON.stringify(rest.map(w => [w.q, w.n, w.u, w.w, w.h]));
  const put = (base, list) => { let m = base; const off = []; for (const w of list) { const d = detach(m, w); w.state = d.state; w.length = d.length; m = d.rest; off.push(...d.pieces.map(p => p.piece)); } return { m, off }; };
  const run = () => tidy(() => {
    const others = S.others && S.others.key === key ? S.others : { key, ...put(S.solid, rest) }, top = cur ? put(others.m, [cur]) : { m: others.m, off: [] };
    return { others, m: top.m, off: [...others.off, ...top.off] };
  });
  const r = S.solid.numTri() > 2e5 ? await work('wCut', run) : run(); if (r.error) return say('winmsg', () => t('eCut'), true);
  const old = [S.body, ...S.off, S.others && S.others.m, ...(S.others ? S.others.off : [])], keep = new Set([S.solid, r.m, ...r.off, r.others.m, ...r.others.off]);
  S.body = r.m; S.off = r.off; S.others = r.others; free(...old.filter(x => x && !keep.has(x)));
  if (!S.own) S.cuts = plan(); show(); refresh();
}
function listWins() {
  if ($('wins').childElementCount !== S.wins.length || listWins.lang !== getLang()) {
    listWins.lang = getLang();
    $('wins').innerHTML = S.wins.map((_, i) => `<div class="win"><button data-win="${i}"></button><button data-rm="${i}" aria-label="${t('removeLabel')}">${t('remove')}</button><div class="two size"><label class="f">${t('winW')}<input type="number" min="0.2" max="100" step="0.1" id="w-${i}-w"></label><label class="f">${t('winH')}<input type="number" min="0.2" max="100" step="0.1" id="w-${i}-h"></label></div></div>`).join('');
  }
  S.wins.forEach((w, i) => { const e = $('wins').children[i], on = i === S.sel; e.classList.toggle('bad', w.state !== 'ok'); e.children[0].setAttribute('aria-pressed', on); e.children[0].textContent = w.state === 'ok' ? t('win', i + 1, cm(w.length)) : t(w.state === 'empty' ? 'winEmpty' : 'winPartial', i + 1); e.children[2].hidden = !on; for (const k of ['w', 'h']) if (document.activeElement !== $(`w-${i}-${k}`)) $(`w-${i}-${k}`).value = Math.round(w[k]) / 10; });
  $('wins').querySelectorAll('input,button').forEach(e => { e.disabled = !!S.res; }); $('findtips').disabled = $('picktip').disabled = !!S.res;
}
const removeWin = i => { S.wins.splice(i, 1); S.sel = S.wins.length ? Math.min(i, S.wins.length - 1) : -1; applyWins(); };
$('wins').addEventListener('click', e => { const { win, rm } = e.target.dataset; if (win) select(+win === S.sel ? -1 : +win); if (rm) removeWin(+rm); });
$('wins').addEventListener('change', e => { const [, i, k] = e.target.id.split('-'), v = parseFloat(e.target.value) * 10; if (v >= 2 && v <= 1000) S.wins[i][k] = v; applyWins(); });
$('winflip').onclick = () => { const w = S.wins[S.sel]; w.n = w.n.map(x => -x); applyWins(); };
$('winfit').onclick = async () => { const w = S.wins[S.sel], b = await work('wFind', () => windowAt(S.solid, w.q, Math.min(w.w, w.h), w.n)); if (!b || b.error) return say('winmsg', () => t('noFit'), true); say('winmsg'); Object.assign(w, b); applyWins(); };
$('windel').onclick = () => removeWin(S.sel);
$('findtips').onclick = async () => {
  setPick(false); const f = await work('wFind', () => findTips(S.solid)); if (f.error) return say('winmsg', () => t('noTips'), true);
  const d = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), add = f.filter(x => !S.wins.some(w => d(w.q, x.q) < (w.w + x.w) / 2));
  S.wins.push(...add); say('winmsg', () => add.length ? t('found', add.length) : t('noTips')); await applyWins();
};
function setPick(on) { S.pick = !!on && !S.res; $('picktip').setAttribute('aria-pressed', S.pick); rd.domElement.style.cursor = S.pick ? 'crosshair' : ''; if (S.pick) say('winmsg', () => t('pickHelp')); }
$('picktip').onclick = () => { setPick(!S.pick); if (!S.pick) say('winmsg'); };
async function pickAt() {
  const h = ray.intersectObjects(body.children)[0]; if (!h) return; setPick(false); say('winmsg');
  const n = h.face.normal.clone(), into = new THREE.Raycaster(h.point.clone().addScaledVector(n, -0.05), n.clone().negate()), back = into.intersectObjects(body.children)[0], thick = Math.max(3, back ? back.distance : 10);
  const q = h.point.clone().addScaledVector(n, -thick / 2).toArray(), r = await work('wFind', () => windowAt(S.solid, q, thick));
  const ok = r && !r.error; if (!ok) say('winmsg', () => t('byHand')); // no clean cut there: a window to adjust by hand
  S.wins.push(ok ? r : { q, n: [0, 0, 1], u: [1, 0, 0], w: thick * 1.4 + 4, h: thick * 1.4 + 4 }); S.sel = S.wins.length - 1; await applyWins();
}

/* ----- Settings ----- */
const parts = () => S.res ? S.res.pieces.map(p => p.flat || p.m) : [S.body];
let infos = [];
const layers = () => LAYERS.filter(l => l in prof().process);
const FIELDS = ['filament', 'layer', 'walls', 'infill', 'pattern', 'support', 'brim', 'top', 'seam'];
const OPTIONS = { filament: FILAMENTS, layer: LAYERS, pattern: PATTERNS, support: SUPPORTS, seam: SEAMS };
function buildFields() {
  const colour = $('colour') ? $('colour').value : '#ffffff';
  $('fields').innerHTML = FIELDS.map(k => `<label class="f">${t('fields')[k]}${OPTIONS[k] ? `<select id="s-${k}">${(k === 'layer' ? layers() : OPTIONS[k]).map(v => `<option value="${v}">${t(k)[v]}</option>`).join('')}</select>` : `<input type="number" id="s-${k}" min="${LIM[k][0]}" max="${LIM[k][1]}">`}</label>`).join('') + `<label class="f">${t('colour')}<input type="color" id="colour" value="${colour}" style="height:44px;padding:4px"></label>`;
  $('styles').innerHTML = Object.keys(STYLES).map(k => `<button data-style="${k}">${t('styles')[k]}</button>`).join('');
}
function fill() {
  $('s-filament').value = S.filament; for (const k in S.set) $('s-' + k).value = S.set[k];
  $('styles').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.style === S.style)); summary();
}
function summary() {
  const s = S.set, v = infos.reduce((a, i) => { const sh = Math.min(i.volume, i.surface * (s.walls * 0.42)); return a + sh + (i.volume - sh) * s.infill / 100; }, 0) / 1000;
  const g = v * 1.26, n = S.res ? S.res.pieces.length : 1;
  $('summary').textContent = t('summary', n, g > 950 ? num(g / 1000) + ' kg' : Math.round(g / 10) * 10 + ' g');
}
const dims = () => { $('dims').textContent = `${S.name}, ${sizeOf(S.solid).map(cm).join(' × ')} cm`; };
function refresh() {
  say('outmsg'); $('openfile').hidden = true;
  infos = tidy(() => parts().map(analyse)); const s = sizeOf(S.solid);
  dims(); $('height').value = Math.round(s[2]) / 10;
  if (S.style) S.set = recommend(S.style, infos, layers()); fill(); listCuts();
}
$('styles').onclick = e => { const k = e.target.dataset.style; if (!k) return; S.style = k; S.set = recommend(k, infos, layers()); fill(); };
$('fields').addEventListener('change', e => { const k = e.target.id.slice(2); if (e.target.id === 'colour') return;
  const { out } = sanitize({ [k]: e.target.value }, layers()); if (k === 'filament') { S.filament = out.filament; store('filament', S.filament); } else if (k in out) { S.set[k] = out[k]; S.style = null; } fill(); });

/* ----- AI advice ----- */
const copy = async (btn, text) => { let ok = true; try { await navigator.clipboard.writeText(text); } catch (e) { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch (x) { ok = false; } a.remove(); } btn.textContent = t(ok ? 'copied' : 'copyNo'); setTimeout(() => { btn.textContent = t('copy'); }, 1800); };
$('copyai').onclick = e => copy(e.target, settingsPrompt(getLang(), {
  printer: $('printer').value, layers: layers(), name: S.name, size: sizeOf(S.solid).map(cm).join(' x '), filament: S.filament,
  pieces: infos.map(i => ({ size: i.size.map(cm).join(' x '), volume: Math.round(i.volume / 1000), base: cm(i.base / 10), over: cm(i.over / 10) }))
}));
$('copyidea').onclick = e => copy(e.target, modelPrompt(getLang(), $('idea').value.trim() || $('idea').placeholder));
$('applyai').onclick = () => {
  const { out, bad } = parseAI($('aitext').value, layers()), ks = Object.keys(out);
  if (!ks.length) return say('aimsg', () => t('aiNone'), true);
  const { filament, ...r } = out; if (filament) S.filament = filament; Object.assign(S.set, r); S.style = null; fill();
  const names = l => l.map(k => t('fields')[k].toLowerCase()).join(', ');
  say('aimsg', () => t('aiDone', ks.length, names(ks)) + (bad.length ? t('aiBad', names(bad)) : ''));
};

/* ----- Loading ----- */
const ground = m => { const b = m.boundingBox(); return m.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]); };
function setSolid(m) {
  const old = [S.solid, S.body, ...S.off, S.others && S.others.m, ...(S.others ? S.others.off : []), m]; S.others = null; dropRes(); S.solid = tidy(() => ground(m)); S.body = S.solid; S.wins = []; S.off = []; S.sel = -1; S.own = false; S.pick = false; free(...old);
  S.cuts = plan(); if (!S.style) S.style = 'fine'; $('pieces').innerHTML = ''; say('cutmsg'); say('aimsg'); say('winmsg'); show(); refresh(); recentre();
}
// Reading runs in a worker: the window stays alive, and a crash there is only an error message.
let wasm = null;
const inWorker = msg => new Promise((ok, no) => {
  const url = URL.createObjectURL(new Blob([READER], { type: 'text/javascript' })), w = new Worker(url);
  const end = f => { w.terminate(); URL.revokeObjectURL(url); f(); };
  w.onmessage = ({ data: d }) => {
    if (d.done) end(() => ok(d.done)); else if (d.error) end(() => no(new Error(d.error)));
    else $('busy').textContent = d.progress < 1 ? `${t('wRead')} ${Math.floor(d.progress * 100)} %` : t('wClean');
  };
  w.onerror = e => { e.preventDefault(); end(() => no(new Error('heavy'))); };
  w.postMessage({ wasm, ...msg }, msg.soup ? [msg.soup.buffer] : []);
});
async function readFile(f) {
  const ext = f.name.split('.').pop().toLowerCase(); let msg = { file: f, ext };
  if (ext === '3mf' || ext === 'glb') { // these formats cannot be read piece by piece
    if (f.size > 250e6) throw new Error('heavy');
    const buf = await f.arrayBuffer(), o = ext === '3mf' ? new ThreeMFLoader().parse(buf) : (await new Promise((r, j) => new GLTFLoader().parse(buf, '', r, j))).scene;
    o.updateMatrixWorld(true); let size = 0, k = 0; const v = new THREE.Vector3(), count = g => (g.index || g.attributes.position).count;
    o.traverse(c => { if (c.isMesh) size += count(c.geometry) * 3; }); const soup = new Float32Array(size);
    o.traverse(c => { if (!c.isMesh) return; const p = c.geometry.attributes.position, ix = c.geometry.index, n = count(c.geometry), neg = c.matrixWorld.determinant() < 0;
      for (let i = 0; i < n; i++) { const j = neg ? i - i % 3 + [1, 0, 2][i % 3] : i; v.fromBufferAttribute(p, ix ? ix.getX(j) : j).applyMatrix4(c.matrixWorld); soup[k++] = v.x; soup[k++] = v.y; soup[k++] = v.z; } });
    msg = { soup };
  } else if (ext !== 'stl' && ext !== 'obj') throw new Error('format');
  const r = await inWorker(msg); let m = new MF(new MF._Mesh({ numProp: 3, vertProperties: r.V, triVerts: r.T }));
  if (ext === 'obj' || ext === 'glb') m = m.rotate([90, 0, 0]); // these formats have height along Y
  return { ...r, m };
}
async function load(f) {
  if (!f) return; const r = await work('wRead', () => readFile(f));
  if (r.error) return say('loadmsg', () => t({ format: 'eFormat', open: 'eOpen', empty: 'eEmpty', heavy: 'eHeavy' }[r.error.message] || 'eRead'), true);
  S.name = f.name.replace(/\.[^.]+$/, ''); let m = r.m;
  const metres = Math.max(...sizeOf(m)) < 5, lost = r.lost > 0.001; if (metres) m = m.scale(1000);
  const light = r.dev > 0, dev = r.dev * (metres ? 1000 : 1);
  say('loadmsg', () => t(metres ? 'metres' : 'loaded') + (lost ? t('lost', Math.max(1, Math.round(r.lost * 100))) : r.repaired ? t('repaired') : '') + (light ? ' ' + t('light', num(r.from / 1e6), num(m.numTri() / 1e6), num(Math.max(dev, 0.01), 2)) : ''), lost); setSolid(m);
}
$('file').onchange = e => { load(e.target.files[0]); e.target.value = ''; };
for (const n of ['dragover', 'dragleave', 'drop']) addEventListener(n, e => { e.preventDefault(); $('drop').classList.toggle('on', n === 'dragover'); if (n === 'drop') load(e.dataTransfer.files[0]); });
$('height').onchange = () => { const h = parseFloat($('height').value) * 10, c = sizeOf(S.solid)[2]; if (h >= 5 && h <= 3000 && Math.abs(h - c) > 0.05) setSolid(S.solid.scale(h / c)); else $('height').value = Math.round(c) / 10; };
$('printer').onchange = () => { store('printer', $('printer').value); buildFields(); if (!S.style) S.set.layer = nearestLayer(S.set.layer, layers()); setSolid(S.solid); };
document.querySelectorAll('[data-rot]').forEach(b => { b.onclick = () => { const r = [0, 0, 0]; r[b.dataset.rot] = 90; setSolid(S.solid.rotate(r)); }; });
$('explode').oninput = spread; $('recentre').onclick = recentre;

/* ----- Export ----- */
function project() {
  const pcs = S.res ? S.res.pieces.map(p => ({ m: p.flat || p.m, name: t(p.n ? 'tipPiece' : 'piece', p.no) })) : [{ m: S.solid, name: S.name }];
  const dw = S.res ? Object.entries(S.res.dowels).filter(([d]) => parseFloat(d) !== PIN).flatMap(([d, n]) => Array.from({ length: n }, () => ({ m: dowelMesh(d), name: t('dowel', num(parseFloat(d))) }))) : [];
  const pl = pack([...pcs, ...dw].map(p => ({ ...p, size: sizeOf(p.m) })), P());
  return { n: pl.length, data: build3mf(pl, P(), bambuConfig(prof(), S.set, S.filament, $('colour').value.toUpperCase()), S.name) };
}
// Returns true once saved, false if the user cancelled.
async function save(name, data) {
  if (window.desktop) return window.desktop.save(name, data);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'model/3mf' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
$('export').onclick = async () => {
  $('openfile').hidden = true;
  if (!S.res && (S.cuts.flat().length || S.off.length) && !await cut()) return;
  const U = usable(P()); if (parts().some(m => sizeOf(m).some((v, i) => v > U[i] + 0.05))) return say('outmsg', () => t('eBig'), true);
  const r = await work('wFile', () => tidy(project)); if (r.error) return say('outmsg', () => t('eFile'), true);
  if (r.n > 36) return say('outmsg', () => t('ePlates', r.n), true);
  const fn = (S.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'artwork') + '.3mf';
  try { if (!await save(fn, r.data)) return say('outmsg', () => t('saveNo')); } catch (e) { console.error(e); return say('outmsg', () => t('saveBad'), true); }
  say('outmsg', () => t('ready', fn, r.n)); $('openfile').hidden = !window.desktop;
};
$('openfile').onclick = async () => { if (!await window.desktop.openSaved()) say('outmsg', () => t('openBad'), true); };

/* ----- Updates (installed desktop app only) ----- */
if (window.desktop && window.desktop.info) window.desktop.info().then(({ version, updates }) => {
  $('about').hidden = false; $('version').textContent = `Print Atelier ${version}`; if (!updates) return;
  $('checkupdate').hidden = false;
  window.desktop.onUpdate(u => { $('update').hidden = false; $('restart').hidden = u.state !== 'ready'; say('updatemsg', () => u.state === 'ready' ? t('update', u.version) : t('updLoading', u.percent)); });
  $('restart').onclick = () => window.desktop.installUpdate();
  $('checkupdate').onclick = async () => {
    $('checkupdate').disabled = true; say('checkmsg', () => t('updChecking')); const r = await window.desktop.checkUpdate();
    say('checkmsg', () => t({ none: 'updNone', ready: 'updReady', busy: 'updChecking' }[r] || 'updError')); $('checkupdate').disabled = false;
  };
});

/* ----- Language and start-up ----- */
function applyLang(l) {
  setLang(l); store('lang', getLang()); document.documentElement.lang = getLang(); document.title = t('title');
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
  document.querySelectorAll('[data-p]').forEach(e => { e.placeholder = t(e.dataset.p); });
  document.querySelectorAll('[data-l]').forEach(e => e.setAttribute('aria-label', t(e.dataset.l)));
  document.querySelectorAll('[data-lang]').forEach(e => e.setAttribute('aria-pressed', e.dataset.lang === getLang()));
  buildFields(); for (const [id, m] of Object.entries(said)) if (m) say(id, ...m);
  if (S.solid) { dims(); fill(); listCuts(true); if (S.res) showPieces(); }
}
document.querySelectorAll('[data-lang]').forEach(b => { b.onclick = () => applyLang(b.dataset.lang); });
(async () => {
  const pr = store('printer'), d = store('dowel'), f = store('filament');
  setMode('translate'); if (MACH[pr]) $('printer').value = pr; if (['0', '6', '8', '10'].includes(d)) $('dowel').value = d; if (FILAMENTS.includes(f)) S.filament = f;
  say('loadmsg', () => t('example')); applyLang(store('lang') || (navigator.language.startsWith('fr') ? 'fr' : 'en'));
  wasm = Uint8Array.from(atob(WASM64), c => c.charCodeAt(0)); await initCore(wasm); setSolid(sampleSolid()); $('busy').hidden = true;
})().catch(e => { console.error(e); $('busy').textContent = t('eStart'); });
