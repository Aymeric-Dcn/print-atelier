// Example loaded at start-up: an original 55 cm totem.
import { MF, CS } from './mesh.js';

export function sampleSolid() {
  const r = (h, a, b, n = 72) => MF.cylinder(h, a, b, n), s = (R, x, y, z, k = [1, 1, 1]) => MF.sphere(R, 72).scale(k).translate([x, y, z]);
  return MF.union([
    r(26, 78, 72), r(150, 46, 34).translate([0, 0, 24]), s(66, 0, 0, 215, [1, 0.85, 0.95]),
    r(60, 24, 24).translate([0, 0, 262]), s(74, 0, 0, 375, [1, 0.9, 1.05]),
    MF.revolve(CS.circle(13, 32).translate([30, 0]), 72).translate([0, 0, 306]),
    r(95, 30, 8).translate([0, 0, 430]), s(23, 0, 0, 527),
    s(20, -28, -60, 395), s(20, 28, -60, 395),
    r(100, 14, 14).rotate([0, 62, 0]).translate([38, 0, 222]), s(24, 128, 0, 270), r(100, 14, 14).rotate([0, -62, 0]).translate([-38, 0, 222]), s(24, -128, 0, 270)
  ]);
}
