# ExitGraph

**Tagline.** Before retiring a login provider, verify that each person keeps the same app account, the actions they need and the restrictions they had.

**Repository and setup.** [Source and judge instructions](https://github.com/flutternewie/exitgraph-relate)

**Working demo.** [Follow two overlapping changes](https://flutternewie.github.io/exitgraph-relate/recheck.html?case=h06) · [Run the actual Cypher](https://flutternewie.github.io/exitgraph-relate/query.html?case=h06) · [First provider cutover](https://flutternewie.github.io/exitgraph-relate/)

**Demo video.** [Watch the 108-second English demonstration](https://flutternewie.github.io/exitgraph-relate/maintenance-film/)

## What inspired us

When Planapple lost its Twitter sign-in method, customers who already had a local password could sign in immediately. Others needed recovery. A Keycloak operator faces a related question before turning an old provider off. An existing session can still open an app, while a new sign-in fails or reaches an account with different access. [Planapple support notice](https://planapple.uservoice.com/knowledgebase/articles/2003827-what-happened-to-twitter-login) · [Keycloak operator report](https://forum.keycloak.org/t/how-to-find-all-users-linked-to-identity-providers-using-kcadm/27089)

## What it does

Open the recorded legacy-provider cutover and follow Ada through Projects and Reports. In our first rehearsal her open session could approve the Atlas project, but fresh sign-ins failed in both apps. ExitGraph caught her missing replacement before the switch. Once her local password was enrolled, four fresh sign-ins verified the original accounts, resources and actions. The application servers still rejected every forbidden action. The local launcher runs this whole experiment in a new disposable environment.

If something changes between rehearsal and cutover, the operator can see exactly who must sign in again. In one case the Projects client changed and Ben received a new password. Three checks covered both changes. Ada’s Reports receipt retained its original timestamp. In a separate guarded run, Ben still held his previous password and the legacy provider stayed enabled.

## How we built it

We use official Keycloak Admin REST reads to collect the switch, federation links, credential metadata, effective roles and active authentication settings. The applications provide their own account maps and business policies. Relate’s native Node client writes these facts, their sources, and later browser observations into a portable single-file database. Cypher follows the retiring provider back to affected people, joins them to their app accounts and policies, and orders pending checks. A deterministic evaluator uses the query results to decide whether the change is eligible. The actual change is guarded by a second settings read.

The two business apps implement signed OIDC code flow with PKCE, server-side accounts, and SQLite-backed project/report operations. A new Chromium context per person and app signs in and calls protected endpoints. We validate both successful work and explicit role denials. The TypeScript viewer exposes the graph path, real query, sources, receipts, and change sequence. Judges can open a real saved graph offline or rerun the laboratory.

Maintenance events in the persistent Relate file point to the changed person, app or realm. Cypher follows those edges back to the exact business checks. Each check links to the original or fresh authentication observation it uses. The public inspector also runs those two queries locally using Relate WebAssembly and checks the results against the native case file.

## What the experiments showed

In a prospectively frozen maintenance study, all three methods approved four safe changes and blocked four unsafe ones. Whole-scope rechecking opened 22 new preflight browser contexts. A change-aware table and ExitGraph each opened 17. Three of the eight sealed recipes also appeared in development. The five new sequences used 13, 12 and 12 checks respectively. A fresh installation on the same Mac reproduced every decision and count. The graph’s demonstrated contribution is an inspectable path from the changed setting to its actual receipt. We have yet to measure an efficiency advantage over a well-maintained table or an outside operator’s time. [Maintenance measurements and native evidence](https://github.com/flutternewie/exitgraph-relate/blob/main/evaluation/recheck/results.md)

The independent operator-case holdout had five dangerous configurations. ExitGraph and a conventional documented checklist both blocked all five from identical inputs. Twenty shared broker baselines and twenty real post-change checks determined ground truth. The additional preflight login count tied at zero. The held-out set contained no safe configuration, so it cannot establish the safe-change completion rate. Both methods completed a safe development case, and a clean installation independently reproduced the failed rehearsal and repaired cutover. No human time-savings claim is made. [First measurements and limitations](https://github.com/flutternewie/exitgraph-relate/blob/main/evaluation/results.md)

A review of malformed evidence found an error that real happy-path traffic had missed. A summary status could survive the loss of its underlying receipt. We now check the exact resource, action, app account, role-denial reason and record uniqueness in both the verifier and independent oracle. Our release graph has 491 nodes and 735 relationships. Each of its 152 successful source projections can be checked against its stored digest.

## Scope and tools

The supported operation disables one configured OIDC broker while retaining its links. The tested replacement provides one observed password factor. This experiment covers two synthetic people, two apps and their specified actions. Shared dependencies and waits have separate model tests. The public site is a recording viewer. A local loopback launcher creates the actual laboratory.

Built for this contest in December 2026. We used Relate 1.5.0, Keycloak 26.8.2, Node.js, SQLite, jose, Playwright, Chrome, TypeScript and openly licensed fonts. Codex (GPT-6) helped author and review the code, tests and text. Piper generated the English narration offline. The product has no LLM or paid API dependency, and judges do not enter credentials or API keys. The repository includes the original script, captions, screen capture, source code and licenses. [Authorship and component credits](https://github.com/flutternewie/exitgraph-relate/blob/main/NOTICE.md)

## Entrant checklist

- Public GitHub repository with required `relate` topic and recommended `relate-neo4j-hackathon` topic. Keep it public and tagged through the announced winner date.
- Working public replay and a video under two minutes, both accessible without login.
- Pinned smoke test, fresh-run instructions, real persistent graph, source inventory, comparisons and independent reproduction.
- Participant action at the official entry form: confirm participant eligibility and team membership, accept the rules and submit the entry. Entry deadline is December 11, 2026 at 6 p.m. PST, December 12 at 11 a.m. in Seoul. [Contest entry](https://relate.devpost.com/) · [Official rules](https://relate.devpost.com/rules)
