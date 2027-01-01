// Page logic: 3D view, cuts, settings, AI advice and export.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MF, free, initCore, sizeOf, tidy } from './core/mesh.js';
import { PIN, cutAll, depthOf, dowelMesh, planCuts, usable } from './core/cut.js';
import { detachAll, findTips, inspect, layFlat, toBase, windowAt, windowFrame } from './core/tips.js';
import { LIMIT } from './core/stream.js';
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
const S = { solid: null, name: 'Totem', body: null, bodies: [], wins: [], off: [], sel: -1, cuts: [[], [], []], res: null, set: null, style: 'balanced', filament: 'PLA Basic' };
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
// The scroll wheel must never change a number by accident.
addEventListener('wheel', () => { const e = document.activeElement; if (e && e.type === 'number') e.blur(); }, { passive: true, capture: true });
const mouse = e => { const r = rd.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); };
const along = (a, o) => { // point of axis a closest to the mouse ray
  const d = new THREE.Vector3().setComponent(a, 1), w = o.clone().sub(ray.ray.origin), k = d.dot(ray.ray.direction), n = 1 - k * k;
  return n < 1e-4 ? null : (k * w.dot(ray.ray.direction) - w.dot(d)) / n; };
rd.domElement.addEventListener('pointerdown', e => {
  if (S.res) { pressed = [e.clientX, e.clientY]; return; } if (gizmo.axis) return; mouse(e);
  if (S.pick) { e.stopImmediatePropagation(); pickAt(); return; }
  const h = ray.intersectObjects([...planes.children, ...winG.children.filter(c => c.userData.win !== undefined)])[0]; if (!h) return;
  if (h.object.userData.win !== undefined) { if (h.object.userData.win !== S.sel) { e.stopImmediatePropagation(); select(h.object.userData.win); } return; }
  const { a, i } = h.object.userData, t = along(a, h.point); if (t === null) return;
  drag = { a, i, o: h.point.clone(), t, from: S.cuts[a][i] }; oc.enabled = false; rd.domElement.setPointerCapture(e.pointerId); e.stopImmediatePropagation();
}, true);
let pressed = null;
rd.domElement.addEventListener('click', e => { if (!S.res || !pressed || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 5) return; mouse(e); const h = ray.intersectObjects(body.children)[0]; if (h) light(body.children.indexOf(h.object)); });
rd.domElement.addEventListener('pointermove', e => { if (!drag) return; mouse(e); const t = along(drag.a, drag.o); if (t !== null) { setCut(drag.a, drag.i, drag.from + t - drag.t); listCuts(); } });
for (const n of ['pointerup', 'pointercancel']) rd.domElement.addEventListener(n, () => { if (drag) { drag = null; oc.enabled = true; mark(); } });

/* ----- Cuts ----- */
const plan = () => tidy(() => planCuts(S.body, P()));
const setCut = (a, i, v) => { S.own = true; const b = S.body.boundingBox(); S.cuts[a][i] = Math.min(b.max[a] - 3, Math.max(b.min[a] + 3, v)); showPlanes(); };
const dropRes = () => { if (S.res) free(...S.res.pieces.flatMap(p => [p.m, p.flat]).filter(m => m && m !== S.body && m !== S.solid)); S.res = null; };
const reset = () => { if (S.res) { dropRes(); show(); } $('pieces').innerHTML = ''; say('cutmsg'); say('cuterr'); refresh(); };
const edit = () => { if (S.res) reset(); };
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
  $('cutedit').hidden = !!S.res; $('cutres').hidden = !S.res; actions();
  listWins(); tabMarks(); mark();
}
$('cuts').addEventListener('change', () => { sliding = false; mark(); });
$('cuts').addEventListener('input', e => { sliding = true; const [a, i] = e.target.dataset.cut.split(',').map(Number), b = S.body.boundingBox(); setCut(a, i, b.min[a] + e.target.value / 1000 * (b.max[a] - b.min[a])); listCuts(); });
$('cuts').addEventListener('click', e => { const d = e.target.dataset.del; if (!d) return; const [a, i] = d.split(',').map(Number); S.own = true; S.cuts[a].splice(i, 1); showPlanes(); listCuts(); });
$('addcut').onclick = () => { // split the longest segment
  const b = S.body.boundingBox(); let best = [0, 0, 0];
  [2, 0, 1].forEach(a => { const l = [b.min[a], ...[...S.cuts[a]].sort((x, y) => x - y), b.max[a]]; l.forEach((v, i) => { if (i && v - l[i - 1] > best[0] + 0.01) best = [v - l[i - 1], a, (v + l[i - 1]) / 2]; }); });
  S.own = true; S.cuts[best[1]].push(best[2]); showPlanes(); listCuts(); };
$('autocut').onclick = () => { S.own = false; S.cuts = plan(); showPlanes(); listCuts(); };
const work = (key, fn) => new Promise(r => { $('busytext').textContent = t(key); $('busy').hidden = false; setTimeout(async () => { try { r(await fn()); } catch (e) { console.error(e); if (dead(e)) await revive(); r({ error: e }); } finally { $('busy').hidden = true; } }, 40); });
// Out of memory, the 3D engine stops for good and every later cut would fail: start it again with the saved work.
const dead = e => e instanceof WebAssembly.RuntimeError || /abort|out of memory|memory access|allocation failed/i.test(e && e.message);
async function revive() {
  const last = +sessionStorage.getItem('revived') || 0; if (!hist[pos] || keptId !== hist[pos].id || Date.now() - last < 60e3) return say({ cut: 'cuterr', out: 'outmsg' }[tab] || 'loadmsg', () => t('eMemory'), true);
  try { await tx('readwrite', o => o.put(JSON.stringify({ ...state(), cut: false }), 'state')); sessionStorage.setItem('revived', Date.now()); sessionStorage.setItem('say', tab); location.reload(); await new Promise(() => {}); } catch (e) { console.error(e); }
}
// Lets go of the preview's copies of the artwork; they are made again at the next change.
const spare = () => { if (!S.others) return; const keep = new Set([S.solid, S.body, ...S.off]); free(...new Set(S.others.bodies.map(b => b.m).filter(m => !keep.has(m)))); S.others = null; };
async function cut() {
  say('cuterr'); spare(); const r = await work('wCut', () => tidy(() => {
    // The same windows again, this time with connectors.
    const dia = +$('dowel').value, d = detachAll([{ m: S.solid }], S.wins, { dia, cuts: S.cuts }), U = usable(P()), room = s => s.every((v, i) => v <= U[i]), r = cutAll(d.bodies[0].m, S.cuts, dia, room), big = m => sizeOf(m).some((v, i) => v > U[i]);
    for (const [k, n] of Object.entries(d.dowels)) r.dowels[k] = (r.dowels[k] || 0) + n;
    const add = (m, flat, b) => r.pieces.push({ m, flat, n: b.n, no: r.pieces.length + 1, k: AX.map(a => S.cuts[a].filter(c => c < b.q[a]).length) });
    for (const b of d.bodies.slice(1)) {
      const flat = layFlat(b); if (flat && !big(flat)) add(b.m, flat, b); else if (!big(b.m)) add(b.m, null, b);
      else { const c = cutAll(b.m, planCuts(b.m, P()), dia, room); for (const p of c.pieces) add(p.m, null, b); for (const [k, n] of Object.entries(c.dowels)) r.dowels[k] = (r.dowels[k] || 0) + n; r.weak += c.weak; }
    }
    r.weak += d.weak; r.skipped = d.report.filter(x => x.state !== 'ok').length; return r;
  }));
  if (r.error) { if (!dead(r.error)) say('cuterr', () => t('eCut'), true); if (tab === 'out') say('outmsg', () => t(dead(r.error) ? 'eMemory' : 'eCut'), true); return false; }
  S.res = r; S.lit = -1; show(); showPieces(); refresh(); recentre(); return true;
}
// A piece chosen in the list, or on the artwork, stands out from the others.
function light(i) {
  S.lit = i === S.lit ? -1 : i; body.children.forEach((c, j) => { const off = S.lit >= 0 && j !== S.lit; c.material.transparent = off; c.material.opacity = off ? 0.18 : 1; c.material.depthWrite = !off; c.material.needsUpdate = true; });
  [...$('pieces').children].forEach((e, j) => e.classList.toggle('on', j === S.lit)); if (S.lit >= 0) $('pieces').children[S.lit].scrollIntoView({ block: 'nearest' }); draw();
}
$('pieces').onclick = e => { const l = e.target.closest('li'); if (l) light([...$('pieces').children].indexOf(l)); };
function showPieces() {
  const U = usable(P()); $('pieces').innerHTML = '';
  $('restitle').textContent = t('nPieces', S.res.pieces.length);
  S.res.pieces.forEach((p, i) => { const s = sizeOf(p.flat || p.m), li = document.createElement('li'), big = s.some((v, i) => v > U[i] + 0.05); li.className = big ? 'err' : ''; for (const x of [t(p.n ? 'tipPiece' : 'piece', p.no), s.map(cm).join(' × ') + ' cm' + (big ? t('tooBig') : '')]) li.append(Object.assign(document.createElement('span'), { textContent: x })); const dot = document.createElement('i'); dot.style.background = '#' + COL[i % COL.length].toString(16).padStart(6, '0'); li.firstChild.prepend(dot); $('pieces').append(li); });
  const { dowels, weak, dust, skipped } = S.res; say('cuterr', skipped && (() => t('skipped', skipped)), true);
  say('cutmsg', () => {
    const d = Object.entries(dowels).filter(([k]) => parseFloat(k) !== PIN).map(([k, n]) => t('nDowels', n, num(parseFloat(k)), k.endsWith('D'))).join(', ');
    return [d && t('added', d), dowels[PIN] && t('pins', dowels[PIN], 2 * depthOf(PIN) - 1), weak && t('weak', weak), dust && t('dust', dust)].filter(Boolean).join(' ');
  });
}
$('docut').onclick = () => { if (S.res) { reset(); recentre(); } else cut(); };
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
// Every solid made for the preview, apart from the artwork itself.
const made = () => [S.body, ...S.off, ...(S.others ? S.others.bodies.map(b => b.m) : [])].filter(x => x && x !== S.solid);
// Applies every window without connectors, for the preview.
async function applyWins() {
  // The selected window is applied last, on top of the others, which are kept as they are.
  const cur = S.wins[S.sel], rest = S.wins.filter(w => w !== cur), key = JSON.stringify(rest.map(w => [w.q, w.n, w.u, w.w, w.h]));
  const put = (from, list) => { const d = detachAll(from, list); d.report.forEach((x, i) => { list[i].state = x.state; list[i].length = x.length; }); return d.bodies; };
  const run = () => tidy(() => {
    const others = S.others && S.others.key === key ? S.others : { key, bodies: put([{ m: S.solid }], rest) };
    return { others, bodies: cur ? put(others.bodies, [cur]) : others.bodies };
  });
  const r = S.solid.numTri() > 1e5 || S.wins.length > 3 ? await work('wCut', run) : run(); if (r.error) return say('winmsg', () => t('eCut'), true);
  const old = made(), keep = new Set([S.solid, ...r.bodies.map(b => b.m), ...r.others.bodies.map(b => b.m)]);
  S.bodies = r.bodies; S.body = r.bodies[0].m; S.off = r.bodies.slice(1).map(b => b.m); S.others = r.others; free(...new Set(old.filter(x => !keep.has(x))));
  if (!S.own) S.cuts = plan(); show(); refresh();
}
function listWins() {
  const n = S.wins.length; $('tipbox').hidden = !n; $('tiptitle').textContent = t('hTips', n);
  if ($('wins').childElementCount !== n || listWins.lang !== getLang()) $('wins').innerHTML = S.wins.map((_, i) => `<div class="win"><button data-win="${i}"></button><button data-rm="${i}" aria-label="${t('remove')} ${i + 1}">×</button></div>`).join('');
  S.wins.forEach((w, i) => { const e = $('wins').children[i], ok = w.state === 'ok'; e.classList.toggle('bad', !ok); e.children[0].setAttribute('aria-pressed', i === S.sel); e.children[0].textContent = ok ? t('win', i + 1, cm(w.length)) : t('winBad', i + 1); });
  // The selected window has its own small panel.
  const w = S.wins[S.sel], box = $('winedit'), id = w ? S.sel + getLang() : ''; listWins.lang = getLang(); box.hidden = !w; if (!w) { box.dataset.id = ''; return; }
  if (box.dataset.id !== id) {
    box.dataset.id = id; box.innerHTML = `<p id="winhelp"></p><button data-act="repair">${t('repair')}</button><div class="two"><button data-slide="1">${t('toTip')}</button><button data-slide="-1">${t('toBody')}</button><button data-act="fit">${t('mFit')}</button><button data-act="flip">${t('mFlip')}</button></div><div class="two">${['w', 'h'].map(k => `<label class="f">${t(k === 'w' ? 'winW' : 'winH')}<input type="number" min="0.2" max="100" step="0.1" id="win-${k}"></label>`).join('')}</div>`;
  }
  const bad = w.state && w.state !== 'ok'; $('winhelp').hidden = !bad; if (bad) $('winhelp').textContent = t({ partial: 'helpPartial', held: 'helpHeld' }[w.state] || 'helpEmpty'); box.querySelector('[data-act=repair]').hidden = !bad;
  for (const k of ['w', 'h']) if (document.activeElement !== $('win-' + k)) $('win-' + k).value = Math.round(w[k]) / 10;
}
const removeWin = i => { S.wins.splice(i, 1); S.sel = S.wins.length ? Math.min(i, S.wins.length - 1) : -1; applyWins(); };
$('wins').addEventListener('click', e => { const { win, rm } = e.target.dataset; if (win) select(+win === S.sel ? -1 : +win); if (rm) removeWin(+rm); });
$('winedit').addEventListener('click', e => { const { slide, act } = e.target.dataset; if (slide) slideWin(+slide); if (act) ACT[act](); });
$('winedit').addEventListener('change', e => { const k = e.target.id.slice(4), v = parseFloat(e.target.value) * 10; if (v >= 2 && v <= 1000) S.wins[S.sel][k] = v; applyWins(); });
const ACT = {
  flip() { const w = S.wins[S.sel]; w.n = w.n.map(x => -x); applyWins(); },
  async fit() { const w = S.wins[S.sel], b = await work('wFind', () => windowAt(S.solid, w.q, Math.max(w.w, w.h), w.n)); if (!b || b.error) return say('winmsg', () => t('noFit'), true); say('winmsg'); Object.assign(w, b); applyWins(); },
  // Tries the best fit here, then a larger window, then a few steps towards the tip.
  async repair() {
    const w = S.wins[S.sel], b = await work('wFind', () => tidy(() => {
      const ok = x => inspect(S.solid, x).state === 'ok', d = Math.max(2, Math.min(w.w, w.h) / 5);
      for (let i = 0; i < 9; i++) {
        const q = w.q.map((x, a) => x + w.n[a] * d * i), f = windowAt(S.solid, q, Math.max(w.w, w.h), w.n); if (f) return f;
        if (i < 5) for (const k of [1, 1.4, 2]) { const x = { ...w, q, w: w.w * k, h: w.h * k }; if (ok(x)) return x; }
      }
      return null;
    }));
    if (!b || b.error) return say('winmsg', () => t('noRepair'), true); say('winmsg'); Object.assign(w, b); applyWins();
  }
};
// One small step along the limb, turning with it when a clean cut exists there.
async function slideWin(dir) {
  const w = S.wins[S.sel], d = Math.max(1, Math.min(w.w, w.h) / 8) * dir, q = w.q.map((x, i) => x + w.n[i] * d), b = await work('wFind', () => windowAt(S.solid, q, Math.max(w.w, w.h), w.n));
  const good = b && !b.error && b.w < w.w * 1.25 && b.h < w.h * 1.25;
  if (good) Object.assign(w, b); else { w.q = q; w.w *= 1.1; w.h *= 1.1; } await applyWins();
}
$('winbase').onclick = async () => { const w = S.wins[S.sel], b = await work('wFind', () => tidy(() => { const s = windowAt(S.solid, w.q, Math.max(w.w, w.h), w.n); return s && toBase(S.solid, s, Math.max(...sizeOf(S.solid))); })); if (!b || b.error) return say('winmsg', () => t('noFit'), true); say('winmsg'); Object.assign(w, b); applyWins(); };
$('windel').onclick = () => removeWin(S.sel);
$('findtips').onclick = async () => {
  setPick(false); const f = await work('wFind', () => findTips(S.solid)); if (f.error) return say('winmsg', () => t('eFind'), true);
  const d = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), add = f.filter(x => !S.wins.some(w => d(w.q, x.q) < (w.w + x.w) / 2));
  S.wins.push(...add); say('winmsg', () => add.length ? t('found', add.length) : t('noTips')); await applyWins();
};
function setPick(on) { if (on) edit(); S.pick = !!on; $('picktip').setAttribute('aria-pressed', S.pick); rd.domElement.style.cursor = S.pick ? 'crosshair' : ''; if (S.pick) say('winmsg', () => t('pickHelp')); }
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
  $('styles').innerHTML = Object.keys(STYLES).map(k => `<button data-style="${k}"><b>${t('styles')[k]}</b><small>${t('styleHint')[k]}</small></button>`).join('');
}
function fill() {
  $('s-filament').value = S.filament; for (const k in S.set) $('s-' + k).value = S.set[k];
  $('styles').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.style === S.style)); $('stylesum').textContent = t('styleSum', num(+S.set.layer, 2), S.set.walls, S.set.infill); summary(); mark();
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
$('styles').onclick = e => { const b = e.target.closest('[data-style]'), k = b && b.dataset.style; if (!k) return; S.style = k; S.set = recommend(k, infos, layers()); fill(); };
$('fields').addEventListener('change', e => { const k = e.target.id.slice(2); if (e.target.id === 'colour') return;
  const { out } = sanitize({ [k]: e.target.value }, layers()); if (k === 'filament') { S.filament = out.filament; store('filament', S.filament); } else if (k in out) { S.set[k] = out[k]; S.style = null; } fill(); });

/* ----- AI advice ----- */
const copy = async (btn, text) => { let ok = true; try { await navigator.clipboard.writeText(text); } catch (e) { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch (x) { ok = false; } a.remove(); } btn.textContent = t(ok ? 'copied' : 'copyNo'); setTimeout(() => { btn.textContent = t(btn.dataset.t); }, 1800); };
const connectors = () => S.res ? Object.entries(S.res.dowels).map(([k, n]) => `${n} x ${num(parseFloat(k), 2)} mm`).join(', ') : '';
const review = () => settingsPrompt(getLang(), {
  printer: $('printer').value, layers: layers(), name: S.name, size: sizeOf(S.solid).map(cm).join(' x '), filament: S.filament, need: $('need').value.trim(), connectors: connectors(),
  config: bambuConfig(prof(), S.set, S.filament, $('colour').value.toUpperCase()),
  pieces: infos.map(i => ({ size: i.size.map(cm).join(' x '), volume: Math.round(i.volume / 1000), base: cm(i.base / 10), over: cm(i.over / 10) }))
});
$('copyai').onclick = e => copy(e.target, review());
$('saveai').onclick = async () => { try { if (await save(fileName() + ' - ' + t('setFile') + '.txt', review())) say('aimsg', () => t('ready1')); } catch (e) { say('aimsg', () => t('saveBad'), true); } };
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
// `same` = { k, turn }: the same artwork, resized by k or turned; cuts and extremities follow it.
async function setSolid(m, same) {
  const old = made(), b = m.boundingBox();
  const shift = [-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]], next = tidy(() => ground(m));
  dropRes(); S.others = null; if (m !== S.solid) free(m); S.solid = next; S.body = next; S.off = []; free(...new Set(old));
  if (same) {
    const { k = 1, turn = v => v } = same, dir = v => turn(v);
    S.wins = S.wins.map(w => ({ ...w, q: turn(w.q).map((x, i) => x * k + shift[i]), n: dir(w.n), u: dir(w.u), w: w.w * k, h: w.h * k, width: w.width && w.width * k }));
    if (S.own && !same.turn) S.cuts = S.cuts.map(l => l.map(c => c * k)); else S.own = false;
  } else { S.wins = []; S.own = false; S.sel = -1; say('aimsg'); say('winmsg'); }
  setPick(false); if (!S.style && !same) S.style = 'balanced'; $('pieces').innerHTML = ''; say('cutmsg');
  if (!S.own) S.cuts = plan(); if (S.wins.length) await applyWins(); else { show(); refresh(); } recentre();
}
// Reading runs in a worker: the window stays alive, and a crash there is only an error message.
let wasm = null;
const inWorker = msg => new Promise((ok, no) => {
  const url = URL.createObjectURL(new Blob([READER], { type: 'text/javascript' })), w = new Worker(url);
  const end = f => { w.terminate(); URL.revokeObjectURL(url); $('stop').hidden = true; f(); };
  $('stop').hidden = false; $('stop').onclick = () => end(() => no(new Error('cancelled')));
  w.onmessage = ({ data: d }) => {
    if (d.done) end(() => ok(d.done)); else if (d.error) end(() => no(new Error(d.error)));
    else $('busytext').textContent = d.progress < 1 ? `${t('wRead')} ${Math.floor(d.progress * 100)} %` : t('wClean');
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
  if (r.error && r.error.message === 'cancelled') return say('loadmsg', () => t('cancelled'));
  if (r.error) return say('loadmsg', () => t({ format: 'eFormat', open: 'eOpen', empty: 'eEmpty', heavy: 'eHeavy' }[r.error.message] || 'eRead'), true);
  S.name = f.name.replace(/\.[^.]+$/, ''); let m = r.m;
  const metres = Math.max(...sizeOf(m)) < 5, lost = r.lost > 0.001; if (metres) m = m.scale(1000);
  const light = r.dev > 0, dev = r.dev * (metres ? 1000 : 1);
  say('loadmsg', () => t(metres ? 'metres' : 'loaded') + (lost ? t('lost', Math.max(1, Math.round(r.lost * 100))) : r.repaired ? t('repaired') : '') + (light ? ' ' + t('light', num(r.from / 1e6), num(m.numTri() / 1e6), num(Math.max(dev, 0.01), 2)) : ''), lost); setSolid(m);
}
$('file').onchange = e => { load(e.target.files[0]); e.target.value = ''; };
for (const n of ['dragover', 'dragleave', 'drop']) addEventListener(n, e => { e.preventDefault(); $('drop').classList.toggle('on', n === 'dragover'); if (n === 'drop') load(e.dataTransfer.files[0]); });
$('height').onchange = () => { const h = parseFloat($('height').value) * 10, c = sizeOf(S.solid)[2]; if (h >= 5 && h <= 3000 && Math.abs(h - c) > 0.05) setSolid(S.solid.scale(h / c), { k: h / c }); else $('height').value = Math.round(c) / 10; };
$('printer').onchange = () => { store('printer', $('printer').value); buildFields(); if (!S.style) S.set.layer = nearestLayer(S.set.layer, layers()); if (!S.own) S.cuts = plan(); reset(); show(); };
document.querySelectorAll('[data-rot]').forEach(b => { b.onclick = () => { const a = +b.dataset.rot, r = [0, 0, 0]; r[a] = 90; const turn = v => a === 0 ? [v[0], -v[2], v[1]] : a === 1 ? [v[2], v[1], -v[0]] : [-v[1], v[0], v[2]]; setSolid(S.solid.rotate(r), { turn }); }; });
$('explode').oninput = spread; $('recentre').onclick = recentre;

/* ----- History and saved session ----- */
let sliding = false, marking = 0, moving = false; const hist = []; let pos = -1;
const ids = new WeakMap(); let nextId = 0; const idOf = m => { if (!ids.has(m)) ids.set(m, ++nextId); return ids.get(m); };
const state = () => ({ name: S.name, wins: S.wins.map(({ q, n, u, w, h, width, state, length }) => ({ q, n, u, w, h, width, state, length })), cuts: S.cuts, own: !!S.own, set: S.set, style: S.style, filament: S.filament, printer: $('printer').value, dowel: $('dowel').value, cut: !!S.res });
// Remembers the current state once things settle; identical states are not repeated.
function mark() { clearTimeout(marking); if (!moving) marking = setTimeout(record, 120); }
function record() {
  if (moving || !S.solid || !S.set) return; if (drag || sliding || gizmo.dragging || !$('busy').hidden) return mark();
  const json = JSON.stringify(state()), id = idOf(S.solid), top = hist[pos]; if (top && top.json === json && top.id === id) return;
  const gone = hist.splice(pos + 1); hist.push({ json, id, solid: S.solid }); while (hist.length > 60) gone.push(hist.shift()); pos = hist.length - 1;
  const used = new Set([S.solid, S.body, ...hist.map(h => h.solid)]); free(...gone.map(h => h.solid).filter(m => !used.has(m))); arrows(); keep();
}
const arrows = () => { $('undo').disabled = pos <= 0; $('redo').disabled = pos >= hist.length - 1; };
async function restore(solid, s) {
  moving = true; clearTimeout(marking);
  try {
    const old = made(), same = solid === S.solid;
    dropRes(); S.others = null; S.solid = S.body = solid; S.off = []; free(...new Set(old)); setPick(false); $('pieces').innerHTML = ''; say('cutmsg'); say('winmsg'); say('aimsg');
    $('printer').value = s.printer; $('dowel').value = s.dowel; buildFields();
    Object.assign(S, { name: s.name, wins: s.wins, cuts: s.cuts, own: true, set: s.set, style: s.style, filament: s.filament }); if (S.sel >= S.wins.length) S.sel = -1;
    if (S.wins.length) await applyWins(); else { show(); refresh(); } S.own = s.own; if (!same) recentre();
    if (s.cut) await cut();
  } finally { moving = false; arrows(); }
}
async function step(d) { if (moving || !$('busy').hidden || !hist[pos + d]) return; clearTimeout(marking); if (d < 0) { record(); clearTimeout(marking); } if (!hist[pos + d]) return; pos += d; await restore(hist[pos].solid, JSON.parse(hist[pos].json)); keep(); }
$('undo').onclick = () => step(-1); $('redo').onclick = () => step(1);
addEventListener('keydown', e => {
  const typing = /^(TEXTAREA|INPUT)$/.test(e.target.tagName) && !/range|color/.test(e.target.type), k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !typing && (k === 'z' || k === 'y')) { e.preventDefault(); step(k === 'y' || e.shiftKey ? 1 : -1); }
  else if (k === 'escape') { if (S.pick) { setPick(false); say('winmsg'); } else if (gizmo.dragging) gizmo.reset(); else if (S.sel >= 0 && !S.res) select(-1); }
  else if ((k === 'delete' || k === 'backspace') && !typing && S.sel >= 0 && !S.res) { e.preventDefault(); removeWin(S.sel); }
});
// The work is kept in this browser or app, and comes back after an update, a reload or a crash.
const db = () => new Promise((ok, no) => { const r = indexedDB.open('atelier', 1); r.onupgradeneeded = () => r.result.createObjectStore('work'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const q = d.transaction('work', mode), r = f(q.objectStore('work')); q.oncomplete = () => ok(r && r.result); q.onerror = q.onabort = () => no(q.error); }); } finally { d.close(); } };
let keeping = 0, keptId = 0; const keep = () => { clearTimeout(keeping); keeping = setTimeout(keepNow, 700); };
async function keepNow() {
  clearTimeout(keeping); const h = hist[pos]; if (!h || (S.sample === h.id && pos === 0)) return;
  try {
    if (keptId !== h.id) { const g = h.solid.getMesh(); if (g.numProp !== 3) return; await tx('readwrite', o => { o.put({ V: g.vertProperties, T: g.triVerts, id: h.id }, 'mesh'); return o.put(h.json, 'state'); }); keptId = h.id; }
    else await tx('readwrite', o => o.put(h.json, 'state'));
  } catch (e) { console.warn('Work not kept:', e && e.message); }
}
async function resume() {
  if (store('opening')) { store('opening', ''); return false; } // the last attempt never finished: start fresh
  try {
    const json = await tx('readonly', o => o.get('state')), g = json && await tx('readonly', o => o.get('mesh')); if (!g) return false;
    store('opening', '1'); let { V, T } = g;
    if (T.length / 3 > LIMIT * 1.1) { const soup = new Float32Array(T.length * 3); T.forEach((v, i) => { for (let k = 0; k < 3; k++) soup[i * 3 + k] = V[v * 3 + k]; }); ({ V, T } = await inWorker({ soup })); } // kept by an older, heavier version
    const m = new MF(new MF._Mesh({ numProp: 3, vertProperties: V, triVerts: T })); if (m.isEmpty()) throw new Error('empty');
    await restore(m, JSON.parse(json)); const sick = sessionStorage.getItem('say'); sessionStorage.removeItem('say'); say('loadmsg', () => t(sick ? 'memory' : 'resumed')); if (sick) { const out = sick === 'out'; go(out ? 'out' : 'cut'); say(out ? 'outmsg' : 'winmsg', () => t(out ? 'memoryOut' : 'memory')); } return true;
  } catch (e) { console.warn('Work not resumed:', e && e.message); return false; } finally { store('opening', ''); }
}

/* ----- Steps ----- */
const TABS = ['art', 'cut', 'set', 'out'], TITLE = { art: 'hWork', cut: 'hCut', set: 'hSet', out: 'hOut' }; let tab = 'art';
function go(k) {
  tab = k; document.querySelectorAll('[data-step]').forEach(e => { e.hidden = e.dataset.step !== k; }); document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === k));
  actions(); if (k !== 'cut' && S.pick) { setPick(false); say('winmsg'); }
}
// One main action at a time at the bottom of the panel.
function actions() {
  const n = TABS[TABS.indexOf(tab) + 1], need = tab === 'cut' && !!S.solid && !S.res && (S.cuts.flat().length || S.wins.length) > 0;
  $('docut').hidden = tab !== 'cut' || !(need || S.res); $('docut').textContent = t(S.res ? 'editCuts' : 'cut'); $('docut').className = need ? 'main' : '';
  $('next').hidden = !n; if (n) $('next').textContent = need ? t('later') : t('next', t(TITLE[n])); $('next').className = need ? '' : 'main';
}
const tabMarks = () => document.querySelector('[data-tab=cut]').classList.toggle('warn', !S.res && (tooBig().some(Boolean) || S.wins.some(w => w.state && w.state !== 'ok')));
document.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { go(b.dataset.tab); if (innerWidth > 860) scrollTo(0, 0); }; });
$('next').onclick = () => { go(TABS[TABS.indexOf(tab) + 1]); if (innerWidth > 860) scrollTo(0, 0); };

/* ----- Export ----- */
function project() {
  const pcs = S.res ? S.res.pieces.map(p => ({ m: p.flat || p.m, name: t(p.n ? 'tipPiece' : 'piece', p.no) })) : [{ m: S.solid, name: S.name }];
  const dw = S.res ? Object.entries(S.res.dowels).filter(([d]) => parseFloat(d) !== PIN).flatMap(([d, n]) => Array.from({ length: n }, () => ({ m: dowelMesh(d), name: t('dowel', num(parseFloat(d))) }))) : [];
  const pl = pack([...pcs, ...dw].map(p => ({ ...p, size: sizeOf(p.m) })), P());
  return { n: pl.length, data: build3mf(pl, P(), bambuConfig(prof(), S.set, S.filament, $('colour').value.toUpperCase()), S.name) };
}
const fileName = () => S.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'artwork';
// Returns true once saved, false if the user cancelled.
async function save(name, data) {
  if (window.desktop) return window.desktop.save(name, data);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: name.endsWith('.txt') ? 'text/plain' : 'model/3mf' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
$('export').onclick = async () => {
  $('openfile').hidden = true;
  if (!S.res && (S.cuts.flat().length || S.off.length) && !await cut()) return;
  const U = usable(P()); if (parts().some(m => sizeOf(m).some((v, i) => v > U[i] + 0.05))) return say('outmsg', () => t('eBig'), true);
  const r = await work('wFile', () => tidy(project)); if (r.error) return say('outmsg', () => t(dead(r.error) ? 'eMemory' : 'eFile'), true);
  if (r.n > 36) return say('outmsg', () => t('ePlates', r.n), true);
  const fn = fileName() + '.3mf';
  let where; try { where = await save(fn, r.data); if (!where) return say('outmsg', () => t('saveNo')); } catch (e) { console.error(e); return say('outmsg', () => t('saveBad'), true); }
  say('outmsg', () => t('ready', typeof where === 'string' ? where.split(/[\\/]/).pop() : fn, r.n) + (typeof where === 'string' ? ' ' + t('savedIn', where.replace(/[\\/][^\\/]*$/, '')) : '')); $('openfile').hidden = !window.desktop;
};
$('openfile').onclick = async () => { if (!await window.desktop.openSaved()) say('outmsg', () => t('openBad'), true); };

/* ----- Updates (installed desktop app only) ----- */
if (window.desktop && window.desktop.info) window.desktop.info().then(({ version, updates }) => {
  $('about').hidden = false; $('version').textContent = `Print Atelier ${version}`; if (!updates) return;
  $('checkupdate').hidden = false;
  window.desktop.onUpdate(u => { $('update').hidden = false; $('restart').hidden = u.state !== 'ready'; say('updatemsg', () => u.state === 'ready' ? t('update', u.version) : t('updLoading', u.percent)); });
  $('restart').onclick = async () => { await keepNow(); window.desktop.installUpdate(); };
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
  $('undo').title = t('undo') + ' (Ctrl+Z)'; $('redo').title = t('redo') + ' (Ctrl+Y)'; go(tab); buildFields(); for (const [id, m] of Object.entries(said)) if (m) say(id, ...m);
  if (S.solid && S.set) { dims(); fill(); listCuts(true); if (S.res) showPieces(); }
}
document.querySelectorAll('[data-lang]').forEach(b => { b.onclick = () => applyLang(b.dataset.lang); });
(async () => {
  const pr = store('printer'), d = store('dowel'), f = store('filament');
  setMode('translate'); if (MACH[pr]) $('printer').value = pr; if (['0', '6', '8', '10'].includes(d)) $('dowel').value = d; if (FILAMENTS.includes(f)) S.filament = f;
  say('loadmsg', () => t('example')); applyLang(store('lang') || (navigator.language.startsWith('fr') ? 'fr' : 'en'));
  wasm = Uint8Array.from(atob(WASM64), c => c.charCodeAt(0)); await initCore(wasm);
  if (!await resume()) { await setSolid(sampleSolid()); S.sample = idOf(S.solid); } $('busy').hidden = true; mark();
})().catch(e => { console.error(e); $('busytext').textContent = t('eStart'); });
