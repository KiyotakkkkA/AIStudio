"""Studio's private Silero worker. Reserve stdout for the WAV protocol."""
import base64
import contextlib
import hashlib
import io
import json
import re
import sys
import wave

import torch
from num2words import num2words

RATE = 24000


def load():
    with open(sys.argv[1], "rb") as stream:
        data = stream.read()
    if hashlib.sha256(data).hexdigest() != sys.argv[2]:
        raise ValueError("Silero model checksum mismatch")
    model = torch.package.PackageImporter(io.BytesIO(data)).load_pickle("tts_models", "model")
    model.to(torch.device("cpu"))
    return model


@torch.inference_mode()
def speak(model, text):
    phrase = re.sub(r"\d{1,12}", lambda m: num2words(int(m[0]), lang="ru"), text)
    samples = model.apply_tts(text=phrase, speaker="xenia", sample_rate=RATE)
    pcm = samples.flatten().clamp(-1, 1).mul(32767).short().numpy().tobytes()
    data = io.BytesIO()
    with wave.open(data, "wb") as output:
        output.setparams((1, 2, RATE, 0, "NONE", ""))
        output.writeframes(pcm)
    return base64.b64encode(data.getvalue()).decode("ascii")


torch.set_num_threads(3)
with contextlib.redirect_stdout(sys.stderr):
    tts = load()
for line in sys.stdin.buffer:
    text = json.loads(line)
    with contextlib.redirect_stdout(sys.stderr):
        audio = speak(tts, text) if text else ""
    print(audio, flush=True)
