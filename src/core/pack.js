// Place pieces and dowels on as few plates as possible (shelf packing).
export function pack(items, P) { // items: {size:[x,y,z]}; returns plates as [[{it,x,y}]]
  const W = P.size[0] - 10, D = P.size[1] - 10, G = 8, plates = [];
  for (const it of [...items].sort((a, b) => b.size[1] - a.size[1] || b.size[0] - a.size[0])) {
    const [w, d] = it.size; let ok = false;
    for (const pl of plates) {
      for (const s of pl.shelves) if (s.x + w <= W + 0.01 && d <= s.d + 0.01) { pl.items.push({ it, x: s.x + w / 2, y: s.y + d / 2 }); s.x += w + G; ok = true; break; }
      if (!ok && pl.y + d <= D + 0.01 && w <= W + 0.01) { pl.shelves.push({ x: w + G, y: pl.y, d }); pl.items.push({ it, x: w / 2, y: pl.y + d / 2 }); pl.y += d + G; ok = true; }
      if (ok) break;
    }
    if (!ok) plates.push({ shelves: [{ x: w + G, y: 0, d }], y: d + G, items: [{ it, x: w / 2, y: d / 2 }] });
  }
  for (const pl of plates) { // centre the group on the bed
    let a = [1e9, 1e9], b = [-1e9, -1e9];
    for (const i of pl.items) { a[0] = Math.min(a[0], i.x - i.it.size[0] / 2); a[1] = Math.min(a[1], i.y - i.it.size[1] / 2); b[0] = Math.max(b[0], i.x + i.it.size[0] / 2); b[1] = Math.max(b[1], i.y + i.it.size[1] / 2); }
    for (const i of pl.items) { i.x += P.size[0] / 2 - (a[0] + b[0]) / 2; i.y += P.size[1] / 2 - (a[1] + b[1]) / 2; }
  }
  return plates.map(p => p.items);
}
