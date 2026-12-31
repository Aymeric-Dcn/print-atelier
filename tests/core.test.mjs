import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { MF, initCore, sizeOf, toSolid } from '../src/core/mesh.js';
import { LIMIT, readMesh } from '../src/core/stream.js';
import { cutAll, dowelMesh, planCuts, usable } from '../src/core/cut.js';
import { analyse } from '../src/core/analyse.js';
import { parseAI, recommend } from '../src/core/settings.js';
import { pack } from '../src/core/pack.js';
import { bambuConfig, build3mf } from '../src/core/project.js';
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
test('every text exists in both languages', () => {
  const shape = o => Object.keys(o).sort().map(k => o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? [k, shape(o[k])] : [k, typeof o[k]]);
  assert.deepEqual(shape(TEXT.en), shape(TEXT.fr));
  for (const l of ['en', 'fr']) assert.ok(settingsPrompt(l, { printer: 'A1', name: 'x', size: '1', pieces: [], filament: 'PLA Basic', layers: ['0.12', '0.20'] }).includes('"layer_mm"'));
});
