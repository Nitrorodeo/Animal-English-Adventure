"""Génère les enregistrements Kokoro de toutes les phrases du jeu.

Usage : npm run voices          (exporte d'abord tools/tts/lines.json depuis le code du jeu)
        npm run voices:plan     compte seulement : rien n'est généré, déplacé ni écrit
Entrée : tools/tts/lines.json  [{voice, key, spoken}]
Sorties :
  public/audio/voice/<empreinte>.mp3   un fichier par couple (voix, texte parlé)
  src/content/voiceManifest.json       {version, clips: {clé: chemin#débit}} (débit : % de la vitesse à la lecture, voir raw_pace)
  tools/tts/lentes.json                phrases que Kokoro dit bien trop vite, redites plus lentement {voix|texte: part du débit}
  tools/tts/archive/<empreinte>.mp3    voix qui ne servent plus (jamais effacées, hors du site)
  tools/tts/archive/index.json         {empreinte: {archived, voice?, spoken?}}
Incrémental (consigne du parent, 2026-11-23 : « Une phrase inchangée ne doit jamais être régénérée.
Ne supprime pas définitivement les fichiers audio devenus inutilisés. Archive-les. ») :
  - un fichier déjà présent n'est pas régénéré ;
  - une phrase qui revient est reprise de l'archive au lieu d'être régénérée ;
  - un fichier qui ne sert plus est déplacé dans l'archive, jamais effacé.
Tout tourne en local, sans internet, une fois le modèle placé dans tools/tts/models/.
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import re
import shutil
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

from gentle import be_gentle

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / "public" / "audio" / "voice"
MANIFEST = ROOT / "src" / "content" / "voiceManifest.json"
ARCHIVE = HERE / "archive"
SLOW_FILE = HERE / "lentes.json"
# Réglages d'écoute (le parent, 2026-11-18 : « plus lente et audible » pour une enfant de 7 ans).
SPEED = 0.8  # débit de toutes les voix (1.0 = débit naturel de Kokoro)
SENTENCE_PAUSE = 0.35  # secondes de silence entre deux phrases d'une même réplique
TARGET_RMS_DB = -16.0  # volume moyen visé, identique pour toutes les voix
PEAK_DB = -1.0  # crête maximale, pour ne jamais saturer
# Bump pour tout régénérer si le réglage de voix change (vitesse, découpe des silences…).
RENDER_VERSION = "2"
# Débit visé au réglage conseillé (80 %), en syllabes par seconde, selon la longueur de la réplique
# (le parent, 2026-12-01 : « c'est trop rapide, on comprend rien, je veux un débit normal, compréhensible et
# articulé. Le but, c'est qu'elle assimile l'accent et les mots »). Kokoro va d'une phrase à l'autre du simple
# au double : chaque enregistrement est mesuré, et le jeu le lit à sa propre vitesse, jamais plus vite qu'enregistré.
TARGETS = ((1, 1.6), (2, 2.0), (4, 2.35), (7, 2.55), (12, 2.7))
TARGET_LONG = 2.8
PACE_MIN = 0.55  # en dessous, le ralenti s'entend trop
RERENDER_BELOW = 0.65  # en dessous, la phrase est redite plus lentement par Kokoro
VOWELS = "[aeiouæɑɐɒɔəɚɛɜɝɪʊʌᵻøœyɨɵ]+"


def lang_of(voice: str) -> str:
    return "en-gb" if voice.startswith("b") else "en-us"


def parse_voice(voice: str) -> tuple[str, float]:
    """« bf_emma+5 » → (« bf_emma », 5 demi-tons de rajeunissement)."""
    base, _, semis = voice.partition("+")
    return base, float(semis or 0)


def slow_lines() -> dict[str, float]:
    return json.loads(SLOW_FILE.read_text(encoding="utf-8")) if SLOW_FILE.exists() else {}


_tokenizer = None


def syllables(text: str, voice: str) -> int:
    """Syllabes réellement dites (phonèmes d'espeak, pas l'orthographe)."""
    global _tokenizer
    if _tokenizer is None:
        from kokoro_onnx.tokenizer import Tokenizer

        _tokenizer = Tokenizer()
    ph = _tokenizer.phonemize(text, lang_of(voice))
    return max(1, len(re.findall(VOWELS, ph.replace("aɪə", "aɪ ə").replace("iə", "i ə"))))


def spoken_seconds(samples: np.ndarray, sr: int) -> float:
    """Durée parlée : sans les silences de plus de 0,14 s."""
    f = int(0.01 * sr)
    n = len(samples) // f
    rms = np.sqrt((samples[: n * f].reshape(n, f) ** 2).mean(1))
    idx = np.flatnonzero(rms > 0.012)
    if idx.size == 0:
        return n * 0.01
    total, start, prev = 0, idx[0], idx[0]
    for i in idx[1:]:
        if i - prev > 14:
            total += prev - start + 1
            start = i
        prev = i
    return float((total + prev - start + 1) * 0.01)


def target_rate(syl: int) -> float:
    return next((t for n, t in TARGETS if syl <= n), TARGET_LONG)


def raw_pace(text: str, voice: str, samples: np.ndarray, sr: int) -> float:
    """Part de la vitesse à laquelle lire l'enregistrement pour entendre le débit visé."""
    syl = syllables(text, voice)
    return min(1.0, target_rate(syl) * spoken_seconds(samples, sr) / syl)


def pace_percent(pace: float) -> int:
    return round(100 * max(PACE_MIN, pace))


def say_slowly(kokoro: Kokoro, text: str, base: str, speed: float) -> tuple[np.ndarray, int]:
    """Kokoro refuse moins de 0,5 par son entrée habituelle : on passe par son moteur."""
    ph = kokoro.tokenizer.phonemize(text, lang_of(base))
    return kokoro._create_audio(ph, kokoro.get_voice_style(base), speed)


def split_sentences(text: str) -> list[str]:
    """Même découpe que splitSentences() dans src/audio/voiceKey.ts."""
    return [t for t in re.split(r"(?<=[.!?])\s+", text.strip()) if t]


def trim(samples: np.ndarray, sr: int, threshold: float = 0.01, pad: float = 0.08) -> np.ndarray:
    """Retire les silences de début et de fin (garde une courte marge)."""
    idx = np.flatnonzero(np.abs(samples) > threshold)
    if idx.size == 0:
        return samples
    p = int(pad * sr)
    return samples[max(0, idx[0] - p): min(len(samples), idx[-1] + p)]


def normalize(samples: np.ndarray) -> np.ndarray:
    """Même volume pour toutes les phrases et toutes les voix, sans saturation."""
    voiced = samples[np.abs(samples) > 0.01]
    if voiced.size == 0:
        return samples
    rms = float(np.sqrt(np.mean(voiced ** 2)))
    gain = 10 ** (TARGET_RMS_DB / 20) / rms
    peak = float(np.max(np.abs(samples))) * gain
    limit = 10 ** (PEAK_DB / 20)
    if peak > limit:
        gain *= limit / peak
    return (samples * gain).astype(np.float32)


def render_sentence(kokoro: Kokoro, text: str, voice: str, slow: float = 1.0) -> tuple[np.ndarray, int]:
    """Voix rajeunie : on fait parler plus lentement, puis on rééchantillonne. La hauteur et le
    timbre montent ensemble (conduit vocal plus petit) et le débit revient à SPEED."""
    base, semis = parse_voice(voice)
    factor = 2 ** (semis / 12)
    speed = SPEED / factor * slow
    if speed < 0.5:
        samples, sr = say_slowly(kokoro, text, base, speed)
    else:
        samples, sr = kokoro.create(text, voice=base, speed=speed, lang=lang_of(base))
    if semis:
        n = int(len(samples) / factor)
        samples = np.interp(np.linspace(0, len(samples) - 1, n), np.arange(len(samples)), samples).astype(np.float32)
    return trim(samples, sr), sr


def render(kokoro: Kokoro, text: str, voice: str, slow: float = 1.0) -> tuple[np.ndarray, int]:
    """Une réplique : chaque phrase dite séparément, avec une pause nette entre elles."""
    parts: list[np.ndarray] = []
    sr = 24000
    for i, sentence in enumerate(split_sentences(text)):
        samples, sr = render_sentence(kokoro, sentence, voice, slow)
        if i:
            parts.append(np.zeros(int(SENTENCE_PAUSE * sr), dtype=np.float32))
        parts.append(samples)
    return normalize(np.concatenate(parts)), sr


def file_name(voice: str, spoken: str, slow: dict[str, float] | None = None) -> str:
    """Une phrase redite plus lentement porte un autre nom : les appareils reprennent le nouveau son."""
    part = (slow or {}).get(f"{voice}|{spoken}")
    tail = "" if part is None else f"|{part}"
    h = hashlib.sha1(f"{RENDER_VERSION}|{voice}|{spoken}{tail}".encode("utf-8")).hexdigest()[:12]
    return f"{h}.mp3"


@dataclass
class Plan:
    """Ce qu'une génération ferait, calculé sans rien toucher."""

    clips: dict[str, str] = field(default_factory=dict)
    # empreinte -> (voix, texte parlé)
    wanted: dict[str, tuple[str, str]] = field(default_factory=dict)
    present: list[str] = field(default_factory=list)
    restore: list[str] = field(default_factory=list)
    render: list[str] = field(default_factory=list)
    archive: list[str] = field(default_factory=list)


def make_plan(lines: list[dict], out_dir: Path, archive_dir: Path, slow: dict[str, float] | None = None) -> Plan:
    plan = Plan()
    for e in lines:
        name = file_name(e["voice"], e["spoken"], slow)
        plan.clips[e["key"]] = f"audio/voice/{name}"
        if name in plan.wanted:
            continue  # même voix, même texte : un seul fichier (pas de doublon)
        plan.wanted[name] = (e["voice"], e["spoken"])
        if (out_dir / name).exists():
            plan.present.append(name)
        elif (archive_dir / name).exists():
            plan.restore.append(name)
        else:
            plan.render.append(name)
    if out_dir.exists():
        plan.archive = sorted(f.name for f in out_dir.glob("*.mp3") if f.name not in plan.wanted)
    return plan


def load_index(archive_dir: Path) -> dict:
    p = archive_dir / "index.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def archive_unused(plan: Plan, out_dir: Path, archive_dir: Path, known: dict[str, tuple[str, str]] | None = None, today: str | None = None) -> int:
    """Déplace dans l'archive les voix qui ne servent plus ; n'efface jamais un son unique."""
    if not plan.archive:
        return 0
    archive_dir.mkdir(parents=True, exist_ok=True)
    index = load_index(archive_dir)
    today = today or datetime.date.today().isoformat()
    # une phrase redite plus lentement pendant la génération peut reprendre un nom d'abord jugé inutile
    # (2026-12-02 : après une génération interrompue, 92 voix neuves étaient parties à l'archive)
    plan.archive = [n for n in plan.archive if n not in plan.wanted]
    for name in plan.archive:
        src, dst = out_dir / name, archive_dir / name
        if not dst.exists():
            shutil.move(src, dst)
        elif dst.read_bytes() == src.read_bytes():
            src.unlink()  # copie identique déjà archivée
        else:
            shutil.move(src, archive_dir / f"{name[:-4]}.{today}.mp3")
        entry: dict = {"archived": today}
        if known and name in known:
            entry["voice"], entry["spoken"] = known[name]
        index[name] = {**index.get(name, {}), **entry}
    (archive_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return len(plan.archive)


def restore_from_archive(plan: Plan, out_dir: Path, archive_dir: Path) -> int:
    """Une phrase revenue reprend sa voix archivée : pas de nouvelle génération."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for name in plan.restore:
        shutil.copy2(archive_dir / name, out_dir / name)
    return len(plan.restore)


def known_paces() -> dict[str, int]:
    """Débits déjà mesurés (écrits dans le manifeste) : une voix inchangée n'est pas remesurée."""
    if not MANIFEST.exists():
        return {}
    clips = json.loads(MANIFEST.read_text(encoding="utf-8"))["clips"].values()
    return {p: int(n) for p, _, n in (v.partition("#") for v in clips) if n}


def describe(plan: Plan) -> str:
    return (
        f"{len(plan.wanted)} voix utiles : {len(plan.present)} déjà présentes, "
        f"{len(plan.restore)} reprises de l'archive, {len(plan.render)} à générer ; "
        f"{len(plan.archive)} à archiver (jamais effacées)"
    )


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Génère les voix du jeu (incrémental, avec archive).")
    parser.add_argument("--plan", action="store_true", help="compte seulement : ne génère, ne déplace et n'écrit rien")
    opts = parser.parse_args(argv)
    lines = json.loads((HERE / "lines.json").read_text(encoding="utf-8"))
    slow = slow_lines()
    plan = make_plan(lines, OUT, ARCHIVE, slow)
    print(describe(plan), flush=True)
    if opts.plan:
        for name in plan.render[:40]:
            voice, spoken = plan.wanted[name]
            print(f"  à générer  {name}  {voice}  {spoken}")
        if len(plan.render) > 40:
            print(f"  … et {len(plan.render) - 40} autres")
        return

    be_gentle()  # ne bloque pas l'ordinateur pendant l'enregistrement
    OUT.mkdir(parents=True, exist_ok=True)
    restored = restore_from_archive(plan, OUT, ARCHIVE)
    t0 = time.time()
    made = 0
    paces = known_paces()
    if plan.render:
        kokoro = Kokoro(str(HERE / "models" / "kokoro-v1.0.onnx"), str(HERE / "models" / "voices-v1.0.bin"))
        for name in plan.render:
            voice, spoken = plan.wanted[name]
            samples, sr = render(kokoro, spoken, voice, slow.get(f"{voice}|{spoken}", 1.0))
            pace = raw_pace(spoken, voice, samples, sr)
            if pace < RERENDER_BELOW and f"{voice}|{spoken}" not in slow:
                # bien trop vite : redite plus lentement tout de suite, sous un autre nom
                slow[f"{voice}|{spoken}"] = round(pace, 2)
                samples, sr = render(kokoro, spoken, voice, slow[f"{voice}|{spoken}"])
                pace = raw_pace(spoken, voice, samples, sr)
                old, name = name, file_name(voice, spoken, slow)
                plan.clips = {k: (f"audio/voice/{name}" if v == f"audio/voice/{old}" else v) for k, v in plan.clips.items()}
                plan.wanted[name] = plan.wanted.pop(old)
            sf.write(OUT / name, samples, sr, format="MP3")
            paces[f"audio/voice/{name}"] = pace_percent(pace)
            made += 1
            if made % 25 == 0:
                print(f"[{made}/{len(plan.render)}] créés ({time.time() - t0:.0f} s)", flush=True)

    archived = archive_unused(plan, OUT, ARCHIVE)

    for path, (voice, spoken) in ((f"audio/voice/{n}", w) for n, w in plan.wanted.items()):
        if path not in paces:  # reprise de l'archive, ou jamais mesurée
            samples, sr = sf.read(ROOT / "public" / path)
            paces[path] = pace_percent(raw_pace(spoken, voice, samples, sr))
    SLOW_FILE.write_text(json.dumps(dict(sorted(slow.items())), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    clips = {k: f"{v}#{paces[v]}" for k, v in sorted(plan.clips.items())}
    MANIFEST.write_text(json.dumps({"version": 1, "clips": clips}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    size = sum(f.stat().st_size for f in OUT.glob("*.mp3")) / 1e6
    print(f"terminé : {made} créés, {restored} repris de l'archive, {len(plan.present)} déjà présents, {archived} archivés, {len(plan.wanted)} fichiers, {size:.1f} Mo, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    sys.exit(main())
