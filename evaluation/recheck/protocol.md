# Prospective second evaluation • maintenance between rehearsal and cutover

Registered on December 3, 2026 after v0.1.0 was released and before implementing the second experiment. The original gates, inputs and first results remain intact. This experiment asks a new operational question: after every scoped pair has already passed, which checks must be repeated when owned settings change before the cutover?

## Rehearsal

Use fresh Keycloak and two real applications. Start each case with four healthy broker references and four separately authenticated local user–app receipts. Count these eight contexts for every case. Record the old complete settings digest, app contracts, observed accounts, evidence timestamps, case epoch and journal revision. Then perform staged maintenance while legacy is still on.

A fixture writer can rotate a test person's local password, revise one client's not-before policy to a past epoch, or revise the realm's not-before policy to a past epoch. The person may possess the updated or the previous legitimate password. The methods see the same journal listing only kind and target, the same two read-only snapshots, the same authentic receipts and the same browser capability. They never receive the holder state or the case recipe. Both forms of credential delivery look like a rotation in the journal. The experiment makes no claim about revocation of old tokens.

## Compared methods

1. The conventional whole-scope runbook recollects settings and repeats all four current fresh local checks after recorded or observed drift. It may prioritize impacted pairs and stop on the first confirmed failure. With no drift it can use current, complete receipts.
2. The change-aware checklist independently maps events to a person's two apps, an app's two people, or the entire realm using ordinary tabular data. It can keep identical, valid evidence for untouched pairs.
3. ExitGraph joins real user, app and scope dependencies in the persistent Relate store to the changed objects. Its recheck plan is read back from Cypher. It applies the same evidence validity criteria as the other arms.

All arms check conclusive static conflicts and can stop early. Order affected pairs first, user then app, followed by unaffected pairs. Rotate execution order across cases. Do not share new browser observations between arms. Keep the original time and digest on retained receipts. Keep records separate for checks planned, executed, retained, and skipped after an early stop.

Reuse is limited to the same uninterrupted, exclusively owned lab case, the pinned v0.1 authentication/app profile, fresh successful receipts under 15 minutes old and a complete, contiguous change journal. An unknown or unexplained settings edit cannot preserve a prior receipt. Incomplete collection, broken journal continuity, ambiguous records or unexpectedly changed scope cannot authorize a switch. Re-read configuration and journal at the acceptance boundary. A different realm or run is a new starting point.

## Oracle, costs and criteria

Persist each method’s decision before acquiring truth. The fixture-only oracle disables legacy even for predicted failures and performs four fresh local logins plus protected business actions, using the separate v0.1 oracle. Check the switch and retained links by readback. A post-change PASS is always a fresh observation for that user and app.

The primary metric is the number of newly opened preflight browser contexts after maintenance, summed over all eight cases. Report each arm, per-case values, confirmation counts, false approvals, safe completions, indeterminate outcomes, common setup and post-change cost, and automated elapsed times. Compare two claims separately. A benefit over the whole-scope runbook requires strictly fewer calls without a false approval, increased indeterminacy or fewer safe completions. A claim of superiority over an equally informed change-aware checklist must independently meet the same rule against that checklist. A tie fails that superiority claim. The common startup cost of this repeat-rehearsal workflow is visible and does not apply to a first-ever cutover.

An internal evaluator, given only the fixture schema, constructs eight maintenance sequences expected to include four safe and four unsafe outcomes, with failures across both users and overlapping scopes. Independent truth is set by real post-change outcomes, not by this sampling intent. Freeze implementation and input SHA-256 before opening the cases. Correctness on the new cohort requires exact decisions for both outcome classes, the original first attempts preserved, and a clean reproduction on a separate checkout. Retests after a fix are regression runs. This small, deliberately stratified sample cannot estimate success rates in production. There is no human usability or time-savings measurement.
