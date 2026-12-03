"""Render the English lines supplied by record.mjs to one WAV per scene."""

import json
from pathlib import Path
import sys
import wave

from piper import PiperVoice, SynthesisConfig

model, destination = map(Path, sys.argv[1:])
voice = PiperVoice.load(str(model))
for cue in json.load(sys.stdin):
    line = cue["caption"].replace("ExitGraph", "Exit Graph").replace("Keycloak", "Key Cloak")
    with wave.open(str(destination / (cue["id"] + ".wav")), "wb") as output:
        voice.synthesize_wav(line, output, syn_config=SynthesisConfig(length_scale=0.95))
