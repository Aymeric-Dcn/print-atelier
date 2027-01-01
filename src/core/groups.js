// Artworks are often assembled from separate solids (columns, bricks, rings) that only touch.
// These helpers keep together what belongs together, so only the chosen cuts make new pieces.
import { fresh } from './mesh.js';

export const TOUCH = 0.5; // two solids closer than this belong together
const apart = (a, b) => Math.hypot(...[0, 1, 2].map(i => Math.max(0, a.min[i] - b.max[i], b.min[i] - a.max[i])));
// Exact distance, or `reach` if farther. A heavy solid is halved again and again around the other one, and the halves are kept for the next question.
function gap(a, b, reach) {
  if (apart(a.box, b.box) >= reach) return reach; if (a.tri < b.tri) [a, b] = [b, a]; if (a.tri < 16000) return a.m.minGap(b.m, reach);
  if (!a.half) {
    const d = [0, 1, 2].map(i => a.box.max[i] - a.box.min[i]), x = d.indexOf(Math.max(...d)), n = [0, 1, 2].map(i => +(i === x)), at = (a.box.min[x] + a.box.max[x]) / 2;
    a.half = [a.m.trimByPlane(n, at), a.m.trimByPlane(n.map(v => -v), -at)].filter(m => !m.isEmpty()).map(m => node(m)); if (a.half.some(h => h.tri > a.tri * 0.97)) a.half = [];
  }
  if (!a.half.length) return a.m.minGap(b.m, reach);
  for (const h of [...a.half].sort((x, y) => apart(x.box, b.box) - apart(y.box, b.box))) { reach = Math.min(reach, gap(h, b, reach)); if (!reach) break; } return reach;
}
const node = (m, extra) => ({ m, box: m.boundingBox(), tri: m.numTri(), ...extra });
function sets(list) {
  const up = list.map((_, i) => i), root = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  return { root, join: (i, j) => { up[root(i)] = root(j); } };
}
// Links every pair that touches. Light pairs first: most heavy ones are then already settled.
function link(list, S, allowed = () => true) {
  const pairs = []; for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) if (allowed(list[i], list[j]) && apart(list[i].box, list[j].box) < TOUCH) pairs.push([i, j]);
  for (const [i, j] of pairs.sort((x, y) => list[x[0]].tri + list[x[1]].tri - list[y[0]].tri - list[y[1]].tri)) if (S.root(i) !== S.root(j) && gap(list[i], list[j], TOUCH) < TOUCH) S.join(i, j);
}

/* After plane cuts: parts = [{ m, k, loose }], loose meaning a solid that no plane crosses. Parts of one block that touch
   stay one piece, and a loose solid always follows its nearest neighbour while `fits` accepts the result. */
export function regroup(parts, fits = () => true) {
  const list = parts.map(p => node(p.m, p)), S = sets(list); link(list, S, (a, b) => a.k.join() === b.k.join());
  const groups = () => { const g = new Map(); list.forEach((_, i) => { const r = S.root(i); if (!g.has(r)) g.set(r, []); g.get(r).push(i); }); return [...g.values()]; };
  const bounds = l => [0, 1, 2].map(a => Math.max(...l.map(i => list[i].box.max[a])) - Math.min(...l.map(i => list[i].box.min[a])));
  const stuck = new Set();
  for (;;) {
    const all = groups(), g = all.filter(l => l.every(i => list[i].loose) && !stuck.has(l.join())).sort((a, b) => a.length - b.length)[0]; if (!g || all.length === 1) break;
    const near = []; for (const i of g) for (let j = 0; j < list.length; j++) if (!g.includes(j)) near.push([apart(list[i].box, list[j].box), i, j]);
    near.sort((a, b) => a[0] - b[0] || list[a[2]].tri - list[b[2]].tri); let best = null;
    for (const far of [4, 60]) for (const [d, i, j] of best ? [] : near) { // boxes give a lower bound of the real distance
      if (best && d >= best.d) break; const o = all.find(l => l.includes(j)); if (!fits(bounds([...g, ...o]))) continue;
      const most = best ? best.d : d + far, e = Math.max(d, gap(list[i], list[j], most)); if (far < 60 && e >= most) continue; if (!best || e < best.d) best = { d: e, i, j }; if (e < TOUCH) break;
    }
    if (best) S.join(best.i, best.j); else stuck.add(g.join());
  }
  return groups().map(l => { const main = l.reduce((a, b) => list[b].loose < list[a].loose || (list[b].loose === list[a].loose && list[b].tri > list[a].tri) ? b : a); return { m: l.length > 1 ? fresh(...l.map(i => list[i].m)) : list[l[0]].m, k: list[main].k }; });
}

/* After a cutting window: solids carried by a detached part (a flame on a torch) leave with it, unless they also touch what stays.
   `up` are the detached solids, `low` those that stay and were cut, `free` the others. Returns, for each up, the solids that follow it. */
export function followers(up, low, free) {
  const out = up.map(() => []); if (!free.length) return out; const F = free.map(m => node(m)), L = low.map(m => node(m)), taken = new Set();
  up.forEach((u, n) => {
    const seen = [], todo = [node(u)]; while (todo.length) { const a = todo.pop(); F.forEach((b, i) => { if (!taken.has(i) && gap(a, b, TOUCH) < TOUCH) { taken.add(i); seen.push(b); todo.push(b); } }); }
    const S = sets(seen); link(seen, S); const held = new Set(seen.map((b, i) => L.some(l => gap(b, l, TOUCH) < TOUCH) ? S.root(i) : -1));
    seen.forEach((b, i) => { if (!held.has(S.root(i))) out[n].push(b.m); });
  });
  return out;
}
