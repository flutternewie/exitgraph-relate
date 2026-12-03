# ExitGraph

Before switching off a Keycloak login provider, find out whether the same people will reach the same application accounts and still be able to do their jobs. ExitGraph joins read-only Keycloak configuration to app-owned account mappings in **Relate**, proposes a change order, then checks it in real browsers.

The recorded rehearsal starts with Ada approving a project through the existing broker. Her open session still approves after a test cutover. A fresh login fails. After enrolling a local password, both people keep their accounts and required actions in both apps, and the forbidden actions return 403. The public interface replays a synthetic run. Live changes target only a newly created local laboratory.

[Open the public replay](https://flutternewie.github.io/exitgraph-relate/) · [Watch the 95-second film](https://flutternewie.github.io/exitgraph-relate/film/) · [Read the evidence](evaluation/results.md)

**Something changed after the rehearsal. Who needs to sign in again?** The maintenance viewer lets you follow a changed credential, OIDC client, or realm setting to the affected person and app. Select a person and app, then open **Inspect browser evidence** to see the original and post-change observations. Run the actual Cypher in your browser and compare the result with the native case file. [Explore the maintenance cases](https://flutternewie.github.io/exitgraph-relate/recheck.html) · [Run a query](https://flutternewie.github.io/exitgraph-relate/query.html?case=h06) · [Reproduce the comparison](evaluation/recheck/README.md)

Across the eight sealed maintenance cases, the full runbook needed 22 new preflight sign-ins, the change-aware table 17 and ExitGraph 17. All three blocked four unsafe changes and approved four safe ones. Three scenarios repeated development recipes. The counts for the five new combinations were 13, 12 and 12. [Watch the 108-second maintenance film](https://flutternewie.github.io/exitgraph-relate/maintenance-film/) · [Read the measurements and limitations](evaluation/recheck/results.md) · [Independent clean reproduction](evaluation/recheck/independent.md)

## Try the saved run

With Node 22.13 or later installed, run the following in this repository. The viewer is prebuilt and includes its fonts.

```sh
npm run replay
```

Open **http://127.0.0.1:4173**. Select a stage, inspect the relationship path, open an application check, and inspect its original HTTP receipts. The evidence panel includes the query and allowlisted source fields. A run file can also be opened locally in the viewer.

## Inspect the actual Relate file

```sh
npm ci
npm run inspect
npm run inspect -- evidence/exitgraph.rl impact
npm run inspect -- evidence/exitgraph.rl plan
npm run inspect -- evidence/exitgraph.rl evidence
```

The first command installs the pinned native Node binding. The inspector opens the shipped single-file database read-only in a **new process**. The summary lists snapshot IDs and configuration digests. For other views, the default is the latest snapshot. An optional final argument selects a snapshot by ID. The evidence view includes the recorded phases, accounts, protected actions and browser observations. Source projections are available in the `sources` view. [Single-file storage](https://relatedb.ai/docs/guides/storage/choose-a-store-layout/) · [Official Node client](https://relatedb.ai/docs/guides/embed/node/)

## Run a new experiment

Use Node 22.13+ with built-in SQLite, JDK 21, `unzip`, and an installed Chromium or Chrome. The reference run used macOS arm64, Node 25.9.0, OpenJDK 21.0.9 and Chrome 158.0.8127.107. On macOS the launcher recognizes Google Chrome and Android Studio's bundled JDK. For other installations set `JAVA_HOME` and `EXITGRAPH_CHROMIUM` to their installed locations. The first install needs network access for public packages and the SHA-256-verified Keycloak 26.8.2 distribution (about 166 MB). Local bindings and browser processes must be allowed. See the [laboratory instructions](lab/README.md).

```sh
npm ci
npm ci --prefix lab
node lab/install.mjs
npm test
npm run lab -- demo local-runs/first
npm run inspect -- local-runs/first/exitgraph.rl
npm run replay -- local-runs/first/report.json
```

Use a new output directory on each run. Stop a previous viewer on port 4173 before starting another. The demo prints `Rehearsal: UNSAFE guard: true final: SAFE` in the supported reference environment. It boots two Keycloak realms and two HTTP applications, generates disposable credentials, calls the protected endpoints and saves a **new** graph, report and evidence ledger. Every launch uses a new Keycloak database and application databases. The distribution ZIP may be cached. Ports, identifiers, revision numbers and times vary. No external API key is needed.

For the same operation from the interface, start the local launcher after installing the dependencies above.

```sh
node scripts/local.mjs
```

Open **http://127.0.0.1:4174** and select **Run isolated test**. The viewer opens the new report on completion. The launcher binds only to loopback, checks the browser origin and a process-local token, and accepts one fixed synthetic job at a time. The public site serves only static files.

## What the four checks protect

| Person | App and resource | Required action | Forbidden action |
| --- | --- | --- | --- |
| Ada | Projects / Atlas migration | Approve | Archive |
| Ada | Reports / Quarterly access review | View | Publish |
| Ben | Projects / Atlas migration | View | Approve |
| Ben | Reports / Quarterly access review | Publish | Administer |

Project approvals and report publication update a real SQLite resource and increment its revision. A session supplies a verified issuer, subject and app-local account. A receipt must identify the requested action and resource. A denied operation must specifically report the server's role denial. Each comparison uses the same person's broker baseline **within that app**.

## Where Relate enters the decision

The collector reads realm and client settings, active claim mappers, authentication flows and execution requirements, account links, credential metadata, group memberships and effective roles. Application-owned mappings and the declared business policy carry distinct source labels. Partial reads, unsupported profiles and ambiguous evidence produce VERIFY. Bootstrap and read-only service accounts are separate. The graph retains allowlisted projections, timestamps, digests and observations. Password material, raw tokens and session cookies stay outside the evidence store.

A snapshot connects a person to sign-in routes, credentials and the retiring provider. It also connects that person to a policy, expected app account, resource and required/forbidden roles. The planner queries these edges for impacted pairs, current account bindings, effective roles, route dependencies and verification order. Each step names its prerequisites. Fresh browser observations attach to the relevant policy in the same file. The deterministic evaluator handles the conditions. A final cutover reads the current configuration again and requires matching, unexpired proof for each pair.

```cypher
MATCH (s:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:CAN_ATTEMPT]->(r:Route)-[:USES_PROVIDER]->(i:Provider)
MATCH (u)-[:MUST_RETAIN]->(p:Policy)-[:FOR_APP]->(a:App)
WHERE i.alias = $provider
RETURN u.name AS user, a.name AS app, r.name AS route, i.alias AS provider, p.allow AS requiredAction
ORDER BY user, app
```

The inspect command supplies the parameters. The shipped store is [evidence/exitgraph.rl](evidence/exitgraph.rl). [Query implementation](src/graph.mjs) · [Ledger and checksums](evidence/index.json)

## Read the decisions

- **BLOCK** identifies a confirmed configuration conflict or a rejected access check.
- **VERIFY** identifies missing or stale evidence, an unsupported configuration, or a cutover still waiting for its post-change test. An eligible preflight is logged as READY.
- **PASS** describes the named, observed phase. Final post-change PASS requires four fresh local logins and verified business responses after the switch.
- **WAIT** is exercised in explicit time-dependent model tests. The shipped Keycloak experiment has no artificial waiting period.

The supported mutation is setting one prelinked OIDC provider's `enabled` flag to false in the disposable realm. Both federated identities are read back. The alternative is a one-factor local password submitted to the expected realm in an empty browser. The app uses authorization code, PKCE S256, state, nonce, signed ID token validation and `auth_time`. No higher assurance is inferred from an unused factor. Custom flows, additional factors or unsupported bindings require separate verification. Shared custody, cycles and one-time factors have labeled model coverage. The observed results concern these app accounts and actions. Existing-session revocation, general SaaS discovery and production writes are outside this profile.

## Repeat the comparison

```sh
npm run lab -- evaluate local-runs/holdout
```

The runner verifies the evaluation input and implementation digests. It saves pre-change predictions before disabling the broker for the independent oracle. Replays of the frozen cases are replications. The original held-out cases contained five unsafe changes. Both methods blocked all five with zero additional preflight logins. The development set includes a safe change completed by both methods. [Preregistered protocol](evaluation/protocol.md) · [Measurements and limitations](evaluation/results.md) · [First attempts](evaluation/runs/holdout-first/summary.json) · [Public sources](evaluation/cases/sources.md)

All application code, fixtures and screen recordings were created for this entry. Codex assisted with implementation, verification and writing. The running product uses deterministic code and needs no LLM. [Tools and asset credits](NOTICE.md) · [Submission materials](submission/devpost.md)
