# Demo recording

[Watch the 95-second English film](exitgraph-demo.mp4). [English captions](english.srt) · [Narration script](script.md) · [Recording metadata](recording.json)

The film opens the saved results of the Keycloak experiment in Chrome. The relationship diagram, source values, app accounts and HTTP responses come from the [checked-in run](../evaluation/runs/demo/report.json). Two labeled Project Desk stills show an independent, freshly authenticated reproduction of the approval and denial on the Atlas resource. The last two scenes show the local launcher's **Run isolated test** button starting another disposable realm and displaying its completed report. The edit shortens that wait.

## Re-record the film

Complete the lab setup in the [project README](../README.md). Recording uses the Chromium and Playwright installation from the lab. The movie encoder requires FFmpeg with H.264 and AAC, plus ffprobe. Set `FFMPEG` and `FFPROBE` to their full executable paths if they are installed outside PATH.

Run these commands from the project directory. Each recording directory must be new. The first command checks the Playwright video helper. The second drives the archive viewer, opens its real trace, then inspects credential and HTTP evidence.

```sh
node lab/node_modules/playwright-core/cli.js install ffmpeg
node demo/record.mjs evaluation/runs/demo/report.json local-runs/film-archive
```

Start the local launcher in another terminal and keep it open.

```sh
node scripts/local.mjs
```

Record a new test through its button, then join the opening and completion to the archive walkthrough.

```sh
node demo/record-local.mjs local-runs/film-local
node demo/add-local.mjs local-runs/film-archive local-runs/film-local local-runs/film-final
```

The final directory contains the MP4, SRT captions and a JSON recording receipt. The receipt identifies the archive, the separately created local report and the source footage. The running lab generates new realm, account-subject and run identifiers.

## Narration and materials

The English captions are burned into the picture. The published film also uses these original lines as a locally synthesized voice track. Production used Piper 1.8.0 with the US English `en_US-ljspeech-high` model, trained on the public-domain LJ Speech dataset. The viewer and identity tests run independently of the speech tools. [Piper](https://github.com/OHF-Voice/piper1-gpl) · [Model card](https://huggingface.co/rhasspy/piper-voices/blob/217ddc79818708b078d0d14a8fae9608b9d77141/en/en_US/ljspeech/high/MODEL_CARD) · [Dataset](https://keithito.com/LJ-Speech-Dataset/)

To regenerate the optional narration, install `piper-tts==1.8.0` in an isolated Python environment. Download the [ONNX model](https://huggingface.co/rhasspy/piper-voices/resolve/217ddc79818708b078d0d14a8fae9608b9d77141/en/en_US/ljspeech/high/en_US-ljspeech-high.onnx) and its [matching JSON configuration](https://huggingface.co/rhasspy/piper-voices/resolve/217ddc79818708b078d0d14a8fae9608b9d77141/en/en_US/ljspeech/high/en_US-ljspeech-high.onnx.json) into the same local directory. Run `python demo/narrate.py /path/to/en_US-ljspeech-high.onnx local-runs/voice`, then set `EXITGRAPH_VOICE_DIR` to that voice directory for the two encoding commands. Omitting the variable creates an English-captioned version.

The two [Project Desk captures](captures/) come from the app running on loopback after a fresh local authentication. The lab's capture utility checks the responses for approval and archive before saving each screen. The public movie shows synthetic names and work resources. Font license notices ship with the [offline web assets](../web/dist/fonts/).
