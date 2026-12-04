# ExitGraph

Submitted as an individual entry on December 4, 2026. Devpost confirmed all five steps complete. The published page contains the final story and embeds the English-captioned judges’ film. [Submitted project](https://devpost.com/software/exitgraph) · [YouTube film](https://youtu.be/yLQf-63FOrY)

**Tagline.** Before switching off a login provider, prove each person can still sign in to the right account and do their job.

**Repository and setup.** [Source and judge instructions](https://github.com/flutternewie/exitgraph-relate)

**Working demo.** [Follow two overlapping changes](https://flutternewie.github.io/exitgraph-relate/recheck.html?case=h06) · [Run the actual Cypher](https://flutternewie.github.io/exitgraph-relate/query.html?case=h06) · [First provider cutover](https://flutternewie.github.io/exitgraph-relate/)

**Demo video.** [Watch the 79-second English demonstration with captions and run the query](https://flutternewie.github.io/exitgraph-relate/demo/)

**Gallery thumbnail.** [Ada’s open session and fresh browser, 3:2 JPG](gallery-cover.jpg) · [Original film frame](../demo/judges/poster.jpg)

## What inspired the project

When Planapple lost its Twitter sign-in method, customers who already had a local password could sign in immediately. Others needed recovery. A Keycloak operator faces a related question before turning an old provider off. An existing session can still open an app, while a new sign-in fails or reaches an account with different access. [Planapple support notice](https://planapple.uservoice.com/knowledgebase/articles/2003827-what-happened-to-twitter-login) · [Keycloak operator report](https://forum.keycloak.org/t/how-to-find-all-users-linked-to-identity-providers-using-kcadm/27089)

## What it does

Ada’s open Project Desk session still approved the Atlas project after a test cutover. In a fresh browser, she could no longer sign in. ExitGraph detected her missing replacement before the switch. A test administrator configured her local password. Four fresh sign-ins then verified the original accounts, resources and actions across Projects and Reports. The application servers continued to reject the forbidden actions.

If something changes between rehearsal and cutover, the operator can see exactly who must sign in again. In one case the Projects client changed and Ben received a new password. Three checks covered both changes. Ada’s Reports receipt retained its original timestamp. In a separate guarded run, Ben still held his previous password and the legacy provider stayed enabled.

## How it works

The collector reads the provider, federation links, credential metadata, effective roles and active authentication settings through Keycloak’s Admin REST API. The apps supply their account mappings and business policies. Relate’s native Node client records these facts and their sources in a portable database. Cypher follows a provider or maintenance event to the affected people and app policies. A deterministic evaluator reads those query results and asks for the missing checks. It reads the current settings again before authorizing the switch.

Both apps implement OIDC authorization code flow with PKCE, signed ID-token verification and SQLite-backed business actions. A new Chromium context signs in for each required person and app, checks the expected account and resource, and calls both the allowed and forbidden operations. The decision links to the observation it used. Judges can execute the path and receipt queries in their own browser with the official Relate WebAssembly engine. It checks the returned rows against the same query on the native file.

## What the experiments showed

All three methods approved four safe changes and blocked four unsafe ones in the frozen maintenance study. Whole-scope rechecking opened 22 new preflight browsers. A change-aware table and ExitGraph each opened 17. Three of the eight recipes also appeared in development. The five new sequences used 13, 12 and 12 checks respectively. Counts are for rechecks after maintenance. Each case also took eight initial logins and four post-change checks. A fresh installation on the same Mac reproduced every decision and count. An outside operator’s accuracy and time have yet to be measured. [Maintenance results and native evidence](https://github.com/flutternewie/exitgraph-relate/blob/main/evaluation/recheck/results.md)

The earlier first-cutover test contained five dangerous configurations. Both ExitGraph and the documented checklist caught all five, with zero additional preflight logins on either side. That cohort contained no safe change. [Original measurements and limitations](https://github.com/flutternewie/exitgraph-relate/blob/main/evaluation/results.md)

## Scope and tools

The supported operation disables one configured OIDC broker while retaining its links. The replacement provides one observed password factor. The experiment covers two synthetic people, two apps and their specified actions. The public site replays saved lab observations and executes graph queries locally. The loopback launcher creates a fresh, disposable Keycloak environment.

This individual entry began in December 2026. It uses Relate 1.5.0, Keycloak 26.8.2, Node.js, SQLite, jose, Playwright, Chrome, TypeScript and openly licensed fonts. Codex (GPT-6) helped author and review the implementation, tests, text and film. Piper generated the English narration offline. The running product requires no LLM, credentials from the judges or paid service keys. Source, original capture, script, captions and licenses are in the repository. [Authorship and component credits](https://github.com/flutternewie/exitgraph-relate/blob/main/NOTICE.md)

## Entrant checklist

- Public GitHub repository with required `relate` topic and recommended `relate-neo4j-hackathon` topic. Keep it public and tagged through the announced winner date.
- Working public replay and a video under two minutes, both accessible without login.
- The project story and Try it out links lead to the watch page and interactive demo. The dedicated Devpost video field embeds the unlisted upload on SLIME CEO! The film played there with the uploaded English track enabled. [YouTube film](https://youtu.be/yLQf-63FOrY) · [English subtitles](../demo/judges/english.srt)
- Pinned smoke test, fresh-run instructions, real persistent graph, source inventory, comparisons and independent reproduction.
- The authorized individual entry was registered and submitted on December 4. The public repository URL, single-file mode and path `evidence/exitgraph.rl` were recorded in the judges’ form. [Submitted project](https://devpost.com/software/exitgraph) · [Official rules](https://relate.devpost.com/rules)
