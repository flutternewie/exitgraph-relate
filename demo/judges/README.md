# Judges’ film

[Watch the film](exitgraph-judges.mp4) · [English subtitles](english.srt) · [Narration and chapters](script.md) · [Poster](poster.jpg) · [Recording and measurements](recording.json)

The opening combines two excerpts from the original provider-cutover film. During that measured rehearsal, Ada’s retained Project Desk session approved the Atlas migration while a separate empty browser could not sign her in. Preflight flagged that configuration, then the fixture administrator configured Ada’s local password. The second shot includes a separate authenticated Project Desk capture of the repaired setup. The source records and their SHA-256 digests are listed in the recording manifest. [Original cutover evidence](../../evaluation/runs/demo/report.json) · [Original film production](../README.md)

Case H06 combines a Projects client policy change with Ben’s password rotation. The operator recording opens the shipped query page and presses **Run query** in Chrome. The browser starts a new worker, executes the official Relate WebAssembly engine and verifies the ordered four-row result against the native case file. The camera first shows the complete result and then magnifies Ben’s two matching Projects rows. The later receipt panel pairs Ada’s original Reports receipt with the separate fresh check after cutover. The blocked switch comes from a distinct ordinary guarded rehearsal with a provider readback. [Recorded cases](../../evaluation/recheck/runs/first/summary.json) · [Guarded hold](../../evaluation/recheck/runs/guarded-hold/rehearsal.json)

The two comparison columns use the original eight cases and the five sequences absent from development. Earlier results for h01, h04 and h08 stay in the eight-case denominator. The measured quantities are additional preflight browser sign-ins. [Measured results and overlap](../../evaluation/recheck/results.md)

## Reproduce

Use a new output folder. Install the project dependencies, the lab’s browser and Playwright video helper, FFmpeg with AAC and H.264, and Python with `piper-tts==1.8.0`. Use the local `en_US-ljspeech-high` ONNX model and its matching configuration. The optional `FFMPEG`, `FFPROBE`, and `PYTHON` environment variables select executables. [Browser and narration setup](../README.md#narration-and-materials)

```sh
node demo/judges/record.mjs local-runs/judge-film /path/to/en_US-ljspeech-high.onnx
```

The command records the local browser, matches each chapter to the frame counts in the storyboard, masters the narration and verifies the finished 79.32-second MP4. The output folder receives the verified film, SRT, script, JPEG poster and recording manifest. The raw browser capture, speech tracks and editing files are retained in its hidden `.production` subdirectory.

Two matching query rows are highlighted after the full table appears. The verifier independently samples four frames per chapter in the final MP4 and measures decoded AAC loudness and true peak. Switchable subtitles follow the audio sample boundaries of the spoken phrases. The picture reserves the lower area for subtitles.
