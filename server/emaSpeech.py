import io
import base64
import json
import sys
import wave
from contextlib import redirect_stdout

import numpy as np
from ema_lightning import EMA

def add_natural_pauses(speech, samples):
    rate = speech.sample_rate
    pieces = []
    cursor = 0
    for word, next_word in zip(speech.words, speech.words[1:]):
        text = word.text.rstrip("”’»)]")
        if text.endswith((".", "!", "?")):
            target = 0.28
        elif text.endswith((",", ":", ";")):
            target = 0.16
        else:
            continue
        gap = next_word.start - word.end
        if not 0.015 <= gap < target:
            continue
        start = max(cursor, round(word.end * rate))
        end = min(len(samples), round(next_word.start * rate))
        if end <= start:
            continue
        split = start + int(np.abs(samples[start:end]).argmin())
        pause = np.zeros(round((target - gap) * rate), dtype=samples.dtype)
        pieces.extend((samples[cursor:split], pause))
        cursor = split
    return np.concatenate([*pieces, samples[cursor:]]) if pieces else samples


def render(engine, request):
    speech = engine.say(request["text"], speed=request["speed"], seed=42)
    samples = np.asarray(speech.audio)
    if not samples.size or not np.any(samples) or not np.isfinite(samples).all():
        raise ValueError("EMA returned invalid samples")
    samples = add_natural_pauses(speech, samples)
    with io.BytesIO() as output:
        with wave.open(output, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(speech.sample_rate)
            wav.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        return base64.b64encode(output.getvalue()).decode("ascii")


with redirect_stdout(sys.stderr):
    engine = EMA(device="cpu")

for line in sys.stdin.buffer:
    try:
        request = json.loads(line.decode("utf-8"))
        with redirect_stdout(sys.stderr):
            response = {"audio": render(engine, request)}
    except Exception:
        response = {"error": True}
    print(json.dumps(response), flush=True)
