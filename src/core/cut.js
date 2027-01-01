// Automatic cutting: plane placement, dowel holes, splitting.
import { MF, fresh, inside, invert, sizeOf, tidy } from './mesh.js';
import { regroup } from './groups.js';

const toZ = (m, a) => a === 0 ? m.rotate([0, -90, 0]) : a === 1 ? m.rotate([90, 0, 0]) : m;
const fromZ = (m, a) => a === 0 ? m.rotate([0, 90, 0]) : a === 1 ? m.rotate([-90, 0, 0]) : m;
// Room kept free around a piece for the brim and the purge area.
export const usable = P => [P.size[0] - 10, P.size[1] - 10, P.size[2] - 6];

function perimeter(cs) {
  let s = 0;
  for (const p of cs.toPolygons()) for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += Math.hypot(p[i][0] - q[0], p[i][1] - q[1]); }
  return s;
}
// Enough cuts for every piece to fit, placed where the cross-section outline is shortest (least visible seam).
export function planCuts(m, P) {
  const U = usable(P), b = m.boundingBox(), out = [[], [], []];
  for (let a = 0; a < 3; a++) {
    const L = b.max[a] - b.min[a], n = Math.ceil(L / U[a] - 1e-6);
    if (n < 2) continue;
    const r = toZ(m, a); let prev = 0;
    for (let i = 1; i < n; i++) {
      const lo = Math.max(L - (n - i) * U[a], prev + Math.min(15, U[a] / 4)), hi = prev + U[a], mid = Math.min(hi, Math.max(lo, L * i / n));
      let best = mid, bs = 1e99;
      for (let k = 0; k <= 16; k++) {
        const h = lo + (hi - lo) * (0.02 + 0.96 * k / 16), c = r.slice(b.min[a] + h), ar = c.area();
        if (ar < 1) continue;
        const pen = ar < 200 ? 3 : 1, s = perimeter(c) * pen * (1 + 0.6 * Math.abs(h - mid) / (U[a] / 2));
        if (s < bs) { bs = s; best = h; }
      }
      out[a].push(b.min[a] + best); prev = best;
    }
  }
  return out;
}

const GAP = 0.15; // clearance around a dowel, on the radius
export const PIN = 1.75; // thinnest connector: a bit of filament, cut by hand
export const depthOf = d => Math.max(d * 1.5, 5); // hole depth on each side
// A keyed (D-shaped) connector stops a lone piece from turning.
const rod = (h, r, d, key) => { const c = MF.cylinder(h, r, r, 40, true); return key ? c.trimByPlane([-1, 0, 0], -(d * 0.28 + r - d / 2)) : c; };
export const pegHole = (g, h) => rod(2 * g.depth + 1, g.d / 2 + GAP, g.d, g.key).translate([g.p[0], g.p[1], h]);
export const pegName = g => g.d + (g.key ? 'D' : '');
// Matter left around a connector: beside it at the cut, beside it further in, and beyond its end.
const marginOf = d => d < 4 ? [1.2, 0.7, 0.8] : d < 6 ? [2, 1.5, 2] : [3, 2.5, 3];
const centroid = cs => { let A = 0, x = 0, y = 0; for (const p of cs.toPolygons()) for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], w = a[0] * b[1] - b[0] * a[1]; A += w; x += (a[0] + b[0]) * w; y += (a[1] + b[1]) * w; } return [x / (3 * A), y / (3 * A)]; };
const inradius = cs => { const b = cs.bounds(); let lo = 0, hi = Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]) / 2; for (let i = 0; i < 9; i++) { const x = (lo + hi) / 2; if (cs.offset(-x, 'Round', 2, 24).isEmpty()) hi = x; else lo = x; } return lo; };
/* Places connectors so that no hole ever shows. The artwork is sliced every millimetre over the whole depth of the hole, and a
   connector may only stand where every slice is solid around it. Slices stay right when a surface overlaps itself, which volumes do not. */
export function pegsFor(r, h, dia, avoid, comps = r.slice(h).decompose(), key = false) { // r: rotated piece, cut at z = h
  const found = [], levels = new Map(), level = z => { const k = Math.round(z * 2) / 2; if (!levels.has(k)) { const e = h + k; levels.set(k, r.slice(e).add(r.slice(e + 0.3))); } return levels.get(k); }; // two close slices: a tiny gap between solids is not a hole
  for (const comp of comps) {
    let got = null;
    for (const d of [dia, 6, 4, 3, PIN].filter((x, i, l) => x <= dia && l.indexOf(x) === i)) {
      const depth = depthOf(d), [side, deep, end] = marginOf(d); let room = comp.offset(-(d / 2 + side), 'Round', 2, 24);
      for (let z = 1; z <= depth + end + 0.5 && !room.isEmpty(); z++) for (const k of [z, -z]) room = room.intersect(level(Math.sign(k) * Math.min(z, depth + end)).offset(-(d / 2 + deep), 'Round', 2, 24));
      if (room.isEmpty() || room.area() < 1e-3) continue;
      // On either side of the middle of the section, spaced but well inside: a fold or an arm far away is a poor place.
      const deepest = inradius(room), [mx, my] = centroid(comp), size = Math.sqrt(comp.area()), apart = size * 0.45, c = [];
      for (const f of [0.7, 0.5, 0.3, 0.1]) { const l = room.offset(-deepest * f, 'Round', 2, 24).toPolygons().flat(), st = Math.max(1, Math.ceil(l.length / 50)); l.forEach((p, i) => { if (i % st === 0 && !avoid(p, d)) c.push([p[0], p[1], f]); }); }
      if (!c.length) continue; const off = (x, y) => Math.hypot(x - mx, y - my) / size; let pair = null, top = -Infinity;
      for (let i = 0; i < c.length; i++) for (let j = 0; j < i; j++) {
        const p = c[i], q = c[j], D = Math.hypot(p[0] - q[0], p[1] - q[1]); if (D <= 1.6 * d + 1) continue;
        const v = Math.min(D, apart) / apart - Math.max(0, D - apart) / size - 2 * off((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) + 0.4 * Math.min(p[2], q[2]); if (v > top) { top = v; pair = [p, q]; }
      }
      const one = c.reduce((a, p) => off(...p) - 0.3 * p[2] < off(...a) - 0.3 * a[2] ? p : a);
      got = (pair || [one]).map(p => ({ p: [p[0], p[1]], d, depth })); if (key && got.length === 1 && d > PIN) got[0].key = true;
      break;
    }
    if (got) found.push(...got); else found.missing = (found.missing || 0) + 1;
  }
  return found;
}
function splitParts(m) { // separate disjoint bodies, keeping inner cavities with their shell
  const all = m.decompose(), pos = all.filter(p => p.volume() > 0), neg = all.filter(p => p.volume() < -1); // smaller ones are flakes left by a damaged mesh
  return { dust: pos.filter(p => p.volume() < 10).length, parts: pos.filter(p => p.volume() >= 10).map(p => {
    const c = neg.filter(n => inside(n.boundingBox(), p.boundingBox()));
    return fresh(c.reduce((q, n) => q.subtract(invert(n)), p));
  }) };
}
const keyOf = m => { const b = m.boundingBox(); return [...b.min, ...b.max].map(x => x.toFixed(2)).join(); };
// dia = 0: no dowels. `fits` tells whether a piece of a given size can be printed.
export const cutAll = (m, cuts, dia, fits) => tidy(() => {
  const solids = m.decompose().filter(p => p.volume() > 0), whole = new Set(solids.filter(p => { const b = p.boundingBox(); return !cuts.some((l, a) => l.some(c => c > b.min[a] + 0.01 && c < b.max[a] - 0.01)); }).map(keyOf));
  let pieces = [{ m, k: [0, 0, 0] }]; const dowels = {}; let weak = 0;
  for (const a of [2, 0, 1]) for (const at of [...cuts[a]].sort((x, y) => x - y)) {
    const nx = [];
    for (const pc of pieces) nx.push(...tidy(() => {
      const b = pc.m.boundingBox();
      if (b.min[a] >= at - 0.01 || b.max[a] <= at + 0.01) { if (b.min[a] >= at - 0.01) pc.k[a]++; return [pc]; }
      const r = toZ(pc.m, a); let [up, lo] = r.splitByPlane([0, 0, 1], at);
      if (dia) {
        const avoid = (p, d) => { // keep dowels away from the other cut planes (rotated -> original coordinates)
          const w = a === 0 ? [at, p[1], -p[0]] : a === 1 ? [p[0], at, -p[1]] : [p[0], p[1], at];
          return [0, 1, 2].some(o => o !== a && cuts[o].some(c => Math.abs(c - w[o]) < d / 2 + 3));
        };
        // Only the surroundings of the cut matter here: testing against the whole artwork would fill the memory.
        const b2 = r.boundingBox(), D = depthOf(dia) + 5, near = r.intersect(MF.cube([b2.max[0] - b2.min[0] + 2, b2.max[1] - b2.min[1] + 2, 2 * D]).translate([b2.min[0] - 1, b2.min[1] - 1, at - D]));
        // Solids that touch count as one section, and a thin belt around a large section needs no connector of its own.
        let comps = near.slice(at).offset(0.25, 'Miter').offset(-0.25, 'Miter').decompose(); if (solids.length > 1) { const top = Math.max(...comps.map(c => c.area())); comps = comps.filter(c => c.area() > top * 0.03); }
        const pegs = pegsFor(near, at, dia, avoid, comps); weak += pegs.missing || 0;
        if (pegs.length) { const h = MF.union(pegs.map(g => pegHole(g, at))); up = up.subtract(h); lo = lo.subtract(h); }
        for (const g of pegs) dowels[pegName(g)] = (dowels[pegName(g)] || 0) + 1;
      }
      const k = [...pc.k]; k[a]++; return [{ m: fresh(fromZ(lo, a)), k: [...pc.k] }, { m: fresh(fromZ(up, a)), k }];
    }));
    pieces = nx;
  }
  let out = [], dust = 0;
  const any = cuts.some(c => c.length);
  for (const p of pieces) {
    if (!any) { out.push(p); continue; }
    const s = splitParts(p.m); dust += s.dust; for (const q of s.parts) out.push({ m: q, k: p.k });
  }
  if (any && out.length > 1) out = regroup(out.map(p => ({ ...p, loose: whole.has(keyOf(p.m)) })), fits);
  out.sort((x, y) => x.k[2] - y.k[2] || x.k[0] - y.k[0] || x.k[1] - y.k[1]);
  out.forEach((p, i) => { p.no = i + 1; });
  return { pieces: out, dowels, weak, dust };
});
export function dowelMesh(name) { // '8', or '6D' for a keyed one
  const d = parseFloat(name), L = 2 * depthOf(d) - 1, c = d * 0.1;
  const m = MF.cylinder(c, d / 2 - c, d / 2, 40).add(MF.cylinder(L - 2 * c, d / 2, d / 2, 40).translate([0, 0, c])).add(MF.cylinder(c, d / 2, d / 2 - c, 40).translate([0, 0, L - c]));
  return String(name).endsWith('D') ? m.trimByPlane([-1, 0, 0], -d * 0.28) : m;
}
