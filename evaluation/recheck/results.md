# Which sign-ins did maintenance invalidate?

**All three methods approved four safe changes and blocked four unsafe changes.** ExitGraph used 17 fresh preflight browser contexts after maintenance. The conventional whole-scope runbook used 22. An equally informed checklist that tracked dependencies in a table also used 17. The five saved calls show the benefit of scoping a repeat rehearsal. An efficiency advantage from using a graph over the change-aware table remains unproven. [Frozen protocol](protocol.md) · [Unedited first-run summary](runs/first/summary.json)

| First-run measurement | Whole-scope runbook | Change-aware table | ExitGraph |
| --- | ---: | ---: | ---: |
| Fresh post-maintenance preflight contexts | 22 | 17 | 17 |
| Automated credential submissions during these checks | 22 | 17 | 17 |
| Unsafe changes approved | 0/4 | 0/4 | 0/4 |
| Safe changes approved | 4/4 | 4/4 | 4/4 |
| Safe changes held unnecessarily | 0/4 | 0/4 | 0/4 |
| Indeterminate decisions | 0/8 | 0/8 | 0/8 |
| Total equivalent browser contexts, including shared work | 118 | 113 | 113 |
| Automated preflight time, all cases | 5.451 s | 4.183 s | 4.432 s |

All arms began with 32 broker references and 32 local checks gathered before maintenance. The independent oracle used 32 further fresh contexts after the switch. Those 96 contexts were shared. With 56 separately executed preflight checks, the runner opened 152 browser contexts. Counting the common work in each arm gives 118 versus 113, a reduction of 5/118. The larger reduction of 5/22 refers specifically to the post-maintenance preflight. The timing includes the graph build for ExitGraph. It measures automation on one host. Operator effort and human time savings have yet to be measured.

## Which cases were actually new?

The independent case author received the scope and fixture schema before seeing the implementation or development cases. The eight sealed recipes included three exact matches to development when compared after the run. Cases h01, h04 and h08 remain in the original reported denominator and are identified below. Four of the five calls saved came from these repeats. [Development recipes](cases/development.json) · [Committed evaluation recipes](cases/heldout.json) · [Implementation and input seal](freeze.json)

| Case | Changes before cutover | Oracle | Full | Table | Graph | Development overlap |
| --- | --- | --- | ---: | ---: | ---: | --- |
| h01 | Reports client policy | Safe | 4 | 2 | 2 | Exact repeat |
| h02 | Realm policy, Ada retained her previous password, Projects client policy | Unsafe | 1 | 1 | 1 | New sequence |
| h03 | Ben retained his previous password, Ada received her new one | Unsafe | 3 | 3 | 3 | New sequence |
| h04 | Ada received her new password | Safe | 4 | 2 | 2 | Exact repeat |
| h05 | Ben received his new password, Reports client policy, Ada retained her previous password | Unsafe | 1 | 1 | 1 | New sequence |
| h06 | Projects client policy, Ben received his new password | Safe | 4 | 3 | 3 | New sequence |
| h07 | Ada received her new password, realm policy, Ben received his new password | Safe | 4 | 4 | 4 | New sequence |
| h08 | Ben retained his previous password | Unsafe | 1 | 1 | 1 | Exact repeat |
| **Five new sequences** | **Two safe, three unsafe** | | **13** | **12** | **12** | |

The credential-holder descriptions explain the fixtures in hindsight. The methods had the same maintenance types and targets, snapshots and earlier receipts. They learned possession only by requesting a fresh browser sign-in. Both checklists could prioritize affected pairs and stop at a failure. The changes to client and realm policy used past `notBefore` values. The tested failures arose from a person holding the previous credential.

## What Relate contributes

Case h06 shows how two changes intersect. The Projects client touches Ada/Projects and Ben/Projects. Ben’s password touches Ben/Projects and Ben/Reports. Three unique checks cover those four paths. Ada/Reports retains its original timestamp and digest. Her fresh post-change request still reached the expected resource and the app returned 403 for publish. The same native database lets a reviewer trace each decision to the exact observation used, including the absence of a new observation after an early stop. Across the eight files, 36 event paths produced 32 pair decisions and 24 links to original or renewed receipts. [Inspect h06](https://flutternewie.github.io/exitgraph-relate/recheck.html?case=h06) · [Run its actual Cypher in the browser](https://flutternewie.github.io/exitgraph-relate/query.html?case=h06) · [Native file](runs/first/case-06/recheck.rl)

The public query reader uses the official Relate WebAssembly package to execute the same path and receipt queries on nodes and edges exported from each native case file. The browser hashes the ordered output and checks it against the native query result. The full source database, input hashes, query parameters and local reader are available for independent inspection. [Browser export](../../recheck/browser-export.mjs) · [Native inspector](../../recheck/inspect.mjs)

Chrome executed both queries for all eight case files. All 36 returned dependency rows and 32 decision/receipt rows matched their native results. The browser test also exercised small screens and recovery from a mismatching digest or a missing engine. A signed-out browser verified the live site, the h06 graph, and the 107.56-second English film with 13 caption cues. The public evidence scan examined 31 native files, including 13 from this release. [Viewer checks](viewer-verification.json) · [Signed-out publication check](publication.json) · [Evidence audit](audit.json)

## Reproduction and gates

An internal evaluator cloned the frozen revision into a fresh directory on the same Mac, installed dependencies using empty npm caches, downloaded the checksummed Keycloak distribution, ran 14 original and six maintenance tests, and repeated all eight cases. Every preflight decision, per-case call count and post-change user–app outcome matched. The clean cohort reached its summary in 58.511 seconds. A new run of each ordinary guarded command also confirmed that a blocked change left the provider enabled, and an approved change disabled it and passed four post-change checks. Only the benchmark fixture forces a blocked switch to establish truth. [Independent review](independent.md) · [Reproduction measurements](clean.json) · [Guarded change](runs/guarded-change/rehearsal.json) · [Guarded hold](runs/guarded-hold/rehearsal.json)

| Criterion | Finding |
| --- | --- |
| A, reproduce an actual access problem | Passed in the original release. A public loss of access through an external sign-in service inspired the Keycloak analogue. The maintenance recipes are synthetic. |
| B, improve on the existing procedure | The original first-cutover benchmark found a tie. The new repeat-rehearsal workflow passed its prospective comparison to whole-scope rechecking. It failed the separate superiority test against the informed table. |
| C, demonstrate unseen settings and clean reproduction | The original held-out set had no safe changes. The second experiment reproduced both classes among five distinct maintenance sequences. Three additional evaluation recipes repeated development. The environment check covers one OS and one host. |

The profile covers two people, two apps, one retiring provider, one-factor local passwords and an uninterrupted, exclusively owned lab session. The independent verifier and implementation group share a workspace. The selected scenarios and four unsafe outcomes cannot establish a production false-approval rate. An outside IAM operator has yet to complete a staging cutover with their own client mappings. [Original gates and receipts](../results.md) · [Competitive assessment](competition.md)
