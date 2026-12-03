# English demo script

| Start | On screen | Narration and captions |
| --- | --- | --- |
| 00:00 | Broker baseline | Ada and Ben can reach both work apps through their old login provider. What happens when their team switches it off? |
| 00:08 | Existing Project Desk session | In this isolated rehearsal, Ada's open Project Desk session still approves work after the switch. |
| 00:16 | Fresh sign-in | With an empty browser context, Keycloak rejects Ada’s local sign-in. She cannot reach the Atlas project. |
| 00:24 | Relate dependency path | ExitGraph predicted this before the change. Relate links Ada to the broker login and the provider named legacy. |
| 00:32 | Credential source | The read-only collector found no local credential for Ada. The graph points to the missing replacement. |
| 00:39 | Guarded change plan | The lab restores the provider, enrolls Ada's password, and checks both people in both apps. It reads the configuration again before disabling the broker. |
| 00:49 | Project approval | In this separate app capture, Ada signs in locally to her original account and approves the Atlas migration. |
| 00:57 | Forbidden archive | The same account tries to archive the project. The server returns forbidden. |
| 01:03 | Post-change access checks | After cutover, all four user and app pairs retain their required actions. Each forbidden action returns HTTP 403. |
| 01:12 | Saved browser evidence | The saved record identifies the app account, resource, sign-in route, and server replies. The pass covers these two users and these two apps. |
| 01:22 | Start a local experiment | Run isolated test starts the same experiment in a new local Keycloak realm. |
| 01:28 | Inspect the new result | The wait is shortened here. A new local report confirms all four post-change checks. |
