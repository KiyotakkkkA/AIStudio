"""Recognize Studio's mono 16 kHz PCM recordings with a warm GigaAM model."""
import contextlib
import hashlib
import json
import sys
import wave
from pathlib import Path

import gigaam
import torch


@torch.inference_mode()
def recognize(path):
    with wave.open(path, "rb") as source:
        if source.getparams()[:3] != (1, 2, 16000):
            raise ValueError("Unexpected recording format")
        stream.reset_state()
        parts = []
        while block := source.readframes(8192):
            samples = torch.frombuffer(bytearray(block), dtype=torch.int16).float() / 32768
            parts.append(stream.transcribe_partial(samples)["e2e"].text)
        parts.append(stream.flush()["e2e"].text)
        return "".join(parts).strip()


model = Path(sys.argv[1])
with model.open("rb") as weights:
    if hashlib.file_digest(weights, "sha256").hexdigest() != sys.argv[2]:
        raise ValueError("GigaAM checkpoint checksum mismatch")

torch.set_num_threads(4)
with contextlib.redirect_stdout(sys.stderr):
    stream = gigaam.load_model(
        "v4_rnnt", device="cpu", download_root=str(model.parent),
        streaming=True, future_context_ms=320,
    )
for line in sys.stdin.buffer:
    with contextlib.redirect_stdout(sys.stderr):
        result = recognize(json.loads(line))
    print(json.dumps(result), flush=True)
