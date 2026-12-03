# Independent verification

An evaluator authored the held-out inputs from the case interface, before seeing development cases, the implementation, or predictions. The evaluator and implementation authors shared a workspace. The recorded SHA-256 of the input file is `613bcb32319ab5de06fbb648a7137e0864cfe9fbdac9f4f6f98f7ba5520fb87f`.

## First demonstration

I opened the saved Relate store read-only in a separate Node process. Its four snapshots contained 458 nodes and 702 relationships. The recorded broker switch values were on, off, on, off. In the first off state, both fresh local sign-ins for Ada failed. Her existing Project Desk session still returned 200 for approve and 403 for archive. After password enrollment, all four user–application pairs matched the original issuer, subject, internal account and resource. The four required operations succeeded and all four prohibited operations returned a server-confirmed `role_denied` response.

I checked the raw action receipts, the route, freshness, recorded authentication time and policy directly against the baseline in `observations.json`. Both broker and local probes create empty Playwright contexts. The lab submits a password form to the chosen realm, and its relying application validates the OIDC authorization-code exchange and the signed ID token. Retained sessions have a separate freshness flag. The scenario is confined to generated realms and accounts on loopback.

I inspected 120 projected source records and 20 browser observations from the first store. I found no values matching the tested JWT, bearer credential, private key or callback-secret patterns, and no populated password or token fields. The store intentionally retains synthetic subject IDs and account mappings.

## Review findings

| Priority | Observation | Verification |
| --- | --- | --- |
| P0 | Both decision implementations accepted summary status codes after a recorded action receipt was removed or contradicted. The post-change oracle also accepted a malformed authentication time. | Six independent corruptions of a successful demo result now produce `VERIFY` and `INDETERMINATE`. The original record still passes. |
| P0 | Truthy strings marked as fresh or logged in, and duplicate contradictory observations for one pair, could pass evaluation of stored records. | Malformed flags or reason codes and conflicting records now give `VERIFY` or `INDETERMINATE`. The cutover guard accepts the intact four-pair proof and refuses the same set with a second conflicting observation. |
| P1 | Eight of the first store’s 120 source values had hashes that disagreed with the persisted JSON. The collector enriched authentication flow entries after hashing them. | The collector now preserves the original projection. All 152 source records in the release demo and all 570 across the held-out case stores match their saved hashes. |
| P1 | Comparing Git HEAD with a frozen commit alone could mislabel modified implementation files as the first candidate. | I recalculated all 29 file hashes and the aggregate manifest hash. They matched the freeze and the first-attempt environment record. |

## Held-out cases

Each case starts from the same broker baseline. I selected the placements below to exercise interactions between credentials, account links and per-application access. All five configurations are distinct from the development inputs after removing the case ID.

| Input | Reason for its placement |
| --- | --- |
| h17 | Combine an account change behind a missing login route with an extra permission for another person in the other app. |
| h29 | With both local routes available, put opposing role changes in the same app and move one account in the other app. |
| h41 | Reverse which person has a local login and place the two users’ changes in the same app. |
| h53 | Remove both local login routes and stage one role change downstream, where a fresh browser cannot observe it. |
| h67 | Combine an account change and a required-role loss in one user–app pair. Change the other app for that person and leave the second person as a comparison. |

I checked all 20 broker and 20 post-change browser observations against the app policy, independently of the decision functions. All 20 broker baselines passed. After cutover, 15 pairs broke their contract and five retained access. There were eight rejected logins, three changed accounts, two lost required operations and three newly permitted forbidden operations. One pair had both an account and a role change. I also matched the browser records to all five reopened Relate stores, checked the two federated links on each side of the switch, and verified that saved pre-change predictions preceded the post-change evidence in every case. The stores contain two references to each baseline observation, one under each relevant snapshot. Those copies count as a single browser context.

The post-change observations classified all five cases as unsafe. Both approaches blocked all five without additional preflight logins. Gate A has a documented real-world counterpart and a confirmed lab failure. Gate B fails its strict reduction criterion. Gate C requires a safe held-out outcome as well as an unsafe one. I selected challenge combinations and omitted a clean positive control. The development control and repaired demo establish a working safe path separately. This holdout cannot estimate how often the graph would approve safe changes or incorrectly hold them. [First-attempt measurements](runs/holdout-first/summary.json) · [Problem sources](cases/sources.md)

## Clean checkout

I cloned commit `48763e3f3cab0795cdb717894f3f2011f7ade7b8` into an empty directory. The two README installs populated an initially empty npm cache, and the lab installer fetched the 173,780,410-byte Keycloak ZIP into a new distribution cache. Its SHA-256 matched the pinned value. I used the host’s installed Node 25.9.0, OpenJDK 21.0.9 and Chrome 158.0.8127.107. The system Git shim was blocked by an unaccepted Xcode license, so I used GitHub Desktop’s Git. The first npm invocation hit the shell’s DNS restriction. The same install command succeeded with network access. These were environment constraints on the shared macOS host.

All 14 tests passed. The documented demo created run `demo-f8eb0852-913` in a new realm and completed in **28.656 seconds** including startup and shutdown. The broker-only rehearsal gave `UNSAFE`. Its two fresh Ada sign-ins were rejected while the held Project Desk session could still approve. Four new preflight contexts after enrollment satisfied the configuration guard. Four more fresh post-change contexts verified the same issuer, subject, app account, resource and allowed and forbidden actions. The two allowed writes each incremented the SQLite resource revision by one. There were 16 fresh contexts over all phases, including the four shared broker baselines.

In separate Node processes I reopened both the shipped Relate file and the file created by this checkout. Their file hashes and realm IDs differed. Each contained four snapshots, 491 nodes, 735 relationships and 152 source records whose hashes matched the stored values. I opened the new saved report in Chrome through the README replay launcher on a separate loopback port. The access tab contained four rows. Ada’s expanded Projects verification showed approve 200 and archive 403, and the evidence tab identified the new run and its 38 final-stage sources. I then stopped the viewer. [Machine-readable reproduction record](runs/clean-reproduction.json)

The reviewed runtime has no outstanding P0 or P1 finding from the checks above. Five links to submission and evaluation files were pending at the interim packaging commit used for the clean run. All ten relative README links resolve in the completed release working tree. The measured failure of gates B and C remains independent of this successful reproduction.
