# ExitGraph after maintenance

[Watch the English film](exitgraph-maintenance.mp4) · [English captions](english.srt) · [Narration and shots](script.md) · [Recording provenance](recording.json)

The first 24 seconds come from ExitGraph’s original cutover recording. Ada’s retained application session and failed fresh login are observations from that earlier Keycloak run. The rest is a new Chrome recording of the interactive maintenance viewer. It displays archived results from two applications and disposable Keycloak realms. Opening the viewer replays those records. [Original film](../README.md) · [First maintenance results](../../evaluation/recheck/runs/first/summary.json)

Case h01 shows why a Reports policy change requires new Reports sign-ins and preserves earlier Projects receipts. Ada’s separate post-cutover receipt includes her app account, the Atlas resource, a successful approval and an archive denial. Case h08 shows a fresh password denial and a blocked decision. The evaluation fixture then switched off the provider to measure the outcome independently. [Experiment and guarded operation](../../evaluation/recheck/README.md)

The subtotal scene displays the actual output of a Node command over the eight recorded cases. It excludes h01, h04 and h08, whose maintenance recipes matched development cases. On the five remaining cases, the whole-scope checklist opened 13 browsers, the change-aware checklist 12 and ExitGraph 12. The recording also displays the original eight-case totals. [Subtotal command](subset.mjs) · [First-run source](../../evaluation/recheck/runs/first/summary.json)

## Reproduce the recording

From the repository root, install the application dependencies described in the [project README](../../README.md). Use a local Chrome or Chromium installation, Playwright’s video helper, FFmpeg with H.264 and AAC encoding, ffprobe, and Python with `piper-tts==1.8.0`. The voice uses the same local `en_US-ljspeech-high` model and matching configuration as the original film. [Voice model and sources](../README.md#narration-and-materials)

```sh
node lab/node_modules/playwright-core/cli.js install ffmpeg
node demo/maintenance/record.mjs local-runs/maintenance-film /path/to/en_US-ljspeech-high.onnx
```

The output directory holds the movie, subtitle file, script, recording hashes, raw browser footage, narration clips and captured frames. Set `FFMPEG`, `FFPROBE` or `PYTHON` to select local executables. The recorder verifies byte equality between the public viewer data and the original first-run summary, reopens the recorded Relate store, checks the selected browser receipts and verifies the final audio and video durations.
