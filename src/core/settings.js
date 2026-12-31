// Print settings: presets, limits, and reading them back from an AI answer.
export const STYLES = {
  balanced: { layer: '0.20', walls: 3, infill: 10, pattern: 'gyroid', top: 5 },
  draft: { layer: '0.28', walls: 2, infill: 10, pattern: 'grid', top: 4 },
  fine: { layer: '0.12', walls: 3, infill: 15, pattern: 'gyroid', top: 6 },
  strong: { layer: '0.20', walls: 5, infill: 25, pattern: 'gyroid', top: 6 }
};
export const LAYERS = ['0.12', '0.16', '0.20', '0.24', '0.28'];
export const PATTERNS = ['grid', 'gyroid', 'cubic', 'honeycomb', 'lightning'];
export const SUPPORTS = ['none', 'tree', 'normal'];
export const SEAMS = ['aligned', 'back', 'nearest', 'random'];
export const FILAMENTS = ['PLA Basic', 'PLA Matte', 'PLA Generic', 'PETG HF', 'PETG Generic'];

// Nearest layer height the printer has a preset for.
export const nearestLayer = (v, layers = LAYERS) => layers.reduce((p, q) => Math.abs(q - v) < Math.abs(p - v) - 1e-9 ? q : p);
export function recommend(style, infos, layers = LAYERS) {
  const s = { ...STYLES[style] }; s.layer = nearestLayer(s.layer, layers);
  const over = Math.max(0, ...infos.map(i => i.over));
  s.support = over > 60 ? 'tree' : 'none';
  s.brim = infos.some(i => i.base < 150 || i.size[2] > 5 * Math.sqrt(i.base || 1)) ? 6 : 0;
  s.seam = 'back';
  return s;
}
// Every value coming from an AI answer goes through these limits.
export const LIM = { walls: [1, 8], infill: [0, 60], top: [2, 10], brim: [0, 15] };
const VALUES = { arbre: 'tree', non: 'none', aucun: 'none', normaux: 'normal' }; // French words an AI may answer with
export function sanitize(o, layers = LAYERS) {
  const out = {}, bad = [];
  const num = v => typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  for (const [k, v] of Object.entries(o)) {
    if (v == null || v === '') continue;
    if (k in LIM) {
      const n = num(v); if (!isFinite(n)) { bad.push(k); continue; }
      const r = Math.round(n), c = Math.min(LIM[k][1], Math.max(LIM[k][0], r)); if (c !== r) bad.push(k); out[k] = c;
    } else if (k === 'layer') {
      const n = num(v); if (!isFinite(n)) { bad.push(k); continue; }
      const c = nearestLayer(n, layers); if (Math.abs(c - n) > 0.021) bad.push(k); out[k] = c;
    } else {
      const S = { pattern: PATTERNS, support: SUPPORTS, seam: SEAMS, filament: FILAMENTS }[k]; if (!S) continue;
      const w = String(v).trim().toLowerCase(), hit = S.find(x => x.toLowerCase() === (VALUES[w] || w)); if (hit) out[k] = hit; else bad.push(k);
    }
  }
  return { out, bad };
}
const JSONKEYS = {
  layer_mm: 'layer', walls: 'walls', infill_pct: 'infill', pattern: 'pattern', top_layers: 'top', supports: 'support', brim_mm: 'brim', seam: 'seam', filament: 'filament',
  couche_mm: 'layer', parois: 'walls', remplissage_pct: 'infill', motif: 'pattern', couches_dessus: 'top', bordure_mm: 'brim', couture: 'seam' // French aliases
};
export function parseAI(text, layers = LAYERS) {
  let o = null;
  for (let i = text.indexOf('{'); i >= 0 && !o; i = text.indexOf('{', i + 1))
    for (let j = text.lastIndexOf('}'); j > i; j = text.lastIndexOf('}', j - 1)) {
      try { const x = JSON.parse(text.slice(i, j + 1).replace(/[“”]/g, '"').replace(/,\s*}/g, '}')); if (Object.keys(x).some(k => k in JSONKEYS)) o = x; break; } catch (e) { /* try the next span */ }
    }
  const raw = {};
  if (o) for (const [k, v] of Object.entries(o)) { if (JSONKEYS[k]) raw[JSONKEYS[k]] = v; }
  else { // free text, French or English
    const t = text.toLowerCase().replace(/(\d),(\d)/g, '$1.$2').replace(/\*/g, '');
    const g = re => (t.match(re) || [])[1];
    raw.layer = g(/(?:couches?|layer height|layers?)[^\d\n]{0,30}(0\.\d+)/) || g(/(0\.(?:12|16|20|2|24|28))\s*mm/);
    raw.walls = g(/(?:^|[^\d.])(\d+) ?(?:parois?|murs?|périmètres?|walls?)/) || g(/(?:parois?|murs?|périmètres?|walls?)[^\d\n.,;]{0,20}(\d+)(?![\d.]* *mm)/);
    raw.infill = g(/(?:remplissage|infill)[^\d\n]{0,30}(\d+)\s*%/) || g(/(\d+)\s*%\s*(?:de\s*)?(?:remplissage|infill)/);
    raw.brim = g(/(?:bordure|brim)[^\d\n]{0,20}(\d+)\s*mm/) || g(/(?:^|[^\d.])(\d+) ?mm brim/);
    if (/gyro[iï]de?/.test(t)) raw.pattern = 'gyroid';
    if (/(sans|aucun|pas de|no|without)\s+supports?/.test(t)) raw.support = 'none'; else if (/support[^\n]{0,30}(arbre|arborescent|tree)|tree supports?/.test(t)) raw.support = 'tree'; else if (/supports?\s*:?\s*(oui|yes|activ|enabled|normal|classique)/.test(t)) raw.support = 'normal';
    if (/petg/.test(t) && !/pla\b/.test(t)) raw.filament = 'PETG Generic'; else if (/pla matte?/.test(t)) raw.filament = 'PLA Matte';
  }
  return sanitize(raw, layers);
}
