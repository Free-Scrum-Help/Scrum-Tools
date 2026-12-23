// Quarter Planner. Needs shared.js, which works out capacity the same way for the Capacity Planner.
//
// The plan is one object. Everything on screen is drawn from it, and every change goes through change().
//   team    { id, name, color, region, useBankHols, points, focus, people:[{ id, name, fte, leave:[days per sprint] }], fixed }
//   feature { id, key, title, theme, size, teamId, sprint, len, needs:[feature ids that must finish first] }
// A feature without a team or sprint is "not placed". `fixed` holds ready-made capacity for plans opened
// from a link, because links leave out people's names and leave.

const KEY = 'quarterPlannerV1', $ = (id) => document.getElementById(id);
const VOTES = [1, 2, 3, 4, 5], RISK = ['Not discussed', 'Resolved', 'Owned', 'Accepted', 'Mitigated'];
let plan, S = [], tab = 'board', viewing = null, saveTimer = null;

// ── The plan ──
function nextQuarter() {
  const now = new Date(), d = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 + 3, 1);
  const name = `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  return { name, start: toDateStr(d) };
}
const blankPlan = () => ({ ...nextQuarter(), sprintDays: 10, sprints: 6, first: 1, unit: 'points', keepLast: false, teams: [], features: [], objectives: [], risks: [], dates: [], votes: {} });
const newTeam = (name) => ({ id: uid('t'), name, color: TEAM_PALETTE[plan.teams.length % TEAM_PALETTE.length], region: DEFAULT_REGION, useBankHols: true, points: '', focus: 80, people: [], fixed: null });
const newFeature = (title) => ({ id: uid('f'), key: '', title, theme: '', size: '', teamId: null, sprint: null, len: 1, needs: [] });

// Plans can come from a file or a link, so ids are made fresh, numbers are clamped and only known fields are kept.
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(parseDateLocal(d));
const list = (x, max) => (Array.isArray(x) ? x : []).filter((v) => v && typeof v === 'object').slice(0, max);
function cleanQuarter(p) {
  const base = blankPlan(), sprints = Math.round(num(p.sprints, 1, 12, 6)), tid = {}, fid = {};
  const teams = list(p.teams, 40).map((t, i) => {
    const id = uid('t'); if (t.id) tid[t.id] = id;
    return { id, name: text(t.name, 80) || 'Team', color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : TEAM_PALETTE[i % TEAM_PALETTE.length],
      region: REGION_LABELS[t.region] ? t.region : DEFAULT_REGION, useBankHols: t.useBankHols !== false, points: num(t.points, 0, 100000, ''), focus: num(t.focus, 5, 100, 80),
      people: list(t.people, 200).map((m) => ({ id: uid('m'), name: text(m.name, 80) || 'Unnamed', fte: num(m.fte, 0.05, 1, 1), leave: Array.from({ length: sprints }, (_, s) => num(m.leave?.[s], 0, 60, 0)) })),
      fixed: Array.isArray(t.fixed) ? Array.from({ length: sprints }, (_, s) => num(t.fixed[s], 0, 100000, null)) : null };
  });
  const raw = list(p.features, 600), features = raw.map((f) => {
    const id = uid('f'); if (f.id) fid[f.id] = id;
    const placed = tid[f.teamId] && Number.isInteger(f.sprint) && f.sprint >= 0 && f.sprint < sprints;
    return { id, key: text(f.key, 40), title: text(f.title, 300) || 'Untitled', theme: text(f.theme, 80), size: num(f.size, 0, 100000, ''), teamId: tid[f.teamId] || null,
      sprint: placed ? f.sprint : null, len: placed ? Math.round(num(f.len, 1, sprints - f.sprint, 1)) : 1, needs: [] };
  });
  features.forEach((f, i) => { f.needs = [...new Set((Array.isArray(raw[i].needs) ? raw[i].needs : []).map((n) => fid[n]))].filter((n) => n && n !== f.id); });
  return { name: text(p.name, 120) || base.name, start: isDate(p.start) ? p.start : base.start, sprintDays: Math.round(num(p.sprintDays, 1, 30, 10)), sprints, first: Math.round(num(p.first, 1, 9999, 1)),
    unit: p.unit === 'days' ? 'days' : 'points', keepLast: !!p.keepLast, teams, features,
    objectives: list(p.objectives, 200).map((o) => ({ id: uid('o'), teamId: tid[o.teamId] || null, text: text(o.text, 400), value: num(o.value, 0, 10, ''), stretch: !!o.stretch })),
    risks: list(p.risks, 200).map((r) => ({ id: uid('r'), text: text(r.text, 400), owner: text(r.owner, 80), status: RISK.includes(r.status) ? r.status : RISK[0] })),
    dates: list(p.dates, 60).filter((d) => isDate(d.date)).map((d) => ({ id: uid('d'), title: text(d.title, 80) || 'Date', date: d.date })),
    votes: Object.fromEntries(VOTES.map((v) => [v, Math.round(num(p.votes?.[v], 0, 999, 0))])) };
}

function save() {
  if (viewing) return;
  $('saved').textContent = 'Saving…'; $('saved').className = 'save-lz';
  clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500);
}
function flush() {
  clearTimeout(saveTimer); saveTimer = null; if (viewing) return;
  try { localStorage.setItem(KEY, JSON.stringify(plan)); $('saved').textContent = '✓ Saved'; $('saved').className = 'save-lz saved'; } catch { $('saved').textContent = 'Not saved'; }
}
addEventListener('pagehide', () => { if (saveTimer) flush(); });

// ── Sums ──
const byId = (arr, id) => arr.find((x) => x.id === id);
const team = (id) => byId(plan.teams, id), feature = (id) => byId(plan.features, id);
const isPlaced = (f) => !!f.teamId && f.sprint !== null, endOf = (f) => f.sprint + f.len - 1;
const nf = (n) => String(Math.round(n * 10) / 10);
const amount = (n) => nf(n) + (plan.unit === 'days' ? (n === 1 ? ' day' : ' days') : n === 1 ? ' pt' : ' pts');
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const sName = (i) => 'Sprint ' + (plan.first + i);
const short = (d) => parseDateLocal(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const quote = (f) => `“${f.title.length > 60 ? f.title.slice(0, 58) + '…' : f.title}”`;

function workOutSprints() {
  S = []; let from = plan.start;
  for (let i = 0; i < plan.sprints; i++) {
    const dates = workingDatesInSprint(from, plan.sprintDays), last = parseDateLocal(dates.at(-1));
    S.push({ start: dates[0], end: dates.at(-1) });
    last.setDate(last.getDate() + 1); from = toDateStr(last);
  }
}
const holidaysOf = (t, i) => (t.useBankHols ? getBankHolsInSprint(S[i].start, plan.sprintDays, t.region) : []);

// The same sum as the Capacity Planner: usual points x share of the team's days that are really available.
// In person days it is the available days x the share of time kept for planned work.
function capacity(t, i) {
  if (t.fixed) return t.fixed[i] ?? null;
  const s = teamSummary({ sprintDays: plan.sprintDays, startDate: S[i].start, useBankHols: t.useBankHols, region: t.region, excludedBankHols: [], velocity: t.points,
    dev: t.people.map((m) => ({ holidays: m.leave[i] || 0, fte: m.fte, sprintDaysOverride: null })), qa: [] });
  if (plan.unit === 'days') return t.people.length ? Math.round(s.totalAvail * t.focus) / 100 : null;
  if (!(parseFloat(t.points) > 0)) return null;
  if (!t.people.length) return Math.round(t.points * Math.round(((plan.sprintDays - s.bhDays) / plan.sprintDays) * 100) / 100);
  return s.estPts;
}
// Work that runs over several sprints is spread evenly across them
const load = (t, i) => plan.features.reduce((a, f) => a + (f.teamId === t.id && isPlaced(f) && f.sprint <= i && endOf(f) >= i ? (parseFloat(f.size) || 0) / f.len : 0), 0);
const isKeptFree = (i) => plan.keepLast && plan.sprints > 1 && i === plan.sprints - 1;
function loadLevel(t, i) {
  const cap = capacity(t, i), used = load(t, i);
  if (isKeptFree(i)) return used > 0 ? 'warn' : '';
  if (cap === null) return '';
  return used > cap + 0.05 ? 'bad' : used > cap * 0.9 ? 'warn' : '';
}

// How a feature stands against one it needs first
function linkState(f, first) {
  if (!isPlaced(f)) return 'open';
  if (!isPlaced(first)) return 'missing';
  return endOf(first) < f.sprint ? 'ok' : endOf(first) === f.sprint && first.sprint <= f.sprint ? 'same' : 'wrong';
}
const needsOf = (f) => f.needs.map(feature).filter(Boolean);
const cardLevel = (f) => { const st = needsOf(f).map((n) => linkState(f, n)); return st.includes('wrong') ? 'bad' : st.some((x) => x === 'same' || x === 'missing') ? 'warn' : ''; };
// Would making f need `first` create a loop?
function loops(f, first, seen = new Set()) {
  if (first.id === f.id) return true;
  if (seen.has(first.id)) return false; seen.add(first.id);
  return needsOf(first).some((n) => loops(f, n, seen));
}

function issues() {
  const out = [], add = (level, msg, go) => out.push({ level, msg, go });
  plan.features.forEach((f) => needsOf(f).forEach((n) => {
    const st = linkState(f, n);
    if (st === 'wrong') add('bad', `${quote(f)} starts in ${sName(f.sprint)}, but it needs ${quote(n)}, which finishes in ${sName(endOf(n))}.`, f.id);
    if (st === 'missing') add('warn', `${quote(f)} needs ${quote(n)}, which isn't placed yet.`, n.id);
    if (st === 'same') add('warn', `${quote(f)} needs ${quote(n)} first, and that only finishes in the same sprint.`, f.id);
  }));
  plan.teams.forEach((t) => {
    S.forEach((_, i) => {
      const cap = capacity(t, i), used = load(t, i);
      if (isKeptFree(i)) { if (used > 0) add('warn', `${t.name} has ${amount(used)} in ${sName(i)}, which you wanted to keep free.`); }
      else if (cap !== null && used > cap + 0.05) add('bad', `${t.name} is over in ${sName(i)}: ${amount(used)} planned, ${amount(cap)} available.`);
    });
    if (S.every((_, i) => capacity(t, i) === null)) add('warn', plan.unit === 'days' ? `${t.name} has nobody in it, so its load can't be checked.` : `${t.name} has no usual points per sprint, so its load can't be checked.`, 'teams');
  });
  const noSize = plan.features.filter((f) => isPlaced(f) && f.size === '');
  if (noSize.length) add('warn', `${count(noSize.length, 'placed feature has', 'placed features have')} no size, so the load looks lighter than it is.`, noSize[0].id);
  const loose = plan.features.filter((f) => !isPlaced(f)).length;
  if (loose) add('info', `${count(loose, 'feature is', 'features are')} not placed yet.`);
  const open = plan.risks.filter((r) => r.text.trim() && r.status === RISK[0]).length;
  if (open) add('info', `${count(open, 'risk hasn’t', 'risks haven’t')} been discussed yet.`, 'goals');
  return out.sort((a, b) => ['bad', 'warn', 'info'].indexOf(a.level) - ['bad', 'warn', 'info'].indexOf(b.level));
}
function totals() {
  let cap = 0, used = 0, over = 0, known = false;
  plan.teams.forEach((t) => S.forEach((_, i) => {
    used += load(t, i); if (loadLevel(t, i) === 'bad') over++;
    const c = isKeptFree(i) ? null : capacity(t, i); if (c !== null) { cap += c; known = true; }
  }));
  const wrong = plan.features.reduce((a, f) => a + needsOf(f).filter((n) => linkState(f, n) === 'wrong').length, 0);
  return { cap: known ? cap : null, used, over, wrong, loose: plan.features.filter((f) => !isPlaced(f)).length };
}
const averageVote = () => { const n = VOTES.reduce((a, v) => a + (plan.votes[v] || 0), 0); return n ? { n, avg: VOTES.reduce((a, v) => a + v * (plan.votes[v] || 0), 0) / n } : null; };

// ── Drawing ──
const opt = (value, label, chosen) => `<option value="${esc(value)}" ${String(value) === String(chosen ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
function draw() {
  workOutSprints(); drawSetup(); drawTotals();
  document.querySelectorAll('.tab').forEach((b) => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  $('tabs').hidden = !plan.teams.length && !plan.features.length;
  drawView();
}
function drawView() {
  const at = { x: document.querySelector('.board-scroll')?.scrollLeft || 0 };
  $('view').innerHTML = !plan.teams.length && !plan.features.length ? emptyView() : { board: boardView, teams: teamsView, goals: goalsView, roadmap: roadmapView }[tab]();
  const sc = document.querySelector('.board-scroll'); if (sc) { sc.scrollLeft = at.x; drawLines(); }
}
function change(fn, { redraw = true } = {}) { fn(); save(); if (redraw) draw(); else { workOutSprints(); drawTotals(); } }

function drawSetup() {
  if ($('setup').contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox])')) { $('span').textContent = spanText(); return; }
  $('setup').innerHTML = `<details class="card setup-card" ${narrow.matches && plan.teams.length && !setupOpen ? '' : 'open'}><summary><b>${esc(plan.name)}</b> ${count(S.length, 'sprint')} from ${short(plan.start)}</summary><div class="setup">
    <div class="name"><label class="lbl" for="p-name">Plan</label><input class="input" id="p-name" data-plan="name" value="${esc(plan.name)}" maxlength="120"></div>
    <div><label class="lbl" for="p-start">First day</label><input class="input" type="date" id="p-start" data-plan="start" value="${esc(plan.start)}"></div>
    <div><label class="lbl" for="p-sprints">Sprints</label><input class="input" type="number" id="p-sprints" data-plan="sprints" min="1" max="12" value="${plan.sprints}"></div>
    <div><label class="lbl" for="p-days">Working days each</label><input class="input" type="number" id="p-days" data-plan="sprintDays" min="1" max="30" value="${plan.sprintDays}"></div>
    <div><label class="lbl" for="p-first">First sprint number</label><input class="input" type="number" id="p-first" data-plan="first" min="1" max="9999" value="${plan.first}"></div>
    <div><label class="lbl" for="p-unit">Size work in</label><select class="input" id="p-unit" data-plan="unit">${opt('points', 'Story points', plan.unit)}${opt('days', 'Person days', plan.unit)}</select></div>
    <div class="wide"><span class="muted" id="span">${spanText()}</span><label class="check"><input type="checkbox" data-plan="keepLast" ${plan.keepLast ? 'checked' : ''}> Keep the last sprint free for planning and catching up</label></div>
  </div></details>`;
}
const narrow = matchMedia('(max-width:880px)'); let setupOpen = false;
narrow.addEventListener('change', drawSetup);
$('setup').addEventListener('click', (e) => { if (e.target.closest('summary')) setupOpen = !e.target.closest('details').open; });
const spanText = () => `Runs from ${parseDateLocal(S[0].start).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} to ${parseDateLocal(S.at(-1).end).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`;

function drawTotals() {
  if (!plan.teams.length) { $('totals').innerHTML = ''; return; }
  const t = totals(), pct = t.cap ? Math.round((t.used / t.cap) * 100) : null, cell = (v, l, c = '', first = '') => `<div class="tot ${first}"><b class="${c}">${v}</b><span>${l}</span></div>`;
  $('totals').innerHTML = `<section class="card totals" aria-label="Totals">
    ${cell(t.cap === null ? amount(t.used) : `${nf(t.used)} of ${amount(t.cap)}`, 'planned of what the teams can take on', '', 'first')}
    ${cell(pct === null ? '—' : pct + '%', 'of capacity used', pct === null ? '' : pct > 100 ? 'bad' : pct > 90 ? 'warn' : 'ok')}
    ${cell(t.over, t.over === 1 ? 'team sprint over capacity' : 'team sprints over capacity', t.over ? 'bad' : 'ok')}
    ${cell(t.wrong, t.wrong === 1 ? 'dependency in the wrong order' : 'dependencies in the wrong order', t.wrong ? 'bad' : 'ok')}
    ${cell(t.loose, t.loose === 1 ? 'feature not placed' : 'features not placed', t.loose ? 'warn' : 'ok')}
  </section>`;
}

const plannerTeams = () => { try { const p = JSON.parse(localStorage.getItem('capacityPlannerV3')); return p && Array.isArray(p.teams) ? p : null; } catch { return null; } };
function emptyView() {
  const mine = plannerTeams()?.teams.length;
  return `<section class="card empty"><h2>Start with your teams</h2>
    <p>Add the teams, then the features they need to deliver. The board shows straight away where a team has too much, or where work is planned before something it depends on.</p>
    <div class="go">${mine ? `<button class="btn btn-primary" data-act="use-planner">Use my ${count(mine, 'team')} from the Capacity Planner</button>` : ''}
      <form class="add-line" data-form="team"><input class="input" name="v" placeholder="Team name" aria-label="Team name" maxlength="80"><button class="btn ${mine ? 'btn-ghost' : 'btn-primary'}">Add team</button></form>
      <button class="btn btn-ghost" data-act="open-file">Open a Jira export</button><button class="btn btn-ghost" data-act="example">See an example</button></div></section>`;
}

// Board
function card(f, style = '') {
  const t = team(f.teamId), ns = needsOf(f), lv = cardLevel(f), placed = isPlaced(f);
  const meta = [f.key && esc(f.key), f.size !== '' ? amount(f.size) : '<span class="warn">no size</span>', ns.length && `<span class="${lv}">needs ${count(ns.length, 'other')}</span>`].filter(Boolean).join(', ');
  return `<div class="fcard ${lv ? 'p-' + lv : ''}" role="button" tabindex="0" data-f="${f.id}" style="${style}" aria-label="${esc(`${f.title}. ${placed ? `${t.name}, ${sName(f.sprint)}` : 'Not placed'}. Open to edit`)}"><div class="ft">${esc(f.title)}</div><div class="fm">${meta}</div>${placed ? '<span class="grip" title="Drag to make it longer or shorter"></span>' : ''}</div>`;
}
function lanes(fs) { // stack cards that overlap in time
  const ends = []; return fs.sort((a, b) => a.sprint - b.sprint || b.len - a.len).map((f) => { let l = ends.findIndex((e) => e < f.sprint); if (l < 0) l = ends.push(-1) - 1; ends[l] = endOf(f); return [f, l]; });
}
function boardView() {
  const loose = plan.features.filter((f) => !isPlaced(f)), probs = issues();
  const heads = S.map((s, i) => {
    const named = plan.teams.filter((t) => !t.fixed), hol = [...new Set(named.flatMap((t) => holidaysOf(t, i).map((h) => { // say where, unless everyone has it off
      const same = named.every((x) => holidaysOf(x, i).some((y) => y.date === h.date)); return `${h.name}, ${short(h.date)}${same ? '' : ` (${REGION_LABELS[t.region]})`}`; })))], on = plan.dates.filter((d) => d.date >= s.start && d.date <= s.end);
    return `<div class="bh ${isKeptFree(i) ? 'free' : ''}"><b>${sName(i)}</b>${short(s.start)} to ${short(s.end)}${isKeptFree(i) ? '<br>Kept free' : ''}${hol.map((h) => `<span class="hol">${esc(h)}</span>`).join('')}${on.map((d) => `<span class="mile">◆ ${esc(d.title)}, ${short(d.date)}</span>`).join('')}</div>`;
  }).join('');
  const rows = plan.teams.map((t) => {
    const ls = lanes(plan.features.filter((f) => f.teamId === t.id && isPlaced(f))), n = ls.reduce((a, [, l]) => Math.max(a, l + 1), 0);
    const all = S.map((_, i) => capacity(t, i)), cap = all.reduce((a, c, i) => a + (isKeptFree(i) ? 0 : c || 0), 0), used = S.reduce((a, _, i) => a + load(t, i), 0);
    return `<div class="brow" style="grid-template-rows:auto repeat(${n},auto) minmax(26px,auto)">
      <div class="tname" style="grid-column:1;grid-row:1/span ${n + 2}"><span class="dot" style="background:${t.color}"></span>${esc(t.name)}<small>${all.every((c) => c === null) ? `${amount(used)} planned` : `${nf(used)} of ${amount(cap)}`}</small></div>
      ${S.map((_, i) => `<div class="cell ${isKeptFree(i) ? 'free' : ''}" data-team="${t.id}" data-sprint="${i}" style="grid-column:${i + 2};grid-row:1/span ${n + 2}"></div>`).join('')}
      ${S.map((_, i) => { const c = all[i], u = load(t, i); return `<div class="load ${loadLevel(t, i)}" style="grid-column:${i + 2};grid-row:1"><span><b>${nf(u)}</b>${c === null ? ` ${plan.unit === 'days' ? 'days' : 'pts'}` : ` of ${amount(c)}`}</span><div class="bar"><i style="width:${c ? Math.min(100, (u / c) * 100) : u ? 100 : 0}%"></i></div></div>`; }).join('')}
      ${ls.map(([f, l]) => card(f, `grid-column:${f.sprint + 2}/span ${f.len};grid-row:${l + 2}`)).join('')}
    </div>`;
  }).join('');
  return `<section class="card"><div class="card-head"><h2>Not placed yet</h2><span class="muted">${loose.length ? matchMedia('(hover:none)').matches ? 'Tap a feature to choose its team and sprint.' : 'Drag a feature onto a team and sprint, or open it to choose.' : 'Everything has a team and a sprint.'}</span>
      <form class="add-line" data-form="feature"><input class="input" name="v" placeholder="Add a feature" aria-label="Feature title" maxlength="300"><button class="btn btn-primary">Add</button></form></div>
      <div class="tray" id="tray">${loose.map((f) => card(f)).join('') || '<span class="muted">Drop a feature here to take it off the board.</span>'}</div></section>
    <section class="card"><div class="card-head"><h2>Board</h2><span class="muted">Each line runs from the work that comes first to the work that needs it.</span></div>
      ${plan.teams.length ? `<div class="board-scroll"><div class="board" id="board" style="--n:${S.length}"><div class="brow"><div class="tname" style="z-index:5">Team</div>${heads}</div>${rows}<svg class="lines" id="lines" aria-hidden="true"></svg></div></div>` : '<div class="empty"><p>Add a team to start placing features.</p><button class="btn btn-primary" data-act="go-teams">Add a team</button></div>'}</section>
    <section class="card"><div class="card-head"><h2>Worth a look</h2><span class="muted">${probs.length ? count(probs.length, 'thing') + ' to check before you commit' : ''}</span></div>
      ${probs.length ? `<ul class="issues">${probs.map((p) => `<li><span class="sev ${p.level}" aria-hidden="true">${p.level === 'info' ? 'i' : '!'}</span><span>${esc(p.msg)}</span>${p.go ? `<button class="btn btn-ghost" data-go="${p.go}">Open</button>` : '<span></span>'}</li>`).join('')}</ul>` : '<p class="muted" style="padding:16px 18px">Nothing stands out. Every team fits and every dependency is in the right order.</p>'}</section>`;
}
function drawLines() {
  const svg = $('lines'), board = $('board'); if (!svg || !board) return;
  const o = board.getBoundingClientRect(), box = (id) => { const e = board.querySelector(`.fcard[data-f="${id}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, y: r.top - o.top + r.height / 2 }; };
  svg.innerHTML = plan.features.filter(isPlaced).flatMap((f) => needsOf(f).filter(isPlaced).map((n) => {
    const a = box(n.id), b = box(f.id); if (!a || !b) return '';
    const st = linkState(f, n), c = st === 'wrong' ? 'bad' : st === 'same' ? 'warn' : '', bend = Math.max(26, Math.min(70, Math.abs(b.l - a.r) / 2)), x = b.l - 1;
    return `<path class="${c}" data-a="${n.id}" data-b="${f.id}" d="M${a.r} ${a.y} C${a.r + bend} ${a.y} ${x - bend} ${b.y} ${x - 6} ${b.y} M${x - 7} ${b.y - 4} L${x} ${b.y} L${x - 7} ${b.y + 4}"/>`;
  })).join('');
}
new ResizeObserver(drawLines).observe($('view'));
document.fonts?.ready.then(drawLines);

// Teams and leave
function teamsView() {
  const mine = plannerTeams()?.teams.length, days = plan.unit === 'days';
  return `<section class="card"><div class="card-head"><h2>Teams</h2><span class="muted">Leave is in working days. Bank holidays are taken off for you.</span>
    <span class="add-line">${mine && !viewing ? `<button class="btn btn-ghost" data-act="use-planner">Bring in ${count(mine, 'team')} from the Capacity Planner</button>` : ''}<form class="add-line" data-form="team"><input class="input" name="v" placeholder="Team name" aria-label="Team name" maxlength="80"><button class="btn btn-primary">Add team</button></form></span></div></section>
  ${plan.teams.map((t) => `<section class="card" data-t="${t.id}"><div class="team-fields">
      <div style="flex:1 1 200px"><label class="lbl" for="n-${t.id}">Team</label><input class="input" id="n-${t.id}" data-team-field="name" value="${esc(t.name)}" maxlength="80"></div>
      ${t.fixed ? '' : `${days ? `<div><label class="lbl" for="o-${t.id}">Time for planned work, %</label><input class="input" type="number" min="5" max="100" id="o-${t.id}" data-team-field="focus" value="${t.focus}"></div>`
        : `<div><label class="lbl" for="o-${t.id}">Usual points per sprint</label><input class="input" type="number" min="0" id="o-${t.id}" data-team-field="points" value="${t.points}" placeholder="e.g. 40"></div>`}
      <div><label class="lbl" for="g-${t.id}">Bank holidays</label><select class="input" id="g-${t.id}" data-team-field="region">${Object.entries(REGION_LABELS).filter(([r]) => regionAvailable(r)).map(([r, l]) => opt(r, l, t.useBankHols ? t.region : '')).join('')}${opt('none', 'None', t.useBankHols ? '' : 'none')}</select></div>`}
      <button class="btn btn-danger" data-act="remove-team">Remove team</button></div>
      <div class="tbl-scroll"><table class="leave"><thead><tr><th>${t.fixed ? '' : 'Person'}</th>${t.fixed ? '' : '<th>Part-time<br>(1 = full)</th>'}${S.map((s, i) => `<th>${sName(i)}<br>${short(s.start)}${t.fixed ? '' : holidaysOf(t, i).map((h) => `<span class="hol" title="${esc(h.name)}">−1 ${short(h.date)}</span>`).join('')}</th>`).join('')}${t.fixed ? '' : '<th></th>'}</tr></thead>
        <tbody>${t.fixed ? '' : t.people.map((m) => `<tr data-m="${m.id}"><td><input class="input who" data-person="name" value="${esc(m.name)}" aria-label="Name" maxlength="80"></td><td><input class="input num" type="number" min="0.05" max="1" step="0.1" data-person="fte" value="${m.fte}" aria-label="Part-time for ${esc(m.name)}"></td>${S.map((_, i) => `<td><input class="input num" type="number" min="0" max="${plan.sprintDays}" step="0.5" data-leave="${i}" value="${m.leave[i] || ''}" placeholder="0" aria-label="Leave for ${esc(m.name)} in ${sName(i)}"></td>`).join('')}<td><button class="btn btn-danger" data-act="remove-person" aria-label="Remove ${esc(m.name)}">✕</button></td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Can take on</td>${t.fixed ? '' : '<td></td>'}${S.map((_, i) => `<td data-cap="${i}">${capText(t, i)}</td>`).join('')}${t.fixed ? '' : '<td></td>'}</tr></tfoot></table></div>
      ${t.fixed ? '<p class="muted" style="padding:10px 18px 14px">This plan came from a link, so it has totals only. Names and leave weren’t shared.</p>' : `<form class="add-line" data-form="person" style="padding:12px 18px"><input class="input" name="v" placeholder="Add a person" aria-label="Person’s name" maxlength="80"><button class="btn btn-ghost">Add</button></form>`}
    </section>`).join('')}`;
}
const capText = (t, i) => { const c = capacity(t, i); return c === null ? '—' : amount(c); };
function refreshCaps(t) { document.querySelectorAll(`[data-t="${t.id}"] [data-cap]`).forEach((c) => { c.textContent = capText(t, +c.dataset.cap); }); }

// Objectives, risks and the confidence vote
function goalsView() {
  const v = averageVote(), val = (st) => plan.objectives.filter((o) => o.stretch === st).reduce((a, o) => a + (parseFloat(o.value) || 0), 0);
  return `<div class="two"><section class="card"><div class="card-head"><h2>Objectives</h2><span class="muted" id="objSum">${objSum(val)}</span></div>
    <div class="rows">${[...plan.teams, null].map((t) => { const os = plan.objectives.filter((o) => (o.teamId || null) === (t ? t.id : null)); return !t && !os.length && plan.teams.length ? '' : `<div style="padding-bottom:4px;border-bottom:0"><h2 style="font:700 .9rem 'Outfit',sans-serif">${t ? `<span class="dot" style="background:${t.color}"></span>${esc(t.name)}` : 'Whole group'}</h2></div>
      ${os.map((o) => `<div class="orow" data-o="${o.id}"><input class="input" data-obj="text" value="${esc(o.text)}" aria-label="Objective" maxlength="400"><input class="input" type="number" min="0" max="10" data-obj="value" value="${o.value}" placeholder="1-10" aria-label="Business value, 1 to 10" title="Business value, 1 to 10"><label class="check"><input type="checkbox" data-obj="stretch" ${o.stretch ? 'checked' : ''}> Stretch</label><button class="btn btn-danger" data-act="remove-objective" aria-label="Remove objective">✕</button></div>`).join('')}
      <div><form class="add-line" data-form="objective" data-t="${t ? t.id : ''}"><input class="input" style="flex:1;width:auto" name="v" placeholder="Add an objective" aria-label="Objective" maxlength="400"><button class="btn btn-ghost">Add</button></form></div>`; }).join('')}</div></section>
  <div><section class="card"><div class="card-head"><h2>Risks</h2></div><div class="rows">${plan.risks.map((r) => `<div class="rrow" data-r="${r.id}"><input class="input" data-risk="text" value="${esc(r.text)}" aria-label="Risk" maxlength="400"><input class="input" data-risk="owner" value="${esc(r.owner)}" placeholder="Owner" aria-label="Owner" maxlength="80"><select class="input" data-risk="status" aria-label="Decision">${RISK.map((x) => opt(x, x, r.status)).join('')}</select><button class="btn btn-danger" data-act="remove-risk" aria-label="Remove risk">✕</button></div>`).join('')}
      <div><form class="add-line" data-form="risk"><input class="input" style="flex:1;width:auto" name="v" placeholder="Add a risk" aria-label="Risk" maxlength="400"><button class="btn btn-ghost">Add</button></form></div></div></section>
    <section class="card"><div class="card-head"><h2>Confidence vote</h2><span class="muted" id="voteSum">${voteText()}</span></div>
      <div class="votes">${VOTES.map((n) => `<label class="vote"><b>${n}</b><input class="input" type="number" min="0" max="999" data-vote="${n}" value="${plan.votes[n] || ''}" placeholder="0" aria-label="How many people voted ${n}"></label>`).join('')}</div>
      <p class="muted" style="padding:0 18px 16px">Ask everyone to hold up one to five fingers for how sure they are, then enter how many chose each.</p></section></div></div>`;
}
const objSum = (val) => (plan.objectives.length ? `Value ${val(false)} committed, ${val(true)} stretch` : 'What each team will achieve, in plain words');
const voteText = () => { const v = averageVote(); return !v ? '' : `Average ${nf(v.avg)} of 5 from ${count(v.n, 'person', 'people')}.${v.avg < 3 ? ' Below 3, so talk about what is worrying people.' : ''}`; };

// Roadmap
let groupBy = 'team';
function roadmapGroups() {
  const fs = plan.features.filter(isPlaced);
  if (groupBy === 'team') return plan.teams.map((t) => ({ name: t.name, items: fs.filter((f) => f.teamId === t.id) })).filter((g) => g.items.length);
  const names = [...new Set(fs.map((f) => f.theme.trim()))].sort((a, b) => !a - !b || a.localeCompare(b));
  return names.map((n) => ({ name: n || 'No theme', items: fs.filter((f) => f.theme.trim() === n) }));
}
const barColor = (f) => { if (groupBy === 'team') return team(f.teamId).color; const themes = [...new Set(plan.features.map((x) => x.theme.trim()))].filter(Boolean).sort(); const i = themes.indexOf(f.theme.trim()); return i < 0 ? '#A9B6C9' : TEAM_PALETTE[i % TEAM_PALETTE.length]; };
// How far along the quarter a date is, from 0 to 1, by sprint so it lines up with the columns
function place(date) {
  const i = S.findIndex((s) => date <= s.end); if (i < 0 || date < S[0].start) return null;
  const all = workingDatesInSprint(S[i].start, plan.sprintDays), n = all.filter((d) => d <= date).length;
  return (i + Math.max(0.5, n - 0.5) / plan.sprintDays) / S.length;
}
function roadmapView() {
  const gs = roadmapGroups(), dates = plan.dates.map((d) => ({ ...d, at: place(d.date) })).sort((a, b) => a.date.localeCompare(b.date));
  return `<section class="card"><div class="card-head"><h2>${esc(plan.name)} roadmap</h2><span class="muted">Drawn from the board, so it is never out of step with the plan.</span>
      <span class="add-line"><label class="lbl" for="grp" style="align-self:center;margin:0">Group by</label><select class="input" id="grp" style="width:auto">${opt('team', 'Team', groupBy)}${opt('theme', 'Theme', groupBy)}</select></span></div>
    ${gs.length ? `<div class="rm"><div class="rm-in" style="--n:${S.length}"><div class="rm-axis"><div></div><div class="rm-track">${S.map((s, i) => `<span><b>${sName(i)}</b>${short(s.start)}</span>`).join('')}</div></div>
      ${dates.some((d) => d.at !== null) ? `<div class="rm-row"><div class="rm-name">Dates</div><div class="rm-dates">${dates.filter((d) => d.at !== null).map((d) => `<span class="${d.at > 0.85 ? 'end' : ''}" style="left:${d.at * 100}%">${esc(d.title)}<br>${short(d.date)}</span>`).join('')}</div></div>` : ''}
      ${gs.map((g) => `<div class="rm-row"><div class="rm-name">${esc(g.name)}</div><div class="rm-track">${lanes([...g.items]).map(([f, l]) => `<button class="rm-bar" data-f="${f.id}" style="grid-column:${f.sprint + 1}/span ${f.len};grid-row:${l + 1};background:${barColor(f)}">${esc(f.title)}</button>`).join('')}</div></div>`).join('')}</div></div>` : '<div class="empty"><p>Place some features on the board and the roadmap appears here.</p></div>'}</section>
    <section class="card"><div class="card-head"><h2>Dates that matter</h2><span class="muted">Releases, freezes, events. They show on the board as well.</span></div>
      <div class="rows">${dates.map((d) => `<div class="drow" data-d="${d.id}"><input class="input" data-date="title" value="${esc(d.title)}" aria-label="What happens" maxlength="80"><input class="input" type="date" data-date="date" value="${d.date}" aria-label="When"><button class="btn btn-danger" data-act="remove-date" aria-label="Remove date">✕</button>${d.at === null ? '<span class="muted" style="grid-column:1/-1">This is outside the quarter, so it isn’t shown.</span>' : ''}</div>`).join('')}
      <div><form class="add-line" data-form="date"><input class="input" style="flex:1;width:auto" name="v" placeholder="Add a date, e.g. Release 4.2" aria-label="What happens" maxlength="80"><button class="btn btn-ghost">Add</button></form></div></div></section>`;
}

// ── Editing one feature ──
let editing = null;
function openFeature(id) { editing = id; drawDialog(); if (!$('dlg').open) $('dlg').showModal(); $('e-title')?.focus(); }
function drawDialog() {
  const f = feature(editing); if (!f) { $('dlg').close(); return; }
  const others = plan.features.filter((x) => x.id !== f.id && !f.needs.includes(x.id)), themes = [...new Set(plan.features.map((x) => x.theme.trim()).filter(Boolean))].sort();
  const say = { ok: ['ok', 'done in time'], same: ['warn', 'finishes in the same sprint'], wrong: ['bad', 'finishes too late'], missing: ['warn', 'not placed yet'], open: ['', ''] };
  $('dlg').innerHTML = `<div class="dlg"><h2>Feature</h2>
    <div class="c6"><label class="lbl" for="e-title">What it is</label><input class="input" id="e-title" data-edit="title" value="${esc(f.title)}" maxlength="300"></div>
    <div class="c2"><label class="lbl" for="e-size">Size, ${plan.unit === 'days' ? 'person days' : 'points'}</label><input class="input" type="number" min="0" step="0.5" id="e-size" data-edit="size" value="${f.size}"></div>
    <div class="c2"><label class="lbl" for="e-key">Jira key</label><input class="input" id="e-key" data-edit="key" value="${esc(f.key)}" maxlength="40"></div>
    <div class="c2"><label class="lbl" for="e-theme">Theme</label><input class="input" id="e-theme" data-edit="theme" value="${esc(f.theme)}" list="themes" maxlength="80"><datalist id="themes">${themes.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
    <div class="c2"><label class="lbl" for="e-team">Team</label><select class="input" id="e-team" data-edit="teamId">${opt('', 'Not decided', f.teamId)}${plan.teams.map((t) => opt(t.id, t.name, f.teamId)).join('')}</select></div>
    <div class="c2"><label class="lbl" for="e-sprint">Starts in</label><select class="input" id="e-sprint" data-edit="sprint">${opt('', 'Not placed', f.sprint ?? '')}${S.map((_, i) => opt(i, sName(i), f.sprint ?? '')).join('')}</select></div>
    <div class="c2"><label class="lbl" for="e-len">Runs for</label><select class="input" id="e-len" data-edit="len" ${isPlaced(f) ? '' : 'disabled'}>${Array.from({ length: isPlaced(f) ? S.length - f.sprint : 1 }, (_, i) => opt(i + 1, count(i + 1, 'sprint'), f.len)).join('')}</select></div>
    <div class="c6"><span class="lbl">Needs these finished first</span><div class="needs">${needsOf(f).map((n) => { const [c, w] = say[linkState(f, n)]; return `<div><span>${esc(n.title)}${w ? ` <span class="${c}">(${w})</span>` : ''}</span><button class="btn btn-ghost" data-unneed="${n.id}" aria-label="No longer needs ${esc(n.title)}">✕</button></div>`; }).join('')}</div>
      <select class="input" id="e-need" aria-label="Add something it needs first" ${others.length ? '' : 'disabled'}><option value="">${others.length ? 'Add something it needs first…' : 'Add another feature first'}</option>${others.map((x) => `<option value="${x.id}">${esc((x.key ? x.key + ' ' : '') + x.title.slice(0, 90))}${x.teamId ? ` (${esc(team(x.teamId).name)})` : ''}</option>`).join('')}</select></div>
  </div><div class="dlg-foot"><button class="btn btn-danger" data-act="remove-feature">Remove</button><button class="btn btn-primary" data-act="close">Done</button></div>`;
}
$('dlg').addEventListener('close', () => { if ($('dlg').open) return; editing = null; $('dlg').innerHTML = ''; }); // already open again: leave it
$('dlg').addEventListener('click', (e) => { if (e.target === $('dlg')) $('dlg').close(); });
$('dlg').addEventListener('input', (e) => {
  const k = e.target.dataset.edit, f = feature(editing); if (!k || !f) return;
  const v = e.target.value;
  change(() => {
    if (k === 'size') f.size = num(v, 0, 100000, '');
    else if (k === 'teamId') { f.teamId = v || null; if (!v) f.sprint = null; }
    else if (k === 'sprint') { f.sprint = v === '' ? null : +v; if (v !== '' && !f.teamId && plan.teams.length) f.teamId = plan.teams[0].id; }
    else if (k === 'len') f.len = +v;
    else f[k] = v;
    fit(f);
  });
  if (e.target.matches('select')) { drawDialog(); $(e.target.id)?.focus(); }
});
$('dlg').addEventListener('change', (e) => {
  if (e.target.id !== 'e-need' || !e.target.value) return;
  const f = feature(editing), n = feature(e.target.value);
  if (loops(f, n)) { toast(`${quote(n)} already waits for this one, so that would go round in a circle.`); e.target.value = ''; return; }
  change(() => f.needs.push(n.id)); drawDialog(); $('e-need').focus();
});
function fit(f) { if (!isPlaced(f)) { f.sprint = null; f.len = 1; } else f.len = Math.max(1, Math.min(f.len, plan.sprints - f.sprint)); }

// ── Messages and undo ──
function toast(m, action, run) {
  const el = $('toast'), host = $('dlg').open ? $('dlg') : document.body; host.append(el); // a dialog covers everything outside it
  el.textContent = m; el.style.display = 'flex';
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action; b.onclick = () => { el.style.display = 'none'; run(); }; el.append(b); }
  clearTimeout(el._t); el._t = setTimeout(() => { el.style.display = 'none'; }, action ? 7000 : 4200);
}
$('dlg').addEventListener('close', () => document.body.append($('toast')));
function undoable(m, fn) { const before = structuredClone(plan); change(fn); toast(m, 'Undo', () => { plan = before; save(); draw(); }); }

// ── Clicks, typing and forms ──
const near = (e, sel) => e.target.closest(sel);
const actions = {
  'use-planner': () => bringInTeams(plannerTeams()), 'open-file': () => { $('file').value = ''; $('file').click(); }, example: () => { location.hash = 'example'; },
  'go-teams': () => { tab = 'teams'; draw(); }, share: sharePlan, pptx: savePowerPoint, csv: saveSpreadsheet, 'save-file': saveFile, keep: keepViewed, leave: leaveViewed,
  new: () => { if (viewing) return leaveViewed(); if (!plan.teams.length && !plan.features.length) return; const before = structuredClone(plan); plan = blankPlan(); tab = 'board'; save(); draw(); toast('Started a new plan', 'Undo', () => { plan = before; save(); draw(); }); },
  close: () => $('dlg').close(), import: runImport,
  'remove-feature': () => { const f = feature(editing); $('dlg').close(); undoable(`Removed ${quote(f)}`, () => { plan.features = plan.features.filter((x) => x.id !== f.id); plan.features.forEach((x) => { x.needs = x.needs.filter((n) => n !== f.id); }); }); },
  'remove-team': (e) => { const t = team(near(e, '[data-t]').dataset.t); undoable(`Removed ${t.name}. Its features are back in “Not placed yet”`, () => { plan.teams = plan.teams.filter((x) => x !== t); plan.features.forEach((f) => { if (f.teamId === t.id) { f.teamId = null; fit(f); } }); plan.objectives.forEach((o) => { if (o.teamId === t.id) o.teamId = null; }); }); },
  'remove-person': (e) => { const t = team(near(e, '[data-t]').dataset.t), m = byId(t.people, near(e, '[data-m]').dataset.m); undoable(`Removed ${m.name}`, () => { t.people = t.people.filter((x) => x !== m); }); },
  'remove-objective': (e) => { const id = near(e, '[data-o]').dataset.o; undoable('Removed the objective', () => { plan.objectives = plan.objectives.filter((o) => o.id !== id); }); },
  'remove-risk': (e) => { const id = near(e, '[data-r]').dataset.r; undoable('Removed the risk', () => { plan.risks = plan.risks.filter((r) => r.id !== id); }); },
  'remove-date': (e) => { const id = near(e, '[data-d]').dataset.d; undoable('Removed the date', () => { plan.dates = plan.dates.filter((d) => d.id !== id); }); },
};
document.addEventListener('click', (e) => {
  const t = near(e, '.tab'); if (t) { tab = t.dataset.tab; draw(); $('tabs').querySelector('[aria-selected=true]').focus(); return; }
  const un = near(e, '[data-unneed]'); if (un) { const f = feature(editing); change(() => { f.needs = f.needs.filter((n) => n !== un.dataset.unneed); }); drawDialog(); return; }
  const go = near(e, '[data-go]'); if (go) { const to = go.dataset.go; if (to === 'teams' || to === 'goals') { tab = to; draw(); scrollTo({ top: 0 }); } else openFeature(to); return; }
  const a = near(e, '[data-act]'); if (a) { actions[a.dataset.act]?.(e); return; }
  const f = near(e, '[data-f]'); if (f && !justDragged) openFeature(f.dataset.f);
});
$('tabs').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
  const all = [...document.querySelectorAll('.tab')]; tab = all[(all.findIndex((b) => b.dataset.tab === tab) + step + all.length) % all.length].dataset.tab; e.preventDefault(); draw(); $('tabs').querySelector('[aria-selected=true]').focus();
});
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.fcard')) { e.preventDefault(); openFeature(e.target.dataset.f); } });

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]'); if (!form) return; e.preventDefault();
  const v = form.elements.v.value.trim(), kind = form.dataset.form, home = form.closest('[data-t]')?.dataset.t; if (!v) return;
  change(() => {
    if (kind === 'team') plan.teams.push(newTeam(v));
    if (kind === 'feature') plan.features.push(newFeature(v));
    if (kind === 'person') team(home).people.push({ id: uid('m'), name: v, fte: 1, leave: Array(plan.sprints).fill(0) });
    if (kind === 'objective') plan.objectives.push({ id: uid('o'), teamId: home || null, text: v, value: '', stretch: false });
    if (kind === 'risk') plan.risks.push({ id: uid('r'), text: v, owner: '', status: RISK[0] });
    if (kind === 'date') plan.dates.push({ id: uid('d'), title: v, date: S[Math.floor(S.length / 2)].end });
    if (kind === 'team' && tab === 'board' && plan.teams.length === 1 && !plan.features.length) tab = 'teams';
  });
  (document.querySelector(`[data-form="${kind}"]${home ? `[data-t="${home}"], [data-t="${home}"] [data-form="${kind}"]` : ''}`)?.elements?.v)?.focus();
});

document.addEventListener('input', (e) => {
  const el = e.target, d = el.dataset, v = el.type === 'checkbox' ? el.checked : el.value, quiet = { redraw: false };
  if (el.id === 'grp') { groupBy = v; drawView(); $('grp').focus(); return; }
  if (d.plan) {
    const limits = { sprints: [1, 12], sprintDays: [1, 30], first: [1, 9999] }[d.plan];
    if (d.plan === 'start' && !isDate(v)) return;
    if (limits && !(parseFloat(v) >= limits[0] && parseFloat(v) <= limits[1])) return; // half-typed
    change(() => {
      plan[d.plan] = limits ? Math.round(parseFloat(v)) : v;
      if (d.plan === 'sprints') { plan.teams.forEach((t) => { t.people.forEach((m) => { m.leave = Array.from({ length: plan.sprints }, (_, i) => m.leave[i] || 0); }); if (t.fixed) t.fixed = Array.from({ length: plan.sprints }, (_, i) => t.fixed[i] ?? null); });
        plan.features.forEach((f) => { if (f.sprint !== null && f.sprint >= plan.sprints) f.sprint = null; fit(f); }); }
    });
    return;
  }
  const t = el.closest('[data-t]') && team(el.closest('[data-t]').dataset.t);
  if (d.teamField && t) { change(() => { if (d.teamField === 'region') { t.useBankHols = v !== 'none'; if (v !== 'none') t.region = v; } else t[d.teamField] = d.teamField === 'name' ? v : d.teamField === 'focus' ? num(v, 5, 100, t.focus) : num(v, 0, 100000, ''); }, { redraw: d.teamField === 'region' }); refreshCaps(t); return; }
  const m = t && el.closest('[data-m]') && byId(t.people, el.closest('[data-m]').dataset.m);
  if (m && d.leave !== undefined) { change(() => { m.leave[+d.leave] = num(v, 0, 60, 0); }, quiet); refreshCaps(t); return; }
  if (m && d.person) { change(() => { m[d.person] = d.person === 'fte' ? num(v, 0.05, 1, m.fte) : v; }, quiet); refreshCaps(t); return; }
  if (d.obj) { const o = byId(plan.objectives, el.closest('[data-o]').dataset.o); change(() => { o[d.obj] = d.obj === 'value' ? num(v, 0, 10, '') : v; }, quiet); $('objSum').textContent = objSum((st) => plan.objectives.filter((x) => x.stretch === st).reduce((a, x) => a + (parseFloat(x.value) || 0), 0)); return; }
  if (d.risk) { const r = byId(plan.risks, el.closest('[data-r]').dataset.r); change(() => { r[d.risk] = v; }, quiet); return; }
  if (d.vote) { change(() => { plan.votes[d.vote] = Math.round(num(v, 0, 999, 0)); }, quiet); $('voteSum').textContent = voteText(); return; }
  if (d.date) { const x = byId(plan.dates, el.closest('[data-d]').dataset.d); if (d.date === 'date' && !isDate(v)) return; change(() => { x[d.date] = v; }, quiet); }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.date) drawView();
  if (e.target.dataset.plan) drawSetup();
  if (e.target.id === 'file' && e.target.files[0]) { openFile(e.target.files[0]); e.target.value = ''; } // cleared so the same file can be picked again
  if (e.target.closest('#imp')) drawImport();
});
document.addEventListener('focusout', (e) => { if (e.target.dataset?.plan) setTimeout(drawSetup); });

// ── Drag and drop, with a mouse or pen. On touch, tapping a feature opens it to choose the team and sprint. ──
let drag = null, justDragged = false;
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('.fcard'); if (!el || e.button || e.pointerType === 'touch') return;
  const r = el.getBoundingClientRect(), f = feature(el.dataset.f);
  drag = { f, el, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, grab: isPlaced(f) ? Math.floor((e.clientX - r.left) / (r.width / f.len)) : 0, size: !!e.target.closest('.grip'), len: f.len, on: false };
});
const cellAt = (x, y) => document.elementsFromPoint(x, y).find((n) => n.matches?.('.cell, #tray'));
document.addEventListener('pointermove', (e) => {
  if (!drag) { lightUp(e.target.closest?.('.board .fcard')?.dataset.f); return; }
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.on = true; document.body.classList.add('dragging');
    if (!drag.size) { drag.ghost = drag.el.cloneNode(true); drag.ghost.classList.add('ghost'); drag.ghost.style.cssText = `width:${Math.min(drag.w, 260)}px`; document.body.append(drag.ghost); drag.el.classList.add('moving'); drag.dx = Math.min(drag.dx, 240); }
  }
  e.preventDefault();
  if (drag.size) { // stretch or shrink
    const cells = [...document.querySelectorAll(`.cell[data-team="${drag.f.teamId}"]`)], at = cells.findIndex((c) => e.clientX <= c.getBoundingClientRect().right), to = at < 0 ? S.length - 1 : at;
    drag.len = Math.max(1, to - drag.f.sprint + 1); drag.el.style.gridColumn = `${drag.f.sprint + 2}/span ${drag.len}`; return;
  }
  drag.ghost.style.left = e.clientX - drag.dx + 'px'; drag.ghost.style.top = e.clientY - drag.dy + 'px';
  const c = cellAt(e.clientX, e.clientY); if (c !== drag.over) { drag.over?.classList.remove('over'); c?.classList.add('over'); drag.over = c; }
});
function endDrag(drop) {
  const d = drag; drag = null; if (!d || !d.on) return;
  document.body.classList.remove('dragging'); d.ghost?.remove(); d.over?.classList.remove('over'); d.el.classList.remove('moving');
  justDragged = true; setTimeout(() => { justDragged = false; });
  if (!drop) { drawView(); return; }
  if (d.size) { if (d.len !== d.f.len) change(() => { d.f.len = d.len; }); else drawView(); return; }
  if (!d.over) return;
  if (d.over.id === 'tray') { if (isPlaced(d.f)) change(() => { d.f.sprint = null; fit(d.f); }); return; }
  const sprint = Math.max(0, +d.over.dataset.sprint - d.grab), was = [d.f.teamId, d.f.sprint];
  if (was[0] === d.over.dataset.team && was[1] === sprint) return;
  change(() => { d.f.teamId = d.over.dataset.team; d.f.sprint = sprint; fit(d.f); });
}
document.addEventListener('pointerup', () => endDrag(true));
document.addEventListener('pointercancel', () => endDrag(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) { endDrag(false); } });
let lit = null;
function lightUp(id) { // pointing at a feature brings out what it needs and what needs it
  if (id === lit) return; lit = id;
  const f = id && feature(id), kin = f ? new Set([id, ...f.needs, ...plan.features.filter((x) => x.needs.includes(id)).map((x) => x.id)]) : null, on = kin && kin.size > 1;
  document.querySelectorAll('.board .fcard').forEach((c) => c.classList.toggle('dim', !!on && !kin.has(c.dataset.f)));
  document.querySelectorAll('.lines path').forEach((p) => { const mine = p.dataset.a === id || p.dataset.b === id; p.classList.toggle('hot', !!on && mine); p.classList.toggle('faint', !!on && !mine); });
}

// ── Bringing things in ──
// Teams from the Capacity Planner. Its leave is for one sprint, so it goes into the sprint with the same first day.
function bringInTeams(p) {
  const theirs = cleanPlan(p).teams; if (!theirs.length) { toast('There are no teams in that file.'); return; }
  let added = 0, updated = 0, matched = 0;
  undoable('', () => theirs.forEach((c) => {
    const i = S.findIndex((s) => c.startDate && c.startDate >= s.start && c.startDate <= s.end && c.sprintDays === plan.sprintDays), hit = i >= 0 && (c.dev.length || c.qa.length);
    if (hit) matched++;
    let t = plan.teams.find((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase()); if (t) updated++; else { t = newTeam(c.name); plan.teams.push(t); added++; }
    const bh = i >= 0 && c.useBankHols ? getBankHolsInSprint(S[i].start, plan.sprintDays, c.region).length : 0;
    const people = [...c.dev, ...c.qa].map((m) => {
      const old = t.people.find((x) => x.name === m.name), leave = old ? [...old.leave] : Array(plan.sprints).fill(0);
      if (i >= 0) leave[i] = m.holidays + (m.sprintDaysOverride !== null ? Math.max(0, plan.sprintDays - bh - m.sprintDaysOverride) : 0);
      return { id: uid('m'), name: m.name, fte: m.fte, leave };
    });
    Object.assign(t, { color: c.color, region: c.region, useBankHols: c.useBankHols, points: c.velocity === '' ? t.points : c.velocity, people, fixed: null });
  }));
  if (tab === 'board' && !plan.features.length) { tab = 'teams'; draw(); }
  $('toast').firstChild.textContent = `${[added && count(added, 'team') + ' added', updated && count(updated, 'team') + ' updated'].filter(Boolean).join(', ')}. ${matched ? 'Leave went into the matching sprint. Add the rest of the quarter.' : 'Now add leave for each sprint.'}`;
  window.Toolkit?.count('quarter-from-planner');
}

async function openFile(file) {
  const body = await file.text();
  if (/\.csv$/i.test(file.name) || !/^\s*[{[]/.test(body)) return readJira(body);
  let p; try { p = JSON.parse(body); } catch { toast('That file isn’t a saved plan or a Jira export.'); return; }
  if (Array.isArray(p.features)) { const before = structuredClone(plan), had = plan.teams.length || plan.features.length; plan = cleanQuarter(p); tab = 'board'; save(); draw(); toast(`Opened ${plan.name}`, had ? 'Undo' : null, () => { plan = before; save(); draw(); }); return; }
  if (Array.isArray(p.teams)) return bringInTeams(p);
  toast('That file isn’t a saved plan or a Jira export.');
}

// Features from a Jira export (CSV, all fields)
let jira = null;
function readJira(body) {
  const rows = readCsv(body), head = (rows[0] || []).map((h) => h.trim().toLowerCase()), col = (...names) => names.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1, cols = (re) => head.map((h, i) => (re.test(h) ? i : -1)).filter((i) => i >= 0);
  const c = { title: col('summary'), key: col('issue key', 'key', 'work item key'), type: col('issue type', 'work type', 'type'), cat: col('status category'), status: col('status'), parent: col('parent key', 'custom field (epic link)', 'epic link'), secs: col('original estimate', 'σ original estimate') };
  c.points = cols(/story points?( estimate)?\)?$/); c.blocks = cols(/^outward issue link \(block/); c.blockedBy = cols(/^inward issue link \(block/);
  if (c.title < 0) { toast('No Summary column found. In Jira choose Export, then CSV (all fields).'); return; }
  const at = (r, i) => (i >= 0 ? (r[i] || '').trim() : ''), many = (r, is) => is.map((i) => at(r, i)).filter(Boolean);
  const items = rows.slice(1).map((r) => ({ title: at(r, c.title), key: at(r, c.key), type: at(r, c.type) || 'Item', done: /^(done|complete)$/i.test(at(r, c.cat)) || (c.cat < 0 && /^(done|closed|resolved|complete[d]?|cancel+ed|rejected)$/i.test(at(r, c.status))), parent: at(r, c.parent),
    points: parseFloat(many(r, c.points)[0]) || null, days: (parseFloat(at(r, c.secs)) || 0) / 28800 || null, first: many(r, c.blockedBy), before: many(r, c.blocks) })).filter((x) => x.title);
  if (!items.length) { toast('That file has no items in it.'); return; }
  const kids = {}; items.forEach((x) => { if (x.parent && !/sub-?task/i.test(x.type)) (kids[x.parent] ||= []).push(x); });
  const types = [...new Set(items.map((x) => x.type))].map((name) => { const of = items.filter((x) => x.type === name), par = of.filter((x) => kids[x.key]).length; return { name, n: of.length, open: of.filter((x) => !x.done).length, big: /epic|feature|initiative|capabilit/i.test(name) || par >= of.length / 2 }; }).sort((a, b) => b.big - a.big || b.n - a.n);
  const has = (k) => items.filter((x) => x[k]).length, anyBig = types.some((t) => t.big && t.open);
  jira = { items, kids, types, points: has('points'), days: has('days'), pick: new Set(types.filter((t) => (anyBig ? t.big : !/sub-?task/i.test(t.name))).map((t) => t.name)), skipDone: true, unit: has('days') > has('points') ? 'days' : 'points' };
  $('dlg').innerHTML = '<div id="imp"></div>'; drawImport(true); if (!$('dlg').open) $('dlg').showModal();
}
const importList = () => jira.items.filter((x) => jira.pick.has(x.type) && !(jira.skipDone && x.done));
// A feature's own size, or the open work under it added up
function sizeOf(x) { const k = jira.unit; if (x[k]) return Math.round(x[k] * 10) / 10; const under = (jira.kids[x.key] || []).filter((y) => !y.done).reduce((a, y) => a + (y[k] || 0), 0); return under ? Math.round(under * 10) / 10 : ''; }
function drawImport(fresh) {
  if (!jira) return;
  if (!fresh) { jira.pick = new Set([...document.querySelectorAll('#imp [name=type]:checked')].map((b) => b.value)); jira.skipDone = $('i-done').checked; jira.unit = $('i-unit').value; }
  const L = importList(), here = L.filter((x) => x.key && plan.features.some((f) => f.key === x.key)).length, sized = L.filter((x) => sizeOf(x) !== '').length;
  $('imp').innerHTML = `<div class="dlg"><h2>Bring in from Jira</h2>
    <div class="c6"><span class="lbl">Which items are your features?</span><div class="types">${jira.types.map((t) => `<label class="check"><input type="checkbox" name="type" value="${esc(t.name)}" ${jira.pick.has(t.name) ? 'checked' : ''}> ${esc(t.name)} <span class="muted">${t.open} open of ${t.n}</span></label>`).join('')}</div></div>
    <div class="c6"><label class="check"><input type="checkbox" id="i-done" ${jira.skipDone ? 'checked' : ''}> Leave out finished items</label></div>
    <div class="c6"><label class="lbl" for="i-unit">Take sizes from</label><select class="input" id="i-unit">${opt('points', `Story points (${count(jira.points, 'item has', 'items have')} them)`, jira.unit)}${opt('days', `Time estimates, as person days (${count(jira.days, 'item has', 'items have')} one)`, jira.unit)}</select></div>
    <p class="c6 muted">${sized} of ${count(L.length, 'item')} will have a size. When a feature has none of its own, the open work under it is added up.${jira.unit === 'days' ? ' Hours become days at 8 hours a day.' : ''}${jira.unit !== plan.unit ? ` The plan will switch to ${jira.unit === 'days' ? 'person days' : 'story points'}.` : ''}${here ? ` ${count(here, 'is', 'are')} already in the plan and will be updated, not added twice.` : ''}</p>
  </div><div class="dlg-foot"><button class="btn btn-ghost" data-act="close">Cancel</button><button class="btn btn-primary" data-act="import" ${L.length ? '' : 'disabled'}>Bring in ${count(L.length, 'item')}</button></div>`;
}
function runImport() {
  const L = importList().slice(0, 600 - plan.features.length), j = jira, sizes = new Map(L.map((x) => [x, sizeOf(x)])); jira = null; $('dlg').close(); let added = 0;
  undoable('', () => {
    if (j.unit !== plan.unit) { plan.unit = j.unit; plan.features.forEach((f) => { f.size = ''; }); }
    const got = L.map((x) => { let f = x.key && plan.features.find((y) => y.key === x.key); if (!f) { f = newFeature(x.title.slice(0, 300)); f.key = x.key.slice(0, 40); plan.features.push(f); added++; } else f.title = x.title.slice(0, 300); if (sizes.get(x) !== '') f.size = sizes.get(x); return [x, f]; });
    const find = (k) => plan.features.find((f) => f.key && f.key === k), link = (f, first) => { if (f && first && f !== first && !f.needs.includes(first.id) && !loops(f, first)) f.needs.push(first.id); };
    got.forEach(([x, f]) => { x.first.forEach((k) => link(f, find(k))); x.before.forEach((k) => link(find(k), f)); });
  });
  tab = 'board'; draw();
  $('toast').firstChild.textContent = `${count(added, 'feature')} added${L.length > added ? `, ${L.length - added} updated` : ''}. ${plan.teams.length ? 'Drag them onto the board.' : 'Now add your teams.'}`;
  window.Toolkit?.count('quarter-from-jira');
}

// ── Taking things out ──
const fileName = () => (plan.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'quarter-plan').toLowerCase();
function download(data, name, type) { const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
function saveFile() { download(JSON.stringify(plan, null, 2), fileName() + '.json', 'application/json'); toast('Saved. The file holds everything, names and leave included.'); }
function saveSpreadsheet() {
  if (!plan.features.length) { toast('Add some features first.'); return; }
  const cell = (v) => { const t = String(v ?? ''); return '"' + (/^[=+@-]/.test(t) && isNaN(t) ? "'" : '') + t.replace(/"/g, '""') + '"'; };
  const rows = [['Key', 'Feature', 'Theme', 'Team', plan.unit === 'days' ? 'Person days' : 'Story points', 'First sprint', 'Last sprint', 'Start date', 'End date', 'Needs first', 'Check'],
    ...[...plan.features].sort((a, b) => (a.sprint ?? 99) - (b.sprint ?? 99)).map((f) => { const p = isPlaced(f); return [f.key, f.title, f.theme, team(f.teamId)?.name, f.size, p ? sName(f.sprint) : 'Not placed', p ? sName(endOf(f)) : '', p ? S[f.sprint].start : '', p ? S[endOf(f)].end : '', needsOf(f).map((n) => n.key || n.title).join('; '), { bad: 'Needs something that finishes later', warn: 'Check what it needs first' }[cardLevel(f)] || '']; })];
  download('\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n', fileName() + '.csv', 'text/csv;charset=utf-8');
  window.Toolkit?.count('quarter-spreadsheet'); window.Toolkit?.thanks();
}

// The link holds the plan after '#', which browsers never send anywhere. People's names and leave stay out: teams travel as totals.
async function packQuarter() {
  const ti = new Map(plan.teams.map((t, i) => [t.id, i])), fi = new Map(plan.features.map((f, i) => [f.id, i]));
  const small = [1, plan.name, plan.start, plan.sprintDays, plan.sprints, plan.first, plan.unit, plan.keepLast ? 1 : 0, plan.teams.map((t) => [t.name, t.color, S.map((_, i) => capacity(t, i))]),
    plan.features.map((f) => [f.key, f.title, f.theme, f.size, ti.get(f.teamId) ?? -1, f.sprint ?? -1, f.len, f.needs.map((n) => fi.get(n)).filter((n) => n !== undefined)]),
    plan.objectives.map((o) => [ti.get(o.teamId) ?? -1, o.text, o.value, o.stretch ? 1 : 0]), plan.risks.map((r) => [r.text, r.owner, RISK.indexOf(r.status)]), plan.dates.map((d) => [d.title, d.date]), VOTES.map((v) => plan.votes[v] || 0)];
  return toB64(await squeeze(new TextEncoder().encode(JSON.stringify(small)), CompressionStream));
}
async function unpackQuarter(code) {
  const a = JSON.parse(new TextDecoder().decode(await squeeze(fromB64(code), DecompressionStream))); if (a[0] !== 1 || !Array.isArray(a[8])) throw new Error('Unknown plan format');
  return cleanQuarter({ name: a[1], start: a[2], sprintDays: a[3], sprints: a[4], first: a[5], unit: a[6], keepLast: !!a[7], teams: a[8].map((t, i) => ({ id: 't' + i, name: t[0], color: t[1], fixed: t[2] })),
    features: a[9].map((f, i) => ({ id: 'f' + i, key: f[0], title: f[1], theme: f[2], size: f[3], teamId: 't' + f[4], sprint: f[5], len: f[6], needs: (f[7] || []).map((n) => 'f' + n) })),
    objectives: a[10].map((o) => ({ teamId: 't' + o[0], text: o[1], value: o[2], stretch: !!o[3] })), risks: a[11].map((r) => ({ text: r[0], owner: r[1], status: RISK[r[2]] })), dates: a[12].map((d) => ({ title: d[0], date: d[1] })), votes: Object.fromEntries(VOTES.map((v, i) => [v, a[13][i]])) });
}
async function sharePlan() {
  if (!plan.teams.length && !plan.features.length) { toast('Add a team or a feature first.'); return; }
  let link; try { link = location.href.split('#')[0].split('?')[0] + '#plan=' + await packQuarter(); } catch { toast('This browser is too old to make share links. Use “Save file” instead.'); return; }
  const msg = link.length > 7000 ? '✓ Link copied. It is very long, so some chat apps may cut it. “Save file” is safer.' : '✓ Link copied. It shows the plan and risk owners, but not who is in each team or their leave.';
  try { await navigator.clipboard.writeText(link); toast(msg); } catch { prompt('Copy this link:', link); }
  window.Toolkit?.count('quarter-share'); window.Toolkit?.thanks();
}

// ── PowerPoint, drawn with real shapes so it can be edited ──
function savePowerPoint() {
  if (!plan.teams.length || !plan.features.some(isPlaced)) { toast('Place some features on the board first.'); return; }
  if (typeof PptxGenJS === 'undefined') { toast('PowerPoint is still loading. Try again in a moment.'); return; }
  const P = new PptxGenJS(), F = 'Segoe UI', INK = '14213A', SOFT = '56647B', LINE = 'D5DCE6', RED = 'BE2A2A', AMB = '8A5800', GRN = '12774A'; P.layout = 'LAYOUT_WIDE'; P.title = plan.name;
  const slide = (title, sub) => { const s = P.addSlide(); s.background = { color: 'FFFFFF' }; s.addText(title, { x: 0.5, y: 0.3, w: 12.3, h: 0.55, fontFace: F, fontSize: 26, bold: true, color: INK, margin: 0 }); if (sub) s.addText(sub, { x: 0.5, y: 0.85, w: 12.3, h: 0.35, fontFace: F, fontSize: 13, color: SOFT, margin: 0 }); return s; };
  const pages = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n)), part = (i, all) => (all > 1 ? ` (${i + 1} of ${all})` : '');
  const cell = (t, o = {}) => ({ text: String(t), options: { fontFace: F, fontSize: 13, color: INK, valign: 'middle', ...o } }), hd = (t, o = {}) => cell(t, { bold: true, color: SOFT, fontSize: 11, ...o });
  const table = (s, rows, colW, y = 1.4) => s.addTable(rows, { x: 0.5, y, w: colW.reduce((a, b) => a + b, 0), colW, border: { type: 'solid', pt: 0.75, color: LINE }, margin: rows.length < 9 ? [0.1, 0.12, 0.1, 0.12] : [0.05, 0.1, 0.05, 0.1] });

  let s = P.addSlide(); s.background = { color: '0D1829' };
  s.addText(plan.name, { x: 0.8, y: 2.4, w: 11.7, h: 1, fontFace: F, fontSize: 44, bold: true, color: 'FFFFFF', margin: 0 });
  s.addText(spanText().replace('Runs from ', '').replace(/\.$/, ''), { x: 0.8, y: 3.45, w: 11.7, h: 0.5, fontFace: F, fontSize: 20, color: 'FF9147', margin: 0 });
  const sum = totals(); s.addText(`${count(plan.teams.length, 'team')}, ${count(plan.features.filter(isPlaced).length, 'feature')} planned${sum.cap ? `, ${Math.round((sum.used / sum.cap) * 100)}% of capacity used` : ''}`, { x: 0.8, y: 4.05, w: 11.7, h: 0.4, fontFace: F, fontSize: 15, color: 'B9C6DA', margin: 0 });

  // Roadmap: groups are split over slides by how many lines of bars they need
  const X = 2.35, W = 10.45, col = W / S.length, on = plan.dates.map((d) => ({ ...d, at: place(d.date) })).filter((d) => d.at !== null).sort((a, b) => a.at - b.at), top = 1.95 + (on.length ? 0.45 : 0), room = Math.floor((7.1 - top) / 0.42);
  const blocks = roadmapGroups().flatMap((g) => { const ls = lanes([...g.items]), n = Math.max(...ls.map(([, l]) => l)) + 1; return pages(Array.from({ length: n }, (_, i) => i), room).map((p, i) => ({ name: g.name + (i ? ', continued' : ''), n: p.length, bars: ls.filter(([, l]) => p.includes(l)).map(([f, l]) => [f, l - p[0]]) })); });
  const decks = [[]]; let left = room; blocks.forEach((b) => { if (b.n > left) { decks.push([]); left = room; } decks.at(-1).push(b); left -= b.n; });
  // One line at a readable size if it fits, otherwise two smaller lines, cut short with … if it still doesn't
  const inBar = (title, w, h) => { const big = h > 0.55 ? 12 : 10, one = w * (big === 12 ? 11 : 13), small = big - 2, two = Math.floor(w * (small === 10 ? 13 : 16) * 2 * 0.88); return title.length <= one ? [title, big] : [title.length > two ? title.slice(0, two - 1).trimEnd() + '…' : title, small]; };
  decks.forEach((d, di) => {
    const lines = d.reduce((a, b) => a + b.n, 0), H = Math.max(0.42, Math.min(0.72, (7.1 - top) / lines)); // few lines: taller bars
    s = slide('Roadmap' + part(di, decks.length), groupBy === 'team' ? 'By team' : 'By theme');
    S.forEach((sp, i) => { s.addText([{ text: sName(i), options: { bold: true, color: INK, breakLine: true } }, { text: short(sp.start), options: { color: SOFT, fontSize: 10 } }], { x: X + i * col + 0.07, y: 1.35, w: col - 0.07, h: 0.5, fontFace: F, fontSize: 12, margin: 0 }); s.addShape('line', { x: X + i * col, y: 1.35, w: 0, h: 5.75, line: { color: LINE, width: 0.75 } }); });
    on.forEach((m) => { const x = X + m.at * W; s.addShape('diamond', { x: x - 0.08, y: 1.95, w: 0.16, h: 0.16, fill: { color: '1C5DB8' } }); const end = m.at > 0.85; s.addText(`${m.title}, ${short(m.date)}`, { x: end ? x - 2.6 : x + 0.1, y: 1.9, w: 2.5, h: 0.26, align: end ? 'right' : 'left', fontFace: F, fontSize: 10, color: '1C5DB8', margin: 0 }); });
    let y = top; d.forEach((b) => {
      s.addShape('line', { x: 0.5, y: y - 0.02, w: 12.3, h: 0, line: { color: LINE, width: 0.75 } });
      s.addText(b.name, { x: 0.5, y, w: X - 0.65, h: Math.min(b.n * H, 0.8), fontFace: F, fontSize: 12, bold: true, color: INK, valign: 'top', margin: [3, 0, 0, 0], fit: 'shrink' });
      b.bars.forEach(([f, l]) => { const w = f.len * col - 0.08, [words, pt] = inBar(f.title, w - 0.15, H); s.addText(words, { shape: 'roundRect', rectRadius: 0.05, x: X + f.sprint * col + 0.04, y: y + l * H + 0.03, w, h: H - 0.07, fill: { color: barColor(f).slice(1) }, fontFace: F, fontSize: pt, bold: true, color: '0B1628', valign: 'middle', margin: [0, 5, 0, 5] }); });
      y += b.n * H;
    });
  });

  pages(plan.teams, 11).forEach((ts, i, all) => {
    s = slide('Load against capacity' + part(i, all.length), `Planned of available, in ${plan.unit === 'days' ? 'person days' : 'story points'}. Leave, part-time hours and bank holidays are taken off.`);
    table(s, [[hd('Team'), ...S.map((_, k) => hd(sName(k), { align: 'center' }))], ...ts.map((t) => [cell(t.name, { bold: true }), ...S.map((_, k) => { const c = capacity(t, k), lv = loadLevel(t, k); return cell(c === null ? nf(load(t, k)) : `${nf(load(t, k))} of ${nf(c)}`, { align: 'center', bold: lv === 'bad', color: lv === 'bad' ? RED : lv === 'warn' ? AMB : INK, fill: { color: lv === 'bad' ? 'FBEAEA' : isKeptFree(k) ? 'F2F5F9' : 'FFFFFF' } }); })])], [2.6, ...S.map(() => 9.7 / S.length)]);
  });
  const deps = plan.features.flatMap((f) => needsOf(f).map((n) => [f, n, linkState(f, n)])).sort((a, b) => ['wrong', 'missing', 'same', 'ok', 'open'].indexOf(a[2]) - ['wrong', 'missing', 'same', 'ok', 'open'].indexOf(b[2]));
  const who = (f) => `${f.title.slice(0, 90)}${f.teamId ? `\n${team(f.teamId).name}${isPlaced(f) ? ', ' + sName(f.sprint) : ''}` : ''}`, verdict = { wrong: ['Too late', RED], missing: ['Not placed', AMB], same: ['Same sprint', AMB], ok: ['In time', GRN], open: ['Not placed', SOFT] };
  pages(deps, 9).forEach((ds, i, all) => { s = slide('Dependencies' + part(i, all.length)); table(s, [[hd('This comes first'), hd('So this can start'), hd('Order', { align: 'center' })], ...ds.map(([f, n, st]) => [cell(who(n), { fontSize: 11 }), cell(who(f), { fontSize: 11 }), cell(verdict[st][0], { align: 'center', bold: true, color: verdict[st][1] })])], [5.3, 5.3, 1.7]); });
  pages(plan.objectives.filter((o) => o.text.trim()), 12).forEach((os, i, all) => { s = slide('Objectives' + part(i, all.length)); table(s, [[hd('Team'), hd('Objective'), hd('Value', { align: 'center' }), hd('', {})], ...os.map((o) => [cell(team(o.teamId)?.name || 'Whole group', { bold: true }), cell(o.text), cell(o.value, { align: 'center' }), cell(o.stretch ? 'Stretch' : 'Committed', { color: o.stretch ? SOFT : INK })])], [2.4, 7.3, 1, 1.6]); });
  const v = averageVote();
  pages(plan.risks.filter((r) => r.text.trim()), 12).forEach((rs, i, all) => { s = slide('Risks' + part(i, all.length), v ? `Confidence vote: ${nf(v.avg)} of 5 from ${count(v.n, 'person', 'people')}` : ''); table(s, [[hd('Risk'), hd('Owner'), hd('Decision')], ...rs.map((r) => [cell(r.text), cell(r.owner || '—'), cell(r.status, { bold: true, color: r.status === RISK[0] ? AMB : INK })])], [8.1, 2.2, 2]); });
  P.writeFile({ fileName: fileName() + '.pptx' }).then(() => toast('✓ PowerPoint saved'), () => toast('The PowerPoint could not be made. Try again.'));
  window.Toolkit?.count('quarter-powerpoint'); window.Toolkit?.thanks();
}

// ── Looking at a shared plan or the example, without touching your own ──
function show(kind) {
  viewing = kind; $('banner').hidden = !kind; if (!kind) return;
  const shared = kind === 'shared';
  $('bannerText').textContent = shared ? 'You’re looking at a plan someone shared. Changes you make here aren’t saved.' : 'This is an example with made-up people. Try moving things around. Nothing is saved.';
  $('bannerKeep').textContent = shared ? 'Save as my plan' : 'Start my own plan'; $('bannerLeave').hidden = !shared; $('saved').textContent = 'Not saved'; $('saved').className = 'save-lz';
}
function loadMine() { try { plan = cleanQuarter(JSON.parse(localStorage.getItem(KEY)) || blankPlan()); } catch { plan = blankPlan(); } }
function forgetAddress() { try { history.replaceState(null, '', location.pathname + location.search); } catch { location.hash = ''; } }
function leaveViewed() { show(null); forgetAddress(); loadMine(); tab = 'board'; $('saved').textContent = 'Auto-saves'; draw(); }
function keepViewed() {
  if (viewing !== 'shared') return leaveViewed();
  const theirs = plan; loadMine(); const mine = plan;
  if ((mine.teams.length || mine.features.length) && !confirm(`This replaces your own plan, ${mine.name}. Save that as a file first if you want to keep it. Replace it now?`)) { plan = theirs; return; }
  show(null); forgetAddress(); plan = theirs; save(); draw(); toast('✓ Saved as your plan');
}
function examplePlan() {
  const q = nextQuarter(), p = (name, fte = 1, ...leave) => ({ name, fte, leave });
  return cleanQuarter({ ...q, sprintDays: 10, sprints: 6, first: 25, unit: 'points', keepLast: true,
    teams: [{ id: 'c', name: 'Checkout', color: '#00C9A7', points: 42, people: [p('Alice Chen', 1, 0, 2), p('Bob Patel', 1, 0, 0, 5), p('Carol Smith', 0.6), p('David Kim', 1, 0, 0, 5, 0, 3), p('Eva Müller', 1, 1)] },
      { id: 'm', name: 'Mobile app', color: '#5B9BF5', points: 30, people: [p('Femi Ade'), p('Grace Lee', 1, 0, 0, 0, 10), p('Hugo Silva', 1, 0, 3), p('Isla Brown', 0.8)] },
      { id: 'p', name: 'Platform', color: '#A78BFA', points: 34, region: 'scotland', people: [p('Jonas Weber', 1, 2), p('Kira Novak'), p('Liam Walsh', 1, 0, 0, 0, 0, 5), p('Mei Tanaka', 0.5)] }],
    features: [['a', 'SHOP-101', 'New login service', 'Security', 34, 'p', 0, 2, []], ['b', 'SHOP-102', 'Guest checkout', 'Faster checkout', 55, 'c', 1, 2, ['a']], ['d', 'SHOP-103', 'Card payment refresh', 'Faster checkout', 30, 'c', 0, 1, []], ['e', 'SHOP-104', 'Sign in with your face', 'Security', 24, 'm', 1, 1, ['a']],
      ['f', 'SHOP-105', 'Order tracking in the app', 'Happier customers', 40, 'm', 2, 2, ['g']], ['g', 'SHOP-106', 'Delivery updates feed', 'Happier customers', 28, 'p', 3, 1, []], ['h', 'SHOP-107', 'Saved baskets', 'Faster checkout', 26, 'c', 3, 1, ['b']], ['i', 'SHOP-108', 'Spring sale pages', 'Growth', 48, 'c', 4, 1, []],
      ['j', 'SHOP-109', 'Search that forgives typos', 'Growth', 30, 'm', 0, 1, []], ['k', 'SHOP-110', 'Faster image loading', 'Growth', 20, 'p', 2, 1, []], ['l', 'SHOP-111', 'Loyalty points', 'Growth', 35, null, null, 1, ['b']], ['n', 'SHOP-112', 'Gift cards', 'Growth', '', null, null, 1, []]]
      .map(([id, key, title, theme, size, teamId, sprint, len, needs]) => ({ id, key, title, theme, size, teamId, sprint, len, needs })),
    objectives: [{ teamId: 'c', text: 'Anyone can buy without making an account', value: 9 }, { teamId: 'c', text: 'Baskets are kept for 30 days', value: 5, stretch: true }, { teamId: 'm', text: 'Customers can see where their order is', value: 8 }, { teamId: 'p', text: 'One sign-in for the website and the app', value: 10 }],
    risks: [{ text: 'The card provider may be late with its test system', owner: 'Alice Chen', status: 'Owned' }, { text: 'Two people know the old login code', owner: '', status: 'Not discussed' }],
    dates: [{ title: 'Spring sale starts', date: addWorkingDays(q.start, 44) }], votes: { 2: 1, 3: 4, 4: 7, 5: 2 } });
}
const addWorkingDays = (from, n) => { const d = parseDateLocal(from); while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n--; } return toDateStr(d); };

async function openFromAddress() {
  if (location.hash === '#example') { flushBeforeViewing(); plan = examplePlan(); tab = 'board'; show('example'); draw(); window.Toolkit?.count('quarter-example'); return true; }
  if (location.hash.startsWith('#plan=')) {
    try { const p = await unpackQuarter(location.hash.slice(6)); flushBeforeViewing(); plan = p; tab = 'board'; show('shared'); draw(); window.Toolkit?.count('quarter-opened-shared'); return true; }
    catch { alert('That shared link is incomplete, so the plan can’t be opened. Ask for it to be sent again.'); }
  }
  return false;
}
function flushBeforeViewing() { if (saveTimer) flush(); }
addEventListener('hashchange', openFromAddress);

(async function start() {
  plan = blankPlan(); await loadBankHolidays();
  if (!await openFromAddress()) { loadMine(); draw(); }
})();
