// Plain DOM, textContent only (paths from the data never reach innerHTML). Data comes from the JSON contract; text from locales.
let L = { lang: 'en', table: {}, titles: {} };
const $ = (id) => document.getElementById(id);
const t = (key, params = {}) => (L.table[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
const title = (f) => (f ? L.titles[f] || f : '');
const APPS = { curseforge: 'CurseForge', wowup: 'WowUp', wowup_cf: 'WowUp-CF', wago: 'Wago App' };
const KNOWN = ['busy', 'game_running', 'no_wow', 'config_invalid', 'network', 'not_run', 'partial', 'io'];
const SNAP_ROWS = 5;

let watch = { busy: null, progress: null, exited: false, error: null, games: [] };
let localBusy = false;
let lastSeen = {};
let lastStatus = null;
let lastGames = '';

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
const when = (iso) => new Date(iso).toLocaleString(L.lang);
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

// A failed call or an error object -> the localized message. error.detail and stderr are never used.
function errText(r) {
  if (r.code === 'exe_missing') return t('err.exe_missing', { paths: r.params.paths });
  if (r.kind === 'exe_missing') return t('err.exe_missing', { paths: r.tried.join(', ') });
  if (r.kind === 'spawn' || r.kind === 'crash' || r.kind === 'timeout') return t(`err.${r.kind}`);
  return t(KNOWN.includes(r.code) ? `err.${r.code}` : 'err.failed', { flavor: title(r.params && r.params.flavor) });
}

function show(box, lines) {
  box.replaceChildren(...lines.map(([text, cls]) => el('div', text, `msg ${cls || ''}`)));
}

function backupLines(res) {
  const lines = [];
  if (!res.ok) lines.push([errText(res), 'err']);
  const d = res.data;
  if (d) {
    lines.push([t('res.backup.created', { n: d.created.length })]);
    lines.push([t('res.backup.unchanged', { n: d.unchanged.length })]);
    if (d.skipped_game) lines.push([t('res.backup.skipped', { game: d.skipped_game })]);
    for (const f of d.failures) lines.push([`${title(f.flavor)}${f.kind ? ` ${t(`kind.${f.kind}`)}` : ''}: ${errText({ kind: 'error', ...f.error })}`, 'err']);
  }
  return lines;
}

function addonLines(res) {
  const lines = [];
  if (!res.ok) lines.push([errText(res), 'err']);
  const d = res.data;
  if (!d) return lines;
  if (!d.ran) lines.push([t('res.addons.not_ran')]);
  const sum = (k) => d.entries.reduce((n, e) => n + (e[k] ? e[k].length : 0), 0);
  for (const [k, key] of [['updated', 'updated'], ['failed', 'failed'], ['outdated', 'outdated'], ['by_hand', 'by_hand']]) {
    if (sum(k)) lines.push([t(`res.addons.${key}`, { n: sum(k) }), k === 'failed' ? 'err' : '']);
  }
  for (const e of d.entries) if (e.error) lines.push([errText({ kind: 'error', ...e.error }), 'err']);
  return lines;
}

function renderStatus(res) {
  lastStatus = res;
  if (!res.ok) {
    $('root').textContent = errText(res);
    $('root').className = 'err';
    $('flavors').replaceChildren();
    return;
  }
  const d = res.data;
  $('root').className = '';
  $('root').textContent = d.wow.error ? errText({ kind: 'error', ...d.wow.error }) : `${t('wow.root', { root: d.wow.root || '' })} (${t(`src.${d.wow.source}`)})`;
  const chosen = (d.addon_apps || []).find((a) => a.chosen);
  const last = d.addon_updates && d.addon_updates.last_run;
  $('addons-app').textContent = chosen ? `${t('addon.app', { app: APPS[chosen.app] || chosen.app })}. ${last ? t('addon.last', { when: when(last) }) : t('addon.never')}` : t('addon.none');
  const running = new Set(watch.games);
  const cards = (d.flavors || []).map((f) => {
    const c = el('div', null, 'card');
    c.append(el('b', title(f.name)), el('div', t('flavor.version', { version: f.version || '?' })), el('div', f.selected ? t('flavor.selected') : t('flavor.unselected')), el('div', t('flavor.characters', { n: f.characters })));
    for (const kind of ['wtf', 'addons']) {
      const s = f.series && f.series[kind];
      c.append(el('div', s && s.last ? t('flavor.last', { kind: t(`kind.${kind}`), when: when(s.last) }) : t('flavor.never', { kind: t(`kind.${kind}`) })));
    }
    if (running.has(f.name) || (d.games || []).some((g) => sameDir(g.dir, f.dir))) c.append(el('div', t('flavor.running'), 'badge'));
    return c;
  });
  $('flavors').replaceChildren(...cards);
}

function renderList(res) {
  if (!res.ok) return $('snapshots').replaceChildren(el('div', errText(res), 'err'));
  const rows = res.data.series.flatMap((s) => s.snapshots.slice(0, SNAP_ROWS).map((x) => [s.flavor, s.kind, x]));
  if (!rows.length) return $('snapshots').replaceChildren(el('div', t('snap.empty')));
  const table = el('table');
  const head = el('tr');
  for (const k of ['col.flavor', 'col.kind', 'col.label', 'col.time', 'col.size']) head.append(el('th', t(k)));
  table.append(head);
  for (const [flavor, kind, x] of rows) {
    const tr = el('tr');
    for (const v of [title(flavor), t(`kind.${kind}`), x.label || '', when(x.created), mb(x.size)]) tr.append(el('td', v));
    table.append(tr);
  }
  $('snapshots').replaceChildren(table);
}

async function refresh() {
  const [s, l] = await Promise.all([window.wt.status(), window.wt.list()]);
  renderStatus(s);
  renderList(l);
}

function renderWatch() {
  const busy = localBusy || !!watch.busy;
  $('btn-backup').disabled = busy;
  $('btn-update').disabled = busy;
  $('btn-restart').hidden = !(watch.exited || watch.stopped);
  let text = t('state.idle');
  if (watch.error) text = errText({ kind: 'error', ...watch.error });
  else if (watch.exited) text = t('err.watch_exited');
  else if (watch.progress) text = t('state.progress', { flavor: title(watch.progress.flavor), kind: t(`kind.${watch.progress.kind}`), percent: watch.progress.percent });
  else if (watch.busy) text = t(watch.busy.work === 'addons' ? 'state.addons' : 'state.backup');
  else if (!watch.started) text = t('state.starting');
  $('state').textContent = text;
  $('state').className = watch.error || watch.exited ? 'err' : '';
  // a finished job changes the lists; a game start or exit only the running badges
  let changed = false;
  for (const k of ['backup', 'addons', 'patch']) {
    if (watch[k] && watch[k] !== lastSeen[k]) changed = true;
    lastSeen[k] = watch[k];
  }
  if (changed) refresh();
  const games = watch.games.join('|');
  if (games !== lastGames) {
    lastGames = games;
    if (lastStatus) renderStatus(lastStatus);
  }
}

async function operation(call, lines) {
  localBusy = true;
  renderWatch();
  show($('result'), [[t('loading')]]);
  const res = await call();
  localBusy = false;
  show($('result'), lines(res));
  renderWatch();
  refresh();
}

async function init() {
  L = await window.wt.locale();
  document.documentElement.lang = L.lang;
  document.querySelectorAll('[data-i18n]').forEach((n) => (n.textContent = t(n.dataset.i18n)));
  document.title = t('title');
  $('btn-backup').onclick = () => operation(window.wt.backup, backupLines);
  $('btn-update').onclick = () => ($('confirm').hidden = false);
  $('btn-no').onclick = () => ($('confirm').hidden = true);
  $('btn-yes').onclick = () => {
    $('confirm').hidden = true;
    operation(window.wt.updateAddons, addonLines);
  };
  $('btn-restart').onclick = async () => {
    await window.wt.restartWatch();
  };
  window.wt.onWatch((s) => {
    watch = s;
    renderWatch();
  });
  watch = await window.wt.watchState();
  renderWatch();
  await refresh();
}

init();
