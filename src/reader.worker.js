// Reads, lightens and repairs a file away from the interface, so the window never freezes.
import { initCore, toSolid } from './core/mesh.js';
import { readMesh, reduceSoup } from './core/stream.js';

self.onmessage = async ({ data: { wasm, file, ext, soup } }) => {
  try {
    await initCore(wasm);
    const r = soup ? await reduceSoup(soup) : await readMesh(file, ext, p => self.postMessage({ progress: p }));
    self.postMessage({ progress: 1 });
    const { m, repaired, lost } = toSolid(r.soup), g = m.getMesh(), V = g.vertProperties.slice(), T = g.triVerts.slice();
    self.postMessage({ done: { V, T, repaired, lost, from: r.from, dev: r.dev } }, [V.buffer, T.buffer]);
  } catch (e) { console.error(e); self.postMessage({ error: e.message }); }
};
