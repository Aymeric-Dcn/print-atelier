// Extremities (horns, ears, fingers): find them, choose the plane that detaches each one,
// and separate only that part, with a connector in both sides.
import { CS, MF, free, fresh, sizeOf, tidy } from './mesh.js';
import { depthOf, pegHole, pegName, pegsFor } from './cut.js';
import { followers } from './groups.js';

const AX3 = [0, 1, 2], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], len = a => Math.hypot(...a);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = len(a) || 1; return a.map(x => x / l); };

// Frame with its origin at q and its z axis along n.
function frame(q, n, up) {
  if (up) up = add(up, n, -dot(up, n));
  const u = up && len(up) > 1e-3 ? unit(up) : unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), v = cross(n, u);
  return {
    u, v,
    into: [u[0], v[0], n[0], 0, u[1], v[1], n[1], 0, u[2], v[2], n[2], 0, -dot(u, q), -dot(v, q), -dot(n, q), 1],
    back: [...u, 0, ...v, 0, ...n, 0, ...q, 1],
    world: p => add(add(q, u, p[0]), v, p[1])
  };
}
const within = (polys, x, y) => { let c = false; for (const p of polys) for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const crop = (m, q, R) => m.intersect(MF.sphere(R, 32).translate(q));

// The part of the cross-section that holds q: area, centre and size. Null if q is outside or the section leaves the crop.
function section(local, q, n, R) {
  const f = frame(q, n);
  for (const comp of local.transform(f.into).slice(0).decompose()) {
    const P = comp.toPolygons(); if (!within(P, 0, 0)) continue;
    let A = 0, cx = 0, cy = 0, far = 0;
    for (const p of P) for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], w = a[0] * b[1] - b[0] * a[1]; A += w / 2; cx += (a[0] + b[0]) * w / 6; cy += (a[1] + b[1]) * w / 6; far = Math.max(far, Math.hypot(...a)); }
    return far > 0.95 * R || A <= 0 ? null : { area: A, c: f.world([cx / A, cy / A]), far, comp, f, holds: within(P, cx / A, cy / A) };
  }
  return null;
}
// Smallest cross-section through the limb around q.
function fit(m, q, n, width, fast) {
  const R = width * 2.5 + 5, local = crop(m, q, R); let best = null;
  const seek = (axis, spread, count) => {
    const f = frame([0, 0, 0], axis).back; let out = null;
    for (let i = 0; i < count; i++) { // spiral over a cone around the axis
      const a = spread * Math.sqrt(i / count), b = i * 2.39996, s = Math.sin(a), d = [s * Math.cos(b), s * Math.sin(b), Math.cos(a)];
      const w = unit([0, 1, 2].map(k => f[k] * d[0] + f[4 + k] * d[1] + f[8 + k] * d[2]));
      const c = tidy(() => { const x = section(local, q, w, R); return x && { area: x.area, c: x.c, holds: x.holds }; });
      if (c && (!out || c.area < out.area)) out = { ...c, n: w };
    }
    return out;
  };
  for (const [spread, count] of fast ? [[0.45, 12], [0.12, 6]] : n ? [[0.7, 30], [0.2, 14]] : [[1.5, 70], [0.4, 24], [0.12, 12]]) {
    const o = seek(best ? best.n : n || [0, 0, 1], spread, count); if (!o && !best) return null;
    if (o) best = o; if (best.holds) q = best.c;
  }
  const s = section(local, q, best.n, R); return s && { q, n: best.n, width: 2 * Math.sqrt(s.area / Math.PI) };
}

/* A cutting window: centre q, direction n (towards the detached side), upright u, width w and
   height h. Only material that crosses the window is cut; the rest of the artwork is untouched. */
export function windowFrame(t) { const f = frame(t.q, t.n, t.u); return { u: f.u, v: f.v, back: f.back }; }
const KERF = 0.02; // thickness removed by a cut: far below what a printer can show
const thin = (shape, f) => MF.extrude(shape, KERF).translate([0, 0, -KERF / 2]).transform(f.back);
const away = (m, t) => { const b = m.boundingBox(), r = Math.hypot(t.w, t.h) / 2 + 1; return t.q.some((x, i) => x + r < b.min[i] || x - r > b.max[i]); };
// The surroundings of a window, seen from it. Turning the whole artwork each time would fill the memory.
const around = (m, t, f) => tidy(() => m.intersect(MF.cube([t.w + 2, t.h + 2, 2], true).transform(f.back)).transform(f.into));
/* Only the window itself cuts, not the endless plane it lies on: a limb may curl back across
   that plane, and a neighbour may brush the window, without blocking the cut. */
function split(m, t, all = false) { // all: solids carried by the detached part leave with it
  const f = frame(t.q, t.n, t.u), none = partial => ({ f, lo: m, taken: [], others: [], partial }); if (away(m, t)) return none(false);
  const win = CS.square([t.w, t.h], true), face = (turned, z) => turned.slice(z).intersect(win), hit = face(around(m, t, f), 0); if (hit.area() < 0.05) return none(false);
  const sort = knife => tidy(() => {
    const taken = [], others = [], low = [], free = []; let tied = false;
    for (const c of m.subtract(thin(knife, f)).decompose()) {
      const turned = !away(c, t) && c.volume() >= 1 && around(c, t, f), up = turned && face(turned, KERF / 2 + 0.005);
      if (!up || up.area() < 0.05) { others.push(c); if (c.volume() >= 1) (!away(c, t) && face(around(c, t, f), -KERF / 2 - 0.005).area() >= 0.05 ? low : free).push(c); }
      else if (face(turned, -KERF / 2 - 0.005).area() < 0.05) taken.push({ c, up });
      else { others.push(c); low.push(c); tied = true; }
    }
    if (all && free.length) followers(taken.map(x => x.c), low, free).forEach((l, i) => { if (l.length) { taken[i].c = fresh(taken[i].c, ...l); for (const c of l) others.splice(others.indexOf(c), 1); } });
    return { taken, others, tied };
  });
  let r = sort(win);
  // Nothing came off: either the window is too small, or the part is held somewhere else.
  if (!r.taken.length) { const e = hit.bounds(), g = 0.05; return none(e.min[0] > g - t.w / 2 && e.max[0] < t.w / 2 - g && e.min[1] > g - t.h / 2 && e.max[1] < t.h / 2 - g ? 'held' : 'partial'); }
  // Something else was nicked by the window: cut again along the detached sections only.
  if (r.tied) { const knife = CS.union(r.taken.map(x => x.up)).offset(0.25, 'Round', 2, 12).intersect(win); free(r); r = sort(knife); if (!r.taken.length) return none('held'); }
  return { f, lo: null, taken: r.taken.map(x => x.c), others: r.others, partial: false, win };
}
const measure = s => { let length = 0, volume = 0; for (const c of s.taken) { length = Math.max(length, c.transform(s.f.into).boundingBox().max[2]); volume += c.volume(); } return { length, volume }; };

// What a window does: 'ok' with what it detaches, 'partial' when it is too small, 'held' when the part is attached elsewhere too, 'empty' when it touches nothing.
export const inspect = (m, t) => tidy(() => { const s = split(m, t, true), r = measure(s); return { state: s.partial || (s.taken.length ? 'ok' : 'empty'), ...r, pieces: s.partial ? [] : s.taken }; });

// Best window around a point inside a limb, or null when nothing separates cleanly there.
// `near` = { ball: { c, r }, max }: m is only the part of the artwork inside that ball; a piece that reaches its edge is not detached.
export const windowAt = (m, q, width, n = null, maxShare = 0.5, near = null) => tidy(() => {
  const t = fit(m, q, n, width, !!near); if (!t) return null; const most = near ? near.max : m.volume() * maxShare; let best = null;
  const loose = c => { if (!near) return true; const g = c.getMesh(), V = g.vertProperties, { c: o, r } = near.ball; for (let i = 0; i < V.length; i += g.numProp) if (Math.hypot(V[i] - o[0], V[i + 1] - o[1], V[i + 2] - o[2]) > r * 0.985) return false; return true; };
  const R = t.width * 2.5 + 5, sec = section(crop(m, t.q, R), t.q, t.n, R); if (!sec) return null;
  for (const k of near ? [1] : [1, -1]) {
    const c = { q: t.q, n: t.n.map(x => x * k), width: t.width }; c.u = frame(c.q, c.n).u; const f = frame(c.q, c.n, c.u); let x = 0, y = 0;
    for (const p of sec.comp.toPolygons()) for (const a of p) { const w = sub(sec.f.world(a), c.q); x = Math.max(x, Math.abs(dot(w, f.u))); y = Math.max(y, Math.abs(dot(w, f.v))); }
    c.w = 2 * x + 4; c.h = 2 * y + 4;
    const s = split(m, c); if (s.partial || s.taken.length !== 1) continue; const { length, volume } = measure(s);
    if (volume > most || volume < 5 || !loose(s.taken[0])) continue; if (!best || volume < best.volume) best = { ...c, length, volume };
  }
  return best;
});

/* Slides a window down its limb to the last clean cut before the limb opens into the body.
   A horn widens steadily; at its base the cross-section suddenly grows much faster. */
export const toBase = (m, tip, size, near = null) => tidy(() => {
  if (!near) { // work on the surroundings of the limb only
    const r = Math.max(tip.length * 1.6, tip.width * 3) + size * 0.12, ball = { c: tip.q, r }; near = { ball, max: m.volume() * 0.5 }; m = crop(m, ball.c, r);
  }
  const step = Math.max(0.6, Math.min(tip.width / 4, size / 150)), path = [tip]; let q = tip.q, n = tip.n, w = tip.width, miss = 0;
  for (let i = 0; i < 60; i++) {
    q = add(q, n, -step); const c = windowAt(m, q, w * 1.1, n, 0, near);
    if (!c || dot(c.n, n) < 0.8 || c.length < path.at(-1).length - step) { if (++miss > 2) break; continue; }
    miss = 0; const back = path[Math.max(0, path.length - 4)], run = Math.max(step, c.length - back.length), slope = (c.width - back.width) / run;
    if (c.width > w * 1.35 || slope > 1.1 || c.width > size * 0.2) break;
    path.push(c); q = c.q; n = c.n; w = c.width;
  }
  return path.at(-1);
});

// Connectors between a detached piece and the body `m` it comes from: the holes to drill in both, and their names.
function connect(m, piece, t, f, win, dia, cuts = [[], [], []], wins = []) {
  const at = around(piece, t, f).slice(0.02).intersect(win).decompose(), whole = crop(m, t.q, Math.hypot(t.w, t.h) / 2 + 20).transform(f.into);
  const avoid = (p, d) => { const w = f.world(p), r = depthOf(d) + 1, e = d / 2 + 1; return cuts.some((l, a) => l.some(c => Math.abs(c - w[a]) < r)) || wins.some(o => { // the rod must not run through another window
      if (o === t) return false; const g = frame(o.q, o.n, o.u), A = [-1, 1].map(k => { const v = sub(add(w, t.n, k * depthOf(d)), o.q); return [dot(v, g.u), dot(v, g.v), dot(v, o.n)]; });
      for (let i = 0; i <= 12; i++) { const c = AX3.map(x => A[0][x] + (A[1][x] - A[0][x]) * i / 12); if (Math.abs(c[2]) < e && Math.abs(c[0]) < o.w / 2 + e && Math.abs(c[1]) < o.h / 2 + e) return true; } return false;
    }); };
  const pegs = pegsFor(whole, 0, dia, avoid, at, at.length === 1);
  return { holes: pegs.length ? MF.union(pegs.map(g => pegHole(g, 0))).transform(f.back) : null, names: pegs.map(pegName), weak: pegs.missing || 0 };
}
// Applies a window, or returns m unchanged with the reason in `state`. dia = 0: no connector. `flat` is the piece laid on its cut face, ready to print.
export const detach = (m, t, dia = 0, cuts = [[], [], []], wins = []) => tidy(() => {
  const s = split(m, t, true); if (s.partial || !s.taken.length) return { state: s.partial || 'empty', rest: m, pieces: [], dowels: {}, weak: 0, length: 0 };
  let rest = s.others; const { f } = s, dowels = {}; let weak = 0; if (!rest.length) return { state: 'empty', rest: m, pieces: [], dowels: {}, weak: 0, length: 0 };
  const pieces = s.taken.map(piece => {
    const g = dia && connect(m, piece, t, f, s.win, dia, cuts, wins); if (!g) return { piece: fresh(piece), into: f.into }; weak += g.weak;
    for (const k of g.names) dowels[k] = (dowels[k] || 0) + 1; if (!g.holes) return { piece: fresh(piece), into: f.into };
    rest = rest.map(c => away(c, t) ? c : c.subtract(g.holes)); return { piece: fresh(piece.subtract(g.holes)), into: f.into };
  });
  return { state: 'ok', length: measure(s).length, rest: fresh(...rest), pieces, dowels, weak };
});
// Every window at once, without connectors. Windows that do not cut cleanly are listed in `left`, to be looked at one by one.
const pass = (m, wins, trim = []) => tidy(() => {
  const near = wins.filter(t => !away(m, t)), frames = near.map(t => frame(t.q, t.n, t.u)); if (near.length < 2) return null;
  const comps = m.subtract(MF.union(near.map((t, i) => thin(trim[wins.indexOf(t)] || CS.square([t.w, t.h], true), frames[i])))).decompose().map(c => ({ c, up: -1, size: c.volume() })), left = [], clean = [], cutAgain = [];
  near.forEach((t, i) => {
    const win = trim[wins.indexOf(t)] || CS.square([t.w, t.h], true), taken = [], faces = []; let tied = false, length = 0;
    for (const x of comps) {
      if (x.size < 1 || away(x.c, t)) continue; const turned = around(x.c, t, frames[i]), on = z => { const s = turned.slice(z).intersect(win); return s.area() >= 0.05 && s; }, up = on(KERF / 2 + 0.005);
      const down = on(-KERF / 2 - 0.005); if (down) x.low = true; if (up && down) tied = true; else if (up) { taken.push(x); faces.push(up); length = Math.max(length, x.c.transform(frames[i].into).boundingBox().max[2]); }
    }
    if (tied && taken.length && !trim.length) cutAgain[wins.indexOf(t)] = CS.union(faces).offset(0.25, 'Round', 2, 12).intersect(win);
    if (tied || !taken.length || taken.some(x => x.up >= 0)) left.push(t); else { for (const x of taken) x.up = i; clean.push({ t, length }); }
  });
  if (cutAgain.length) return { cutAgain }; // a window nicked its neighbour: cut along the detached sections only
  if (left.length) return { left, clean: clean.map(x => x.t) };
  const parts = comps.filter(x => x.up >= 0), anchors = comps.filter(x => x.up < 0 && x.low).map(x => x.c), loose = comps.filter(x => x.up < 0 && !x.low && x.size >= 1);
  followers(parts.map(x => x.c), anchors, loose.map(x => x.c)).forEach((l, i) => { if (!l.length) return; parts[i].c = fresh(parts[i].c, ...l); const e = clean[parts[i].up]; if (e) e.length = Math.max(e.length, parts[i].c.transform(frames[parts[i].up].into).boundingBox().max[2]); for (const c of l) comps.splice(comps.findIndex(x => x.c === c), 1); });
  const rest = comps.filter(x => x.up < 0); if (!rest.length) return null;
  return { left, bodies: [{ m: fresh(...rest.map(x => x.c)) }, ...comps.filter(x => x.up >= 0).map(x => ({ m: fresh(x.c), into: frames[x.up].into, n: near[x.up].n, q: near[x.up].q, win: near[x.up] }))], report: wins.map(t => { const c = clean.find(x => x.t === t); return c ? { state: 'ok', length: c.length } : { state: 'empty', length: 0 }; }) };
});
// The first pass is freed before the second one starts: together they would not fit in memory on a heavy artwork.
const together = (m, wins) => { const a = pass(m, wins); return a && a.cutAgain ? tidy(() => pass(m, wins, a.cutAgain)) : a; };
/* Applies a list of windows. `bodies` is [{ m, into, n }], the artwork first; every window may cut
   any body, pieces detached by another window included, so the order does not matter. */
export const detachAll = (bodies, wins, { dia = 0, cuts, all = wins } = {}) => tidy(() => {
  const dowels = {}, report = [], given = new Set(bodies.map(b => b.m)); let weak = 0; bodies = [...bodies];
  if (bodies.length === 1 && wins.length > 1) {
    const a = together(bodies[0].m, wins);
    if (a && a.bodies) {
      if (!dia) return { bodies: a.bodies, dowels, weak, report: a.report };
      const holes = [], src = bodies[0].m; // all the holes are drilled in one go
      for (const b of a.bodies.slice(1)) { const t = b.win, f = frame(t.q, t.n, t.u), g = connect(src, b.m, t, f, CS.square([t.w, t.h], true), dia, cuts, all); weak += g.weak; for (const k of g.names) dowels[k] = (dowels[k] || 0) + 1; if (g.holes) holes.push(g.holes); }
      const drill = holes.length && MF.union(holes); return { bodies: drill ? a.bodies.map(b => ({ ...b, m: fresh(b.m.subtract(drill)) })) : a.bodies, dowels, weak, report: a.report };
    }
    if (a && a.clean.length > 1) { const o = { dia, cuts, all }, b = detachAll(bodies, a.clean, o), c = detachAll(b.bodies, a.left, o); for (const x of [b, c]) for (const [k, n] of Object.entries(x.dowels)) dowels[k] = (dowels[k] || 0) + n; return { bodies: c.bodies, dowels, weak: b.weak + c.weak, report: wins.map(t => a.clean.includes(t) ? b.report[a.clean.indexOf(t)] : c.report[a.left.indexOf(t)]) }; }
  }
  for (const t of wins) {
    const found = []; let state = 'empty', length = 0;
    bodies = bodies.map(b => {
      const d = detach(b.m, t, dia, cuts, all); if (d.state === 'ok' && !given.has(b.m)) free(b.m); if (state === 'empty') state = d.state; if (d.state !== 'ok') return b; // replaced: no need to keep it until the end
      state = 'ok'; length = Math.max(length, d.length); weak += d.weak; for (const [k, n] of Object.entries(d.dowels)) dowels[k] = (dowels[k] || 0) + n;
      found.push(...d.pieces.map(p => ({ m: p.piece, into: p.into, n: t.n, q: t.q }))); return { ...b, m: d.rest };
    });
    bodies.push(...found); report.push({ state, length });
  }
  return { bodies, dowels, weak, report };
});
// A detached piece laid on its cut face, or null when it curls below that face.
export const layFlat = b => tidy(() => { if (!b.into) return null; const m = b.m.transform(b.into); return m.boundingBox().min[2] < -0.5 ? null : m; });

/* Search: walk the surface away from the middle of the body. Every far end that stands
   out from its surroundings is an extremity; its base is where it starts to flare. */
export const findTips = whole => tidy(() => {
  // A lightened copy is enough to search; the windows are then applied to the real artwork.
  const size = Math.max(...sizeOf(whole)); let m = whole, slack = 0;
  for (const k of [1500, 900, 600, 450]) if (m.numTri() > 6e4) { slack = size / k; m = whole.simplify(slack); }
  const stop = Date.now() + 60e3, cell = size / 90, g = m.refineToLength(cell * 1.3).getMesh(), V = g.vertProperties, np = g.numProp, T = g.triVerts, b = m.boundingBox();
  const ids = new Map(), node = new Int32Array(V.length / np), sum = [];
  for (let i = 0; i < node.length; i++) {
    const p = [0, 1, 2].map(a => V[i * np + a]), k = p.reduce((s, x, a) => s * 512 + Math.floor((x - b.min[a]) / cell), 0);
    let n = ids.get(k); if (n === undefined) { n = sum.length; ids.set(k, n); sum.push([0, 0, 0, 0]); }
    node[i] = n; const s = sum[n]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
  }
  const P = sum.map(s => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]), N = P.length, nb = P.map(() => new Set());
  for (let i = 0; i < T.length; i += 3) for (let j = 0; j < 3; j++) { const x = node[T[i + j]], y = node[T[i + (j + 1) % 3]]; if (x !== y) { nb[x].add(y); nb[y].add(x); } }
  const walk = src => { // Dijkstra with a binary heap
    const D = new Float64Array(N).fill(Infinity), H = [[0, src]]; D[src] = 0;
    while (H.length) {
      const [d, x] = H[0], l = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= l[0]) break; H[i] = H[c]; i = c; } H[i] = l; }
      if (d > D[x]) continue;
      for (const y of nb[x]) { const e = d + len(sub(P[x], P[y])); if (e < D[y]) { D[y] = e; let i = H.length; H.push([e, y]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= e) break; H[i] = H[p]; i = p; } H[i] = [e, y]; } }
    }
    return D;
  };
  const top = D => { let k = -1; for (let i = 0; i < N; i++) if (isFinite(D[i]) && (k < 0 || D[i] > D[k])) k = i; return Math.max(k, 0); };
  // Middle of the body: the point whose farthest end is nearest.
  const far = new Float64Array(N); let s0 = 0;
  { // start on the largest connected surface, not on a small solid lying beside it
    const seen = new Uint8Array(N); let most = 0; for (let i = 0; i < N; i++) { if (seen[i]) continue; const st = [i]; seen[i] = 1; let n = 0; while (st.length) { const x = st.pop(); n++; for (const y of nb[x]) if (!seen[y]) { seen[y] = 1; st.push(y); } } if (n > most) { most = n; s0 = i; } }
  }
  for (let r = 0; r < 5; r++) { const D = walk(s0); if (r) for (let i = 0; i < N; i++) if (isFinite(D[i])) far[i] = Math.max(far[i], D[i]); s0 = r ? top(far) : top(D); }
  let mid = 0; for (let i = 1; i < N; i++) if (far[i] && (!far[mid] || far[i] < far[mid])) mid = i;
  const D = walk(mid), order = [...D.keys()].filter(i => isFinite(D[i])).sort((x, y) => D[y] - D[x]);
  // Peaks and the level where each one joins a higher neighbour.
  const up = new Int32Array(N).fill(-1), root = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, peaks = [];
  for (const i of order) {
    up[i] = i; const rs = [...new Set([...nb[i]].filter(j => up[j] >= 0 && j !== i).map(root))].sort((x, y) => D[y] - D[x]);
    if (!rs.length) continue; up[i] = rs[0]; for (const r of rs.slice(1)) { peaks.push({ p: r, saddle: D[i] }); up[r] = rs[0]; }
  }
  if (order.length) peaks.push({ p: order[0], saddle: 0 });
  const found = [], total = m.volume();
  peaks.sort((x, y) => D[y.p] - y.saddle - D[x.p] + x.saddle); // the ones that stand out most come first
  for (const { p, saddle } of peaks) {
    const L = D[p] - saddle; if (L < Math.max(5, size * 0.015) || Date.now() > stop) break;
    // Rings around the limb, from the tip to its base.
    const step = cell * 1.1, rings = [];
    for (let l = D[p] - step * 1.5; l > saddle && rings.length < 80; l -= step) {
      const seen = new Set([p]), st = [p], ring = []; while (st.length) { const x = st.pop(); let edge = false; for (const y of nb[x]) { if (D[y] <= l) edge = true; else if (!seen.has(y)) { seen.add(y); st.push(y); } } if (edge) ring.push(P[x]); }
      if (ring.length < 2) continue;
      const c = ring.reduce((a, q) => add(a, q, 1 / ring.length), [0, 0, 0]); rings.push({ c, r: ring.reduce((a, q) => a + len(sub(q, c)), 0) / ring.length, l: D[p] - l });
      if (seen.size > N * 0.4) break;
    }
    const starts = [...rings.keys()].filter(i => rings[i].r < size * 0.08 && rings[i].l > rings[i].r * 0.7);
    const ball = { c: P[p], r: Math.min(size * 0.45, L * 1.5 + size * 0.1) }, near = { ball, max: total * 0.12 }; let local = null;
    // From the tip inwards: the outermost limb wins, so a spike on a head is found rather than the whole head.
    const near8 = starts.length > 10 ? [...starts.slice(0, 6), ...starts.slice(6).filter((_, i, l) => i % Math.ceil(l.length / 5) === 0)] : starts;
    const nested = [];
    for (const i of near8) {
      if (nested.length && rings[i].l < nested.at(-1).length * 1.3) continue; // still inside the last limb found
      const a = rings[i], back = i ? rings[Math.max(0, i - 2)].c : P[p];
      local ||= crop(m, ball.c, ball.r); let tip = windowAt(local, a.c, Math.max(2 * a.r, cell), unit(sub(back, a.c)), 0, near); if (!tip) continue;
      tip = toBase(local, tip, size, near);
      if (tip.width < 3 || tip.width > size * 0.12 || tip.length < tip.width * 0.75 || tip.length < 6) continue;
      if (tip.n[2] < -0.5 && P[p][2] < b.min[2] + size * 0.03) break; // a foot the artwork stands on
      nested.push(tip);
    }
    // A flame, then the arm that carries it: keep the outermost limb, and the largest slender one behind it.
    const slim = t => t.length / t.width, big = nested.slice(1).filter(t => slim(t) >= 3.2 && t.volume > 3 * nested[0].volume).at(-1);
    for (const tip of [nested[0], big]) if (tip && !found.some(f => len(sub(f.q, tip.q)) < (f.width + tip.width) / 3)) found.push({ ...tip, w: tip.w + 2 * slack, h: tip.h + 2 * slack });
    if (found.length >= 24) break;
  }
  return found.filter(f => f.volume < total * 0.12).sort((x, y) => x.volume - y.volume);
});
