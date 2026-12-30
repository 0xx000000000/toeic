import { PARTS, TAGS, level, summarize } from "./score.js";

const KEY = "toeic-blanc", LETTERS = "ABCD", READING_SECONDS = 75 * 60;
const $ = s => document.querySelector(s);
const app = $("#app"), bar = $("#bar"), audio = $("#audio"), sheet = $("#sheet");
const preload = new Audio();
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`);

let store = { cur: null, last: {} };
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* sauvegarde illisible : on repart à zéro */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* stockage bloqué : l'épreuve continue sans sauvegarde */ } };

// att : tentative affichée { t, mode: "train" | "exam", pos, ans: {numéro: index}, left, seen: [parties], done, date }
let att = null, sets = [], lastTick = 0;

const isExam = () => att.mode === "exam" && !att.done;
const isListening = i => sets[i].part <= 4;
const canGo = i => !isExam() || (!isListening(att.pos) && !isListening(i));
const range = s => s.q.length > 1 ? `Questions ${s.q[0].n}–${s.q.at(-1).n}` : `Question ${s.q[0].n}`;
const kindList = kinds => [...new Set(kinds)].map(k => kinds.filter(x => x === k).length > 1 ? `${k}s` : k).join(", ").replace(/, ([^,]+)$/, " and $1");

async function loadTest(t) {
  const r = await fetch(`data/test${t}.json`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Object.entries(await r.json()).flatMap(([p, list]) => list.map((s, i) => ({ ...s, part: +p, isFirst: i === 0 })));
}

async function open(attempt) {
  app.innerHTML = `<p class="note">Chargement de l'épreuve…</p>`;
  try { sets = await loadTest(attempt.t); } catch {
    app.innerHTML = `<div class="note"><p>L'épreuve n'a pas pu être chargée. Vérifie ta connexion, puis réessaie.</p><button class="main">Réessayer</button></div>`;
    $(".main").onclick = () => open(attempt);
    return;
  }
  att = attempt; lastTick = Date.now();
  att.done ? results() : show(att.pos);
}

// ---------- accueil ----------

function home() {
  audio.pause(); att = null; bar.hidden = true;
  const { cur, last } = store;
  const scores = Object.values(last).map(a =>
    `<li><button class="link" data-review="${a.t}">Épreuve ${a.t}</button> ${a.total ? `${a.total} points` : "entraînement"}, le ${new Date(a.date).toLocaleDateString("fr-FR")}</li>`).join("");
  app.innerHTML = `<div class="home">
    <h1>TOEIC blanc</h1>
    <p class="lead">Cinq épreuves complètes de 200 questions, avec l'audio, la correction expliquée et un bilan qui te montre quelle partie travailler.</p>
    ${cur ? `<div class="resume"><p>Tu as une épreuve en cours : <b>épreuve ${cur.t}</b>, mode ${cur.mode === "exam" ? "examen" : "entraînement"}, ${Object.keys(cur.ans).length} sur 200 déjà répondues.</p>
      <button class="main" id="resume">Reprendre l'épreuve ${cur.t}</button></div>` : ""}
    <form class="card" id="start">
      <fieldset><legend>Épreuve</legend><div class="picks">
        ${[1, 2, 3, 4, 5].map(t => `<label><input type="radio" name="t" value="${t}" ${t === 1 ? "checked" : ""}><i class="bubble">${t}</i></label>`).join("")}
      </div></fieldset>
      <fieldset><legend>Mode</legend>
        <label class="mode"><input type="radio" name="mode" value="train" checked><i class="bubble">A</i>
          <span><b>Entraînement</b>Correction et explication après chaque réponse. Sans chrono, l'audio se réécoute, et tu commences par la partie de ton choix.</span></label>
        <label class="mode"><input type="radio" name="mode" value="exam"><i class="bubble">B</i>
          <span><b>Examen</b>Comme le jour J : environ 40 minutes d'écoute sans pause ni retour en arrière, puis 75 minutes de lecture. Score et correction à la fin.</span></label>
      </fieldset>
      <div class="actions"><button class="main">Commencer</button><button type="button" id="sound">Tester le son</button></div>
    </form>
    ${scores ? `<h2>Tes derniers résultats</h2><ul class="scores">${scores}</ul>` : ""}
    <h2>Le déroulé</h2>
    <table class="plan"><tr><th>Partie</th><th>Questions</th></tr>
      ${Object.entries(PARTS).map(([n, p]) => `<tr><td>Part ${n}, ${p.fr.toLowerCase()}</td><td>${p.total}</td></tr>`).join("")}</table>
    <details id="credits"><summary>Crédits et mentions</summary>
      <p>Site d'entraînement indépendant, non affilié à ETS. TOEIC est une marque d'ETS. Les questions sont originales et les scores sont des estimations. Voix de synthèse : Kokoro (Apache 2.0). Photos : Wikimedia Commons.</p><ul></ul></details>
  </div>`;
  if (cur) $("#resume").onclick = () => open(cur);
  $("#sound").onclick = () => { audio.src = "audio/soundcheck.mp3"; audio.play(); };
  $("#start").onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (cur && Object.keys(cur.ans).length && !confirm(`Commencer une nouvelle épreuve efface l'épreuve ${cur.t} en cours. Continuer ?`)) return;
    store.cur = { t: +f.get("t"), mode: f.get("mode"), pos: 0, ans: {}, left: READING_SECONDS, seen: [], done: false };
    save(); open(store.cur);
  };
  app.querySelectorAll("[data-review]").forEach(b => b.onclick = () => open(store.last[b.dataset.review]));
  $("#credits").ontoggle = async e => {
    const ul = e.target.querySelector("ul");
    if (ul.childElementCount) return;
    const list = await fetch("img/credits.json").then(r => r.json()).catch(() => ({}));
    ul.innerHTML = Object.values(list).map(c => `<li><a href="${esc(c.page)}">${esc(c.title)}</a>, ${esc(c.artist || "auteur non indiqué")}, ${esc(c.lic)}</li>`).join("");
  };
}

// ---------- épreuve ----------

function show(pos) {
  att.pos = pos; save(); audio.pause();
  const s = sets[pos];
  bar.hidden = false;
  $("#part").innerHTML = Object.entries(PARTS).map(([n, p]) =>
    `<option value="${n}" ${+n === s.part ? "selected" : ""} ${canGo(sets.findIndex(x => x.part === +n)) || +n === s.part ? "" : "disabled"}>Part ${n}, ${p.fr.toLowerCase()}</option>`).join("");
  if (!att.done && !att.seen.includes(s.part)) return intro(s);
  // la source audio change avant l'affichage : audio.error décrit alors la question courante
  if (s.audio) audio.src = s.audio; else { audio.removeAttribute("src"); audio.load(); }
  question();
  scrollTo(0, 0);
  if (!s.audio) return;
  if (!att.done) audio.play().catch(() => {}); // autoplay refusé : les commandes restent visibles en entraînement
  if (sets[pos + 1].audio) preload.src = sets[pos + 1].audio;
}

function intro(s) {
  const p = PARTS[s.part], exam = isExam();
  const pace = !exam ? "" : s.part <= 4 ? "L'audio s'enchaîne tout seul et ne passe qu'une fois."
    : s.part === 5 ? "Le chrono de 75 minutes démarre maintenant et couvre les Parts 5, 6 et 7. Tu peux naviguer librement entre elles." : "";
  syncBar();
  app.innerHTML = `<div class="intro"><h1>Part ${s.part}</h1><p class="lead">${p.name}, ${p.total} questions</p><p>${p.how}</p>
    ${pace ? `<p>${pace}</p>` : ""}<button class="main">Commencer la Part ${s.part}</button></div>`;
  $(".main").onclick = () => { att.seen.push(s.part); lastTick = Date.now(); show(att.pos); };
  $(".main").focus();
}

function question() {
  const s = sets[att.pos];
  const revealed = att.done || (att.mode === "train" && s.q.every(q => q.n in att.ans));
  const names = { M: "Homme", W: "Femme", M2: "Homme 2", W2: "Femme 2" };
  const source = [
    s.img && `<img src="img/${s.img}" alt="Photo de la question ${s.q[0].n}">`,
    s.docs?.map(d => `<article class="doc"><p class="kind">${d.kind}</p>${d.html}</article>`).join(""),
    s.graphic && `<article class="doc">${s.graphic}</article>`,
    revealed && s.script && `<article class="doc script"><p class="kind">Transcription</p>${s.script.map(([w, t]) =>
      `<p>${s.part === 3 ? `<b>${names[w]} :</b> ` : ""}${esc(t)}</p>`).join("")}</article>`,
    !revealed && s.script && att.mode === "train" && `<p class="later" lang="fr">La transcription s'affichera ici après tes ${s.q.length} réponses.</p>`,
  ].filter(Boolean).join("");
  const kinds = s.docs ? kindList(s.docs.map(d => d.kind)) : s.kind;
  const last = att.pos === sets.length - 1, locked = isExam() && isListening(att.pos);
  app.innerHTML = `<div class="page ${source ? "split" : ""}">
    <h1 class="range">${range(s)}${kinds ? ` <span lang="en">refer to the following ${kinds}.</span>` : ""}</h1>
    <p class="alert" role="alert" hidden></p>
    <div class="set">${source ? `<div class="source" lang="en">${source}</div>` : ""}
      <div class="qs">${s.q.map(q => questionHtml(s, q)).join("")}</div></div>
    ${locked ? "" : `<nav class="foot"><button id="prev" ${att.pos && canGo(att.pos - 1) ? "" : "disabled"}>Précédent</button>
      <button class="main" id="next">${!last ? "Suivant" : att.done ? "Voir le bilan" : "Terminer l'épreuve"}</button></nav>`}</div>`;
  app.querySelectorAll(".opt").forEach(b => b.onclick = () => answer(+b.dataset.n, +b.dataset.i));
  if (!locked) {
    $("#prev").onclick = () => show(att.pos - 1);
    $("#next").onclick = () => !last ? show(att.pos + 1) : att.done ? results() : finish();
  }
  syncBar();
  if (audio.error) audio.onerror(); // garde l'alerte après un nouvel affichage
}

function questionHtml(s, q) {
  const got = att.ans[q.n], shown = att.done || (att.mode === "train" && q.n in att.ans);
  const heardOnly = s.part <= 2 && !shown; // Parts 1 et 2 : rien n'est imprimé avant la correction
  const stem = heardOnly ? (s.part === 1 ? "Quelle phrase décrit la photo ?" : "Quelle réponse convient ?") : esc(q.text);
  const verdict = got === q.a ? "Juste." : got === undefined ? "Sans réponse." : "Faux.";
  return `<div class="q" id="q${q.n}" tabindex="-1" role="group" aria-label="Question ${q.n}">
    <p class="stem"><b>${q.n}.</b> <span ${heardOnly ? "" : `lang="en"`}>${stem}</span></p>
    <div class="opts ${heardOnly ? "row" : ""}">${q.opts.map((o, i) => `<button class="opt ${shown && i === q.a ? "good" : shown && i === got ? "bad" : ""}"
      data-n="${q.n}" data-i="${i}" aria-pressed="${got === i}" ${shown ? "disabled" : ""}><i class="bubble">${LETTERS[i]}</i>${heardOnly ? "" : `<span lang="en">${esc(o)}</span>`}</button>`).join("")}</div>
    ${shown ? `<p class="why"><b>${verdict}</b> ${esc(q.why)}</p>` : ""}</div>`;
}

function answer(n, i) {
  att.ans[n] = i; save();
  const y = scrollY;
  question();
  scrollTo(0, y);
  $(att.mode === "train" ? `#q${n}` : `[data-n="${n}"][data-i="${i}"]`).focus({ preventScroll: true });
}

function finish(force) {
  const missing = 200 - Object.keys(att.ans).length;
  if (!force && missing && !confirm(`Il reste ${missing} question${missing > 1 ? "s" : ""} sans réponse. Terminer quand même ?`)) return;
  att.done = true; att.date = Date.now(); att.total = summarize(sets, att.ans, att.mode === "exam").total;
  store.last[att.t] = att; store.cur = null; save();
  results();
}

// ---------- bilan ----------

function results() {
  audio.pause(); bar.hidden = true; sheet.close();
  const exam = att.mode === "exam", r = summarize(sets, att.ans, exam);
  const pct = x => `${Math.round(x * 100)} %`;
  const meter = (label, v, max) => `<div class="meter"><span>${label}</span><div class="track"><div style="width:${v / max * 100}%"></div></div><b>${v}</b></div>`;
  const answered = Object.keys(att.ans).length;
  const partsHtml = Object.entries(r.parts).map(([n, p]) => `<div class="meter ${r.weak[0] === n ? "weak" : ""}">
    <span>Part ${n}, ${PARTS[n].fr.toLowerCase()}</span><div class="track"><div style="width:${(p.rate ?? 0) * 100}%"></div></div>
    <b>${p.rate === null ? "non faite" : `${pct(p.rate)} <small>${p.ok} sur ${p.base}</small>`}</b></div>`).join("");
  const advice = r.weak.map((n, i) => `<li><h3>${i ? "Ensuite" : "En priorité"} : Part ${n}, ${PARTS[n].fr.toLowerCase()} (${pct(r.parts[n].rate)})</h3><p>${PARTS[n].tip}</p>
    ${n === "5" && r.tags.length ? `<p>Tes erreurs y portent surtout sur : ${r.tags.slice(0, 3).map(([t, c]) => `${TAGS[t]} (${c})`).join(", ")}.</p>` : ""}</li>`).join("");
  app.innerHTML = `<div class="results">
    <h1>Bilan de l'épreuve ${att.t}</h1>
    ${r.total !== null ? `<section class="card score"><p class="total"><b>${r.total}</b> sur 990</p>
      <p>Niveau estimé : <b>${level(r.L, r.R)}</b>. ${r.total >= 785 ? "Tu dépasses les 785 points souvent demandés pour le niveau B2." : `Il te manque ${785 - r.total} points pour atteindre 785, le seuil souvent demandé pour le niveau B2.`}</p>
      ${meter("Listening", r.L, 495)}${meter("Reading", r.R, 495)}
      <p class="fine">Estimation : ETS ne publie pas son barème, et il varie d'une session à l'autre.</p></section>`
    : `<p class="lead">${answered} questions traitées sur 200. Réponds à toutes les questions pour obtenir une estimation de score sur 990.</p>`}
    <h2>Réussite par partie</h2><section class="card">${partsHtml}</section>
    ${advice ? `<h2>Les parties où tu as le plus de mal</h2><ol class="advice">${advice}</ol>`
      : `<p>${answered ? "Aucune erreur sur les questions traitées. Bravo !" : "Aucune réponse enregistrée pour cette épreuve."}</p>`}
    <h2>Ta feuille corrigée</h2><p>Clique sur un numéro pour revoir la question, son explication et la transcription.</p>
    <section class="card">${sheetHtml()}</section>
    <div class="actions"><button class="main" id="home">Retour à l'accueil</button></div></div>`;
  $("#home").onclick = home;
  bindSheet(app);
  scrollTo(0, 0);
}

function sheetHtml() {
  return `<div class="sheet">${Object.keys(PARTS).map(n => `<section><h3>Part ${n}</h3>${sets.map((s, i) => s.part !== +n ? "" : s.q.map(q => {
    const got = att.ans[q.n], state = !att.done ? "" : got === q.a ? "ok" : "ko";
    const label = `Question ${q.n}, ${got === undefined ? "sans réponse" : `réponse ${LETTERS[got]}`}${state && (state === "ok" ? ", juste" : `, bonne réponse ${LETTERS[q.a]}`)}`;
    return `<button class="line ${state}" data-go="${i}" data-q="${q.n}" aria-label="${label}" ${canGo(i) ? "" : "disabled"}><span>${q.n}</span>${q.opts.map((_, k) =>
      `<i class="${k === got ? "fill" : ""} ${att.done && k === q.a ? "key" : ""}">${LETTERS[k]}</i>`).join("")}</button>`;
  }).join("")).join("")}</section>`).join("")}</div>`;
}

function bindSheet(root) {
  root.querySelectorAll("[data-go]").forEach(b => b.onclick = () => {
    sheet.close(); show(+b.dataset.go);
    $(`#q${b.dataset.q}`)?.scrollIntoView({ block: "center" });
  });
}

// ---------- barre du haut ----------

function syncBar() {
  const s = sets[att.pos], exam = isExam(), playing = s.audio && (att.done || att.seen.includes(s.part));
  audio.hidden = exam || !playing;
  $("#prog").hidden = !exam || !playing;
  $("#clock").hidden = !exam || s.part < 5;
  $("#clock").textContent = `${Math.floor(att.left / 60)}:${String(Math.floor(att.left % 60)).padStart(2, "0")}`;
  $("#clock").classList.toggle("late", att.left < 300);
  $("#open-sheet").textContent = att.done ? "Retour au bilan" : `Feuille de réponses, ${Object.keys(att.ans).length} sur 200`;
}

audio.ontimeupdate = () => { $("#prog").value = audio.duration ? audio.currentTime / audio.duration : 0; };
audio.onended = () => { if (att && isExam() && isListening(att.pos)) show(att.pos + 1); };
audio.onerror = () => {
  const box = $(".alert");
  if (!box || !audio.getAttribute("src")) return;
  box.hidden = false;
  box.innerHTML = `L'audio n'a pas pu être chargé. Vérifie ta connexion. <button>Réessayer</button>`;
  box.querySelector("button").onclick = () => { box.hidden = true; audio.load(); audio.play().catch(() => {}); };
};

setInterval(() => {
  if (!att || !isExam() || !att.seen.includes(5)) return;
  const now = Date.now();
  // plafond de 90 s : couvre le ralentissement des onglets cachés sans décompter une mise en veille
  att.left = Math.max(0, att.left - Math.min(90, (now - lastTick) / 1000));
  lastTick = now; save(); syncBar();
  if (!att.left) { sheet.close(); finish(true); }
}, 1000);

$("#part").onchange = e => show(sets.findIndex(s => s.part === +e.target.value));
$("#quit").onclick = home;
$("#open-sheet").onclick = () => {
  if (att.done) return results();
  sheet.innerHTML = `<header><h2>Feuille de réponses</h2><button id="close">Fermer</button></header>${sheetHtml()}
    ${isExam() && isListening(att.pos) ? "<p>Pendant l'écoute, tu ne peux pas changer de question.</p>" : `<button class="main" id="finish">Terminer et voir le bilan</button>`}`;
  bindSheet(sheet);
  $("#close").onclick = () => sheet.close();
  if ($("#finish")) $("#finish").onclick = () => finish();
  sheet.showModal();
};

home();
