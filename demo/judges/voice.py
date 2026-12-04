"""Render each authored caption cue, join the samples, and keep exact cue boundaries."""
import json
import os
import subprocess
import sys
import wave
from pathlib import Path
from piper import PiperVoice, SynthesisConfig

model, out = map(Path, sys.argv[1:])
story = json.loads(Path(__file__).with_name("story.json").read_text())
voice = PiperVoice.load(str(model))
tracks = {}
rate = voice.config.sample_rate
pause = bytes(2 * round(rate * 0.10))
for scene in story:
    lines = scene["narration"].split("|")
    phrases = []
    for line in lines:
        spoken = line.replace("ExitGraph", "Exit Graph").replace("H06", "H zero six")
        chunks = voice.synthesize(spoken, SynthesisConfig(length_scale=0.91))
        phrases.append(b"".join(chunk.audio_int16_bytes for chunk in chunks))

    # Keep the authored cut points when Piper produces a slightly longer take.
    max_bytes = 2 * int(rate * (scene["frames"] / 25 - 0.24)) - len(pause) * (len(lines) - 1)
    speech_bytes = sum(len(phrase) for phrase in phrases)
    if speech_bytes > max_bytes:
        speed = 1.02 * speech_bytes / max_bytes
        args = [os.environ.get("FFMPEG", "ffmpeg"), "-v", "error", "-f", "s16le",
                "-ar", str(rate), "-ac", "1", "-i", "pipe:0",
                "-af", f"atempo={speed:.6f}", "-f", "s16le", "pipe:1"]
        phrases = [subprocess.run(args, input=phrase, capture_output=True, check=True).stdout
                   for phrase in phrases]
    cues = []
    with wave.open(str(out / (scene["id"] + ".wav")), "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        for line, phrase in zip(lines, phrases):
            start = wav.getnframes() / rate
            wav.writeframes(phrase)
            cues.append({"text":line,"start":start,"end":wav.getnframes()/rate})
            wav.writeframes(pause)
    tracks[scene["id"]] = cues
(out / "speech.json").write_text(json.dumps(tracks))
