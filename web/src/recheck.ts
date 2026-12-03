export {};

const methods = ['full', 'scoped', 'graph'] as const;
type Method = (typeof methods)[number];
type Methods<T> = Record<Method, T>;
type Datum = Record<string, unknown>;
type Change = { kind: string; target: string };
type Path = { change: string; dependency: string; check: string };
type Evidence = {
  user: string;
  app: string;
  decision: 'rerun' | 'retain';
  reason: string;
  executed: boolean;
  observedStatus: string;
  postStatus: string;
  originalAt: string;
  paths?: Path[];
  original?: Datum | null;
  rechecked?: Datum | null;
  post?: Datum | null;
};
type MeasuredCase = {
  id: string;
  changes: Change[];
  truth: 'SAFE' | 'UNSAFE' | 'INDETERMINATE';
  arms: Methods<{ disposition: string; calls: number }>;
  rows: Evidence[];
  query: string;
  parameters?: Datum;
  store: string;
};
type ArmTotals = {
  calls: number;
  falseApprovals: number;
  safeCompletions: number;
  confirmations?: number;
  elapsedMs?: number;
  unresolved?: number;
};
type Study = {
  version: 1;
  runId?: string;
  inputSHA256?: string;
  generatedAt: string;
  split: string;
  methodNames: Methods<string>;
  totals: {
    cases: number;
    safe: number;
    unsafe: number;
    arms: Methods<ArmTotals>;
    common?: { broker: number; initialLocal: number; post: number };
  };
  cases: MeasuredCase[];
};

const isObject = (value: unknown): value is Datum =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const textFields = (item: unknown, keys: string[]) =>
  isObject(item) && keys.every((key) => typeof item[key] === 'string');
const arms = (item: unknown, accept: (v: unknown) => boolean) =>
  isObject(item) && methods.every((method) => accept(item[method]));

function parse(raw: unknown): Study {
  if (
    !isObject(raw) ||
    raw.version !== 1 ||
    !textFields(raw, ['generatedAt', 'split']) ||
    !arms(raw.methodNames, (v) => typeof v === 'string') ||
    !isObject(raw.totals) ||
    !Array.isArray(raw.cases) ||
    raw.cases.length === 0 ||
    raw.totals.cases !== raw.cases.length ||
    !count(raw.totals.safe) ||
    !count(raw.totals.unsafe) ||
    !arms(raw.totals.arms, (a) => isObject(a) && [a.calls, a.falseApprovals, a.safeCompletions].every(count))
  ) {
    throw new Error('The experiment summary is incomplete.');
  }
  for (const item of raw.cases) {
    if (
      !isObject(item) ||
      !textFields(item, ['id', 'query', 'store']) ||
      !['SAFE', 'UNSAFE', 'INDETERMINATE'].includes(String(item.truth)) ||
      !Array.isArray(item.changes) ||
      !item.changes.every((c) => textFields(c, ['kind', 'target'])) ||
      !arms(item.arms, (a) => isObject(a) && typeof a.disposition === 'string' && count(a.calls)) ||
      !Array.isArray(item.rows)
    ) {
      throw new Error('One or more cases lack a complete comparison.');
    }
    const seen = new Set<string>();
    for (const r of item.rows) {
      if (
        !isObject(r) ||
        !textFields(r, ['user', 'app', 'reason', 'observedStatus', 'postStatus', 'originalAt']) ||
        !['rerun', 'retain'].includes(String(r.decision)) ||
        typeof r.executed !== 'boolean' ||
        (r.paths !== undefined &&
          (!Array.isArray(r.paths) ||
            !r.paths.every((p) => textFields(p, ['change', 'dependency', 'check']))))
      ) {
        throw new Error('The user and application evidence is incomplete.');
      }
      const key = JSON.stringify([r.user, r.app]);
      if (seen.has(key)) throw new Error('The experiment includes duplicate user and application evidence.');
      seen.add(key);
    }
  }
  const report = raw as unknown as Study;
  const uniqueIds = new Set(report.cases.map((c) => c.id));
  if (
    uniqueIds.size !== report.cases.length ||
    report.totals.safe !== report.cases.filter((c) => c.truth === 'SAFE').length ||
    report.totals.unsafe !== report.cases.filter((c) => c.truth === 'UNSAFE').length
  ) {
    throw new Error('The case identifiers or outcome counts are inconsistent.');
  }
  return report;
}

function html(value: unknown): string {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}
const titleCase = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const labels: Record<string, string> = {
  SAFE: 'Safe',
  UNSAFE: 'Unsafe',
  INDETERMINATE: 'Inconclusive',
  READY: 'Ready',
  BLOCK: 'Block',
  VERIFY: 'Verify',
  WAIT: 'Wait',
  PASS: 'Pass',
  NOT_RUN: 'No new check',
};
const statusLabel = (value: string) => labels[value] || value;
function status(value: string) {
  let tone = 'unknown';
  if (['SAFE', 'PASS', 'READY'].includes(value)) tone = 'ok';
  if (['UNSAFE', 'BLOCK'].includes(value)) tone = 'bad';
  return `<span class="result-word ${tone}">${html(statusLabel(value))}</span>`;
}
function changed(c: Change): string {
  if (['rotate', 'user-credential'].includes(c.kind)) return 'Password rotation for ' + titleCase(c.target);
  if (['client-policy', 'oidc-client'].includes(c.kind))
    return 'Client policy change for ' + titleCase(c.target);
  if (c.kind === 'realm-policy') return 'Realm policy change';
  return c.target + ' ' + c.kind;
}
function time(stamp: string) {
  const t = new Date(stamp);
  if (!Number.isFinite(t.getTime())) return html(stamp || 'Unrecorded');
  return `<time datetime="${html(stamp)}">${html(
    t
      .toISOString()
      .replace('T', ' ')
      .replace(/\.\d{3}Z$/, ' UTC'),
  )}</time>`;
}
function repositoryStore(path: string) {
  if (!/^evaluation\/recheck\/[A-Za-z0-9_./-]+\.rl$/.test(path) || path.split('/').includes('..')) return '';
  return (
    'https://github.com/flutternewie/exitgraph-relate/blob/main/' +
    path.split('/').map(encodeURIComponent).join('/')
  );
}

const caseSelect = document.querySelector<HTMLSelectElement>('#case-select')!;
const analysis = document.querySelector<HTMLElement>('#case-analysis')!;
const state = document.querySelector<HTMLElement>('#study-state')!;
const cohort = document.querySelector<HTMLElement>('#cohort')!;
let study: Study;
let selected = 0;
let focused = 0;

function saveLocation(c: MeasuredCase, row?: Evidence) {
  const url = new URL(window.location.href);
  url.searchParams.set('case', c.id);
  if (row) {
    url.searchParams.set('user', row.user);
    url.searchParams.set('app', row.app);
  } else {
    url.searchParams.delete('user');
    url.searchParams.delete('app');
  }
  window.history.replaceState(null, '', url);
}
function matrix(c: MeasuredCase) {
  const users = [...new Set(c.rows.map((r) => r.user))].sort();
  const apps = [...new Set(c.rows.map((r) => r.app))].sort();
  const headers = apps.map((a) => `<th scope="col">${html(titleCase(a))}</th>`).join('');
  const rows = users
    .map((u) => {
      const cells = apps
        .map((app) => {
          const index = c.rows.findIndex((r) => r.user === u && r.app === app);
          if (index < 0) return '<td class="matrix-missing">Outside scope</td>';
          const r = c.rows[index];
          const decision = r.decision === 'rerun' ? 'Recheck' : 'Retain';
          return `<td><button type="button" class="matrix-pair ${r.decision}" data-pair="${index}"
        aria-controls="pair-detail" aria-pressed="${index === focused}"
        aria-label="${html([titleCase(u), titleCase(app), decision].join(', '))}">
        <span class="matrix-symbol" aria-hidden="true">${r.decision === 'rerun' ? '↻' : '✓'}</span>
        <span>${decision}</span></button></td>`;
        })
        .join('');
      return `<tr><th scope="row">${html(titleCase(u))}</th>${cells}</tr>`;
    })
    .join('');
  return `<table class="pair-matrix" aria-label="Select a user and application to inspect their recheck evidence">
    <thead><tr><th scope="col">Person</th>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
}
function paths(row: Evidence) {
  if (!row.paths?.length) return '';
  const changes: Record<string, [string, string]> = {
    'user-credential': ['Password rotation', 'Person'],
    'oidc-client': ['Client policy change', 'Application'],
    'realm-policy': ['Realm policy change', 'Realm'],
    'unexplained-drift': ['Unexplained change', 'Scope'],
  };
  return `<div class="recorded-paths"><h4>Matched graph paths</h4>${row.paths
    .map((path) => {
      const [label, kind] = changes[path.change] || [path.change, 'Dependency'];
      const pair = path.check.split('/').map(titleCase).join(' / ');
      const target = kind === 'Realm' ? path.dependency : titleCase(path.dependency);
      const nodes = [
        ['Change', label],
        [kind, target],
        ['Check', pair],
      ];
      return `<ol class="recorded-path" aria-label="Matched dependency path">
        ${nodes.map(([type, value]) => `<li><span>${html(type)}</span><strong>${html(value)}</strong></li>`).join('')}</ol>`;
    })
    .join('')}</div>`;
}
function originalRecord(value: unknown) {
  if (!isObject(value)) return '';
  return `<pre class="record-projection"><code>${html(JSON.stringify(value, null, 2))}</code></pre>`;
}
function rowDetail(c: MeasuredCase) {
  const r = c.rows[focused];
  const plan = r.decision === 'rerun' ? 'Recheck' : 'Retain earlier proof';
  let call = 'No new call recorded';
  if (r.executed) call = 'Fresh sign-in · ' + statusLabel(r.observedStatus);
  else if (r.decision === 'retain' && r.observedStatus === 'PASS') call = 'Earlier proof retained';
  const reason = r.paths?.length
    ? r.executed
      ? 'A changed dependency required a fresh sign-in for this pair.'
      : 'A dependency changed. The run stopped before this pair received a fresh sign-in.'
    : r.reason;
  return `<section id="pair-detail" class="pair-detail" aria-labelledby="pair-heading">
    <div class="pair-heading"><h3 id="pair-heading">${html(titleCase(r.user))} <span>/</span> ${html(titleCase(r.app))}</h3>
    <span class="plan-word ${r.decision}">${plan}</span></div>
    <p class="pair-reason">${html(reason)}</p>
    ${paths(r)}
    <details class="pair-evidence"><summary>Inspect browser evidence</summary>
      <dl><div><dt>Original local sign-in</dt><dd>${time(r.originalAt)}</dd></div>
      <div><dt>Graph preflight</dt><dd>${html(call)}</dd></div>
      <div><dt>Fresh check after cutover</dt><dd>${status(r.postStatus)}</dd></div></dl>
      ${[
        ['Original receipt', r.original],
        ['New preflight receipt', r.rechecked],
        ['Post-cutover receipt', r.post],
      ]
        .filter(([, v]) => isObject(v))
        .map(
          ([label, v]) =>
            `<details class="receipt-details"><summary>${html(label)}</summary>${originalRecord(v)}</details>`,
        )
        .join('')}
    </details></section>`;
}
function methodTable(c: MeasuredCase) {
  const rows = methods
    .map((method) => {
      const m = c.arms[method];
      const num = Math.min(m.calls, c.rows.length);
      const ticks = Array.from(
        { length: c.rows.length },
        (_, i) => `<i class="${i < num ? 'used' : ''}"></i>`,
      ).join('');
      return `<tr><th scope="row">${html(study.methodNames[method])}</th>
      <td class="number"><span class="calls"><b>${m.calls}</b><span class="call-ticks" aria-hidden="true">${ticks}</span></span></td>
      <td>${status(m.disposition)}</td></tr>`;
    })
    .join('');
  return `<table class="method-table"><caption class="visually-hidden">Fresh preflight sign-ins by method for this case</caption>
    <thead><tr><th scope="col">Method</th><th scope="col">Calls</th><th scope="col">Decision</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function caseBody(c: MeasuredCase) {
  const needs = c.rows.filter((r) => r.decision === 'rerun').length;
  const store = repositoryStore(c.store);
  const params = isObject(c.parameters) ? `<h4>Parameters</h4>${originalRecord(c.parameters)}` : '';
  const plan = c.rows.length
    ? matrix(c) + rowDetail(c)
    : '<p>The run ended before a pair-level plan was recorded.</p>';
  return `<section class="case-journal" aria-labelledby="change-heading"><h2 id="change-heading">Recorded changes</h2>
    <ul>${c.changes.length ? c.changes.map((ch) => `<li>${html(changed(ch))}</li>`).join('') : '<li>No maintenance change</li>'}</ul></section>
    <div class="recheck-columns">
      <section class="graph-checks" aria-labelledby="plan-heading">
        <div class="section-line"><h2 id="plan-heading">Relate recheck plan</h2>${c.rows.length ? `<span>${needs} of ${c.rows.length} to recheck</span>` : ''}</div>
        ${plan}
        <div class="query-tools">
          <a href="./query.html?case=${html(encodeURIComponent(c.id))}">Run the Cypher query</a>
          <details class="query-ledger"><summary>Inspect the stored query</summary><pre><code>${html(c.query)}</code></pre>${params}
          ${store ? `<p><a href="${html(store)}">Open this case’s .rl store</a></p>` : `<p><code>${html(c.store)}</code></p>`}</details>
        </div>
      </section>
      <section class="method-checks" aria-labelledby="methods-heading">
        <h2 id="methods-heading">Fresh preflight sign-ins</h2>
        ${methodTable(c)}
        <div class="oracle-result"><h3>Observed after cutover</h3>${status(c.truth)}</div>
        <p class="method-note">After disabling the provider, the test opened a fresh browser for each user and app. A safe cutover requires all four account and protected-action checks to pass.</p>
      </section>
    </div>`;
}
function renderCase(index: number, requestedRow?: number) {
  selected = index;
  const c = study.cases[index];
  const firstChanged = c.rows.findIndex((r) => r.decision === 'rerun');
  focused = requestedRow !== undefined && requestedRow >= 0 ? requestedRow : Math.max(firstChanged, 0);
  caseSelect.value = String(index);
  analysis.innerHTML = caseBody(c);
}

function recipeAudit(report: Study) {
  // The overlap analysis applies to the first sealed maintenance archive.
  if (
    report.runId !== 'recheck-0418dc25-146' ||
    report.inputSHA256 !== '21dab5038b9ee06fbe11901c9c46561fa1e837370a151615f1b89be202db0c56'
  )
    return '';
  const newSequences = new Set(['h02', 'h03', 'h05', 'h06', 'h07']);
  const cases = report.cases.filter((c) => newSequences.has(c.id));
  if (cases.length !== newSequences.size) return '';
  const [full, scoped, graph] = methods.map((method) =>
    cases.reduce((sum, c) => sum + c.arms[method].calls, 0),
  );
  return `<p class="cohort-audit">Three of eight recipes also appeared in development. The five new sequences used
    ${full}, ${scoped}, and ${graph} rechecks in the method order above.
    <a href="https://github.com/flutternewie/exitgraph-relate/blob/main/evaluation/recheck/results.md">Read the case audit</a></p>`;
}

function totals() {
  const t = study.totals;
  const cells = methods
    .map((method) => {
      const m = t.arms[method];
      return `<tr><th scope="row">${html(study.methodNames[method])}</th><td>${m.calls}</td>
      <td>${m.falseApprovals} / ${t.unsafe}</td><td>${m.safeCompletions} / ${t.safe}</td></tr>`;
    })
    .join('');
  const pending = t.cases - t.safe - t.unsafe;
  const g = t.arms.graph,
    s = t.arms.scoped;
  const tied =
    g.calls === s.calls && g.falseApprovals === s.falseApprovals && g.safeCompletions === s.safeCompletions;
  const comparison = tied
    ? `<p class="cohort-finding">ExitGraph and the change-aware checklist tied on new sign-ins, unsafe approvals and safe completions.</p>`
    : '';
  const expenses = methods.every((k) =>
    [t.arms[k].confirmations, t.arms[k].elapsedMs, t.arms[k].unresolved].every(count),
  )
    ? `<table class="cohort-table"><caption class="visually-hidden">Additional recorded costs and outcomes</caption>
        <thead><tr><th scope="col">Method</th><th scope="col">Password forms</th><th scope="col">Elapsed time</th><th scope="col">Verify decisions</th></tr></thead>
        <tbody>${methods
          .map(
            (k) => `<tr><th scope="row">${html(study.methodNames[k])}</th><td>${t.arms[k].confirmations}</td>
        <td>${(t.arms[k].elapsedMs! / 1000).toFixed(1)} s</td><td>${t.arms[k].unresolved} / ${t.cases}</td></tr>`,
          )
          .join('')}</tbody></table>`
    : '';
  const common = t.common;
  const shared =
    common && [common.broker, common.initialLocal, common.post].every(count)
      ? `The shared setup used ${common.broker} broker sign-ins and ${common.initialLocal} original local sign-ins. The independent cutover check used another ${common.post} local sign-ins.`
      : 'Each case also used four broker baselines, four original local sign-ins and four post-cutover checks.';
  return `<div class="section-line"><h2 id="cohort-heading" tabindex="-1">Across all ${t.cases} cases</h2>
    <span>${t.safe} safe · ${t.unsafe} unsafe${pending ? ' · ' + pending + ' inconclusive' : ''}</span></div>
    ${comparison}<table class="cohort-table"><caption class="visually-hidden">Aggregate performance on ${html(study.split)}</caption>
    <thead><tr><th scope="col">Method</th><th scope="col">New sign-ins</th><th scope="col">Unsafe cases approved</th><th scope="col">Safe cases completed</th></tr></thead>
    <tbody>${cells}</tbody></table>${recipeAudit(study)}
    <p class="study-basis">All three methods received the same receipts, settings and change journal. The whole-scope checklist schedules every pair after drift. The change-aware checklist and ExitGraph can keep valid receipts for unaffected pairs. All three can stop at the first confirmed failure.</p>
    <details class="study-cost"><summary>Shared costs and measurement details</summary>
      <p>${shared} Preflight times were measured on this machine. Password forms count scripted submissions.</p>${expenses}</details>
    <p class="data-link"><a href="./recheck-data.json">Open recorded comparison data</a>
      <a href="https://github.com/flutternewie/exitgraph-relate/blob/main/evaluation/recheck/protocol.md">Read the registered protocol</a></p>`;
}

analysis.addEventListener('click', (event) => {
  const control =
    event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-pair]') : null;
  if (!control) return;
  const c = study.cases[selected];
  const index = Number(control.dataset.pair);
  if (!c.rows[index]) return;
  focused = index;
  analysis
    .querySelectorAll<HTMLButtonElement>('button[data-pair]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b === control)));
  const panel = document.querySelector('#pair-detail');
  if (panel) panel.outerHTML = rowDetail(c);
  const row = c.rows[focused];
  document.querySelector('#selection-status')!.textContent = [
    titleCase(row.user),
    titleCase(row.app),
    row.decision === 'rerun' ? 'Recheck' : 'Retain earlier proof',
  ].join(', ');
  saveLocation(c, c.rows[focused]);
});
caseSelect.addEventListener('change', () => {
  renderCase(Number(caseSelect.value));
  const c = study.cases[selected];
  saveLocation(c, c.rows[focused]);
});
async function load() {
  try {
    const response = await fetch('./recheck-data.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error('The recorded comparison could not be loaded.');
    study = parse(await response.json());
    study.cases.forEach((c, i) => {
      const detail = c.changes.length ? c.changes.map(changed).join(' + ') : 'No maintenance change';
      caseSelect.add(new Option(c.id + ' · ' + detail, String(i)));
    });
    const search = new URLSearchParams(location.search);
    const findCase = study.cases.findIndex((c) => c.id === search.get('case'));
    const mixedScope = study.cases.findIndex(
      (c) => c.rows.some((r) => r.decision === 'rerun') && c.rows.some((r) => r.decision === 'retain'),
    );
    const index = findCase >= 0 ? findCase : Math.max(mixedScope, 0);
    const rowIndex = study.cases[index].rows.findIndex(
      (r) => r.user === search.get('user') && r.app === search.get('app'),
    );
    renderCase(index, rowIndex);
    cohort.innerHTML = totals();
    document.querySelector('#study-date')!.innerHTML = 'Recorded ' + time(study.generatedAt);
    state.hidden = true;
    document.querySelector<HTMLElement>('#study')!.hidden = false;
  } catch (error) {
    state.textContent =
      (error instanceof Error ? error.message : 'The archived results are unavailable.') +
      ' Reload this page to retry.';
  }
}
void load();
