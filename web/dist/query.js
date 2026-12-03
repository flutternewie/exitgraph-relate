const el = (id) => document.getElementById(id);
const address = new URL(location.href);
let archive,
  worker,
  sequence = 0;
const columnLabels = {
  user: 'Person',
  app: 'App',
  change: 'Change',
  dependency: 'Scope',
  revision: 'Revision',
  decision: 'Plan',
  status: 'Status',
  receiptTime: 'Observed at (UTC)',
  originalConfigHash: 'Receipt settings SHA-256',
};

function display(columns, rows) {
  const table = document.createElement('table'),
    heading = table.createTHead().insertRow();
  if(columns.includes('originalConfigHash'))table.className='receipts';
  for (const col of columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = columnLabels[col] || col;
    heading.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const col of columns) {
      const cell = tr.insertCell();
      cell.textContent = row[col] ?? '—';
      if (col === 'originalConfigHash') cell.className = 'hash';
    }
  }
  el('rows').replaceChildren(table);
}
function status(message, state) {
  el('status').textContent = message;
  el('status').dataset.state = state;
}
function run() {
  if (!archive) return;
  const seq = ++sequence;
  worker?.terminate();
  const item = archive.cases.find((c) => c.id === el('case').value),
    kind = el('kind').value;
  const query = archive.queries[kind];
  el('back').href = './recheck.html?case=' + encodeURIComponent(item.id);
  address.searchParams.set('case', item.id);
  address.searchParams.set('view', kind);
  history.replaceState(null, '', address);
  el('statement').textContent = query + '\n\n$snap = ' + item.snapshot;
  el('source').href =
    'https://github.com/flutternewie/exitgraph-relate/blob/v0.2.0/evaluation/recheck/runs/first/' +
    encodeURIComponent(item.folder) +
    '/recheck.rl';
  el('digest').textContent = item.storeSHA256;
  el('rows').replaceChildren();
  status('Running the query in local WebAssembly…', 'loading');
  el('run').disabled = true;
  const finish = (message, state) => {
    if (seq !== sequence) return;
    status(message, state);
    el('run').disabled = false;
    worker?.terminate();
  };
  try {
    worker = new Worker(new URL('./query-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (seq !== sequence) return;
      if (data.error) {
        finish(data.error, 'error');
        return;
      }
      display(data.columns, data.rows);
      finish(data.rows.length + ' rows verified against the native case file.', 'verified');
    };
    worker.onerror = () =>
      finish(
        'The browser could not load the engine. Run the native inspector from the project README.',
        'error',
      );
    worker.postMessage({ item, query, kind });
  } catch {
    finish('This browser could not start a module worker. The source file is available below.', 'error');
  }
}
el('controls').addEventListener('submit', (event) => {
  event.preventDefault();
  run();
});
el('case').addEventListener('change', run);
el('kind').addEventListener('change', run);
try {
  const response = await fetch('./recheck-graph.json');
  if (!response.ok) throw Error('The graph archive could not be opened.');
  archive = await response.json();
  for (const item of archive.cases) el('case').add(new Option(item.id.toUpperCase(), item.id));
  const start = address.searchParams.get('case');
  if (archive.cases.some((c) => c.id === start)) el('case').value = start;
  if (address.searchParams.get('view') === 'receipts') el('kind').value = 'receipts';
  run();
} catch (error) {
  status(error.message || 'The graph archive could not be opened.', 'error');
}
