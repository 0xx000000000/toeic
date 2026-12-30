"""Construit data/*.json (et les MP3) à partir de content/*.txt.

  python tools/build.py                        vérifie le contenu et écrit data/
  python tools/build.py --audio DOSSIER_KOKORO génère aussi les MP3 manquants ou modifiés
      (DOSSIER_KOKORO contient kokoro-v1.0.onnx et voices-v1.0.bin ;
       pip install kokoro-onnx soundfile)

Dans content/, la bonne réponse est toujours la première : l'ordre affiché est mélangé ici.
"""
import hashlib, html, json, multiprocessing as mp, pathlib, random, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
COUNTS = {1: 6, 2: 25, 3: 39, 4: 30, 5: 30, 6: 16, 7: 54}
FIRST = {1: 1, 2: 7, 3: 32, 4: 71, 5: 101, 6: 131, 7: 147}
TAGS = {"forme", "verbe", "pronom", "préposition", "connecteur", "vocabulaire"}
MEN = ["am_fenrir", "bm_george", "am_puck", "bm_fable"]
WOMEN = ["bf_emma", "af_bella", "bf_isabella", "af_heart"]
NARRATOR = "am_michael"
LETTERS = ["ˈeɪ", "bˈiː", "sˈiː", "dˈiː"]  # phonèmes : « A. » seul serait lu comme l'article


# ---------- lecture du contenu ----------

def table(lines):
    rows = [[html.escape(c.strip()) for c in l.strip("|").split("|")] for l in lines]
    cells = lambda r, t: "<tr>" + "".join(f"<{t}>{c}</{t}>" for c in r) + "</tr>"
    return "<table>" + cells(rows[0], "th") + "".join(cells(r, "td") for r in rows[1:]) + "</table>"


def render(lines):
    out, i = [], 0
    while i < len(lines):
        if lines[i].startswith("|"):
            j = i
            while j < len(lines) and lines[j].startswith("|"):
                j += 1
            out.append(table(lines[i:j])); i = j
            continue
        j = i
        while j < len(lines) and re.match(r"(To|From|Date|Subject): ", lines[j]):
            j += 1
        if j > i:  # en-tête d'e-mail groupé
            out.append("<p>" + "<br>".join(html.escape(l, quote=False) for l in lines[i:j]) + "</p>"); i = j
            continue
        l = html.escape(lines[i], quote=False)
        out.append(f"<h3>{l[3:]}</h3>" if l.startswith("## ") else f"<p>{l}</p>")
        i += 1
    return "".join(out)


def questions(lines, where):
    """? énoncé / bonne réponse / autres réponses / ! explication"""
    qs = []
    for l in lines:
        if l.startswith("?< "):
            qs.append({"text": "In which of the positions marked [1], [2], [3], and [4] does the following "
                               f"sentence best belong? “{l[3:]}”", "opts": [], "fixed": True})
        elif l.startswith("?"):
            qs.append({"text": l[1:].strip(), "opts": []})
        elif l.startswith("! "):
            m = re.match(r"! (?:\[(.+?)\] )?(.+)", l)
            qs[-1]["why"] = m[2]
            if m[1]:
                assert m[1] in TAGS, f"{where}: étiquette inconnue {m[1]}"
                qs[-1]["tag"] = m[1]
        else:
            assert "why" not in qs[-1], f"{where}: ligne après l'explication : {l}"
            qs[-1]["opts"].append(l)
    return qs


def parse(test):
    parts = {n: [] for n in COUNTS}
    for name in ("listening", "reading"):
        text = (ROOT / f"content/t{test}-{name}.txt").read_text("utf8")
        for section in re.split(r"^=== P", text, flags=re.M)[1:]:
            n = int(section[0])
            for block in re.split(r"\n\s*\n", section[1:].strip()):
                parts[n].append(block_to_set(n, block.split("\n"), f"t{test} P{n} « {block[:40]!r} »"))
    if parts[5]:  # la Part 5 s'affiche par pages de 5 questions
        flat = [s["q"][0] for s in parts[5]]
        parts[5] = [{"q": flat[i:i + 5]} for i in range(0, len(flat), 5)]
    return parts


def block_to_set(n, lines, where):
    if n == 1:
        return {"img": lines[0].removeprefix("img: "), "q": questions(["?"] + lines[1:], where)}
    if n in (2, 5):
        return {"q": questions(["? " + lines[0]] + lines[1:], where)}
    split = next(i for i, l in enumerate(lines) if l.startswith("?"))
    head, s = lines[:split], {"q": questions(lines[split:], where)}
    if n in (3, 4):
        s["kind"] = head.pop(0)[2:] if head[0].startswith("# ") else "conversation"
        if head[0].startswith("G: "):
            j = next(i for i, l in enumerate(head) if i and not l.startswith("|"))
            s["graphic"], head = f"<h3>{html.escape(head[0][3:])}</h3>" + table(head[1:j]), head[j:]
        s["script"] = []
        for l in head:
            m = re.match(r"([MW]2?): (.+)", l)
            assert m, f"{where}: réplique illisible : {l}"
            s["script"].append([m[1], m[2]])
        return s
    s["docs"] = []
    for l in head:
        if l.startswith("# "):
            s["docs"].append({"kind": l[2:], "lines": []})
        else:
            s["docs"][-1]["lines"].append(l)
    return s


def number_and_shuffle(test, parts):
    for n, sets in parts.items():
        num, rng = FIRST[n], random.Random(f"{test}-{n}")
        size = 3 if n == 2 else 4
        slots = [i % size for i in range(COUNTS[n])]
        rng.shuffle(slots)
        for s in sets:
            for q in s["q"]:
                q["n"], num = num, num + 1
                where = f"t{test} Q{q['n']} « {q['text'][:50]} »"
                assert q.get("why"), f"{where}: explication manquante"
                if q.pop("fixed", False):
                    q["a"], q["opts"] = int(q["opts"][0][1]) - 1, ["[1]", "[2]", "[3]", "[4]"]
                    continue
                assert len(q["opts"]) == size == len(set(q["opts"])), f"{where}: {q['opts']}"
                good, others = q["opts"][0], q["opts"][1:]
                rng.shuffle(others)
                q["a"] = slots[(q["n"] - FIRST[n]) % len(slots)]
                others.insert(q["a"], good)
                q["opts"] = others
            first = s["q"][0]["n"]
            if n <= 4:
                s["audio"] = f"audio/t{test}/{first}.mp3"
            if n == 6:
                text = "\n".join(l for d in s["docs"] for l in d["lines"])
                assert re.findall(r"\[(\d)\]", text) == ["1", "2", "3", "4"], f"t{test} Q{first}: trous"
            for d in s.get("docs", []):
                body = render(d.pop("lines"))
                if n == 6:
                    body = re.sub(r"\[(\d)\]", lambda m: f"<b class=\"gap\">({first + int(m[1]) - 1}) -------</b>", body)
                d["html"] = body


# ---------- audio ----------

def segments(n, i, s):
    """[(voix, texte, phonèmes en préfixe) ou secondes de silence]"""
    q = s["q"][0]
    voices = [v for pair in zip(MEN, WOMEN) for v in pair]
    if n == 1:
        v = voices[(i * 3) % 8]
        out = [(NARRATOR, f"Number {q['n']}. Look at the picture.", ""), 0.8]
        for k, o in enumerate(q["opts"]):
            out += [(v, o, LETTERS[k]), 0.6]
        return out + [4.4]
    if n == 2:
        ask, reply = (MEN, WOMEN) if i % 2 else (WOMEN, MEN)
        out = [(NARRATOR, f"Number {q['n']}.", ""), 0.6, (ask[i // 2 % 4], q["text"], ""), 0.9]
        for k, o in enumerate(q["opts"]):
            out += [(reply[(i // 2 + 1 + i // 8) % 4], o, LETTERS[k]), 0.6]
        return out + [4.4]
    cast = {"M": MEN[i % 4], "W": WOMEN[i % 4], "M2": MEN[(i + 1) % 4], "W2": WOMEN[(i + 1) % 4]}
    kind = s["kind"] + (" and chart" if "graphic" in s else "")
    out = [(NARRATOR, f"Questions {q['n']} through {q['n'] + 2} refer to the following {kind}.", ""), 1.0]
    for who, text in s["script"]:
        out += [(cast[who], text, ""), 0.35]
    out.append(1.2)
    for q in s["q"]:
        out += [(NARRATOR, f"Number {q['n']}. {q['text']}", ""), 11.0 if "graphic" in q["text"] else 8.0]
    return out


def start_worker(model_dir):
    global kokoro
    import onnxruntime as ort
    from kokoro_onnx import Kokoro
    try:  # priorité basse : la machine reste utilisable
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
    except AttributeError:
        pass
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(f"{model_dir}/kokoro-v1.0.onnx", opts, providers=["CPUExecutionProvider"])
    kokoro = Kokoro.from_session(session, f"{model_dir}/voices-v1.0.bin")


def synth(job):
    import numpy as np, soundfile as sf
    path, segs, digest = job
    chunks, words = [], 0
    for seg in segs:
        if isinstance(seg, float):
            chunks.append(np.zeros(int(24000 * seg), dtype="float32"))
            continue
        voice, text, prefix = seg
        lang = "en-gb" if voice[0] == "b" else "en-us"
        phonemes = kokoro.tokenizer.phonemize(text, lang)
        if prefix:
            phonemes = f"{prefix}. {phonemes}"
        audio, _ = kokoro.create(phonemes, voice=voice, speed=0.95, lang=lang, is_phonemes=True)
        rate = len(audio) / 24000 / (len(text) + 5)
        assert 0.02 < rate < 0.25, f"{path}: durée suspecte pour « {text[:60]} » ({len(audio) / 24000:.1f} s)"
        chunks.append(audio)
    out = ROOT / path
    out.parent.mkdir(parents=True, exist_ok=True)
    sf.write(out, np.concatenate(chunks), 24000, format="MP3", subtype="MPEG_LAYER_III",
             bitrate_mode="VARIABLE", compression_level=0.6)
    return path, digest


def build_audio(tests, model_dir):
    manifest = ROOT / "audio/manifest.json"
    done = json.loads(manifest.read_text()) if manifest.exists() else {}
    check_segs = [(NARRATOR, "This is a sound check. If you can hear this sentence clearly, you are ready to start.", "")]
    jobs = [("audio/soundcheck.mp3", check_segs, "v1")] if "audio/soundcheck.mp3" not in done else []
    for parts in tests.values():
        for n in (1, 2, 3, 4):
            for i, s in enumerate(parts[n]):
                segs = segments(n, i, s)
                digest = hashlib.sha1(repr(segs).encode()).hexdigest()[:12]
                if done.get(s["audio"]) != digest or not (ROOT / s["audio"]).exists():
                    jobs.append((s["audio"], segs, digest))
    print(len(jobs), "fichiers audio à générer", flush=True)
    if not jobs:
        return
    manifest.parent.mkdir(exist_ok=True)
    with mp.Pool(3, start_worker, (model_dir,)) as pool:
        for k, (path, digest) in enumerate(pool.imap_unordered(synth, jobs), 1):
            done[path] = digest
            manifest.write_text(json.dumps(done, indent=0, sort_keys=True))
            if k % 10 == 0 or k == len(jobs):
                print(f"{k}/{len(jobs)}", flush=True)


# ---------- contrôles et écriture ----------

def check(tests):
    seen = {}
    for t, parts in tests.items():
        for n, count in COUNTS.items():
            got = sum(len(s["q"]) for s in parts[n])
            assert got == count, f"t{t} Part {n}: {got} questions au lieu de {count}"
            for s in parts[n]:
                if n == 1:
                    assert (ROOT / "img" / s["img"]).exists(), f"photo absente : {s['img']}"
                # clé = tout ce qui identifie la question ; les énoncés types (« What is the purpose… ») sont permis
                if n in (1, 2, 5):
                    keys = [s["img"]] if n == 1 else [q["text"] for q in s["q"]]
                else:
                    keys = [json.dumps(s.get("script") or [d["html"] for d in s["docs"]])]
                for key in keys:
                    assert key not in seen, f"répétition entre t{seen[key]} et t{t} : {key[:80]}"
                    seen[key] = t


if __name__ == "__main__":
    only = [int(a) for a in sys.argv[1:] if a.isdigit()]  # ex. « 1 2 » : audio de ces épreuves seulement
    tests = {}
    for t in only or range(1, 6):
        tests[t] = parse(t)
        number_and_shuffle(t, tests[t])
    if not only:
        check(tests)
        (ROOT / "data").mkdir(exist_ok=True)
        for t, parts in tests.items():
            (ROOT / f"data/test{t}.json").write_text(json.dumps(parts, ensure_ascii=False, separators=(",", ":")), "utf8")
        print("contenu valide :", sum(COUNTS.values()) * len(tests), "questions")
    if "--audio" in sys.argv:
        build_audio(tests, sys.argv[sys.argv.index("--audio") + 1])
