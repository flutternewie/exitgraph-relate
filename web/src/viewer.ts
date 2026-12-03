type Status = 'PASS' | 'BLOCK' | 'VERIFY' | 'WAIT';
type View = 'relationships' | 'access' | 'plan' | 'evidence';
type RunMode = 'demo' | 'local' | 'fresh';
type Dict = Record<string, unknown>;
interface AccessRow {
  user: string; app: string; status: Status; reason: string;
  account?: string; resource?: string; allow?: string | string[]; deny?: string | string[];
  actions?: Record<string, number>; strength?: string | number; source?: string; observedAt?: string;
  expectedAccount?: string; observedAccount?: string; issuer?: string; subject?: string;
  authTime?: number | string; pathObserved?: string | string[] | boolean; login?: boolean; fresh?: boolean; observation?: unknown;
}
interface GraphNode { id: string; label: string; kind: string }
interface GraphEdge { from: string; to: string; label: string }
interface Source { label: string; path: string; at: string; status: string; value?: unknown; target?: string; dataHash?: string }
interface Step { label: string; status: string; detail: string }
interface Stage {
  id: string; title: string; status: Status; reason: string; nextAction: string;
  configHash: string; at: string; phase?: string; rows: AccessRow[];
  nodes: GraphNode[]; edges: GraphEdge[]; query: string; traceQuery?: string; impactQuery?: string; sources: Source[]; steps: Step[];
}
interface Report {
  schemaVersion: number; title: string; realm: string; idp: string; generatedAt: string; runId: string; stages: Stage[];
}
const tabs: Record<View, string> = { relationships: 'Relationships', access: 'Access checks', plan: 'Change plan', evidence: 'Evidence' };
const statuses: Status[] = ['PASS','BLOCK','VERIFY','WAIT'];
const statusName: Record<Status,string> = { PASS: 'Pass', BLOCK: 'Block', VERIFY: 'Verify', WAIT: 'Wait' };
const glyphs: Record<string,string> = {
  BLOCK: '<circle cx="12" cy="12" r="8.5"/><path d="M6 18 18 6"/>',
  PASS: '<path d="m4.5 12 4.8 4.8L20 6.7"/>',
  VERIFY: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.3a2.6 2.6 0 1 1 4.2 2.3c-1.3.8-1.7 1.2-1.7 2.6"/><path d="M12 16.7h.01"/>',
  WAIT: '<circle cx="12" cy="12" r="8.5"/><path d="M12 6.8V12l3.6 2.3"/>',
  archive: '<rect x="3.5" y="4" width="17" height="4.7" rx="1.2"/><path d="M5.5 9v9.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9M9.5 12.2h5"/>',
  relation: '<rect x="2" y="9" width="6" height="6" rx="1.4"/><rect x="16" y="2" width="6" height="6" rx="1.4"/><rect x="16" y="16" width="6" height="6" rx="1.4"/><path d="M8 12h2a2 2 0 0 0 2-2V7a2 2 0 0 1 2-2h2m-4 5v7a2 2 0 0 0 2 2h2"/>',
  next: '<path d="M4 19v-4a4 4 0 0 1 4-4h11m-5-5 5 5-5 5"/>',
  layers: '<path d="m3 7 9-4.5L21 7l-9 4.5L3 7Zm0 5 9 4.5 9-4.5m-18 5 9 4.5 9-4.5"/>',
  chevron: '<path d="m8.5 4.8 7.2 7.2-7.2 7.2"/>',
  file: '<path d="M6 3.5h8l4.5 4.5v12.5H6zM14 3.5v5h4.5M9 13h6M9 16.5h5"/>',
  node: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.8"/>',
};
function icon(name: string, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name] ?? glyphs.node}</svg>`;
}
function safe(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
}
function object(value: unknown): value is Dict { return Boolean(value && typeof value === 'object' && !Array.isArray(value)); }
function hasText(value: Dict, keys: string[]) { return keys.every(key => typeof value[key] === 'string'); }
function records(value: unknown, fields: string[]): value is Dict[] {
  return Array.isArray(value) && value.every(item => object(item) && hasText(item,fields));
}
function parseReport(value: unknown): Report {
  if (!object(value) || value.schemaVersion !== 1 || !hasText(value,['title','realm','idp','generatedAt','runId']) ||
      !Array.isArray(value.stages) || !value.stages.length || value.stages.length > 500) throw new Error('Expected an ExitGraph version 1 report with at least one stage.');
  for (const s of value.stages) {
    if (!object(s) || !hasText(s,['id','title','reason','nextAction','configHash','at','query']) ||
        !statuses.includes(s.status as Status) || !records(s.nodes,['id','label','kind']) ||
        !records(s.edges,['from','to','label']) || !records(s.sources,['label','path','at','status']) ||
        !records(s.steps,['label','status','detail']) || !records(s.rows,['user','app','reason']) ||
        !s.rows.every(row => statuses.includes(row.status as Status))) throw new Error('A stage in this file has missing or invalid evidence fields.');
  }
  return value as unknown as Report;
}
function values(input: unknown): string[] {
  if (Array.isArray(input)) return input.map(item => String(item));
  if (typeof input === 'string' && input.length) return [input];
  return [];
}
function readable(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Unrecorded';
  if (Array.isArray(value)) return value.map(item => String(item)).join(', ') || 'Unrecorded';
  return String(value);
}
function dateText(value: string, compact = false): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value || 'Unrecorded';
  const formatted = new Intl.DateTimeFormat('en-GB',{
    ...(compact ? {} : {year:'numeric',month:'short',day:'2-digit'} as const),
    hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'UTC',hourCycle:'h23',
  }).format(date);
  return `${formatted} UTC`;
}
function badge(status: string) {
  if (!statuses.includes(status as Status)) return `<span class="neutral-tag">${safe(status)}</span>`;
  return `<span class="status ${status.toLowerCase()}">${icon(status,15)}${status}</span>`;
}
function meta(label: string, value: unknown, className = '') {
  return `<div class="datum ${className}"><dt>${safe(label)}</dt><dd>${safe(readable(value))}</dd></div>`;
}
function compareRows(a: AccessRow,b: AccessRow) {
  const order: Record<Status, number> = { BLOCK: 0, VERIFY: 1, WAIT: 2, PASS: 3 };
  return order[a.status]-order[b.status] || a.user.localeCompare(b.user) || a.app.localeCompare(b.app);
}
function sectionTitle(title: string, trailing = '') {
  return `<div class="section-head"><h2>${safe(title)}</h2>${trailing}</div>`;
}
const main = document.querySelector<HTMLElement>('#review')!;
const notice = document.querySelector<HTMLElement>('#notice')!;
const input = document.querySelector<HTMLInputElement>('#report-file')!;
let report: Report;
let stageIndex = 0;
let view: View = 'relationships';
let nodeId = '';
let scopeFilter = 'all';
let sourceMode: RunMode = 'demo';
let fileName = '';
let loadSequence = 0;
function stage() { return report.stages[stageIndex]; }
function selectStage(index: number) {
  stageIndex = index;
  const current = stage();
  const mostUrgent = [...current.rows].sort(compareRows)[0];
  const match = (node: GraphNode, key: string) => node.label.toLowerCase() === key.toLowerCase() ||
    node.id.split(/[:/]/).at(-1)?.toLowerCase() === key.toLowerCase();
  const userNode = mostUrgent && current.nodes.find(node => match(node,mostUrgent.user));
  nodeId = userNode?.id ?? current.nodes.find(node => match(node,report.idp))?.id ?? current.nodes[0]?.id ?? '';
  scopeFilter = 'all';
}
function loadReport(newReport: Report, mode: RunMode, filename: string) {
  report = newReport; sourceMode = mode; fileName = filename; view = 'relationships';
  const firstBlock = report.stages.findIndex(s => s.status === 'BLOCK');
  selectStage(firstBlock < 0 ? 0 : firstBlock);
  notice.hidden = true;
  document.title = `Disable ${report.idp} · ExitGraph`;
  render();
}
function render() {
  const run = stage();
  const allRows = report.stages.flatMap(item => item.rows);
  const users = new Set(allRows.map(row => row.user)).size;
  const apps = new Set(allRows.map(row => row.app)).size;
  const modeLabel = {demo:'Recorded demo',local:'Local recorded run',fresh:'New local run'}[sourceMode];
  document.querySelector('#source-mode')!.innerHTML = `${icon(sourceMode === 'demo' ? 'archive' : 'file',17)}${modeLabel}`;
  main.innerHTML = `<div class="shell">
    <aside class="timeline" aria-label="Stages in this run">
      <div class="timeline-inner">
        <div class="side-heading">${icon('layers',19)}<h2>Run stages</h2></div>
        <ol class="stages">${report.stages.map((s,i) => `<li class="${i === stageIndex ? 'selected' : ''}"><button type="button" data-stage="${i}" ${i === stageIndex ? 'aria-current="step"' : ''}>
          <span class="stage-tick">${i+1}</span><span class="stage-copy"><strong>${safe(s.title)}</strong><span class="stage-verdict ${s.status.toLowerCase()}">${icon(s.status,14)}${statusName[s.status]}</span></span></button></li>`).join('')}</ol>
        <div class="run-info"><h3>Run scope</h3><dl>${meta('Realm',report.realm)}${meta('Coverage',`${users} ${users===1?'user':'users'} · ${apps} ${apps===1?'app':'apps'}`)}${meta('Recorded',dateText(report.generatedAt))}</dl></div>
      </div>
    </aside>
    <div class="workspace">
      <div class="page-title"><div><p class="change-type">Identity provider change<span class="mobile-realm"> in ${safe(report.realm)}</span></p><h1>Disable ${safe(report.idp)}</h1></div>
        <div class="operation"><span>Target setting</span><code>enabled = false</code></div></div>
      <section class="decision ${run.status.toLowerCase()}" aria-label="Selected stage decision">
        <div class="decision-title">${badge(run.status)}<span>Stage ${stageIndex+1} of ${report.stages.length}${run.phase ? ` <span class="middot">·</span> ${safe(run.phase)}` : ''}</span></div>
        <h2>${safe(run.title)}</h2><p class="decision-reason">${safe(run.reason)}</p>
        ${run.nextAction ? `<div class="next-action">${icon('next',19)}<span><strong>Next action</strong> ${safe(run.nextAction)}</span></div>` : ''}
      </section>
      <div class="tabs" role="tablist" aria-label="Stage details">${(Object.keys(tabs) as View[]).map(key => `<button id="tab-${key}" data-view="${key}" role="tab" aria-selected="${view===key}" aria-controls="stage-panel" tabindex="${view===key?'0':'-1'}">${tabs[key]}</button>`).join('')}</div>
      <section id="stage-panel" role="tabpanel" aria-labelledby="tab-${view}" tabindex="0"></section>
      <footer><span>ExitGraph</span><span>${sourceMode === 'demo' ? 'Recorded synthetic run' : modeLabel} <span aria-hidden="true">/</span> ${safe(report.runId)}</span></footer>
    </div></div>`;
  renderPanel();
}
function renderPanel() {
  const panel = document.querySelector('#stage-panel')!;
  const s = stage();
  if (view === 'relationships') panel.innerHTML = graphView(s);
  if (view === 'access') panel.innerHTML = accessView(s);
  if (view === 'plan') panel.innerHTML = planView(s);
  if (view === 'evidence') panel.innerHTML = evidenceView(s);
}
function chainMarkup(s: Stage, focused: GraphNode) {
  if (s.nodes.length<2 || s.nodes.length>6 || s.edges.length!==s.nodes.length-1) return '';
  const outgoing = new Map(s.edges.map(e=>[e.from,e]));
  const destinations = new Set(s.edges.map(e=>e.to));
  const starts = s.nodes.filter(n=>!destinations.has(n.id));
  if (outgoing.size!==s.edges.length || destinations.size!==s.edges.length || starts.length!==1) return '';
  const chain: GraphNode[] = [];
  let current: GraphNode | undefined = starts[0];
  while (current && !chain.includes(current)) {
    chain.push(current);
    const edge: GraphEdge | undefined = outgoing.get(current.id);
    current = s.nodes.find(n=>n.id===edge?.to);
  }
  if (chain.length!==s.nodes.length) return '';
  return `<div class="chain" aria-label="Recorded dependency path">${chain.map((node,i) => {
    const edge = outgoing.get(node.id);
    return `<button type="button" class="chain-node ${node.id===focused.id?'current':''}" data-node="${s.nodes.indexOf(node)}" aria-pressed="${node.id===focused.id}">
      ${icon(node.kind.toLowerCase()==='route'?'relation':'node',21)}<span><small>${safe(node.kind)}</small><strong>${safe(node.label)}</strong></span></button>
      ${edge && i<chain.length-1 ? `<div class="chain-link" aria-label="Relationship"><span>${safe(edge.label)}</span><i aria-hidden="true"></i></div>` : ''}`;
  }).join('')}</div>`;
}
function queryDetails(s: Stage, opened=false) {
  const trace = s.traceQuery || s.query;
  const impact = s.impactQuery || (s.traceQuery && s.query!==s.traceQuery ? s.query : '');
  const parts = [{title:s.traceQuery || impact ? 'Dependency path query':'Recorded Relate query',text:trace}];
  if (impact && impact!==trace) parts.push({title:'Affected accounts query',text:impact});
  return parts.map((part,i)=>`<details class="disclosure query" ${opened && i===0?'open':''}><summary>${part.title}</summary><pre><code>${safe(part.text || 'No query was recorded for this stage.')}</code></pre></details>`).join('');
}
function graphView(s: Stage) {
  if (!s.nodes.length) return sectionTitle('Dependency path')+'<p class="empty">This stage returned no graph nodes. Open Evidence for the recorded query and collection status.</p>';
  const focused = s.nodes.find(n => n.id === nodeId) ?? s.nodes[0];
  const related = s.edges.filter(e => e.from === focused.id || e.to === focused.id);
  const index = new Map(s.nodes.map(node => [node.id,node]));
  const neighbors = related.map(e => {
    const outgoing = e.from === focused.id;
    const targetId = outgoing ? e.to : e.from;
    const peer = index.get(targetId);
    return {targetId,peer,label:e.label,outgoing};
  });
  const selectedIndex = s.nodes.findIndex(node => node.id === focused.id);
  const chain = chainMarkup(s, focused);
  return `${sectionTitle('Dependency path',`<span class="small-info">${s.nodes.length} nodes <span aria-hidden="true">/</span> ${s.edges.length} relationships</span>`)}
    <div class="graph-frame">
      <div class="graph-tools"><span>${icon('relation',20)}Relate subgraph</span><label for="node-select">Focus node <select id="node-select">${s.nodes.map((node,i) => `<option value="${i}" ${i === selectedIndex?'selected':''}>${safe(node.label)} · ${safe(node.kind)}</option>`).join('')}</select></label></div>
      ${chain || `<div class="graph-body">
        <div class="focus-node"><span class="node-symbol">${icon('node',27)}</span><div><span>${safe(focused.kind)}</span><strong>${safe(focused.label)}</strong></div></div>
        ${!neighbors.length ? '<p class="no-relations">No relationships touch this node in the recorded query.</p>' : `<ul class="neighbors">${neighbors.map(({targetId,peer,label,outgoing}) => `<li><i class="branch" aria-hidden="true"></i><div class="edge-name"><span class="direction" aria-label="${outgoing?'Outgoing':'Incoming'}">${outgoing?'→':'←'}</span><span>${safe(label)}</span></div>
        <button type="button" class="peer-node" ${peer ? `data-node="${s.nodes.indexOf(peer)}"` : 'disabled'} title="${safe(peer ? 'Inspect '+peer.label : targetId)}"><span><small>${safe(peer?.kind ?? 'Reference')}</small><strong>${safe(peer?.label ?? targetId)}</strong></span>${icon('chevron',15)}</button></li>`).join('')}</ul>`}
      </div>`}
    </div>
    ${queryDetails(s)}
    ${scopePreview(s)}`;
}
function scopePreview(s: Stage) {
  if (!s.rows.length) return '';
  const rows = [...s.rows].sort(compareRows);
  const lead = rows[0];
  return `<div class="scope-preview"><div>${badge(lead.status)}<strong>${safe(lead.user)} <span>/</span> ${safe(lead.app)}</strong><p>${safe(lead.reason)}</p></div>
    <button type="button" class="quiet-button" data-open="access">View access checks</button></div>`;
}
function actionResult(row: AccessRow, action: string) {
  const entry = row.actions && typeof row.actions === 'object' ? row.actions[action] : undefined;
  return typeof entry === 'number' && entry >= 100 && entry <= 599 ? `HTTP ${entry}` : 'Unrecorded';
}
function actionLines(row: AccessRow, property: 'allow'|'deny') {
  const names = values(row[property]);
  return names.length ? names.map(action => `<div class="action-item"><code>${safe(action)}</code><span>${safe(actionResult(row,action))}</span></div>`).join('') : '<span class="unrecorded">Unrecorded</span>';
}
function proofFacts(observation: unknown) {
  if (!object(observation) || typeof observation.fresh!=='boolean' || !object(observation.actions)) return '';
  const steps = values(observation.steps);
  return `<dl class="proof-facts">${meta('Browser context',observation.fresh?'Fresh':'Existing session')}${meta('Sign-in',observation.login===true?'Succeeded':observation.login===false?'Did not complete':undefined)}
    ${meta('Selected route',observation.route)}${meta('Protected responses',Object.entries(observation.actions).map(([action,status])=>action+' '+status).join(' · '))}
    ${steps.length ? meta('Observed steps',steps.join(' / '),'proof-steps') : ''}</dl>`;
}
function accessView(s: Stage) {
  const sortedRows = [...s.rows].sort(compareRows);
  const list = scopeFilter === 'all' ? sortedRows : sortedRows.filter(row => row.user === scopeFilter);
  const users = [...new Set(sortedRows.map(row => row.user))];
  return `${sectionTitle('User access checks',`<label class="filter">User <select id="scope-filter"><option value="-1">All users</option>${users.map((user,i) => `<option value="${i}" ${user===scopeFilter?'selected':''}>${safe(user)}</option>`).join('')}</select></label>`)}
    ${list.length ? `<div class="table-scroll"><table class="access-table"><thead><tr><th>User / app</th><th>Required action</th><th>Forbidden action</th><th>Decision</th></tr></thead><tbody>
    ${list.map((row,i) => `<tr><td><span class="row-person">${safe(row.user)}</span><span class="row-app">${safe(row.app)}</span></td><td>${actionLines(row,'allow')}</td><td>${actionLines(row,'deny')}</td><td>${badge(row.status)}</td></tr>
    <tr class="detail-row"><td colspan="4"><details id="row-${i}"><summary>Inspect ${safe(row.user)} / ${safe(row.app)}</summary><p>${safe(row.reason)}</p><dl class="fact-grid">
    ${meta('App account',row.account)}${meta('Resource',row.resource)}${meta('Authentication strength',row.strength)}${meta('Observed at',row.observedAt ? dateText(row.observedAt):undefined)}
    ${row.expectedAccount ? meta('Expected app account',row.expectedAccount) : ''}${row.observedAccount ? meta('Observed app account',row.observedAccount) : ''}
    ${row.issuer ? meta('Issuer',row.issuer) : ''}${row.subject ? meta('Subject',row.subject) : ''}
    ${row.authTime ? meta('Authentication time',typeof row.authTime==='number' && Number.isFinite(new Date(row.authTime*1000).getTime()) ? dateText(new Date(row.authTime*1000).toISOString()) : row.authTime) : ''}
    ${row.pathObserved!==undefined ? meta('Observed path',row.pathObserved) : ''}${row.fresh!==undefined ? meta('Fresh browser context',row.fresh) : ''}${row.source ? meta('Source',row.source) : ''}</dl>
    ${row.observation ? `${proofFacts(row.observation)}<details class="disclosure"><summary>Browser verification record</summary><pre><code>${safe(JSON.stringify(row.observation,null,2))}</code></pre></details>` : ''}
    </details></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No user or app checks were recorded for this stage.</p>'}`;
}
function planView(s: Stage) {
  return sectionTitle('Change plan')+(s.steps.length ? `<ol class="plan-list">${s.steps.map((step,i) => `<li><span class="plan-number">${i+1}</span><div><div class="plan-caption"><h3>${safe(step.label)}</h3>${badge(step.status)}</div><p>${safe(step.detail)}</p></div></li>`).join('')}</ol>` : '<p class="empty">This stage contains no plan steps.</p>');
}
function evidenceView(s: Stage) {
  return `${sectionTitle('Run evidence',`<span class="small-info">${s.sources.length} ${s.sources.length===1?'source':'sources'}</span>`)}
    <dl class="evidence-meta">${meta('Run ID',report.runId)}${meta('Stage time',dateText(s.at))}${meta('Configuration hash',s.configHash,'hash')}${sourceMode==='local'?meta('Opened file',fileName):''}</dl>
    ${queryDetails(s,true)}
    <h3 class="source-title">Configuration and verification sources</h3>
    ${s.sources.length ? `<ul class="sources">${s.sources.map(source => `<li><details><summary><span>${safe(source.label)}</span>${source.target?`<small class="source-target">${safe(source.target)}</small>`:''}<span class="source-status">${safe(source.status)}</span></summary>${proofFacts(source.value)}<dl>
    ${meta('Source path',source.path)}${meta('Collected',dateText(source.at))}${source.target?meta('Target',source.target):''}${source.dataHash?meta('Source hash',source.dataHash,'hash'):''}</dl>
    ${source.value!==undefined?`<pre><code>${safe(typeof source.value==='string'?source.value:JSON.stringify(source.value,null,2))}</code></pre>`:''}</details></li>`).join('')}</ul>` : '<p class="empty">No source records were exported for this stage.</p>'}`;
}
function openView(next: View, focusTab: boolean) {
  view = next;
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(tab => {
    const active = tab.dataset.view === next;
    tab.setAttribute('aria-selected',String(active)); tab.tabIndex = active ? 0 : -1;
    if (active && focusTab) tab.focus();
  });
  document.querySelector('#stage-panel')!.setAttribute('aria-labelledby',`tab-${next}`);
  renderPanel();
}
main.addEventListener('click',event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
  if (!button) return;
  if (button.dataset.stage !== undefined) {
    selectStage(Number(button.dataset.stage)); render();
    main.querySelector<HTMLButtonElement>(`[data-stage="${stageIndex}"]`)?.focus({preventScroll:true});
  } else if (button.dataset.view || button.dataset.open) {
    openView((button.dataset.view ?? button.dataset.open) as View,Boolean(button.dataset.open));
  } else if (button.dataset.node !== undefined) {
    nodeId = stage().nodes[Number(button.dataset.node)].id;
    renderPanel(); document.querySelector<HTMLElement>('#node-select')?.focus({preventScroll:true});
  }
});
main.addEventListener('keydown',event => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.matches('[data-view]')) return;
  const keys = Object.keys(tabs) as View[];
  const index = keys.indexOf(view);
  const destination: Record<string,number> = { ArrowRight:(index+1)%keys.length,ArrowLeft:(index+keys.length-1)%keys.length,Home:0,End:keys.length-1 };
  if (event.key in destination) { event.preventDefault(); openView(keys[destination[event.key]],true); }
});
main.addEventListener('change',event => {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const select = event.target;
  if (select.id === 'node-select') nodeId = stage().nodes[Number(select.value)].id;
  if (select.id === 'scope-filter') {
    const users = [...new Set([...stage().rows].sort(compareRows).map(row=>row.user))];
    scopeFilter = users[Number(select.value)] ?? 'all';
  }
  renderPanel(); document.getElementById(select.id)?.focus({preventScroll:true});
});
function reportError(message: string) { notice.textContent = message; notice.hidden = false; }
type LabState = {state:'idle'|'running'|'done'|'failed';token:string;error?:string};
const labButton = document.querySelector<HTMLButtonElement>('#run-lab')!;
const labBanner = document.querySelector<HTMLElement>('#lab-status')!;
const resultButton = document.querySelector<HTMLButtonElement>('#open-result')!;
let launcherAvailable = false;
let labBusy = false;
let retryStatus = false;
let waitingReport: Report | undefined;
function showLabStatus(message:string, openLast=false) {
  labBanner.hidden=false;
  labBanner.querySelector('span')!.textContent=message;
  resultButton.hidden=!openLast;
}
async function labState():Promise<LabState> {
  const response=await fetch('/api/lab',{cache:'no-store',credentials:'same-origin'});
  if (!response.ok) throw new Error('The local launcher did not return its status.');
  const state:unknown=await response.json();
  if (!object(state) || !['idle','running','done','failed'].includes(String(state.state)) || typeof state.token!=='string') throw new Error('The local launcher returned an invalid status.');
  return state as LabState;
}
async function fetchLocalResult() {
  const response=await fetch('/api/lab/report',{cache:'no-store',credentials:'same-origin'});
  if (!response.ok || response.headers.get('x-exitgraph-source')!=='local-recording') throw new Error('The completed report could not be read from this launcher.');
  return parseReport(await response.json() as unknown);
}
async function runLocal(start:boolean) {
  if (!launcherAvailable || labBusy) return;
  const selectedFile=loadSequence;
  labBusy=true;labButton.disabled=true;labButton.textContent='Running test…';waitingReport=undefined;
  showLabStatus('Checking the isolated local lab…');
  try {
    let state=await labState();
    if (start && state.state!=='running') {
      const response=await fetch('/api/lab',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'x-exitgraph-lab':state.token}});
      if (!response.ok && response.status!==409) throw new Error('The local launcher could not start the test.');
      state=await labState();
    }
    if (state.state==='running') showLabStatus('Running fresh sign-ins and protected actions in a disposable local realm…');
    while (state.state==='running') { await new Promise(done=>setTimeout(done,1100));state=await labState(); }
    retryStatus=false;
    if (state.state==='failed') {
      showLabStatus('The local run failed. '+(state.error || 'Check the launcher terminal and retry.'));
      return;
    }
    if (state.state!=='done') {showLabStatus('The local launcher is ready. Start an isolated test to create a run.');return;}
    waitingReport=await fetchLocalResult();
    if (selectedFile===loadSequence) {
      loadReport(waitingReport,'fresh','');
      showLabStatus('Completed locally at '+dateText(waitingReport.generatedAt)+'.');
    } else showLabStatus('The isolated test completed while you were viewing another file.',true);
  } catch (error) {
    retryStatus=true;showLabStatus(error instanceof Error?error.message:'The local launcher could not be reached.');
  } finally {
    labBusy=false;labButton.disabled=false;labButton.textContent=retryStatus?'Check local status':'Run isolated test';
  }
}
labButton.addEventListener('click',()=>void runLocal(!retryStatus));
resultButton.addEventListener('click',async ()=>{
  if (!launcherAvailable) return;
  try {
    const latest=waitingReport ?? await fetchLocalResult();
    ++loadSequence;loadReport(latest,waitingReport?'fresh':'local','Local launcher');
    showLabStatus('Local result recorded at '+dateText(latest.generatedAt)+'.');
  } catch (error) {showLabStatus(error instanceof Error?error.message:'The report could not be opened.');}
});
async function connectLauncher(response:Response) {
  if (location.origin!=='http://127.0.0.1:4174' || response.headers.get('x-exitgraph-local-launcher')!=='enabled') return;
  launcherAvailable=true;labButton.hidden=false;
  document.querySelector('.mast-inner')?.classList.add('with-launcher');
  try {
    const state=await labState();
    if (state.state==='done') showLabStatus('A previous local result is available.',true);
    if (state.state==='running') void runLocal(false);
  } catch {showLabStatus('The local launcher could not be reached. Check the launcher terminal.');}
}
document.querySelector('#open-file')!.addEventListener('click',() => input.click());
input.addEventListener('change',async () => {
  const file = input.files?.[0];
  if (!file) return;
  const sequence = ++loadSequence;
  try {
    if (file.size > 32*1024*1024) throw new Error('Choose a report under 32 MiB.');
    const imported = parseReport(JSON.parse(await file.text()) as unknown);
    if (sequence === loadSequence) loadReport(imported,'local',file.name);
  } catch (error) {
    if (sequence === loadSequence) reportError(`Could not open this run. ${error instanceof SyntaxError?'The file must contain valid JSON.':error instanceof Error?error.message:''}`);
  } finally { input.value = ''; }
});
async function openDemo() {
  const sequence = loadSequence;
  try {
    const response = await fetch('./report.json',{cache:'no-store'});
    if (!response.ok) throw new Error();
    const demo = parseReport(await response.json() as unknown);
    const mode: RunMode = response.headers.get('x-exitgraph-source')==='local-recording' ? 'local' : 'demo';
    if (sequence === loadSequence) loadReport(demo,mode,'report.json');
    await connectLauncher(response);
  } catch {
    if (sequence !== loadSequence) return;
    main.innerHTML = '<section class="empty-run"><h1>Open an ExitGraph run</h1><p>The recorded demo could not be loaded. Choose a local report JSON file to inspect its stages and evidence.</p><button type="button" class="open-run" id="empty-open">Open run file</button></section>';
    document.querySelector('#empty-open')?.addEventListener('click',()=>input.click());
  }
}
void openDemo();
