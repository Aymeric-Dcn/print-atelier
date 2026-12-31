// Requests the user copies into Claude or ChatGPT. The JSON keys match parseAI().
import { PATTERNS, SUPPORTS, SEAMS, FILAMENTS } from './core/settings.js';
const or = l => `"${l.join('" | "')}"`;
const json = layers => `{"layer_mm": ${layers.join(' | ')}, "walls": 1..8, "infill_pct": 0..60, "pattern": ${or(PATTERNS)}, "top_layers": 2..10, "supports": ${or(SUPPORTS)}, "brim_mm": 0..15, "seam": ${or(SEAMS)}, "filament": ${or(FILAMENTS)}}`;

// Values worth checking, as they are written in the .3mf (time, strength, finish, heat).
const KEYS = ['layer_height', 'initial_layer_print_height', 'outer_wall_line_width', 'inner_wall_line_width', 'wall_loops', 'top_shell_layers', 'top_shell_thickness', 'bottom_shell_layers', 'sparse_infill_density', 'sparse_infill_pattern', 'enable_support', 'support_type', 'support_threshold_angle', 'brim_type', 'brim_width', 'seam_position', 'outer_wall_speed', 'inner_wall_speed', 'sparse_infill_speed', 'internal_solid_infill_speed', 'top_surface_speed', 'support_speed', 'default_acceleration', 'filament_max_volumetric_speed', 'nozzle_temperature_initial_layer', 'nozzle_temperature', 'textured_plate_temp', 'fan_min_speed', 'fan_max_speed', 'nozzle_diameter', 'curr_bed_type'];
export const settingsTable = c => KEYS.filter(k => c[k] !== undefined).map(k => `${k} = ${[].concat(c[k]).join(', ')}`).join('\n');

export function settingsPrompt(lang, { printer, name, size, pieces, filament, layers, need, connectors, config }) { // pieces: [{size, volume, base, over}] as text
  const fr = lang === 'fr';
  const list = pieces.map((p, i) => fr ? `- ${i + 1} : ${p.size} cm, ${p.volume} cm3, surface posée ${p.base} cm2, surfaces en porte-à-faux ${p.over} cm2`
    : `- ${i + 1}: ${p.size} cm, ${p.volume} cm3, contact with the bed ${p.base} cm2, overhanging surfaces ${p.over} cm2`).join('\n');
  return fr ? `Tu es expert en impression 3D Bambu Lab. Vérifie les réglages ci-dessous pour une sculpture à imprimer sur une ${printer}, buse 0,4 mm. Je débute.

Mon besoin : ${need || 'non précisé, pose-moi une question si la réponse en dépend (exposition, ponçage, moule, extérieur, délai)'}

Œuvre : « ${name} », ${size} cm (largeur x profondeur x hauteur).
Morceaux à imprimer :
${list}
Connecteurs d'assemblage : ${connectors || 'aucun'}.
Filament : ${filament}.

Réglages actuels dans Bambu Studio :
${settingsTable(config)}

Réponds simplement :
1. Ce qui va, et ce qui ne va pas pour mon besoin.
2. Ce que chaque changement apporte en temps, en solidité et en rendu.
3. À la fin, ce bloc JSON avec tes valeurs, exactement ces clés et ces valeurs en anglais :
${json(layers)}
Si un autre réglage doit changer (vitesse, température…), dis-moi où le trouver dans Bambu Studio, en dehors du bloc.` : `You are an expert in Bambu Lab 3D printing. Check the settings below for a sculpture to print on a ${printer} with a 0.4 mm nozzle. I am a beginner.

What I need: ${need || 'not stated, ask me one question if the answer depends on it (display, sanding, mould, outdoors, deadline)'}

Artwork: "${name}", ${size} cm (width x depth x height).
Pieces to print:
${list}
Assembly connectors: ${connectors || 'none'}.
Filament: ${filament}.

Current settings in Bambu Studio:
${settingsTable(config)}

Answer simply:
1. What is right, and what is wrong for my need.
2. What each change brings in time, strength and finish.
3. At the end, this JSON block with your values, using exactly these keys:
${json(layers)}
If another setting should change (speed, temperature…), tell me where to find it in Bambu Studio, outside the block.`;
}
export const modelPrompt = (lang, idea) => lang === 'fr' ? `Crée un modèle 3D à imprimer et donne-moi un fichier STL à télécharger (utilise Python, par exemple trimesh ou CadQuery).
Objet : ${idea}
Contraintes : unités en millimètres, axe Z vers le haut, base plate posée à Z = 0, volume fermé et étanche (vérifie-le), parois d'au moins 2 mm, un seul corps. Indique les dimensions finales.`
  : `Create a 3D-printable model and give me an STL file to download (use Python, for example trimesh or CadQuery).
Object: ${idea}
Constraints: units in millimetres, Z axis up, flat base at Z = 0, closed watertight volume (check it), walls at least 2 mm thick, a single body. State the final dimensions.`;
