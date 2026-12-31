// Requests the user copies into Claude or ChatGPT. The JSON keys match parseAI().
import { PATTERNS, SUPPORTS, SEAMS, FILAMENTS } from './core/settings.js';
const or = l => `"${l.join('" | "')}"`;
const json = layers => `{"layer_mm": ${layers.join(' | ')}, "walls": 1..8, "infill_pct": 0..60, "pattern": ${or(PATTERNS)}, "top_layers": 2..10, "supports": ${or(SUPPORTS)}, "brim_mm": 0..15, "seam": ${or(SEAMS)}, "filament": ${or(FILAMENTS)}}`;

export function settingsPrompt(lang, { printer, name, size, pieces, filament, layers }) { // pieces: [{size, volume, base, over}] as text
  const fr = lang === 'fr';
  const list = pieces.map((p, i) => fr ? `- ${i + 1} : ${p.size} cm, ${p.volume} cm3, surface posée ${p.base} cm2, surfaces en porte-à-faux ${p.over} cm2`
    : `- ${i + 1}: ${p.size} cm, ${p.volume} cm3, contact with the bed ${p.base} cm2, overhanging surfaces ${p.over} cm2`).join('\n');
  return fr ? `Tu es expert en impression 3D Bambu Lab. Je veux imprimer une sculpture sur une ${printer}, buse 0,4 mm. Je débute.
Pièce : « ${name} », ${size} cm (largeur x profondeur x hauteur).
Morceaux à imprimer :
${list}
Matière chargée : ${filament}.
Pose-moi d'abord une question si l'usage de la pièce (exposition, moule, extérieur) change la réponse. Ensuite explique tes choix en 3 phrases simples, puis termine par ce bloc JSON, avec exactement ces clés et ces valeurs en anglais :
${json(layers)}` : `You are an expert in Bambu Lab 3D printing. I want to print a sculpture on a ${printer} with a 0.4 mm nozzle. I am a beginner.
Artwork: "${name}", ${size} cm (width x depth x height).
Pieces to print:
${list}
Loaded material: ${filament}.
First ask me one question if the use of the piece (display, mould, outdoors) changes the answer. Then explain your choices in 3 simple sentences and end with this JSON block, using exactly these keys:
${json(layers)}`;
}
export const modelPrompt = (lang, idea) => lang === 'fr' ? `Crée un modèle 3D à imprimer et donne-moi un fichier STL à télécharger (utilise Python, par exemple trimesh ou CadQuery).
Objet : ${idea}
Contraintes : unités en millimètres, axe Z vers le haut, base plate posée à Z = 0, volume fermé et étanche (vérifie-le), parois d'au moins 2 mm, un seul corps. Indique les dimensions finales.`
  : `Create a 3D-printable model and give me an STL file to download (use Python, for example trimesh or CadQuery).
Object: ${idea}
Constraints: units in millimetres, Z axis up, flat base at Z = 0, closed watertight volume (check it), walls at least 2 mm thick, a single body. State the final dimensions.`;
