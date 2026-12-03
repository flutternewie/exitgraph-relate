import { installRuntime, version } from './runtime.mjs';
await installRuntime();
console.log(`Verified Keycloak ${version} distribution against its pinned SHA-256.`);
