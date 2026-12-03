import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { Graph } from '../src/graph.mjs';
import { PATH_QUERY, LINEAGE_QUERY } from './relations.mjs';

const [filename = 'evaluation/recheck/runs/first/case-01/recheck.rl', view = 'both'] = process.argv.slice(2);
if (!existsSync(filename) || !['paths', 'receipts', 'both'].includes(view))
  throw Error('Usage: node recheck/inspect.mjs <existing .rl> [paths|receipts|both]');
const g = new Graph(resolve(filename), true);
const snapshots = g
  .rows('MATCH (s:Snapshot) RETURN s.uid AS id ORDER BY id')
  .filter((r) => r.id.startsWith('maintenance-'));
if (snapshots.length !== 1) throw Error('Expected one maintenance snapshot in this case file.');
const snap = snapshots[0].id,
  report = { snapshot: snap };
if (view !== 'receipts') report.paths = g.rows(PATH_QUERY, { snap });
if (view !== 'paths') report.receipts = g.rows(LINEAGE_QUERY, { snap });
console.log(JSON.stringify(report, null, 2));
