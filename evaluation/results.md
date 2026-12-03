# Evaluation results

The retained application session approved a project while the same person could no longer sign in from a fresh browser. The preflight detected the missing local password before the provider changed. A conventional checklist detected the same problem. The held-out experiment did not demonstrate an efficiency advantage.

| Preregistered gate | Outcome | Evidence |
| --- | --- | --- |
| A. Public operational problem and real access failure | **Pass** | Planapple documented users losing the Twitter sign-in route and described direct sign-in for users with existing local passwords. In our analogous Keycloak fixture, Ada had no local password. ExitGraph issued BLOCK before the switch. Both of Ada’s fresh app logins then failed, while her retained Projects session still approved. |
| B. Improvement over conventional checks | **Fail** | Both methods blocked all five unsafe held-out changes from the same settings. Neither needed an additional preflight browser context. The specified primary metric tied. |
| C. Frozen unseen inputs and clean reproduction | **Fail** | Both methods agreed with the independent oracle on all five new combinations. The sealed set contained zero safe changes. The preregistered requirement for both outcomes was unmet. An independent clean installation and the repaired safe demonstration succeeded. |

The original service, users and recovery workflow were not tested. The experiment reproduces the operational split between people who can sign in directly and those who need a replacement or recovery step. Keycloak operator reports and Cryptomator Hub documentation also motivate the per-user link discovery and app identity checks. [Source correspondence](cases/sources.md)

## First held-out comparison

Evaluation inputs were authored separately before the reviewer saw the development code or predictions. The implementation was frozen at `b65259f777fb92d417b3b38bb0cd522d98139813`. Its 29-file digest and the input bytes were checked before execution. The comparison alternated arm order. Both arms read the same settings, used the same scope, and could stop after proving a blocking prerequisite. Both independently performed any needed preflight logins. The post-change oracle used a separate implementation and actually tried every scoped pair. [Freeze manifest](freeze.json) · [Protocol](protocol.md) · [First summary](runs/holdout-first/summary.json)

| Across five held-out changes | ExitGraph | Conventional checklist |
| --- | ---: | ---: |
| Unsafe changes incorrectly passed | 0 / 5 | 0 / 5 |
| Safe changes held unnecessarily | N/A (0 safe) | N/A (0 safe) |
| Indeterminate preflight decisions | 0 / 5 | 0 / 5 |
| Verified safe completions | 0 (0 eligible) | 0 (0 eligible) |
| Additional preflight browser contexts | 0 | 0 |
| Additional scripted password confirmations | 0 | 0 |
| Human confirmations during scripted evaluation | 0 | 0 |
| Summed measured preflight time, milliseconds | 114 | 0 after per-case rounding |

The common cost was 20 fresh broker baselines and 20 fresh post-change contexts. Fifteen of the twenty post-change pairs failed their contract. The other five still worked. The checklist spent less than half a millisecond per case at the timer’s reporting precision. ExitGraph’s timer includes graph ingestion and queries. The two strategies share validation logic; the checklist reads settings directly and the product traverses the persisted graph. These times cover automated preflight after collection. No manual labor was timed. [Raw predictions and receipts](runs/holdout-first)

## Safe and unsafe development controls

The first development comparison had four unsafe changes and one safe change. Both procedures blocked all four problems and completed the safe change after four fresh preflight contexts each. For the five cases combined, the graph arm took 1,132 ms and the checklist 1,051 ms after collection. Both used 20 shared broker baselines and 20 shared post-change contexts. Account swaps, lost required roles and newly granted forbidden roles were injected separately from the IdP flag. The original run predates the final evidence-reading fixes. Its results and its subsequent regression run have separate directories. [Original development results](runs/development-first/summary.json) · [Regression results](runs/development-regression/summary.json)

In the released rehearsal, the graph identified Ada’s two affected user–app pairs before the switch. While the provider was off for the first time, Ben could sign in locally in both apps and Ada could not. After enrolling Ada’s password the verifier checked all four pairs again, re-read the settings, disabled the provider and verified the original business contracts. All four forbidden actions returned an application-specific role denial. The source and application snapshots had matching hashes across the pre-change guard. Every reported post-change result is scoped to the two original people and two applications. [Release evidence](runs/demo/observations.json)

## Counterexamples, fixes and reproducibility

The labeled model cases cover shared dependencies, unsupported cycles, factor conjunctions, a two-factor policy applied to a real one-factor observation, expiration, changed configuration, out-of-order cutover, and modeled waiting and consumption. The time-dependent and shared-vault facts are synthetic. No TOTP or passkey enrollment is claimed. Run `node scripts/model.mjs` to evaluate these examples against the original observation time. [Inputs](cases/model.json) · [Recorded outputs](runs/model.json)

Internal review found malformed or contradictory receipts could pass, ambiguous duplicates were accepted, and authenticator projections were enriched after their digest was computed. The decision and oracle now check complete server receipts, the actual denial cause, exact freshness and integer authentication time, as well as uniqueness. Each source projection is captured before enrichment. The first store and reports remain under pre-review-demo, and first development outputs remain separate from regression evidence. The release store reopens with 491 nodes, 735 relationships and 21 observations, including the retained session. All 152 successful source projections match their stored hashes. [Original review run](runs/pre-review-demo) · [Independent review](independent-review.md)

A separate checkout on the same macOS machine downloaded fresh npm dependencies and the verified Keycloak distribution into empty caches. A new realm, H2 database, two application databases and Relate file produced UNSAFE for the blocked rehearsal and SAFE after the repair. The second database reopened in another process. Node, JDK and Chrome were system prerequisites shared between runs. Independent operating-system coverage and a human-run comparison remain untested. [Clean installation record](runs/clean-reproduction.json)
