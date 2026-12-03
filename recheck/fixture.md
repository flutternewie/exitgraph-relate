# In-flight maintenance

The v0.2 fixture reuses the pinned Keycloak runtime, both realms, application servers, OIDC verifier and Chromium driver from v0.1. Its fixture writer adds three operations between an original successful rehearsal and the proposed provider cutover.

| Operation | Change inside the disposable environment | Observable journal target |
| --- | --- | --- |
| Rotate a password | Keycloak receives a fresh generated password through the user's reset-password endpoint. The test person holds either the new or previous credential. Chromium submits that credential through the local realm. | Person |
| Revise a client policy | Edit the selected public OIDC client's `notBefore` via its own Admin REST representation. Read the setting back. | Application's client ID |
| Revise the realm policy | Edit the owned realm's `notBefore` and read it back. | Realm |

The two policy fixtures set timestamps earlier than realm creation, allowing both applications to obtain fresh tokens. Login and protected-action outcomes come from HTTP responses. Scope changes in this experiment concern the original receipts' dependencies. Revocation of existing tokens is outside this test.

The journal exposes an epoch ID and ordered operation types and targets. Credential values and delivery state stay inside the test person's driver and fixture writer. `reset()` restores the original policy values and healthy credentials and starts a new epoch. A write failure invalidates the epoch. The post-cutover oracle performs fresh logins after the writer closes the pre-change journal.

After installing the lab dependencies in the project README, run the fixture smoke check from the repository root.

```sh
node recheck/fixture-smoke.mjs
```

The check first obtains healthy broker and local receipts for all four pairs. It exercises all three operation types, compares their observed settings deltas, then tests credential delivery with the provider disabled. It also checks that an invalid multi-operation request records no revision and preserves the selected client's setting. [Keycloak Admin REST API](https://www.keycloak.org/docs-api/latest/rest-api/index.html)
