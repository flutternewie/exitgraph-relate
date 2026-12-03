import init, { RelateDb } from './engine/relate.js';

async function initialize() {
  const response = await fetch(new URL('./engine/relate_bg.wasm', import.meta.url));
  if (!response.ok) throw Error('The embedded Relate engine could not be loaded.');
  await init({ module_or_path: await response.arrayBuffer() });
}
const allowedLabels = new Set([
  'Snapshot',
  'Policy',
  'Person',
  'App',
  'MaintenanceEvent',
  'Recheck',
  'Observation',
]);
const allowedEdges = new Set([
  'SCOPES',
  'MUST_RETAIN',
  'FOR_APP',
  'HAS_MAINTENANCE',
  'TOUCHES',
  'CHECK_DEPENDS_ON',
  'HAS_RECHECK',
  'USES_RECEIPT',
]);

function execute(db, statement, params) {
  const envelope = JSON.parse(db.execute(statement, JSON.stringify(params)));
  if (envelope.error) throw Error(envelope.error);
  return envelope;
}
function groups(collection, field, allowlist) {
  const result = new Map();
  for (const item of collection) {
    const name = item[field];
    if (!allowlist.has(name)) throw Error('Unknown graph element in this export.');
    if (!result.has(name)) result.set(name, []);
    result.get(name).push(item);
  }
  return result;
}
async function compareResult(rows, expected) {
  const values = rows.map((row) => Object.entries(row).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(values)));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex === expected;
}
self.onmessage = async ({ data }) => {
  let db;
  try {
    await initialize();
    const { item, query, kind } = data;
    db = new RelateDb();
    for (const [label, nodes] of groups(item.nodes, 'label', allowedLabels)) {
      execute(db, 'UNWIND $nodes AS props CREATE (n:Entry:' + label + ') SET n += props', {
        nodes: nodes.map((n) => n.values),
      });
    }
    for (const [type, edges] of groups(item.edges, 'kind', allowedEdges)) {
      const statement =
        'UNWIND $edges AS edge MATCH (a:Entry {uid:edge.source}),(b:Entry {uid:edge.target}) CREATE (a)-[:' +
        type +
        ']->(b)';
      execute(db, statement, { edges });
    }
    const result = execute(db, query, { snap: item.snapshot });
    if (!(await compareResult(result.rows, item.nativeDigests[kind])))
      throw Error('This result differs from the query on the archived native file.');
    self.postMessage({ columns: result.columns, rows: result.rows });
  } catch (error) {
    self.postMessage({ error: error.message || 'The browser engine could not execute this query.' });
  } finally {
    db?.free();
  }
};
