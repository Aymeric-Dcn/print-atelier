// A rough 60 cm figure for the tests: robe, head with a crown of spikes, raised arm with a torch, other arm holding a tablet.
import { MF, fresh } from '../src/core/mesh.js';
const V = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const cone = (p, a, b, r, e) => { const d = V(b, a), t = Math.max(0, Math.min(1, dot(V(p, a), d) / dot(d, d))); return Math.hypot(...V(p, a.map((x, i) => x + d[i] * t))) - (r + (e - r) * t); };
const box = (p, c, h) => { const q = V(p, c).map((x, i) => Math.abs(x) - h[i]); return Math.hypot(...q.map(x => Math.max(x, 0))) + Math.min(Math.max(...q), 0); };
export const SPIKES = [-75, -50, -25, 0, 25, 50, 75].map(g => { const a = g * Math.PI / 180, at = l => [Math.sin(a) * l, 0, 420 + Math.cos(a) * l]; return [at(22), at(58)]; });
export function figure(edge = 2.4) {
  return MF.levelSet(p => {
    let d = smin(cone(p, [0, 0, 20], [0, 0, 330], 78, 42), cone(p, [0, 0, 330], [0, 0, 385], 30, 16), 20); // robe and neck
    d = smin(d, Math.hypot(p[0], p[1] * 1.1, (p[2] - 415) * 0.9) - 26, 8); for (const [a, b] of SPIKES) d = smin(d, cone(p, a, b, 4, 1), 3);
    d = smin(d, smin(cone(p, [36, 0, 330], [84, 0, 385], 24, 18), cone(p, [84, 0, 385], [88, 0, 500], 17, 11), 8), 14); // raised arm in its sleeve
    d = smin(d, cone(p, [88, 0, 490], [88, 0, 545], 7, 9), 4); d = smin(d, Math.max(Math.hypot(p[0] - 88, p[1]) - 17, Math.abs(p[2] - 548) - 4), 2); d = smin(d, cone(p, [88, 0, 555], [88, 0, 582], 12, 2), 3); // torch
    d = smin(d, cone(p, [-38, 0, 330], [-62, -28, 262], 24, 18), 14); d = smin(d, box(p, [-62, -44, 275], [22, 7, 40]), 4); // tablet arm
    return -(d + 0.6 * Math.sin(p[2] * 0.35) * Math.sin(p[0] * 0.45) + 1.5 * Math.sin(Math.atan2(p[1], p[0]) * 14) * (p[2] < 320 ? 1 : 0));
  }, { min: [-110, -100, -65], max: [125, 100, 600] }, edge).trimByPlane([0, 0, 1], 0);
}
// A work assembled from separate solids that only touch, as modellers often deliver them.
export function assembly() {
  const box = (s, p) => MF.cube(s, true).translate(p), rod = (h, r, p, top = r) => MF.cylinder(h, r, top, 32).translate(p), list = [];
  list.push(box([200, 200, 60], [0, 0, 30])); for (let i = 0; i < 8; i++) list.push(box([22, 14, 24], [-84 + i * 24, -107, 20]), box([22, 14, 24], [-84 + i * 24, -107, 48])); // pedestal and its bricks
  for (const x of [-80, -40, 40, 80]) for (const y of [-80, 80]) list.push(rod(80, 9, [x, y, 60])); list.push(box([190, 190, 20], [0, 0, 150])); // columns and the slab they carry
  const body = MF.union([rod(260, 55, [0, 0, 160], 32), MF.cylinder(190, 13, 11, 32).rotate([0, 12, 0]).translate([40, 0, 360]), rod(8, 20, [80, 0, 546.5])]); // with its raised arm and a tray
  list.push(body); list.push(MF.cylinder(10, 41, 41, 48).subtract(MF.cylinder(10, 38.5, 38.5, 48)).translate([0, 0, 343])); // body and a belt around it, just clear of it
  list.push(MF.sphere(30, 48).translate([0, 0, 450])); for (const g of [-50, 0, 50]) { const a = g * Math.PI / 180; list.push(MF.cylinder(45, 5, 1, 24).rotate([0, g, 0]).translate([Math.sin(a) * 30.1, 0, 450 + Math.cos(a) * 30.1])); } // head and three spikes
  list.push(MF.sphere(8, 24).scale([1, 1, 2]).translate([80, 0, 570.6]), ...[0, 1, 2, 3].map(i => MF.sphere(3, 16).translate([80 + 23.1 * Math.cos(i * 1.57), 23.1 * Math.sin(i * 1.57), 550]))); // flame and beads on the tray
  return fresh(...list);
}
