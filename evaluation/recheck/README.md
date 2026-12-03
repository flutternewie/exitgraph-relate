# Recheck a rehearsed cutover

ExitGraph handles maintenance in the short interval between a successful rehearsal and an identity-provider cutover. In this profile, Ada and Ben have both authenticated locally and through the legacy provider to Projects and Reports. If Ben’s password changes, the actual Relate query identifies both of Ben’s app contracts. Each affected contract needs a new login and real protected-action responses. Ada’s original evidence keeps its timestamp and settings digest.

## Run the guarded operation

Start in the repository root. Install Node 22.13 or later, JDK 21, Chromium or Google Chrome, and unzip. The reference environment used macOS arm64. See the [lab setup](../../lab/README.md) for executable locations and the verified Keycloak download.

```sh
npm ci
npm ci --prefix lab
node lab/install.mjs
npm test
node --test recheck/checks.test.mjs
node recheck/run.mjs rehearse local-runs/client-change changed-client
node recheck/run.mjs rehearse local-runs/credential-hold previous-password
```

Use a new output directory each time. Each command starts a disposable Keycloak server, two realms and two business apps. In the first example the Reports client policy changes, both Reports checks are renewed and the guarded switch is followed by four fresh browser checks. In the second example Ben tries to sign in with the password he still possesses after a rotation. The guard records the failure and reads back the enabled provider. Inspect `rehearsal.json` for the final state and `case-01/predictions.json` for the original observations. The output directory is never overwritten.

## Inspect the graph and reproduce the comparison

```sh
node recheck/inspect.mjs evaluation/recheck/runs/first/case-01/recheck.rl paths
node recheck/inspect.mjs evaluation/recheck/runs/first/case-01/recheck.rl receipts
node recheck/run.mjs heldout local-runs/maintenance-replication
```

The inspector opens the selected native database read-only in a new process. The first command traverses `MaintenanceEvent → changed object ← Policy`. The second follows each recheck decision to the actual observation it uses. A retained receipt belongs to the earlier snapshot. An affected check skipped after another pair already blocked has no observation. Each case has its own database.

The browser inspector runs the two queries in a dedicated worker using the official Relate WebAssembly engine. Its input contains nodes and edges exported from each native file with only the fields required for these queries. For each case and query the browser compares its ordered result with a SHA-256 recorded directly from the native database. Open `query.html` in the replay server or use the hosted page. [Browser query](https://flutternewie.github.io/exitgraph-relate/query.html?case=h06) · [Published results](results.md) · [Official browser API](https://relatedb.ai/docs/guides/embed/browser/)

To rebuild the prebuilt viewer, install the root dependencies above, then run these commands. The build exports the archived databases again and copies the pinned engine and its license notices beside the worker.

```sh
npm ci --prefix web
npm run build --prefix web
npm run replay
```

The evaluation runner verifies the implementation and case hashes, gives three methods the same facts and browser capability, and persists their independent decisions. After that, the evaluation fixture disables the provider even for predicted failures to establish ground truth in four new browsers. The guarded command above stops on a failed or unresolved preflight. Read the exact comparison conditions in the [prospective protocol](protocol.md). Previous first-time cutover results are in the [original evaluation](../results.md).

Reuse requires a single uninterrupted, exclusively owned laboratory session, a complete change journal, matching supported source projections, and positive evidence younger than 15 minutes. These assumptions restrict reuse to this rehearsal. A real operator has yet to validate the workflow against an independently managed staging service.
