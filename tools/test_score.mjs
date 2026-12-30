import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scaled, level, summarize, PARTS } from "../score.js";

for (const s of "LR") {
  assert.equal(scaled(s, 0), 5);
  assert.equal(scaled(s, 100), 495);
  for (let i = 1; i <= 100; i++) assert.ok(scaled(s, i) >= scaled(s, i - 1), `barème décroissant en ${s}${i}`);
}
assert.equal(level(400, 385), "B2");
assert.equal(level(495, 380), "B1"); // les deux sections comptent
assert.equal(level(5, 5), "inférieur à A1");

for (let t = 1; t <= 5; t++) {
  const data = JSON.parse(readFileSync(new URL(`../data/test${t}.json`, import.meta.url)));
  const sets = Object.entries(data).flatMap(([p, l]) => l.map(s => ({ ...s, part: +p })));
  const all = sets.flatMap(s => s.q);
  assert.deepEqual(all.map(q => q.n), Array.from({ length: 200 }, (_, i) => i + 1));
  for (const [p, { first, total }] of Object.entries(PARTS)) {
    const mine = sets.filter(s => s.part === +p).flatMap(s => s.q);
    assert.equal(mine[0].n, first); assert.equal(mine.length, total);
  }
  const perfect = Object.fromEntries(all.map(q => [q.n, q.a]));
  assert.equal(summarize(sets, perfect, true).total, 990);
  assert.deepEqual(summarize(sets, perfect, true).weak, []);

  const noPart3 = { ...perfect };
  for (let n = 32; n <= 70; n++) delete noPart3[n];
  assert.equal(summarize(sets, noPart3, true).weak[0], "3");      // examen : sans réponse = faux
  assert.equal(summarize(sets, noPart3, false).L, null);          // entraînement : section incomplète, pas de score
  assert.deepEqual(summarize(sets, noPart3, false).weak, []);
  assert.equal(summarize(sets, {}, true).total, 10);
  assert.deepEqual(summarize(sets, {}, true).weak, ["7", "3"]);   // à taux égal, la partie avec le plus d'erreurs d'abord
}
console.log("score.js : ok");
