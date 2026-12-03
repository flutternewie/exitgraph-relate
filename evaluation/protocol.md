# Evaluation protocol • version 1

Frozen before implementation, 2026-12-03 (Korea). Record substantive amendments with date, reason, and which outcomes had already been seen. Preserve first attempts.

## Claim and population

In one disposable Keycloak realm, change only the enabled flag of an existing OIDC broker, legacy, from true to false. Keep both federated links. Test two synthetic people, ada and ben, in two relying parties, projects and reports. Freeze each app's expected internal account, resource, allowed action, forbidden action, and minimum strength before making fixture changes. Baseline identity comes from a real broker login in each app. Use an individually completed local password login as the supported replacement. A required second factor with insufficient proof cannot pass. No runtime LLM or paid service is required.

## Case partitions

Development includes the broker-only user, a safe cutover, account remapping, lost and expanded permissions, and a retained application session. Small deterministic model cases cover AND/OR, common dependencies, dependency cycles, stale evidence, unsupported policies, timing and consumable inputs. Label model results separately. The independent author receives only the case schema, supported scope and lab identities. Freeze evaluation input bytes and the implementation commit before reading or executing those cases. This is an internal split in a shared workspace. Changes made after first evaluation must retain the original results and count affected inputs as regression tests.

## Independent oracle

Obtain a fresh broker baseline per person and app before introducing case-specific changes. In the disposable lab only, deliberately enact the proposed change for the oracle, including a change the product would refuse. Open an empty browser context per pair, follow the local authentication route, and invoke both protected actions. Compare verified issuer and subject *within that app*, internal account, resource, expected action response, forbidden response, minimum strength and authentication time against the baseline and policy. A real rejection is an unsafe outcome. Missing telemetry, setup faults and timeouts are indeterminate. Do not read product predictions to generate truth. Preserve preflight predictions before oracle calls. A cached app session is a separate observation.

## Strategies and accounting

Both methods receive identical policy, broker baselines, read-only settings, app configuration, and access to the same fresh-browser probe. Neither receives oracle results, the case recipe or the other method's new probes. Each independently executes its requested probes against the same settings before cutover. All four pairs must be checked before either can recommend proceeding. Both may stop at the first confirmed blocking configuration or failed check. The conventional runbook checks settings (including credential presence, account mapping and effective access), then uses stable person/app order. ExitGraph can use graph dependencies to establish a blocking prerequisite and order outstanding checks. Both can reject a conclusive configuration gap without additional login. Never equate a listed credential with successful use. The identical post-change oracle is a separately reported cost.

Primary metric is total fresh preflight browser contexts required for a decision over the frozen evaluation cases, paired by case. Also report mistaken approvals of unsafe cases, unnecessary holds on safe cases, indeterminate decision rate, safely completed changes, browser contexts, scripted user interactions when measurable, human confirmations and observed wall-clock durations. Report denominators and ties. Time is automated elapsed time on a shared machine. Do not infer human time savings. When both methods are eligible, a safe completion requires an affirmative recommendation followed by a successful actual post-change oracle for all four pairs.

## Passing gates

- A requires a linked primary public user report or documented operational problem, a meaningful stated correspondence, a pre-change detection, and a real failing oracle in the analogous lab case. Identify adaptations and distinguish a partial reproduction from a reproduction of the original incident.
- B requires strictly fewer primary-metric calls on the evaluation split, with no increase in false approvals or unnecessary holds and no decrease in verified safe completions. An unresolved case cannot establish a safe completion. Ties or a regression fail this gate.
- C requires distinct, independently authored configurations, frozen inputs and implementation, preserved first outputs, correct resolved predictions on the initial evaluation with at least one safe and one unsafe outcome, and reproduction from the documented setup in a fresh checkout with new runtime state and a process-reopened Relate store. Report separately any package or browser caches used.

Record passing, failing, unexecuted and insufficient evidence separately. P0 covers erroneous safe conclusions, authorization bypass, sensitive disclosure or data corruption. P1 covers the core flow or clean reproduction failing. Resolve and retest where possible while preserving first measurements.
