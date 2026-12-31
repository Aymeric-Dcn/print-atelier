// What the slicer settings depend on: overhangs, contact area, volume.
import { sizeOf } from './mesh.js';

export function analyse(m) {
  const g = m.getMesh(), V = g.vertProperties, n = g.numProp, T = g.triVerts, z0 = m.boundingBox().min[2];
  let over = 0, base = 0;
  for (let i = 0; i < T.length; i += 3) {
    const a = T[i] * n, b = T[i + 1] * n, c = T[i + 2] * n;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    if (!l || z / l > -0.78) continue;
    const zc = Math.max(V[a + 2], V[b + 2], V[c + 2]);
    if (zc < z0 + 0.3) base += l / 2; else over += l / 2;
  }
  return { over, base, size: sizeOf(m), volume: m.volume(), surface: m.surfaceArea() };
}
