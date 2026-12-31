// All interface text, in English and French. A value may be a function of its parameters.
const s = n => n > 1 ? 's' : '';
export const TEXT = {
  en: {
    title: 'Print Atelier', loading: 'Loading…', spread: 'Spread the pieces', recentre: 'Recentre',
    hWork: 'The artwork', drop: 'Choose or drop a 3D file', formats: 'STL, OBJ, 3MF or GLB', example: 'Example loaded: a 55 cm totem. Drop your own file to replace it.',
    height: 'Final height (cm)', printer: 'Printer', tip: 'Tip over', lean: 'Lean', turn: 'Turn',
    noFile: 'No 3D file yet?', noFileHelp: 'For a simple object, describe it, copy the request into Claude or ChatGPT, then drop the STL file you get here.', ideaLabel: 'Description of the object', ideaPh: 'A round 12 cm base with a 1 cm hole in the centre', copy: 'Copy the request',
    hCut: 'The cuts', auto: 'Place automatically', add: 'Add a cut', dowels: 'Assembly dowels', d8: 'Yes, 8 mm', d6: 'Yes, 6 mm', d10: 'Yes, 10 mm', d0: 'No, plain cut', cut: 'Cut', editCuts: 'Change the cuts', remove: 'Remove', removeLabel: 'Remove this cut',
    axis: ['width', 'depth', 'height'], and: ' and ',
    tooLong: (ax, m) => `One piece is still too long in ${ax}: ${m} cm at most per piece.`, nCuts: n => `${n} cut${s(n)}. Drag the red planes on the artwork to avoid a face or a detail.`, fits: d => `The artwork fits in the printer in one piece (${d} cm). Nothing to cut.`,
    cutAt: (ax, v) => `Cut in ${ax} at ${v} cm`, piece: n => `Piece ${n}`, dowel: d => `Dowel ${d} mm`, tooBig: ', too big',
    nDowels: (n, d) => `${n} dowel${s(n)} of ${d} mm`, added: l => `${l}, added to the print file.`, weak: n => `${n} area${s(n)} too thin for a dowel: glue only.`, dust: n => `${n} crumb${s(n)} under 10 mm³ ignored.`,
    hSet: 'The settings', styles: { draft: 'Draft', fine: 'Fine finish', strong: 'Strong' },
    fields: { filament: 'Material', layer: 'Layer height', walls: 'Number of walls', infill: 'Infill (%)', pattern: 'Infill pattern', support: 'Supports', brim: 'Brim (mm)', top: 'Top layers', seam: 'Seam' }, colour: 'Filament colour',
    layer: { '0.12': '0.12 mm, very fine', '0.16': '0.16 mm, fine', '0.20': '0.20 mm, standard', '0.24': '0.24 mm, fast', '0.28': '0.28 mm, draft' },
    pattern: { grid: 'Grid', gyroid: 'Gyroid', cubic: 'Cubic', honeycomb: 'Honeycomb', lightning: 'Lightning (very light)' }, support: { none: 'None', tree: 'Tree', normal: 'Normal' }, seam: { aligned: 'Aligned', back: 'At the back', nearest: 'Nearest', random: 'Random' },
    filament: { 'PLA Basic': 'PLA Basic', 'PLA Matte': 'PLA Matte', 'PLA Generic': 'Generic PLA', 'PETG HF': 'PETG HF', 'PETG Generic': 'Generic PETG' },
    askAI: 'Ask an AI for advice', askHelp: 'Copy the request, paste it into Claude or ChatGPT, then paste the whole answer here.', aiLabel: 'AI answer', apply: 'Apply the settings',
    aiNone: 'No setting recognised. Paste the whole answer, including the block between braces.', aiDone: (n, l) => `${n} setting${s(n)} applied: ${l}.`, aiBad: l => ` Out-of-range value, corrected or ignored: ${l}.`,
    summary: (n, w) => `${n} piece${s(n)}, about ${w} of filament without supports. Bambu Studio will give the exact time.`,
    hOut: 'To the printer', export: 'Create the Bambu Studio file', openIn: 'Open in Bambu Studio', o1: 'Open the .3mf file in Bambu Studio, as a project.', o2: 'Click “Slice plate” and check the preview.', o3: 'Click “Print plate”, one plate at a time.',
    copied: 'Copied', copyNo: 'The browser refused to copy',
    wCut: 'Cutting…', wRead: 'Reading the artwork…', wClean: 'Checking the surface…', wFile: 'Creating the file…',
    eCut: 'The cut failed. Move the cuts slightly and try again.', eFormat: 'Unknown format. Export the artwork as STL from Blender.', eOpen: 'The surface of this file is too damaged to be cut. Repair it in Blender (3D Print Toolbox), then try again.', eEmpty: 'This file contains no volume.', eRead: 'Unreadable file. Try an STL export.', eHeavy: 'This file is too heavy for this format or this computer. Export it as binary STL from Blender, or reduce it with the Decimate modifier.',
    light: (a, b, d) => `Very detailed artwork: lightened from ${a} to ${b} million triangles (largest difference about ${d} mm).`,
    loaded: 'File loaded.', metres: 'File in metres, converted. Check the height.', lost: p => ` Repaired, but ${p}% of the surface could not be recovered: compare with the original.`, repaired: ' Small holes were closed.',
    eBig: 'One piece is still too big. Add a cut in the “The cuts” step.', eFile: 'The file could not be created.', ePlates: n => `This would need ${n} plates, and Bambu Studio accepts 36. Reduce the height.`,
    ready: (f, n) => `${f} is ready, with ${n} plate${s(n)}.`, saveNo: 'Save cancelled.', saveBad: 'The file could not be saved.', openBad: 'No app opened the file. Install Bambu Studio, or open the file from it.', update: v => `Version ${v} is ready. It will be installed when you close the app.`, restart: 'Restart now',
    eStart: 'The 3D tool could not start. Try an up-to-date Chrome or Edge.'
  },
  fr: {
    title: 'Atelier d’impression', loading: 'Chargement…', spread: 'Écarter les morceaux', recentre: 'Recentrer',
    hWork: 'L’œuvre', drop: 'Choisir ou déposer un fichier 3D', formats: 'STL, OBJ, 3MF ou GLB', example: 'Exemple chargé : un totem de 55 cm. Déposez votre fichier pour le remplacer.',
    height: 'Hauteur finale (cm)', printer: 'Imprimante', tip: 'Basculer', lean: 'Pencher', turn: 'Pivoter',
    noFile: 'Pas encore de fichier 3D ?', noFileHelp: 'Pour un objet simple, décrivez-le, copiez la demande dans Claude ou ChatGPT, puis déposez ici le fichier STL obtenu.', ideaLabel: 'Description de l’objet', ideaPh: 'Un socle rond de 12 cm avec un trou de 1 cm au centre', copy: 'Copier la demande',
    hCut: 'La découpe', auto: 'Placer automatiquement', add: 'Ajouter une coupe', dowels: 'Goujons d’assemblage', d8: 'Oui, 8 mm', d6: 'Oui, 6 mm', d10: 'Oui, 10 mm', d0: 'Non, coupe lisse', cut: 'Découper', editCuts: 'Modifier les coupes', remove: 'Retirer', removeLabel: 'Supprimer cette coupe',
    axis: ['largeur', 'profondeur', 'hauteur'], and: ' et ',
    tooLong: (ax, m) => `Il reste un morceau trop long en ${ax} : ${m} cm maximum par morceau.`, nCuts: n => `${n} coupe${s(n)}. Glissez les plans rouges sur l’œuvre pour éviter un visage ou un détail.`, fits: d => `L’œuvre entre entière dans l’imprimante (${d} cm). Rien à couper.`,
    cutAt: (ax, v) => `Coupe en ${ax} à ${v} cm`, piece: n => `Morceau ${n}`, dowel: d => `Goujon ${d} mm`, tooBig: ', trop grand',
    nDowels: (n, d) => `${n} goujon${s(n)} de ${d} mm`, added: l => `${l}, ajoutés au fichier à imprimer.`, weak: n => `${n} zone${s(n)} trop fine${s(n)} pour un goujon : à coller seulement.`, dust: n => `${n} miette${s(n)} de moins de 10 mm³ ignorée${s(n)}.`,
    hSet: 'Les réglages', styles: { draft: 'Brouillon', fine: 'Belle finition', strong: 'Solide' },
    fields: { filament: 'Matière', layer: 'Finesse des couches', walls: 'Nombre de parois', infill: 'Remplissage (%)', pattern: 'Motif intérieur', support: 'Supports', brim: 'Bordure d’accroche (mm)', top: 'Couches du dessus', seam: 'Couture' }, colour: 'Couleur du filament',
    layer: { '0.12': '0,12 mm, très fin', '0.16': '0,16 mm, fin', '0.20': '0,20 mm, standard', '0.24': '0,24 mm, rapide', '0.28': '0,28 mm, brouillon' },
    pattern: { grid: 'Grille', gyroid: 'Gyroïde', cubic: 'Cubique', honeycomb: 'Nid d’abeille', lightning: 'Éclair (très léger)' }, support: { none: 'Aucun', tree: 'En arbre', normal: 'Classiques' }, seam: { aligned: 'Alignée', back: 'À l’arrière', nearest: 'Au plus proche', random: 'Dispersée' },
    filament: { 'PLA Basic': 'PLA Basic', 'PLA Matte': 'PLA Matte', 'PLA Generic': 'PLA générique', 'PETG HF': 'PETG HF', 'PETG Generic': 'PETG générique' },
    askAI: 'Demander conseil à une IA', askHelp: 'Copiez la demande, collez-la dans Claude ou ChatGPT, puis recopiez toute la réponse ici.', aiLabel: 'Réponse de l’IA', apply: 'Appliquer les réglages',
    aiNone: 'Aucun réglage reconnu. Collez toute la réponse, avec le bloc entre accolades.', aiDone: (n, l) => `${n} réglage${s(n)} appliqué${s(n)} : ${l}.`, aiBad: l => ` Valeur hors limites, corrigée ou ignorée : ${l}.`,
    summary: (n, w) => `${n} morceau${n > 1 ? 'x' : ''}, environ ${w} de filament hors supports. Bambu Studio donnera la durée exacte.`,
    hOut: 'Vers l’imprimante', export: 'Créer le fichier Bambu Studio', openIn: 'Ouvrir dans Bambu Studio', o1: 'Ouvrez le fichier .3mf dans Bambu Studio, comme un projet.', o2: 'Cliquez sur « Découper le plateau » et regardez l’aperçu.', o3: 'Cliquez sur « Imprimer », un plateau à la fois.',
    copied: 'Copié', copyNo: 'Copie refusée par le navigateur',
    wCut: 'Découpe en cours…', wRead: 'Lecture de l’œuvre…', wClean: 'Vérification de la surface…', wFile: 'Création du fichier…',
    eCut: 'La découpe a échoué. Déplacez un peu les coupes et réessayez.', eFormat: 'Format non reconnu. Exportez l’œuvre en STL depuis Blender.', eOpen: 'La surface de ce fichier est trop abîmée pour être découpée. Réparez-la dans Blender (3D Print Toolbox) puis réessayez.', eEmpty: 'Ce fichier ne contient aucun volume.', eRead: 'Fichier illisible. Essayez un export en STL.', eHeavy: 'Ce fichier est trop lourd pour ce format ou cet ordinateur. Exportez-le en STL binaire depuis Blender, ou allégez-le avec le modificateur Decimate.',
    light: (a, b, d) => `Œuvre très détaillée : allégée de ${a} à ${b} millions de triangles (écart maximal d’environ ${d} mm).`,
    loaded: 'Fichier chargé.', metres: 'Fichier en mètres, converti. Vérifiez la hauteur.', lost: p => ` Réparé, mais ${p} % de la surface n’a pas pu être récupéré : comparez avec l’original.`, repaired: ' De petits trous ont été bouchés.',
    eBig: 'Un morceau est encore trop grand. Ajoutez une coupe dans l’étape « La découpe ».', eFile: 'Le fichier n’a pas pu être créé.', ePlates: n => `Il faudrait ${n} plateaux, Bambu Studio en accepte 36. Réduisez la hauteur.`,
    ready: (f, n) => `${f} est prêt, avec ${n} plateau${n > 1 ? 'x' : ''}.`, saveNo: 'Enregistrement annulé.', saveBad: 'Le fichier n’a pas pu être enregistré.', openBad: 'Aucun logiciel n’a ouvert le fichier. Installez Bambu Studio, ou ouvrez le fichier depuis celui-ci.', update: v => `La version ${v} est prête. Elle s’installera quand vous fermerez l’app.`, restart: 'Redémarrer maintenant',
    eStart: 'L’outil 3D n’a pas pu démarrer. Essayez avec Chrome ou Edge à jour.'
  }
};
let lang = 'en';
export const getLang = () => lang;
export const setLang = l => { lang = TEXT[l] ? l : 'en'; };
export const t = (k, ...a) => { const v = TEXT[lang][k]; return typeof v === 'function' ? v(...a) : v; };
