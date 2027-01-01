import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { MF, fresh, initCore, sizeOf, tidy, toSolid } from '../src/core/mesh.js';
import { LIMIT, readMesh } from '../src/core/stream.js';
import { cutAll, dowelMesh, planCuts, usable } from '../src/core/cut.js';
import { detach, detachAll, findTips, inspect, layFlat, windowAt } from '../src/core/tips.js';
import { analyse } from '../src/core/analyse.js';
import { parseAI, recommend } from '../src/core/settings.js';
import { pack } from '../src/core/pack.js';
import { bambuConfig, build3mf } from '../src/core/project.js';
import { assembly, figure } from './figure.mjs';
import { sampleSolid } from '../src/core/sample.js';
import { TEXT } from '../src/i18n.js';
import { settingsPrompt } from '../src/prompts.js';

const A2L = { size: [330, 320, 325] };
const A1 = { size: [256, 256, 256] };
const PROFILES = JSON.parse(readFileSync(new URL('../data/profiles.json', import.meta.url)));
before(() => initCore(readFileSync(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url))));

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a / b - 1) < tol, `${a} is not close to ${b}`);
const total = r => r.pieces.reduce((s, p) => s + p.m.volume(), 0);
const fits = r => r.pieces.every(p => sizeOf(p.m).every((v, i) => v <= usable(A1)[i] + 0.01));
const soup = m => { const g = m.getMesh(), o = []; for (const i of g.triVerts) for (let k = 0; k < 3; k++) o.push(g.vertProperties[i * g.numProp + k]); return o; };

test('the 55 cm example is cut into pieces that fit', () => {
  const m = sampleSolid(), r = cutAll(m, planCuts(m, A1), 8);
  assert.ok(r.pieces.length > 1 && fits(r)); assert.ok(Object.keys(r.dowels).length); near(total(r), m.volume(), 0.005);
});
test('an object that fits is left whole', () => {
  const m = MF.cube([100, 100, 100]); assert.deepEqual(planCuts(m, A1), [[], [], []]); assert.equal(cutAll(m, [[], [], []], 8).pieces.length, 1);
});
test('a block is cut along three axes', () => { const m = MF.cube([600, 400, 300], true), r = cutAll(m, planCuts(m, A1), 8); assert.equal(r.pieces.length, 12); assert.ok(fits(r)); });
test('hollow works stay hollow', () => {
  const shell = MF.sphere(200, 64).subtract(MF.sphere(150, 64)); near(total(cutAll(shell, planCuts(shell, A1), 0)), shell.volume());
  const cavity = MF.cube([50, 50, 400]).subtract(MF.sphere(15, 32).translate([25, 25, 80])); near(total(cutAll(cavity, planCuts(cavity, A1), 0)), cavity.volume(), 0.001);
});
test('inside-out flakes in a mesh do not stop the cut', () => {
  const flip = s => { const o = []; for (let i = 0; i < s.length; i += 9) o.push(...s.slice(i + 3, i + 6), ...s.slice(i, i + 3), ...s.slice(i + 6, i + 9)); return o; };
  const block = MF.cube([50, 50, 400]), flake = k => flip(soup(MF.cube([k, k, k]).translate([49, 20, 300]))); // half outside the surface
  for (const k of [0.2, 2]) { const { m } = toSolid([...soup(block), ...flake(k)]), r = cutAll(m, planCuts(m, A1), 8); assert.equal(r.pieces.length, 2); near(total(r), block.volume()); }
});
test('dense files are read piece by piece and lightened', async () => {
  const stl = m => { const p = soup(m), d = new DataView(new ArrayBuffer(84 + p.length / 9 * 50)); d.setUint32(80, p.length / 9, true); p.forEach((v, i) => d.setFloat32(84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4, v, true)); return new Blob([d]); };
  const small = MF.sphere(100, 64), a = await readMesh(stl(small), 'stl'); assert.equal(a.dev, 0); assert.equal(a.soup.length / 9, small.numTri()); near(toSolid(a.soup).m.volume(), small.volume(), 1e-4);
  const big = MF.sphere(100, 2400), seen = [], b = await readMesh(stl(big), 'stl', p => seen.push(p)); assert.equal(b.from, big.numTri()); assert.ok(b.from > 2e6 && b.soup.length / 9 <= LIMIT);
  assert.ok(b.dev < 0.1 && seen.at(-1) === 1); const s = toSolid(b.soup); assert.equal(s.lost, 0); near(s.m.volume(), big.volume(), 0.001);
});
test('text STL and OBJ files are read', async () => {
  const cube = soup(MF.cube([10, 20, 30])); let txt = 'solid x\n'; for (let i = 0; i < cube.length; i += 9) txt += `facet normal 0 0 0\nouter loop\n${[0, 3, 6].map(j => `vertex ${cube.slice(i + j, i + j + 3).join(' ')}`).join('\n')}\nendloop\nendfacet\n`;
  near(toSolid((await readMesh(new Blob([txt + 'endsolid x\n']), 'stl')).soup).m.volume(), 6000, 1e-4);
  const obj = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\nf 4/1/1 3/1/1 2/1/1 1/1/1\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf -5 -8 -4 -1\n';
  near(toSolid((await readMesh(new Blob([obj]), 'obj')).soup).m.volume(), 1, 1e-4);
});
test('damaged meshes are repaired', () => {
  const m = sampleSolid(), s = soup(m); assert.equal(toSolid(s).repaired, false);
  const holed = toSolid(s.slice(0, -27)); assert.equal(holed.repaired, true); assert.equal(holed.lost, 0); near(holed.m.volume(), m.volume());
  const inverted = []; for (let i = 0; i < s.length; i += 9) inverted.push(...s.slice(i + 3, i + 6), ...s.slice(i, i + 3), ...s.slice(i + 6, i + 9));
  near(toSolid(inverted).m.volume(), m.volume());
});
test('overlapping bodies are merged', () => { const a = MF.cube([10, 10, 10]); near(toSolid([...soup(a), ...soup(a.translate([5, 5, 5]))]).m.volume(), 1875, 0.001); });
test('AI answers are read and limited', () => {
  const j = parseAI('Here:\n```json\n{"layer_mm":0.16,"walls":4,"infill_pct":250,"supports":"tree","filament":"PLA Matte","nozzle_temp":900}\n```');
  assert.deepEqual(j.out, { layer: '0.16', walls: 4, infill: 60, support: 'tree', filament: 'PLA Matte' }); assert.deepEqual(j.bad, ['infill']);
  assert.equal(parseAI('{"couche_mm":0.2,"supports":"arbre"}').out.support, 'tree');
  assert.deepEqual(parseAI('hello').out, {});
});
test('free text is understood in both languages', () => {
  const want = { layer: '0.20', walls: 4, infill: 15, brim: 5, pattern: 'gyroid', support: 'tree' };
  assert.deepEqual(parseAI('Hauteur de couche : 0,20 mm, 4 parois, remplissage de 15 % en gyroïde, supports en arbre et une bordure de 5 mm.').out, want);
  assert.deepEqual(parseAI('Use a 0.20 mm layer height, 4 walls, 15% infill (gyroid), tree supports and a 5 mm brim.').out, want);
});
test('the .3mf holds one plate entry per plate and the chosen settings', () => {
  const m = sampleSolid(), r = cutAll(m, planCuts(m, A1), 8), s = recommend('fine', r.pieces.map(p => analyse(p.m)));
  const parts = [...r.pieces.map(p => ({ m: p.m, name: 'P & ' + p.no })), { m: dowelMesh(8), name: 'Dowel' }].map(p => ({ ...p, size: sizeOf(p.m) }));
  const plates = pack(parts, A1); assert.equal(plates.flat().length, parts.length);
  for (const { it, x, y } of plates.flat()) assert.ok(x - it.size[0] / 2 > 4.9 && x + it.size[0] / 2 < 251.1 && y - it.size[1] / 2 > 4.9 && y + it.size[1] / 2 < 251.1);
  const z = unzipSync(build3mf(plates, A1, bambuConfig(PROFILES.A1, s, 'PLA Matte', '#FFFFFF'), 'Totem'));
  const cfg = JSON.parse(strFromU8(z['Metadata/project_settings.config'])), set = strFromU8(z['Metadata/model_settings.config']);
  assert.equal(cfg.print_settings_id, '0.12mm Fine @BBL A1'); assert.equal(cfg.wall_loops, String(s.walls)); assert.equal(cfg.sparse_infill_density, '15%');
  assert.ok(cfg.different_settings_to_system[0].includes('wall_loops')); assert.equal(set.match(/<plate>/g).length, plates.length); assert.ok(set.includes('P &amp; 1'));
});
test('the A2L uses its own bed size and presets', () => {
  assert.deepEqual([...PROFILES.A2L.mc.printable_area[2].split('x').map(Number), +PROFILES.A2L.mc.printable_height], A2L.size);
  const m = sampleSolid(), cuts = planCuts(m, A2L); assert.equal(cuts.flat().length, 1); assert.equal(cutAll(m, cuts, 8).pieces.length, 2);
  const layers = Object.keys(PROFILES.A2L.process); assert.ok(!layers.includes('0.28')); assert.equal(recommend('draft', [], layers).layer, '0.24');
  assert.equal(parseAI('{"layer_mm":0.28}', layers).out.layer, '0.24');
  const cfg = bambuConfig(PROFILES.A2L, recommend('fine', [], layers), 'PLA Basic', '#FFFFFF');
  assert.equal(cfg.printer_settings_id, 'Bambu Lab A2L 0.4 nozzle'); assert.equal(cfg.print_settings_id, '0.12mm High Quality @BBL A2L');
});
function beast() { // a head with two curved horns and two ears
  const horn = s => { const c = Array.from({ length: 15 }, (_, i) => MF.sphere(9 * (1 - i / 14) + 1.6, 24).translate([s * (38 + 28 * Math.sin(i / 14 * 1.6)), 0, 330 + 5 * i])); return MF.union(c.slice(1).map((x, i) => MF.hull([c[i], x]))); };
  const ear = s => MF.sphere(1, 32).scale([22, 5, 12]).rotate([0, s * -20, 0]).translate([s * 72, 0, 285]);
  return MF.union([MF.cylinder(220, 60, 45, 64), MF.sphere(60, 64).translate([0, 0, 275]), horn(1), horn(-1), ear(1), ear(-1)]);
}
test('horns and ears are found, detached and given matching connectors', () => {
  const m = beast(), tips = findTips(m); assert.equal(tips.length, 4); assert.equal(findTips(MF.sphere(80, 64)).length, 0); assert.equal(findTips(MF.cube([100, 100, 100])).length, 0);
  let rest = m, v = 0, holes = 0; for (const w of tips) { const d = detach(rest, w, 8); assert.ok(d && Object.keys(d.dowels).length); rest = d.rest; for (const p of d.pieces) { v += p.piece.volume(); assert.ok(Math.abs(layFlat({ m: p.piece, into: p.into }).boundingBox().min[2]) < 0.02); } for (const [k, n] of Object.entries(d.dowels)) holes += n * dowelMesh(k).volume(); }
  assert.equal(rest.decompose().length, 1); near(rest.volume() + v + holes, m.volume(), 0.001);
  const one = detach(m, tips.at(-1), 8), [k] = Object.keys(one.dowels); assert.ok(k.endsWith('D'), 'a single connector must not turn');
});
test('windows sit at the base of the limb, not halfway', () => {
  for (const w of findTips(beast()).filter(w => w.q[2] > 320)) assert.ok(w.length > 60, `horn cut too short: ${w.length}`); // horns stand about 66 mm out of the head
});
test('a crown of spikes is found on a dense, rough surface, in reasonable time', () => {
  const V = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
  const cone = (p, a, b, r, e) => { const d = V(b, a), t = Math.max(0, Math.min(1, dot(V(p, a), d) / dot(d, d))); return Math.hypot(...V(p, a.map((x, i) => x + d[i] * t))) - (r + (e - r) * t); };
  const spikes = [-60, -30, 0, 30, 60].map(g => { const a = g * Math.PI / 180, at = l => [Math.sin(a) * l, 0, 300 + Math.cos(a) * l]; return [at(38), at(92)]; });
  const m = MF.levelSet(p => { let d = smin(cone(p, [0, 0, 40], [0, 0, 240], 55, 30), Math.hypot(p[0], p[1], p[2] - 300) - 45, 12); for (const [a, b] of spikes) d = smin(d, cone(p, a, b, 7, 1), 4); return -(d + 0.6 * Math.sin(p[2] * 0.4) * Math.sin(p[0] * 0.5)); }, { min: [-110, -70, -30], max: [110, 70, 410] }, 2.2);
  assert.ok(m.numTri() > 1e5); const t = Date.now(), tips = findTips(m).filter(w => w.q[2] > 300); assert.equal(tips.length, 5); assert.ok(tips.every(w => w.length > 30)); assert.ok(Date.now() - t < 45e3);
  let rest = m; for (const w of tips) { const d = detach(rest, w, 8); assert.equal(d.state, 'ok'); rest = d.rest; }
});
test('a window only cuts what is inside it', () => {
  const m = beast(), w = (x, size, z = 350) => ({ q: [x, 0, z], n: [0, 0, 1], u: [1, 0, 0], w: size, h: 60 });
  assert.equal(inspect(m, w(0, 180)).pieces.length, 2); assert.equal(inspect(m, w(50, 50)).pieces.length, 1); assert.equal(inspect(m, w(52, 8)).state, 'partial'); assert.equal(inspect(m, w(0, 20, 398)).state, 'empty');
  const d = detach(m, w(50, 50)); assert.equal(d.rest.decompose().length, 1); near(d.rest.volume() + d.pieces[0].piece.volume(), m.volume(), 1e-4);
  const best = windowAt(m, [60, 0, 365], 14); assert.ok(best.n[0] > 0.2 && best.n[2] > 0.5 && best.width < 16);
});
test('a raised arm is found behind its torch, and cuts work in any order', () => {
  const m = figure(3.2), arm = w => w.q[0] > 60 && w.length > 100, tips = findTips(m); assert.equal(tips.filter(arm).length, 1, 'the arm'); assert.ok(tips.some(w => w.q[2] > 540), 'the flame'); assert.ok(tips.filter(w => Math.abs(w.q[0]) < 30 && w.q[2] > 415).length >= 6, 'the crown');
  const all = detachAll([{ m }], tips), low = { q: [0, 0, 100], n: [0, 0, 1], u: [1, 0, 0], w: 20, h: 20 }, mixed = detachAll([{ m }], [tips[0], low, ...tips.slice(1)]); // the quick preview agrees with the real cut
  assert.equal(all.bodies.length, tips.length + 1); assert.ok(all.report.every(x => x.state === 'ok')); near(all.bodies.reduce((s, b) => s + b.m.volume(), 0), m.volume(), 1e-4); assert.equal(mixed.bodies.length, tips.length + 1); assert.deepEqual(mixed.report.map(x => x.state === 'ok'), mixed.report.map((_, i) => i !== 1));
  for (const list of [tips, [...tips].reverse()]) { // the arm first, then the flame on the detached arm, or the other way round
    const r = detachAll([{ m }], list, { dia: 8 }); assert.deepEqual([...new Set(r.report.map(x => x.state))], ['ok']); assert.equal(r.bodies.length, tips.length + 1); assert.ok(r.bodies.slice(1).every(b => layFlat(b)));
    for (const b of r.bodies) assert.ok(b.m.getMesh().runOriginalID.length < 5, 'the engine must not pile up a history'); // it once grew fivefold at every cut
  }
});
test('a neighbour inside the window does not block the cut', () => {
  const post = (x, r, h) => MF.cylinder(h, r, r, 32).translate([x, 0, 15]), m = MF.union([MF.cube([120, 60, 30], true), post(-20, 10, 60), post(20, 20, 60)]), w = { q: [-20, 0, 40], n: [0, 0, 1], u: [1, 0, 0], w: 60, h: 40 };
  const d = detach(m, w); assert.equal(d.state, 'ok'); assert.equal(d.pieces.length, 1); near(d.pieces[0].piece.volume(), MF.cylinder(35, 10, 10, 32).volume(), 0.005);
  const loop = MF.union([MF.cube([120, 60, 30], true), post(-40, 10, 60), post(40, 10, 60), MF.cube([100, 20, 20], true).translate([0, 0, 75])]); assert.equal(inspect(loop, { ...w, q: [-40, 0, 40], w: 30 }).state, 'held');
});
test('a small solid beside the artwork does not hide its extremities', () => {
  const m = beast(), cube = MF.cube([9, 9, 9]).translate([-100, -95, 0]); assert.equal(findTips(MF.union([cube, m])).length, 4);
});
test('connectors never come out of the surface, even when it overlaps itself', () => {
  const disc = (h, r, z) => MF.cylinder(h, r, r, 64).translate([0, 0, z]), m = fresh(disc(106, 100, 0), disc(104, 98, 0.5), disc(300, 40, 104)), r = cutAll(m, [[], [], [100]], 8); // a hem only 6 mm thick around a body
  assert.equal(r.dowels[8], 2); const top = r.pieces.find(p => p.m.boundingBox().max[2] > 300); let holes = 0;
  for (const q of top.m.slice(103).toPolygons()) { const c = [0, 1].map(k => q.reduce((a, x) => a + x[k] / q.length, 0)), size = Math.max(...q.map(x => Math.hypot(x[0] - c[0], x[1] - c[1]))); if (size < 6) { holes++; assert.ok(Math.hypot(...c) + size < 40, 'the hole is under the body, not in the hem'); } }
  assert.ok(holes >= 2); assert.ok(cutAll(MF.cube([100, 100, 104]), [[], [], [100]], 8).pieces.every(p => p.m.genus() === 0), 'a 4 mm plate is not pierced');
});
test('connectors stand on both sides of the middle, not in a far arm', () => {
  const body = MF.cylinder(200, 55, 50, 64), arm = MF.cube([75, 30, 200]).translate([40, -15, 0]), lump = MF.cylinder(200, 24, 24, 48).translate([125, 0, 0]), top = cutAll(MF.union([body, arm, lump]), [[], [], [100]], 8).pieces[1].m, at = [];
  for (const q of top.slice(103).toPolygons()) { const c = [0, 1].map(k => q.reduce((a, x) => a + x[k] / q.length, 0)); if (q.every(x => Math.hypot(x[0] - c[0], x[1] - c[1]) < 6)) at.push(c); }
  assert.equal(at.length, 2); assert.ok(at.every(c => c[0] < 75), `too far from the middle: ${at}`); assert.ok(Math.hypot(at[0][0] - at[1][0], at[0][1] - at[1][1]) > 30);
});
test('separate solids that touch stay together: only the cuts make new pieces', () => {
  const m = assembly(), count = m.decompose().length; assert.ok(count > 30); const room = s => s.every((v, i) => v <= usable(A2L)[i]), arm = { q: [52.5, 0, 418.7], n: [0.21, 0, 0.98], u: [0, 1, 0], w: 50, h: 50 }, spike = { q: [0, 0, 484], n: [0, 0, 1], u: [1, 0, 0], w: 16, h: 16 };
  for (const list of [[arm], [arm, spike], [spike, arm]]) {
    const d = detachAll([{ m }], list, { dia: 8 }); assert.equal(d.bodies.length, list.length + 1); const top = d.bodies.find(b => b.m.boundingBox().max[2] > 560); assert.equal(top.m.decompose().length, 6, 'the flame and the beads leave with the arm');
    const r = cutAll(d.bodies[0].m, planCuts(d.bodies[0].m, A2L), 8, room); assert.equal(r.pieces.length, 2); assert.equal(r.pieces.flatMap(p => p.m.decompose()).length, count - 5 + 1);
  }
  const legs = MF.union([MF.cube([30, 30, 500]), MF.cube([30, 30, 500]).translate([100, 0, 0]), MF.cube([130, 30, 30]).translate([0, 0, 470])]), r = cutAll(legs, planCuts(legs, A2L), 8, room); assert.equal(r.pieces.length, 3, 'two legs apart are still two pieces');
});
test('tidy frees what is not returned', () => {
  const m = MF.cube([10, 10, 10]); let lost, inner;
  const kept = tidy(() => { lost = m.translate([1, 0, 0]); const r = tidy(() => { inner = m.rotate([0, 0, 5]); return { a: [inner] }; }); assert.equal(inner.isDeleted(), false); return m.splitByPlane([0, 0, 1], 5); });
  assert.ok(lost.isDeleted() && inner.isDeleted() && !m.isDeleted()); assert.equal(kept.length, 2); near(kept[0].volume(), 500);
});
test('every text exists in both languages', () => {
  const shape = o => Object.keys(o).sort().map(k => o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? [k, shape(o[k])] : [k, typeof o[k]]);
  assert.deepEqual(shape(TEXT.en), shape(TEXT.fr));
  for (const l of ['en', 'fr']) assert.ok(settingsPrompt(l, { printer: 'A1', name: 'x', size: '1', pieces: [], filament: 'PLA Basic', layers: ['0.12', '0.20'], need: 'x', config: { wall_loops: '3', nozzle_temperature: ['220'] } }).includes('nozzle_temperature = 220'));
});
