// Barème, niveaux et bilan. Aucune dépendance au navigateur : testé par tools/test_score.mjs.

export const PARTS = {
  1: { name: "Photographs", fr: "Photos", section: "L", first: 1, total: 6,
       how: "Pour chaque photo, tu entends quatre phrases. Choisis celle qui décrit le mieux l'image. Les phrases ne sont pas écrites.",
       tip: "Avant l'écoute, nomme mentalement les objets et les actions de la photo. Méfie-toi des formes « is being + participe » : elles exigent une action en cours." },
  2: { name: "Question-Response", fr: "Questions et réponses", section: "L", first: 7, total: 25,
       how: "Tu entends une question ou une remarque, puis trois réponses. Choisis la plus logique. Rien n'est écrit.",
       tip: "Concentre-toi sur le premier mot de la question (who, when, why…). Une réponse qui répète un mot de la question est souvent un piège, et la bonne réponse est parfois indirecte." },
  3: { name: "Conversations", fr: "Conversations", section: "L", first: 32, total: 39,
       how: "Tu entends 13 conversations, chacune suivie de trois questions. Certaines s'accompagnent d'un tableau à consulter.",
       tip: "Lis les trois questions avant le début de l'audio : elles suivent presque toujours l'ordre de la conversation. Pour « What will… do next? », guette la dernière réplique." },
  4: { name: "Talks", fr: "Monologues", section: "L", first: 71, total: 30,
       how: "Tu entends 10 monologues (annonces, messages, visites), chacun suivi de trois questions.",
       tip: "Les premières secondes donnent le lieu, l'orateur et le but. Repère ensuite les demandes (please, don't forget to…), qui font souvent l'objet de la dernière question." },
  5: { name: "Incomplete Sentences", fr: "Phrases à compléter", section: "R", first: 101, total: 30,
       how: "Choisis le mot ou le groupe de mots qui complète chaque phrase. Vise 20 secondes par question.",
       tip: "Regarde d'abord les réponses : si elles ont la même racine, c'est une question de nature du mot, et les mots autour du trou suffisent. Garde le temps gagné pour la Part 7." },
  6: { name: "Text Completion", fr: "Textes à trous", section: "R", first: 131, total: 16,
       how: "Quatre textes comportent chacun quatre trous à compléter, dont un par une phrase entière.",
       tip: "Lis le texte en entier : le temps des verbes et les connecteurs dépendent des phrases voisines. Pour la phrase à insérer, cherche à quoi renvoient this, it ou they." },
  7: { name: "Reading Comprehension", fr: "Compréhension écrite", section: "R", first: 147, total: 54,
       how: "Lis des e-mails, articles, annonces ou discussions, puis réponds aux questions. Les derniers ensembles combinent deux ou trois documents.",
       tip: "Lis les questions avant le texte et cherche des synonymes plutôt que les mots exacts. Sur les documents multiples, une question au moins oblige à croiser deux textes." },
};

export const TAGS = { forme: "nature et forme des mots", verbe: "temps et formes verbales", pronom: "pronoms et déterminants",
  "préposition": "prépositions", connecteur: "mots de liaison", vocabulaire: "vocabulaire" };

// shortcut: ETS ne publie pas de barème officiel, ces points sont une estimation tirée des tables qui circulent ;
// à remplacer si une table officielle devient disponible.
const SCALE = {
  L: [5, 10, 60, 115, 170, 225, 275, 330, 385, 445, 495],
  R: [5, 10, 60, 100, 155, 215, 275, 330, 385, 440, 495],
};

/** Nombre de bonnes réponses sur 100 -> score de section, de 5 à 495 par pas de 5. */
export function scaled(section, raw) {
  const i = Math.min(9, Math.floor(raw / 10)), [a, b] = SCALE[section].slice(i, i + 2);
  return Math.round((a + (b - a) * (raw / 10 - i)) / 5) * 5;
}

// Seuils publiés par ETS : chaque niveau exige un minimum dans les deux sections.
const LEVELS = [["C1", 490, 455], ["B2", 400, 385], ["B1", 275, 275], ["A2", 110, 115], ["A1", 60, 60]];
export const level = (L, R) => LEVELS.find(([, l, r]) => L >= l && R >= r)?.[0] ?? "inférieur à A1";

/** sets : [{part, q: [{n, a, tag}]}], ans : {numéro: index choisi} */
export function summarize(sets, ans, exam) {
  const parts = {}, tags = {};
  for (const s of sets) for (const q of s.q) {
    const p = parts[s.part] ??= { ok: 0, answered: 0, total: 0 };
    p.total++;
    if (q.n in ans) p.answered++;
    if (ans[q.n] === q.a) p.ok++;
    else if (q.tag && (exam || q.n in ans)) tags[q.tag] = (tags[q.tag] ?? 0) + 1;
  }
  // En examen, une question sans réponse compte comme fausse ; en entraînement, elle est ignorée.
  for (const p of Object.values(parts)) {
    p.base = exam ? p.total : p.answered;
    p.rate = p.base ? p.ok / p.base : null;
  }
  const section = letter => {
    const mine = Object.entries(parts).filter(([n]) => PARTS[n].section === letter).map(([, p]) => p);
    if (!exam && mine.some(p => p.answered < p.total)) return null;
    return scaled(letter, mine.reduce((sum, p) => sum + p.ok, 0));
  };
  const L = section("L"), R = section("R");
  const weak = Object.keys(parts).filter(n => parts[n].rate !== null && parts[n].rate < 1)
    .sort((a, b) => parts[a].rate - parts[b].rate || (parts[b].base - parts[b].ok) - (parts[a].base - parts[a].ok)).slice(0, 2);
  return { parts, tags: Object.entries(tags).sort((a, b) => b[1] - a[1]), L, R,
           total: L !== null && R !== null ? L + R : null, weak };
}
