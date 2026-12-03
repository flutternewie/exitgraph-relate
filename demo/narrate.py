"""Generate the optional local English voice track from the authored storyboard."""
import json
from pathlib import Path
import sys
import wave

from piper import PiperVoice, SynthesisConfig

model, output = map(Path, sys.argv[1:3])
output.mkdir(parents=True, exist_ok=True)
voice = PiperVoice.load(str(model))
scenes = json.loads(Path(__file__).with_name('story.json').read_text())
for scene in scenes:
    text = scene['caption'].replace('ExitGraph', 'Exit Graph').replace('Keycloak', 'Key Cloak')
    text = text.replace('HTTP 403', 'H T T P four oh three')
    with wave.open(str(output / (scene['scene'] + '.wav')), 'wb') as wav:
        voice.synthesize_wav(text, wav, syn_config=SynthesisConfig(length_scale=0.96))
