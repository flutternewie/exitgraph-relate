import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Graph } from '../src/graph.mjs';
import { LINEAGE_QUERY, PATH_QUERY } from './relations.mjs';
import { bytesDigest, fileDigest, root } from './seal.mjs';

const directory = join(root, 'evaluation/recheck/runs/first');
const study = JSON.parse(await readFile(join(directory, 'summary.json'), 'utf8'));
const queries = { paths: PATH_QUERY, receipts: LINEAGE_QUERY };
const edgeTypes = [
  'SCOPES',
  'MUST_RETAIN',
  'FOR_APP',
  'HAS_MAINTENANCE',
  'TOUCHES',
  'CHECK_DEPENDS_ON',
  'HAS_RECHECK',
  'USES_RECEIPT',
];
const fields = [
  'uid',
  'name',
  'app',
  'kind',
  'target',
  'revision',
  'decision',
  'status',
  'at',
  'configHash',
  'phase',
];
const cases = [];

for (const item of study.cases) {
  const filename = join(directory, item.folder, 'recheck.rl');
  const graph = new Graph(filename, true);
  const edges = graph
    .rows(
      `MATCH (a:Entry)-[r]->(b:Entry)
    WHERE type(r) IN $types RETURN a.uid AS source,type(r) AS kind,b.uid AS target
    ORDER BY source,kind,target`,
      { types: edgeTypes },
    )
    .filter((e) => e.source === item.snapshot || e.source.startsWith(item.snapshot + '/'));
  const ids = [...new Set(edges.flatMap((e) => [e.source, e.target]))];
  const nodes = graph
    .rows(
      `MATCH (n:Entry) WHERE n.uid IN $ids
    RETURN labels(n) AS labels,properties(n) AS properties ORDER BY n.uid`,
      { ids },
    )
    .map(({ labels, properties }) => ({
      label: labels.find((l) => l !== 'Entry'),
      values: Object.fromEntries(fields.filter((k) => properties[k] != null).map((k) => [k, properties[k]])),
    }));
  if (nodes.length !== ids.length) throw Error('Missing endpoint in native export: ' + item.id);
  const nativeDigests = {};
  for (const [name, query] of Object.entries(queries)) {
    const rows = graph.rows(query, { snap: item.snapshot });
    nativeDigests[name] = bytesDigest(
      JSON.stringify(rows.map((row) => Object.entries(row).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))),
    );
  }
  cases.push({
    id: item.id,
    snapshot: item.snapshot,
    folder: item.folder,
    storeSHA256: fileDigest(filename),
    nodes,
    edges,
    nativeDigests,
  });
}
await writeFile(
  join(root, 'web/dist/recheck-graph.json'),
  JSON.stringify({ version: 1, runId: study.runId, queries, cases }) + '\n',
);
console.log('Exported verified graph projections for', cases.length, 'case files.');
