# TOEIC blanc

Cinq TOEIC Listening & Reading blancs complets (5 × 200 questions), dans le navigateur : https://0xx000000000.github.io/toeic/

- **Entraînement** : correction et explication après chaque réponse, audio réécoutable, accès direct à chaque partie.
- **Examen** : environ 40 minutes d'écoute sans pause, 75 minutes de lecture, score et correction à la fin.
- **Bilan** : score estimé sur 990, réussite par partie, parties à travailler, feuille de réponses corrigée.

Les réponses et les résultats restent dans le navigateur (localStorage).

## Modifier les questions

Le contenu est dans `content/`. Un ensemble est un bloc séparé par une ligne vide, et la bonne réponse est toujours écrite en premier : le script mélange l'ordre.

```
python tools/build.py          # vérifie le contenu et régénère data/
node tools/test_score.mjs      # vérifie le barème et le bilan
python -m http.server 8123     # aperçu sur http://localhost:8123
```

Après une modification du Listening, régénère aussi l'audio (seuls les fichiers modifiés sont refaits). Il faut [`kokoro-v1.0.onnx` et `voices-v1.0.bin`](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) :

```
pip install kokoro-onnx soundfile
python tools/build.py --audio DOSSIER_DU_MODELE
```

## Mentions

Site indépendant, non affilié à ETS. TOEIC est une marque d'ETS. Questions originales, scores estimés. Voix : Kokoro (Apache 2.0). Photos : Wikimedia Commons, auteurs et licences dans `img/credits.json`.
