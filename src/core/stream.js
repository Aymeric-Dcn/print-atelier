// Reads STL and OBJ files of any size piece by piece, and lightens very dense meshes
// on the way: detail far below what the nozzle can print is removed before any cutting.
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

export const LIMIT = 9e5; // triangles kept for the 3D view, the cuts and the .3mf; the 3D engine needs up to 2 kB for each
const CHUNK = 2e6, COMPACT = 6e6;

// Merge points with exactly the same coordinates (open-addressing hash on the float bits).
function weldExact(pos, n) { // n: triangles
  const bits = new Int32Array(pos.buffer, pos.byteOffset, n * 9), size = 2 ** Math.ceil(Math.log2(n * 3 + 16)), mask = size - 1;
  const slot = new Int32Array(size).fill(-1), idx = new Uint32Array(n * 3), V = new Float32Array(n * 9); const vb = new Int32Array(V.buffer);
  let nv = 0, k = 0;
  for (let i = 0; i < n * 9; i++) if (pos[i] === 0) pos[i] = 0; // -0 and 0 are the same point
  for (let t = 0; t < n; t++) {
    const id = [0, 0, 0];
    for (let j = 0; j < 3; j++) {
      const o = (t * 3 + j) * 3, a = bits[o], b = bits[o + 1], c = bits[o + 2];
      let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = (h ^ (h >>> 13)) & mask;
      let s; while ((s = slot[h]) >= 0 && (vb[s * 3] !== a || vb[s * 3 + 1] !== b || vb[s * 3 + 2] !== c)) h = (h + 1) & mask;
      if (s < 0) { s = nv++; slot[h] = s; vb[s * 3] = a; vb[s * 3 + 1] = b; vb[s * 3 + 2] = c; }
      id[j] = s;
    }
    if (id[0] !== id[1] && id[1] !== id[2] && id[0] !== id[2]) { idx[k++] = id[0]; idx[k++] = id[1]; idx[k++] = id[2]; }
  }
  return { V: V.slice(0, nv * 3), T: idx.slice(0, k) };
}
function soupOf(V, T) { const o = new Float32Array(T.length * 3); for (let i = 0; i < T.length; i++) { const a = T[i] * 3; o[i * 3] = V[a]; o[i * 3 + 1] = V[a + 1]; o[i * 3 + 2] = V[a + 2]; } return o; }

export class Reducer {
  constructor() { this.buf = new Float32Array(CHUNK * 9); this.n = 0; this.total = 0; this.parts = []; this.kept = 0; this.err = 0; this.mn = [Infinity, Infinity, Infinity]; this.mx = [-Infinity, -Infinity, -Infinity]; }
  add(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const s = ax + ay + az + bx + by + bz + cx + cy + cz; if (s - s !== 0) return; // NaN or infinite
    const o = this.n * 9, b = this.buf; b[o] = ax; b[o + 1] = ay; b[o + 2] = az; b[o + 3] = bx; b[o + 4] = by; b[o + 5] = bz; b[o + 6] = cx; b[o + 7] = cy; b[o + 8] = cz;
    this.total++; if (++this.n === CHUNK) this.flush();
  }
  extent() { return Math.max(this.mx[0] - this.mn[0], this.mx[1] - this.mn[1], this.mx[2] - this.mn[2]); }
  // The open edges of a chunk are locked, so neighbouring chunks still match exactly.
  reduce(pos, n, target, eps, lock) {
    const { V, T } = weldExact(pos, n);
    const [I, e] = MeshoptSimplifier.simplify(T, V, 3, Math.floor(target) * 3, eps * this.extent(), lock ? ['LockBorder', 'ErrorAbsolute'] : ['ErrorAbsolute']);
    return { soup: soupOf(V, I), e };
  }
  flush() {
    if (!this.n) return;
    const b = this.buf; for (let i = 0; i < this.n * 9; i++) { const a = i % 3, v = b[i]; if (v < this.mn[a]) this.mn[a] = v; if (v > this.mx[a]) this.mx[a] = v; }
    const r = this.reduce(b, this.n, this.n * 0.05, 5e-5, true); this.err = Math.max(this.err, r.e);
    this.parts.push(r.soup); this.kept += r.soup.length / 9; this.n = 0;
    if (this.kept > COMPACT) { const all = this.join(), c = this.reduce(all, this.kept, LIMIT, 1e-4, true); this.err += c.e; this.parts = [c.soup]; this.kept = c.soup.length / 9; }
  }
  join() { const o = new Float32Array(this.kept * 9); let i = 0; for (const p of this.parts) { o.set(p, i); i += p.length; } this.parts = []; return o; }
  // Returns raw triangles, how many there were, and the largest deviation in file units.
  finish() {
    if (!this.parts.length && this.n <= LIMIT) return { soup: this.buf.slice(0, this.n * 9), from: this.total, dev: 0 };
    this.flush(); let soup = this.join(), last = 0;
    for (const eps of [1e-4, 2e-4, 4e-4, 1e-3, 3e-3]) {
      if (soup.length / 9 <= LIMIT) break;
      const r = this.reduce(soup, soup.length / 9, LIMIT, eps, false); soup = r.soup; last += r.e;
    }
    return { soup, from: this.total, dev: this.err + last };
  }
}

async function* lines(file, progress) {
  const dec = new TextDecoder(), step = 8 << 20; let tail = '';
  for (let o = 0; o < file.size; o += step) {
    const s = tail + dec.decode(await file.slice(o, o + step).arrayBuffer(), { stream: true }), i = s.lastIndexOf('\n') + 1;
    yield s.slice(0, i); tail = s.slice(i); progress(Math.min(1, (o + step) / file.size));
  }
  if (tail) yield tail + '\n';
}
async function readStl(file, r, progress) {
  const head = new DataView(await file.slice(0, 84).arrayBuffer()), n = head.byteLength === 84 ? head.getUint32(80, true) : 0;
  const text = head.byteLength >= 5 && String.fromCharCode(...new Uint8Array(head.buffer, 0, 5)).toLowerCase() === 'solid';
  if (file.size === 84 + 50 * n || !text) {
    const count = Math.min(n, Math.floor((file.size - 84) / 50)), per = 200000;
    for (let i = 0; i < count; i += per) {
      const m = Math.min(per, count - i), d = new DataView(await file.slice(84 + i * 50, 84 + (i + m) * 50).arrayBuffer());
      for (let o = 12; o < m * 50; o += 50) r.add(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true), d.getFloat32(o + 12, true), d.getFloat32(o + 16, true), d.getFloat32(o + 20, true), d.getFloat32(o + 24, true), d.getFloat32(o + 28, true), d.getFloat32(o + 32, true));
      progress((i + m) / count);
    }
    return;
  }
  const p = [];
  for await (const s of lines(file, progress)) for (const m of s.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)) { p.push(+m[1], +m[2], +m[3]); if (p.length === 9) { r.add(...p); p.length = 0; } }
}
async function readObj(file, r, progress) {
  let V = new Float32Array(3e6), n = 0;
  for await (const s of lines(file, progress)) {
    let i = 0;
    while (i < s.length) {
      let e = s.indexOf('\n', i); if (e < 0) e = s.length;
      const c = s.charCodeAt(i), sp = s.charCodeAt(i + 1);
      if ((c === 118 || c === 102) && (sp === 32 || sp === 9)) { // "v " or "f "
        const w = s.slice(i + 2, e).trim().split(/\s+/);
        if (c === 118) { if (n + 3 > V.length) { const g = new Float32Array(V.length * 2); g.set(V); V = g; } V[n++] = +w[0]; V[n++] = +w[1]; V[n++] = +w[2]; }
        else { const f = w.map(x => { const k = parseInt(x, 10); return (k < 0 ? n / 3 + k : k - 1) * 3; }); for (let k = 2; k < f.length; k++) { const a = f[0], b = f[k - 1], d = f[k]; r.add(V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[d], V[d + 1], V[d + 2]); } }
      }
      i = e + 1;
    }
  }
}
export async function readMesh(file, ext, progress = () => {}) {
  await MeshoptSimplifier.ready; const r = new Reducer();
  await (ext === 'obj' ? readObj : readStl)(file, r, progress); return r.finish();
}
export async function reduceSoup(p) {
  await MeshoptSimplifier.ready; const r = new Reducer();
  for (let i = 0; i + 8 < p.length; i += 9) r.add(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5], p[i + 6], p[i + 7], p[i + 8]);
  return r.finish();
}
