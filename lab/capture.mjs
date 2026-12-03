import { mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { startLab } from './api.mjs';
const out = process.argv[2];
if (!out) throw Error('Supply a directory for two synthetic application screenshots.');
await mkdir(out, { recursive: true });
const lab = await startLab();
try {
  await lab.configure({ passwords: { ada: true, ben: true }, changes: [] });
  await lab.disable();
  const session = await lab.hold('ada', 'projects', 'local');
  try {
    for (const [action, status] of [
      ['approve', 200],
      ['archive', 403],
    ]) {
      if (session.before.actions[action] !== status) throw Error(session.before.reason);
      await session.capture(action, join(resolve(out), `projects-${action}.png`));
    }
    console.log('Captured two live synthetic Project desk actions after a fresh local authentication.');
  } finally {
    await session.close();
  }
} finally {
  await lab.stop();
}
