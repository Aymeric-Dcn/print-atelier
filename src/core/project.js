// Bambu Studio project file (.3mf).
// Preset names plus "different_settings_to_system" are enough for Bambu Studio to
// complete every other value from its own up-to-date system presets.
import { zipSync, strToU8 } from 'fflate';

const xml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
export function bambuConfig(prof, s, fil, colour) {
  const pr = prof.process[s.layer], fl = prof.filament[fil];
  const over = {
    wall_loops: String(s.walls), sparse_infill_density: s.infill + '%', sparse_infill_pattern: s.pattern,
    top_shell_layers: String(s.top), bottom_shell_layers: String(Math.max(3, s.top - 2)), seam_position: s.seam,
    enable_support: s.support === 'none' ? '0' : '1', support_type: s.support === 'normal' ? 'normal(auto)' : 'tree(auto)',
    brim_type: s.brim ? 'outer_only' : 'auto_brim', brim_width: String(s.brim || 5)
  };
  return {
    ...prof.mc, ...fl.c, ...pr.c, ...over,
    name: 'project_settings', from: 'project', version: '02.00.00.00',
    printer_settings_id: prof.machine, print_settings_id: pr.name, filament_settings_id: [fl.name], filament_ids: [fl.id],
    filament_colour: [colour], filament_self_index: ['1'], curr_bed_type: 'Textured PEI Plate',
    inherits_group: ['', '', ''], different_settings_to_system: [Object.keys(over).join(';'), '', '']
  };
}
export function build3mf(plates, P, config, title) {
  const objs = [], items = [], sets = [], pls = [], cols = Math.ceil(Math.sqrt(plates.length));
  let id = 0, no = 0; const seen = new Map();
  plates.forEach((pl, pi) => {
    const ox = (pi % cols) * P.size[0] * 1.2, oy = -Math.floor(pi / cols) * P.size[1] * 1.2, inst = [];
    for (const { it, x, y } of pl) {
      const mid = ++id, oid = ++id, g = it.m.getMesh(), V = g.vertProperties, n = g.numProp, T = g.triVerts, b = it.m.boundingBox();
      const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, z = b.min[2], v = [], t = [];
      for (let i = 0; i < V.length; i += n) v.push(`<vertex x="${+(V[i] - cx).toFixed(5)}" y="${+(V[i + 1] - cy).toFixed(5)}" z="${+(V[i + 2] - z).toFixed(5)}"/>`);
      for (let i = 0; i < T.length; i += 3) t.push(`<triangle v1="${T[i]}" v2="${T[i + 1]}" v3="${T[i + 2]}"/>`);
      objs.push(`<object id="${mid}" type="model"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>\n<object id="${oid}" type="model"><components><component objectid="${mid}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object>\n`);
      items.push(`<item objectid="${oid}" transform="1 0 0 0 1 0 0 0 1 ${(ox + x).toFixed(4)} ${(oy + y).toFixed(4)} 0" printable="1"/>`);
      sets.push(`<object id="${oid}"><metadata key="name" value="${xml(it.name)}"/><metadata key="extruder" value="1"/><part id="${mid}" subtype="normal_part"><metadata key="name" value="${xml(it.name)}"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/></part></object>`);
      inst.push(`<model_instance><metadata key="object_id" value="${oid}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${100 + ++no}"/></model_instance>`);
    }
    pls.push(`<plate><metadata key="plater_id" value="${pi + 1}"/><metadata key="plater_name" value="${xml(pl.length === 1 ? pl[0].it.name : '')}"/><metadata key="locked" value="false"/>${inst.join('')}</plate>`);
  });
  const H = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const f = {
    '[Content_Types].xml': H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>',
    '_rels/.rels': H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': H + `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">\n<metadata name="Application">BambuStudio-02.00.00.00</metadata>\n<metadata name="BambuStudio:3mfVersion">1</metadata>\n<metadata name="Title">${xml(title)}</metadata>\n<resources>\n${objs.join('')}</resources>\n<build>\n${items.join('\n')}\n</build>\n</model>`,
    'Metadata/project_settings.config': JSON.stringify(config, null, 1),
    'Metadata/model_settings.config': H + `<config>\n${sets.join('\n')}\n${pls.join('\n')}\n</config>`
  };
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])), { level: 5 });
}
