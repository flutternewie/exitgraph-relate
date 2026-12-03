import assert from 'node:assert/strict';
import { startLab } from './api.mjs';
const lab = await startLab();
try {
  await lab.configure({ passwords: { ada: false, ben: true }, changes: [] });
  const holder = await lab.hold('ada', 'projects', 'legacy');
  try {
    const before = holder.before;
    assert.ok(before.login, before.reason);
    assert.equal(before.actions.approve, 200);
    assert.equal(before.actions.archive, 403);
    const denial = await lab.probe('ada', 'projects', 'local');
    assert.equal(denial.reasonCode, 'denied', denial.reason);
    await lab.disable();
    const retained = await holder.check();
    assert.equal(retained.fresh, false);
    assert.equal(retained.actions.approve, 200);
    await lab.prepare('ada');
    const recovered = await lab.probe('ada', 'projects', 'local');
    assert.ok(recovered.login, recovered.reason);
    assert.deepEqual(recovered.identity, before.identity);
    assert.equal(recovered.actions.approve, 200);
    assert.equal(recovered.actions.archive, 403);
    const roles = await lab.read('roles');
    assert.ok(roles.some((r) => r.name === 'projects:approve'));
    console.log(
      JSON.stringify(
        {
          keycloak: lab.version,
          browser: lab.browserVersion,
          readerRoles: lab.readerRoles,
          upstreamLogin: before.login,
          localBefore: denial.reasonCode,
          retainedAction: retained.actions.approve,
          repairedLocal: recovered.login,
          actions: recovered.actions,
        },
        null,
        2,
      ),
    );
  } finally {
    await holder.close();
  }
} finally {
  await lab.stop();
}
