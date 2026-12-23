"""Measures how well MediVoz hears hard voices: elderly, short of breath, faint, and with a noisy house around.

    uv run --no-project --with numpy --with-requirements requirements.txt python scripts/voice_bench.py --folder <temporary folder>

Options: --answers measures short answers to a question (--no-question: without telling the model what was asked).
--runs 2, --only ahogo, --verbose (prints what was misheard), --traces levels.json (microphone levels).
--real <folder> measures recordings of real people instead: files named as docs/pruebas/grabaciones-adultos-mayores.md
says ("01-p1-silencio.m4a"), or any recording with its text next to it (same name, .txt). --noise adds noises to them.

Needs Windows (its two offline Mexican Spanish voices) and ffmpeg. Every recording is built here: synthetic voices,
aged and left breathless with signal processing, mixed with generated noise; no real person is recorded. They show
which conditions break the listening and whether a change helps; they do not replace a test with older adults.
Uses the MEDIVOZ_STT_* settings of the .env file, so it spends the provider's quota (about 0.00002 USD a phrase).
"""

import argparse
import base64
import difflib
import json
import os
import re
import statistics
import subprocess
import sys
import time
import unicodedata
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

RATE = 16000
MEDICATIONS = ["Losartán", "Metformina", "Atorvastatina", "Levotiroxina", "Omeprazol"]
# What the person says and the words that must survive for MediVoz to do the right thing. "|" is a breath.
PHRASES = [
    ("Ya me tomé | el losartán", ["tome", "losartan"]),
    ("Todavía no | me he tomado | la metformina", ["no", "tomado", "metformina"]),
    ("Hoy no me voy | a tomar | la atorvastatina", ["no", "tomar", "atorvastatina"]),
    ("Me trajeron | treinta pastillas | de losartán", ["treinta", "losartan"]),
    ("Recuérdame | el omeprazol | a las seis | de la mañana", ["recuerdame", "omeprazol", "seis", "manana"]),
    ("¿Qué pastilla | me toca | ahora?", ["pastilla", "toca", "ahora"]),
    ("Me duele mucho | el pecho | y no puedo | respirar", ["duele", "pecho", "no", "respirar"]),
    ("Pásame | la levotiroxina | para las cinco | y media", ["levotiroxina", "cinco", "media"]),
]
# Short answers while a medicine is being added, with what MediVoz had just asked (--answers).
ANSWERS = [
    ("A las siete | de la mañana", ["siete", "manana"], "¿A qué hora lo tomas?"),
    ("Cada ocho horas", ["ocho", "horas"], "¿A qué hora lo tomas?"),
    ("Es de cincuenta", ["cincuenta"], "Viene de 25, 50 y 100 microgramos. ¿Cuál dice la caja?"),
    ("Se llama | glibenclamida", ["glibenclamida"], "¿Cómo se llama el medicamento?"),
    ("Es una nueva", ["nueva"], "¿Es para una medicina que ya tienes o para una nueva?"),
    ("Sí | así está bien", ["si", "bien"], "¿Lo guardo así?"),
]
SPEAKERS = ["Sabina", "Raul"]
TV_TEXT = (
    "Y en otras noticias, el gobierno anunció hoy nuevas medidas para el transporte de carga en todo el país. "
    "El partido de esta noche comienza a las ocho en el estadio El Campín. Se esperan lluvias en la región andina "
    "durante el fin de semana, y los precios de los alimentos subieron un dos por ciento en el último mes."
)
# Windows gives no command to save its voices to a file, so PowerShell asks its speech service for one.
SPEAK = """
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime] | Out-Null
$voice = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voice.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object DisplayName -like "*$env:BENCH_VOICE"
$voice.Options.SpeakingRate = [double]$env:BENCH_RATE
$task = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0].MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($voice.SynthesizeTextToStreamAsync($env:BENCH_TEXT)))
$file = [IO.File]::Create($env:BENCH_FILE)
[IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.Result).CopyTo($file)
$file.Close()
"""
# name: (voice, noise, signal to noise in dB, loudness of the voice in dBFS)
CONDITIONS = {
    "normal": ("normal", None, 0, -24),
    "mayor": ("mayor", "cuarto", 25, -28),
    "ahogo": ("ahogo", "cuarto", 20, -34),
    "ahogo muy bajito": ("ahogo", "cuarto", 14, -48),
    "ahogo + ventilador": ("ahogo", "ventilador", 5, -32),
    "ahogo + calle": ("ahogo", "calle", 5, -32),
    "ahogo + cocina": ("ahogo", "cocina", 5, -32),
    "ahogo + música": ("ahogo", "musica", 5, -32),
    "mayor + televisor": ("mayor", "televisor", 10, -28),
    "ahogo + televisor": ("ahogo", "televisor", 10, -32),
    "ahogo + televisor alto": ("ahogo", "televisor", 4, -32),
    "ahogo + familia hablando": ("ahogo", "familia", 6, -32),
}
# What --noise does to a real recording: (short of breath, noise, signal to noise in dB, loudness in dBFS)
REAL_CONDITIONS = {
    "muy bajito": (False, "cuarto", 14, -48),
    "sin aliento": (True, "cuarto", 20, -34),
    "ventilador": (False, "ventilador", 5, -30),
    "calle": (False, "calle", 5, -30),
    "cocina": (False, "cocina", 5, -30),
    "televisor": (False, "televisor", 10, -30),
    "sin aliento + ventilador": (True, "ventilador", 5, -32),
}
GUIDE = Path(__file__).resolve().parents[2] / "docs/pruebas/grabaciones-adultos-mayores.md"
AUDIO_FILES = {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac", ".flac"}
# Nobody talks to the phone: nothing should be understood as an order.
EMPTY = {"solo ventilador": "ventilador", "solo calle": "calle", "solo cocina": "cocina", "solo respiración": "respiracion", "solo televisor": "televisor"}

random = np.random.default_rng(7)


def words(text: str) -> list[str]:
    plain = unicodedata.normalize("NFD", text.lower().replace("|", " "))
    text = "".join(c if c.isalnum() else "" if unicodedata.combining(c) else " " for c in plain)
    numbers = {"50": "cincuenta", "30": "treinta", "8": "ocho", "7": "siete", "6": "seis", "5": "cinco", "10": "diez", "00": "", "530": "cinco media"}
    return " ".join(numbers.get(word, word) for word in text.replace("5 30", "530").split()).split()


def load(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "s16le", "pipe:1"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float64) / 32768


def save(path: Path, sound: np.ndarray) -> None:
    with wave.open(str(path), "wb") as file:
        file.setparams((1, 2, RATE, 0, "NONE", ""))
        file.writeframes((np.clip(sound, -1, 1) * 32767).astype(np.int16).tobytes())


def speak(folder: Path, name: str, text: str, voice: str, rate: float = 1, pitch: float = 1) -> np.ndarray:
    path = folder / "tts" / f"{name}.wav"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        settings = {"BENCH_VOICE": voice, "BENCH_TEXT": text, "BENCH_RATE": str(rate / pitch), "BENCH_FILE": str(path.resolve())}
        subprocess.run(["powershell.exe", "-NoProfile", "-Command", SPEAK], env={**os.environ, **settings}, check=True)
    sound = load(path)
    # Played slower or faster, as a tape: it moves the pitch and the size of the throat, so one voice gives several.
    return trim(np.interp(np.arange(0, len(sound), pitch), np.arange(len(sound)), sound))


def trim(sound: np.ndarray) -> np.ndarray:
    loud = np.flatnonzero(np.abs(sound) > 0.01)
    return sound[loud[0] : loud[-1]]


def db(value: float) -> float:
    return 10 ** (value / 20)


def rms(sound: np.ndarray) -> float:
    """Loudness of the parts that sound, so pauses do not count."""
    frames = sound[: len(sound) // 480 * 480].reshape(-1, 480)
    power = np.sqrt((frames**2).mean(axis=1))
    return float(np.sqrt((power[power > power.max() * 0.1] ** 2).mean()))


def colored(length: int, slope: float, low: float = 40, high: float = 7500) -> np.ndarray:
    """Noise whose spectrum falls with the frequency: 0 white, 0.5 pink, 1 brown."""
    frequency = np.fft.rfftfreq(length, 1 / RATE)
    spectrum = np.fft.rfft(random.standard_normal(length)) / np.maximum(frequency, low) ** slope
    spectrum[(frequency < low) | (frequency > high)] = 0
    noise = np.fft.irfft(spectrum, length)
    return noise / np.abs(noise).max()


def breathy(sound: np.ndarray, amount: float) -> np.ndarray:
    """Mixes in a whispered copy: same spectrum, random phase, as when the vocal folds do not close."""
    size, hop = 512, 128
    window = np.hanning(size)
    out = np.zeros(len(sound) + size)
    for start in range(0, len(sound) - size, hop):
        frame = np.fft.rfft(sound[start : start + size] * window)
        out[start : start + size] += np.fft.irfft(np.abs(frame) * np.exp(2j * np.pi * random.random(len(frame))), size) * window
    whisper = out[: len(sound)]
    return (1 - amount) * sound + amount * whisper * rms(sound) / max(rms(whisper), 1e-9)


def breath(seconds: float) -> np.ndarray:
    length = int(seconds * RATE)
    return colored(length, 0.3, 400, 5000) * np.sin(np.linspace(0, np.pi, length)) ** 1.5


def person(folder: Path, index: int, voice: str, kind: str) -> np.ndarray:
    text = PHRASES[index][0]
    if kind == "normal":
        return speak(folder, f"n{index}{voice}", text.replace("| ", ""), voice)
    if kind == "mayor":
        sound = speak(folder, f"m{index}{voice}", text.replace("|", ","), voice, 0.75, 0.94)
        time_axis = np.arange(len(sound)) / RATE
        return breathy(sound, 0.25) * (1 + 0.25 * np.sin(2 * np.pi * 5.5 * time_axis))
    # Short of breath: a few words, a pause to breathe in, and a voice that fades at the end of each piece.
    pieces = []
    for part, piece in enumerate(text.split("|")):
        sound = speak(folder, f"a{index}{voice}{part}", piece.strip(), voice, 0.85, 0.95)
        sound = breathy(sound, 0.45) * np.linspace(1, 0.45, len(sound))
        gasp = breath(random.uniform(0.5, 0.9)) * rms(sound) * 0.9
        pieces += [np.zeros(int(random.uniform(0.2, 0.5) * RATE)), gasp, np.zeros(int(random.uniform(0.1, 0.4) * RATE)), sound]
    return np.concatenate(pieces)


def far(sound: np.ndarray) -> np.ndarray:
    """Heard from across the room: echo from the walls and less treble, unlike the voice next to the phone."""
    tail = int(0.35 * RATE)
    room = random.standard_normal(tail) * np.exp(-np.arange(tail) / RATE * 18) * 0.12
    room[0] = 1
    size = len(sound) + tail
    spectrum = np.fft.rfft(sound, size) * np.fft.rfft(room, size)
    spectrum *= 1 / (1 + (np.fft.rfftfreq(size, 1 / RATE) / 3000) ** 2)
    return np.fft.irfft(spectrum, size)[: len(sound)]


def noise(folder: Path, kind: str, length: int) -> np.ndarray:
    axis = np.arange(length) / RATE
    if kind == "cuarto":
        return colored(length, 0.5)
    if kind == "ventilador":
        return colored(length, 0.7) + 0.15 * np.sin(2 * np.pi * 120 * axis) + 0.1 * np.sin(2 * np.pi * 240 * axis)
    if kind == "calle":
        traffic = colored(length, 0.9) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.21 * axis))
        horn = (np.sin(2 * np.pi * 420 * axis) + np.sin(2 * np.pi * 530 * axis)) * ((axis % 4.1) < 0.35)
        return traffic + 0.25 * horn
    if kind == "cocina":
        sound = 0.1 * colored(length, 0.5)
        for start in random.integers(0, max(length - RATE // 2, 1), max(2, int(length / RATE * 2.5))):
            hit = np.arange(RATE // 2) / RATE
            ring = sum(np.sin(2 * np.pi * f * hit) for f in random.uniform(900, 5200, 4)) * np.exp(-hit * random.uniform(9, 25))
            size = min(len(ring), length - start)
            sound[start : start + size] += ring[:size] * random.uniform(0.2, 0.5)
        return sound
    if kind == "musica":
        chords = [(220, 277, 330), (196, 247, 294), (175, 220, 262), (165, 208, 247)]
        sound = np.zeros(length)
        for beat in range(int(axis[-1] / 0.5) + 1):
            part = (axis >= beat * 0.5) & (axis < beat * 0.5 + 0.5)
            local = axis[part] - beat * 0.5
            for tone in chords[beat // 4 % 4]:
                sound[part] += sum(np.sin(2 * np.pi * tone * h * local) / h for h in (1, 2, 3)) * np.exp(-local * 3)
        return sound
    if kind == "respiracion":
        return np.resize(np.concatenate([breath(0.9), np.zeros(RATE // 2), breath(1.2), np.zeros(RATE)]), length)
    if kind == "televisor":
        return np.resize(far(speak(folder, "tv", TV_TEXT, "Raul", 1.1, 1.08)), length)
    voices = [speak(folder, f"familia{i}", TV_TEXT, SPEAKERS[i % 2], 1 + i * 0.05, 0.9 + i * 0.08) for i in range(4)]
    return sum(np.resize(np.roll(far(voice), i * 31000), length) for i, voice in enumerate(voices))


def record(folder: Path, name: str, speech: np.ndarray | None, noise_kind: str | None, snr: float, level: float) -> Path:
    """What the phone sends: half a second before the voice, 2.5 s of silence after it, m4a at 32 kbps."""
    length = int(6 * RATE) if speech is None else len(speech) + 3 * RATE
    sound = np.zeros(length)
    if speech is not None:
        sound[RATE // 2 : RATE // 2 + len(speech)] = speech * db(level) / rms(speech)
    if noise_kind:
        around = noise(folder, noise_kind, length)
        sound += around * db(level - snr) / rms(around)
    save(folder / f"{name}.wav", sound)
    phone = folder / f"{name}.m4a"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(folder / f"{name}.wav"), "-c:a", "aac", "-b:a", "32k", str(phone)], check=True)
    return phone


def build(folder: Path, only: str) -> list[dict]:
    folder.mkdir(parents=True, exist_ok=True)
    cases = []
    for number, (condition, (kind, around, snr, level)) in enumerate(CONDITIONS.items()):
        if only not in condition:
            continue
        for index, (text, keys) in enumerate(PHRASES):
            speech = person(folder, index, SPEAKERS[index % 2], kind)
            path = record(folder, f"c{number:02}_{index}", speech, around, snr, level)
            cases.append({"condition": condition, "path": path, "text": text, "keys": keys, "speech_ends": 0.5 + len(speech) / RATE})
    for number, (condition, around) in enumerate(EMPTY.items()):
        if only in condition:
            cases.append({"condition": condition, "path": record(folder, f"e{number}", None, around, 0, -38), "text": "", "keys": [], "speech_ends": None})
    return cases


def guide_cases(text: str) -> dict[str, tuple[str, list[str]]]:
    """The table of the recording guide: {"01": (phrase, words that must survive)}."""
    rows = re.findall(r"^\| (\d\d) \| (.+?) \| (.+?) \|", text, re.MULTILINE)
    return {number: (phrase, keys.split(", ")) for number, phrase, keys in rows}


def build_real(folder: Path, source: Path, noisy: bool) -> list[dict]:
    folder.mkdir(parents=True, exist_ok=True)
    known = guide_cases(GUIDE.read_text(encoding="utf-8"))
    cases = []
    for path in sorted(file for file in source.iterdir() if file.suffix.lower() in AUDIO_FILES):
        written = path.with_suffix(".txt")
        text, keys = (written.read_text(encoding="utf-8").strip(), []) if written.exists() else known.get(path.stem[:2], (None, []))
        if text is None:
            print(f"Sin frase conocida, se omite: {path.name}")
            continue
        voice = load(path)
        save(folder / "original.wav", voice)
        phone = folder / f"r_{path.stem}.m4a"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(folder / "original.wav"), "-c:a", "aac", "-b:a", "32k", str(phone)], check=True)
        case = {"text": text, "keys": keys, "speech_ends": len(voice) / RATE}
        cases.append({**case, "condition": "tal como se grabó", "path": phone})
        for number, (condition, (breathless, around, snr, level)) in enumerate(REAL_CONDITIONS.items() if noisy else ()):
            speech = trim(voice)
            if breathless:
                speech = breathy(speech, 0.45) * np.linspace(1, 0.45, len(speech))
            cases.append({**case, "condition": condition, "path": record(folder, f"r{number}_{path.stem}", speech, around, snr, level)})
    return cases


def levels(path: Path) -> list[int]:
    """The microphone level Android reports every 120 ms: the loudest sample, in decibels."""
    sound = load(path)
    step = int(0.12 * RATE)
    return [round(20 * float(np.log10(max(np.abs(sound[i : i + step]).max(), 1e-8)))) for i in range(0, len(sound) - step, step)]


def score(case: dict, heard: str | None) -> dict:
    names = [words(name)[0] for name in MEDICATIONS]
    # The app also forgives a misspelled name ("los artan" is "losartan"), so the score does too.
    got = [(difflib.get_close_matches(word, names, 1, 0.8) or [word])[0] for word in words(heard or "")]
    said = words(case["text"])
    if not said:
        return {"ok": not set(names) & set(got), "words": float(not got)}
    invented = set(names) & set(got) - set(said)
    right = difflib.SequenceMatcher(None, said, got, autojunk=False).ratio()
    # Without key words (a recording that is not about medicines) it is useful when nearly every word is right.
    return {"ok": (all(key in got for key in case["keys"]) if case["keys"] else right >= 0.8) and not invented, "words": right}


def main() -> None:
    from dotenv import load_dotenv

    load_dotenv()
    os.environ["MEDIVOZ_STT_DAILY_LIMIT"] = "100000"
    from app.modules.voice import stt

    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", type=Path, required=True)
    parser.add_argument("--answers", action="store_true")
    parser.add_argument("--no-question", action="store_true")
    parser.add_argument("--runs", type=int, default=1)
    parser.add_argument("--only", default="")
    parser.add_argument("--traces", type=Path)
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument("--real", type=Path)
    parser.add_argument("--noise", action="store_true")
    options = parser.parse_args()
    if options.answers:
        PHRASES[:] = [(text, keys) for text, keys, _ in ANSWERS]
    questions = {} if options.no_question else {text: question for text, _, question in ANSWERS}

    cases = build_real(options.folder, options.real, options.noise) if options.real else build(options.folder, options.only)
    if options.traces:
        options.traces.write_text(json.dumps([{"condition": c["condition"], "speechEnds": c["speech_ends"], "levels": levels(c["path"])} for c in cases], ensure_ascii=False), encoding="utf-8")

    def run(case: dict) -> dict:
        started = time.perf_counter()
        heard = stt.transcribe(base64.b64encode(case["path"].read_bytes()).decode(), "m4a", MEDICATIONS, question=questions.get(case["text"]))
        return {**case, "heard": heard, "seconds": time.perf_counter() - started, **score(case, heard)}

    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(run, cases * options.runs))
    for condition in dict.fromkeys(result["condition"] for result in results):
        group = [result for result in results if result["condition"] == condition]
        print(f"{condition:26} sirve {sum(r['ok'] for r in group):3}/{len(group):<3} palabras {statistics.mean(r['words'] for r in group):4.0%}  {statistics.median(r['seconds'] for r in group):4.1f} s")
        for result in group:
            if options.verbose and (not result["ok"] or not result["text"]):
                print(f"      {result['text'].replace('| ', '')!r} -> {result['heard']!r}")
    spoken = [result for result in results if result["text"]]
    if spoken:
        print(f"{'TOTAL con voz':26} sirve {sum(r['ok'] for r in spoken):3}/{len(spoken):<3} palabras {statistics.mean(r['words'] for r in spoken):4.0%}  {statistics.median(r['seconds'] for r in spoken):4.1f} s")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
