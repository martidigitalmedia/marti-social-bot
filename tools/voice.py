"""Free, offline voiceover with Kokoro (open-source TTS, Apache-2.0) via kokoro-onnx.

  python tools/voice.py lines.json out_dir [voice]

lines.json is a list of strings. Writes out_dir/line-N.wav for each and prints JSON with each line's duration
in seconds, so the reel can time its captions exactly. Runs on the CPU; no internet, no API, no cost.
Model files live outside the repo in ../tools-models/kokoro (kokoro-v1.0.int8.onnx, voices-v1.0.bin).
"""
import json
import sys
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

MODELS = Path(__file__).resolve().parents[2] / "tools-models" / "kokoro"


def main():
    lines = json.loads(Path(sys.argv[1]).read_text("utf-8"))
    out = Path(sys.argv[2])
    voice = sys.argv[3] if len(sys.argv) > 3 else "am_michael"
    out.mkdir(parents=True, exist_ok=True)
    k = Kokoro(str(MODELS / "kokoro-v1.0.int8.onnx"), str(MODELS / "voices-v1.0.bin"))
    durs = []
    for i, text in enumerate(lines):
        audio, sr = k.create(text, voice=voice, speed=1.08, lang="en-us")
        sf.write(out / f"line-{i}.wav", audio, sr)
        durs.append(round(len(audio) / sr, 3))
    print(json.dumps({"durations": durs, "sample_rate": sr}))


if __name__ == "__main__":
    main()
