# Authorship and third-party materials

This new entry began on December 3, 2026. ExitGraph's original source code, lab fixtures, data projections, interface and evaluation scripts are available under the repository's MIT license. There was no earlier ExitGraph codebase. The two people, their identifiers, projects, reports and browser observations come from generated local realms. Public incident descriptions are cited in the evaluation.

Codex (GPT-6) assisted with design, implementation, test cases, internal independent review, documentation and the demo storyboard. One agent authored the holdout from the input schema before seeing implementation or predictions. The contributors shared a workspace. No production LLM calls, provider keys or paid services are used. The recording uses locally synthesized English speech from the original script.

| Component | Version used | Use and licensing |
| --- | --- | --- |
| Relate / official Node client | 1.5.0 | Embedded persistent graph. Apache-2.0. Koffi uses MIT. |
| Relate WebAssembly package | 1.5.0 | The offline browser inspector runs the official engine on a projection of the selected native graph. The distributed engine files are copied from the pinned npm package. [Apache license](web/src/licenses/Relate-LICENSE.txt) · [Upstream third-party notices](web/src/licenses/Relate-THIRDPARTY.txt) |
| Keycloak | 26.8.2 | Standard distribution and two local OIDC realms. Apache-2.0. The verified release ZIP is downloaded separately. |
| Node.js and built-in SQLite | 25.9.0 in evaluation | Lab apps, graph integration and launcher. Dependencies retain their respective licenses. |
| jose | 6.2.19 | Signed token verification. MIT. |
| Playwright Core | 1.65.2 | Fresh Chromium contexts and UI recording. Apache-2.0. The installed Chrome binary is a prerequisite. |
| TypeScript | 5.9.3 | Compiles the viewer. Apache-2.0. |
| DM Sans and Barlow Semi Condensed | Fontsource 5.3.0 packages | SIL Open Font License 1.1. Both licenses ship with the served font files. |
| Piper and LJ Speech | Piper 1.8.0, en_US-ljspeech-high | Offline narration during video authoring only. Model repository marked MIT, dataset identified as public domain. The package ships the rendered narration. |
| FFmpeg | Demo authoring tool | Encodes the screen capture, English audio and captions. The package ships the encoded video. |

The project uses original interface artwork and screenshots of its own synthetic applications. No purchased footage, music, hosted identity account or externally supplied user dataset was used. [Relate](https://github.com/relatedb/relate) · [Keycloak](https://github.com/keycloak/keycloak) · [Playwright](https://github.com/microsoft/playwright) · [jose](https://github.com/panva/jose) · [Voice model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/high/MODEL_CARD) · [LJ Speech](https://keithito.com/LJ-Speech-Dataset/)
