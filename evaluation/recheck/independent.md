# Independent clean reproduction

On 3 December 2026 I reproduced all eight sealed maintenance cases on the original Mac from a fresh clone. All three methods approved the four safe cases and blocked the four unsafe cases. ExitGraph and the change-aware checklist made identical per-pair decisions and each opened 17 new preflight browser contexts. The whole-scope checklist opened 22. Four of the five saved checks came from cases that also appeared in development. [Machine-readable checks and digests](clean.json) · [First recording](runs/first/summary.json)

## What was independent

I authored the eight recipes from the fixture schema before reading the product code, development cases or method outputs. I sent their count and SHA-256 before the implementation freeze. I then returned as the internal reproducer. Both recordings used the same host and system Chrome. The clean run created its own dependency caches, verified a fresh 173,780,410-byte Keycloak download, and created new realms, databases, credentials and browser contexts. The two unit groups passed 14/14 and 6/6. The unit tests use the bundled original evidence as a fixture. The measured cohort created eight new native stores. [Freeze](freeze.json) · [Maintenance protocol](protocol.md)

Matching ordered operation lists after unsealing showed that h01, h04 and h08 exactly repeat the development client refresh, credential renewal and stale-holder cases, respectively. The five distinct recipes were h02, h03, h05, h06 and h07. Both runs classified two of these safe and three unsafe. Whole-scope used 13 checks on those five. Each scoped method used 12. The eight-case correctness and reproduction criteria were met. Evidence for correctness on unseen configurations covers the five distinct recipes. This subset comparison was made after the first run. [Development recipes](cases/development.json) · [Sealed recipes](cases/heldout.json)

## Accuracy and costs

| Method | New preflight checks in each run | False approvals | Safe completions | Unresolved | First automated preflight | Clean automated preflight |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Whole-scope checklist | 22 | 0 | 4 | 0 | 5.451 s | 4.905 s |
| Change-aware checklist | 17 | 0 | 4 | 0 | 4.183 s | 3.857 s |
| ExitGraph | 17 | 0 | 4 | 0 | 4.432 s | 4.184 s |

Each preflight context required one password submission. The methods shared 32 broker logins, 32 initial local logins and 32 fresh post-switch checks in each recording. The first run took 60.760 s from startup to summary generation and the clean run took 58.511 s. These wall times include server startup and exclude downloading and final teardown. The protocol’s strict comparison passes against whole-scope and fails against the equally informed change-aware checklist. The graph supplies auditable paths and receipt ownership. The recorded timings measure automated execution on this Mac. [Measurements by case and method](clean.json)

## Receipt ownership and operator guards

I reopened all 16 native stores read-only, ran both inspector views and independently joined each selected observation back to its owning snapshot, person and application. Each run contained 36 event-to-policy paths and 32 pair decisions. Seven retained receipts carried the earlier observation time, case epoch and settings digest. Seventeen rechecks linked to fresh observations under the maintenance snapshot. Eight reruns were skipped after a block and had zero evidence links. Every linked browser record belonged to the same user and app as its decision. Each successful login preserved the broker issuer, subject and app-specific account. I also checked the actual resource, allowed action, denied action and server response. [Ownership query and counts](clean.json) · [Native evidence](runs/first)

The three methods generated 56 distinct preflight observations in each run. I checked their capture times and all 32 fresh post-switch records. The shortest gap between a persisted decision timestamp and the first post-switch observation was 250 ms in the first recording and 251 ms in the clean recording. The clean prediction file’s write time preceded every post-switch observation in each case. The runner awaits that write before calling the provider switch. [Frozen runner](../../recheck/run.mjs) · [Post-switch adjudication](../../src/oracle.mjs)

Both guarded commands were run afresh as separate processes. The Reports policy change renewed Ada’s and Ben’s Reports receipts, switched the provider off, confirmed its state and passed four new post-switch checks. When Ben held his previous password, the first Ben/Projects login was denied. The guard returned BLOCK, read back the provider enabled and performed zero post-switch checks. Both outcomes matched the archived operator commands. The eight-case evaluation deliberately switched even after BLOCK to establish ground truth. [Guarded switch](runs/guarded-change/rehearsal.json) · [Guarded block](runs/guarded-hold/rehearsal.json)

I found no critical or high-severity defect in the two documented operator paths or the observed ownership links. The evidence covers two users and two applications under an uninterrupted, exclusively owned fixture with a complete change journal. The review involved one internal evaluator. External operator usability, production safety and human time savings are unmeasured.

## Reproduction

From an empty directory, set `source_repo` to the local source repository. I used the installed Command Line Tools Git 2.50.1 on macOS 26.6.2 arm64, Node 25.9.0, npm 11.12.1, OpenJDK 21.0.9 and system Google Chrome 158.0.8127.107. The system Git shim requested Xcode license acceptance, so I selected the installed Git executable directly and put its directory first on PATH. npm fetched both lockfiles into new caches. [Runtime and lockfile digests](clean.json)

```sh
git clone --no-local --single-branch --branch feature/scoped-recheck "$source_repo" checkout
cd checkout
git checkout --detach aa9a7a0340095b6f705ba9ff35713c5ac704718a
npm ci --cache ../npm-root-cache --fetch-retries=0 --no-audit --no-fund
npm ci --prefix lab --cache ../npm-lab-cache --fetch-retries=0 --no-audit --no-fund
unset EXITGRAPH_KEYCLOAK_ARCHIVE
node lab/install.mjs
npm test
node --test recheck/checks.test.mjs
node recheck/run.mjs heldout ../cohort
node recheck/inspect.mjs ../cohort/case-01/recheck.rl paths
node recheck/inspect.mjs ../cohort/case-01/recheck.rl receipts
node recheck/run.mjs rehearse ../guard-ready changed-client
node recheck/run.mjs rehearse ../guard-block previous-password
```

The frozen commit predates publication of the first recording. Its inspector accepts each locally produced `../cohort/case-XX/recheck.rl`. The input and implementation digests matched the manifest, and the clean checkout’s tracked tree stayed clean. Run IDs, subjects, ports, timestamps and native file hashes vary across runs. Per-case hashes in the review identify the specific recordings audited. [Manifest](freeze.json) · [Reproduction evidence](clean.json)
