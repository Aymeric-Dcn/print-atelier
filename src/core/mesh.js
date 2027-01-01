// Mesh reading and repair, on top of the Manifold geometry kernel (WebAssembly).
import ManifoldModule from 'manifold-3d';

export let MF, CS;
export async function initCore(wasmBytes) {
  const m = await ManifoldModule({
    instantiateWasm: (imp, cb) => { WebAssembly.instantiate(wasmBytes, imp).then(r => cb(r.instance, r.module)); return {}; }
  });
  m.setup(); MF = m.Manifold; CS = m.CrossSection;
  const chain = p => p && p !== Object.prototype ? [p, ...chain(Object.getPrototypeOf(p))] : [];
  for (const o of new Set([MF, CS, ...chain(MF.prototype), ...chain(CS.prototype)])) for (const k of Object.getOwnPropertyNames(o)) {
    const d = Object.getOwnPropertyDescriptor(o, k); if (typeof d.value !== 'function' || !d.writable || ['constructor', 'delete', 'deleteLater', 'isDeleted', 'clone'].includes(k)) continue;
    o[k] = function (...a) { const r = d.value.apply(this, a); if (scopes.length) each(r, x => scopes.at(-1).add(x)); return r; };
  }
  MF._Mesh = m.Mesh;
}

// WebAssembly memory is not garbage-collected. tidy() frees every solid made inside fn, except the ones it returns.
const scopes = [];
const each = (r, f) => { if (!r || typeof r !== 'object' || ArrayBuffer.isView(r)) return; if (r instanceof MF || r instanceof CS) f(r); else if (Array.isArray(r) || Object.getPrototypeOf(r) === Object.prototype) for (const x of Object.values(r)) each(x, f); };
export function tidy(fn) {
  const made = new Set(); scopes.push(made); let r;
  try { r = fn(); } finally { scopes.pop(); const keep = new Set(); each(r, x => keep.add(x)); for (const x of made) if (keep.has(x)) { if (scopes.length) scopes.at(-1).add(x); } else if (!x.isDeleted()) x.delete(); }
  return r;
}
// `new MF` is not caught by the wrappers above: solids built by hand go through here.
const own = m => { if (scopes.length) scopes.at(-1).add(m); return m; };
export const free = (...l) => l.forEach(r => each(r, x => { if (!x.isDeleted()) x.delete(); }));

function weld(pos) { // pos: raw triangles, 9 numbers each
  let mn = [1e99, 1e99, 1e99], mx = [-1e99, -1e99, -1e99];
  for (let i = 0; i < pos.length; i++) { const v = pos[i], a = i % 3; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  const s = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1, q = 131000 / s;
  const map = new Map(), V = [], T = [];
  const id = i => {
    const k = (Math.round((pos[i] - mn[0]) * q) * 131072 + Math.round((pos[i + 1] - mn[1]) * q)) * 131072 + Math.round((pos[i + 2] - mn[2]) * q);
    let n = map.get(k);
    if (n === undefined) { n = V.length / 3; map.set(k, n); V.push(pos[i], pos[i + 1], pos[i + 2]); }
    return n;
  };
  for (let i = 0; i + 8 < pos.length; i += 9) {
    const a = id(i), b = id(i + 3), c = id(i + 6);
    if (a !== b && b !== c && a !== c) T.push(a, b, c);
  }
  return { V, T };
}
const mk = (V, T) => new MF(new MF._Mesh({ numProp: 3, vertProperties: Float32Array.from(V), triVerts: Uint32Array.from(T) }));
const flip = T => { const o = T.slice(); for (let i = 0; i < o.length; i += 3) { const t = o[i]; o[i] = o[i + 1]; o[i + 1] = t; } return o; };
function tryMk(V, T) {
  try { const m = mk(V, T); if (m.isEmpty()) return null; return m; } catch (e) { return null; }
}
function shells(V, T) {
  const p = new Int32Array(V.length / 3).map((_, i) => i);
  const f = i => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; };
  for (let i = 0; i < T.length; i += 3) { const a = f(T[i]); p[f(T[i + 1])] = a; p[f(T[i + 2])] = a; }
  const g = new Map();
  for (let i = 0; i < T.length; i += 3) { const r = f(T[i]); let l = g.get(r); if (!l) g.set(r, l = []); l.push(T[i], T[i + 1], T[i + 2]); }
  return [...g.values()];
}
function closeHoles(V, T) {
  const N = V.length / 3 + 1, seen = new Set(), E = new Map(), out = [];
  for (let i = 0; i < T.length; i += 3) { // drop duplicate triangles
    const k = [T[i], T[i + 1], T[i + 2]].sort((a, b) => a - b).join();
    if (seen.has(k)) continue; seen.add(k);
    out.push(T[i], T[i + 1], T[i + 2]);
  }
  for (let i = 0; i < out.length; i += 3) for (let j = 0; j < 3; j++) { const k = out[i + j] * N + out[i + (j + 1) % 3]; E.set(k, (E.get(k) || 0) + 1); }
  const next = new Map(); let open = 0;
  for (const k of E.keys()) { const a = Math.floor(k / N), b = k % N; if (!E.has(b * N + a)) { if (!next.has(b)) next.set(b, []); next.get(b).push(a); open++; } }
  const fill = loop => {
    if (loop.length < 3) return;
    if (loop.length === 3) { out.push(loop[0], loop[1], loop[2]); return; }
    const m = [0, 0, 0]; for (const v of loop) for (let a = 0; a < 3; a++) m[a] += V[v * 3 + a] / loop.length;
    const ci = V.length / 3; V.push(...m);
    loop.forEach((v, i) => out.push(v, loop[(i + 1) % loop.length], ci));
  };
  for (const st of next.keys()) while (next.get(st).length) { // follow each open edge; meeting a visited point closes a loop
    const path = [st], at = new Map([[st, 0]]); let c = st;
    while (next.get(c)?.length) {
      const n = next.get(c).pop();
      if (at.has(n)) { const i = at.get(n), loop = path.splice(i); loop.forEach(v => at.delete(v)); fill(loop); }
      at.set(n, path.length); path.push(n); c = n;
    }
  }
  return { T: out, open };
}
export const inside = (a, b) => [0, 1, 2].every(i => a.min[i] >= b.min[i] - 1e-3 && a.max[i] <= b.max[i] + 1e-3);
export function toSolid(pos) { // returns {m, repaired, lost}
  const { V, T } = weld(pos);
  if (!T.length) throw new Error('empty');
  let m = tryMk(V, T);
  if (m && m.volume() < 0) m = tryMk(V, flip(T));
  if (m) {
    const parts = m.decompose();
    if (parts.length > 1 && parts.length <= 300 && parts.every(p => p.volume() > 0)) m = MF.union(parts);
    return { m, repaired: false, lost: 0 };
  }
  const pos_ = [], neg = []; let lost = 0; const groups = shells(V, T);
  for (const s of groups) {
    let r = tryMk(V, s);
    if (!r) r = tryMk(V, closeHoles(V, s).T);
    if (!r) { lost += s.length / 3; continue; }
    if (r.volume() < 0) { const g = tryMk(V, flip(closeHoles(V, s).T)); if (g) neg.push(g); }
    else pos_.push(r);
  }
  if (!pos_.length && !neg.length) throw new Error('open');
  const cav = [];
  for (const n of neg) (pos_.some(p => inside(n.boundingBox(), p.boundingBox())) ? cav : pos_).push(n);
  m = pos_.length > 1 ? MF.union(pos_) : pos_[0];
  for (const c of cav) m = m.subtract(c);
  return { m, repaired: true, lost: lost / (T.length / 3) };
}
// Turns an inside-out body right side out.
export const invert = m => { const g = m.getMesh(); return own(new MF(new MF._Mesh({ numProp: g.numProp, vertProperties: g.vertProperties, triVerts: Uint32Array.from(flip(g.triVerts)) }))); };
/* A solid remembers which body each triangle came from, and joining parts multiplies that list:
   after ten cuts it filled the memory. Nothing here needs it, so it is dropped after every cut. */
export const fresh = (...list) => { // several separate bodies become one solid
  if (list.length === 1) return list[0].asOriginal();
  const gs = list.map(m => m.getMesh()), nV = gs.reduce((a, g) => a + g.vertProperties.length / g.numProp, 0), nT = gs.reduce((a, g) => a + g.triVerts.length, 0), V = new Float32Array(nV * 3), T = new Uint32Array(nT), from = [], to = []; let v = 0, k = 0;
  for (const g of gs) {
    const P = g.vertProperties, n = P.length / g.numProp; if (g.numProp === 3) V.set(P, v * 3); else for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) V[(v + i) * 3 + j] = P[i * g.numProp + j];
    const I = g.triVerts; for (let i = 0; i < I.length; i++) T[k + i] = I[i] + v; g.mergeFromVert.forEach(x => from.push(x + v)); g.mergeToVert.forEach(x => to.push(x + v)); v += n; k += I.length;
  }
  return own(new MF(new MF._Mesh({ numProp: 3, vertProperties: V, triVerts: T, mergeFromVert: Uint32Array.from(from), mergeToVert: Uint32Array.from(to) })));
};
export const sizeOf = m => { const b = m.boundingBox(); return [0, 1, 2].map(i => b.max[i] - b.min[i]); };
