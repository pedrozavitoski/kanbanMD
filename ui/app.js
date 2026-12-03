'use strict';

/* ================================================================ bridge */
const DEV = new URLSearchParams(location.search).has('dev');
const api = new Proxy({}, {
  get: (_, name) => (...args) => {
    if (!DEV) return window.pywebview.api[name](...args);
    return fetch('/api/' + name, { method: 'POST', body: JSON.stringify(args) })
      .then(r => r.json()).then(r => (r && r.__error ? Promise.reject(new Error(r.__error)) : r));
  },
});

/* ================================================================ icons (decorative: hidden from screen readers) */
const P = (d) => `<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  // kanbanMD mark "[|||]": same geometry as assets/kanbanMD.svg and kanban/icon.py
  kanban: '<svg aria-hidden="true" focusable="false" viewBox="0 0 64 64" fill="currentColor"><path d="M7 9h14v6h-8v34h8v6H7zM57 9H43v6h8v34h-8v6h14z"/><rect x="19" y="19" width="6" height="30" rx="1.5"/><rect x="29" y="19" width="6" height="21" rx="1.5"/><rect x="39" y="19" width="6" height="12" rx="1.5"/></svg>',
  search: P('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.5-4.5"/>'),
  lanes: P('<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/>'),
  mini: P('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>'),
  pin: P('<path d="M15 4.5 19.5 9l-3.5 3.5-1 4.5-2-2-4.5 4.5M7.5 11.5l5 5M15 4.5l-4 2-3.5 5"/>'),
  dots: P('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  x: P('<path d="M6 6l12 12M18 6 6 18"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  check: P('<path d="m5 12 5 5L20 7"/>'),
  checklist: P('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m9 12 2 2 4-4"/>'),
  trash: P('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  archive: P('<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>'),
  chevron: P('<path d="m6 9 6 6 6-6"/>'),
  up: P('<path d="m6 15 6-6 6 6"/>'),
  down: P('<path d="m6 9 6 6 6-6"/>'),
  left: P('<path d="m15 6-6 6 6 6"/>'),
  right: P('<path d="m9 6 6 6-6 6"/>'),
  file: P('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
  folder: P('<path d="M4 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  note: P('<path d="M5 6h14M5 12h14M5 18h9"/>'),
  alert: P('<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17v.5"/>'),
  power: P('<path d="M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0"/>'),
};
const icon = (n, cls = 'ico') => `<span class="${cls}" aria-hidden="true">${ICONS[n] || ''}</span>`;
function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    el.innerHTML = ICONS[el.dataset.icon] || '';
    el.setAttribute('aria-hidden', 'true');
    el.removeAttribute('data-icon');
  });
}

/* ================================================================ state */
const S = {
  board: null, cfg: null, file: null, autostart: false,
  sel: null, open: null, filter: new Set(), search: '',
  pendingExternal: null, saveTimer: null, idSeq: 1, view: 'start',
};
const THEMES = [['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Escuro'], ['ascii', 'ASCII']];
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ================================================================ model helpers */
const TAG_RE = /(^|[^\w#])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu;
function tagsOf(title) {
  const out = [];
  for (const m of String(title).matchAll(TAG_RE)) if (!/^\d+$/.test(m[2])) out.push(m[2]);
  return out;
}
const stripTags = (title) => String(title).replace(TAG_RE, (m, pre, t) => (/^\d+$/.test(t) ? m : pre)).replace(/\s{2,}/g, ' ').trim();
const plainText = (s) => String(s).replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1')
  .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a).replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1').replace(/~~/g, '');
function removeTag(title, tag) {
  const re = new RegExp(`(^|[^\\w#])#${tag.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')}(?![\\p{L}\\p{N}_\\-/])`, 'giu');
  return title.replace(re, '$1').replace(/\s{2,}/g, ' ').trim();
}
const addTag = (title, tag) => (tagsOf(title).some(t => norm(t) === norm(tag)) ? title : `${title.trim()} #${tag}`.trim());

const lanes = () => (S.board?.lanes || []);
const lanesOn = () => !!(S.cfg?.lanes_on && lanes().length);
function laneOf(card) {
  const ts = tagsOf(card.title).map(norm);
  return lanes().find(l => ts.includes(norm(l))) ?? null;
}
function setLane(card, lane) {
  let t = card.title;
  for (const l of lanes()) t = removeTag(t, l);
  card.title = lane ? addTag(t, lane) : t;
}
function findCard(id) {
  if (!S.board || !id) return null;
  for (const col of S.board.columns) {
    const ci = col.cards.findIndex(c => c.id === id);
    if (ci >= 0) return { col, ci, card: col.cards[ci], colIdx: S.board.columns.indexOf(col) };
  }
  return null;
}
/* The done column: the one marked **Complete** in the file; otherwise, if the
   "last column is done" option is on (default), the last column; otherwise none (-1). */
function doneColIdx() {
  const i = S.board.columns.findIndex(c => c.complete);
  if (i >= 0) return i;
  return S.cfg?.last_col_done !== false ? S.board.columns.length - 1 : -1;
}
const isDoneCol = (i) => i >= 0 && i === doneColIdx();
function allTags() {
  const count = new Map();
  for (const col of S.board.columns) for (const c of col.cards) for (const t of tagsOf(c.title)) {
    const k = t.toLowerCase();
    count.set(k, { tag: count.get(k)?.tag || t, n: (count.get(k)?.n || 0) + 1 });
  }
  return [...count.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag)).map(x => x.tag);
}
const PALETTE = ['#378ADD', '#1D9E75', '#D85A30', '#7F77DD', '#D4537E', '#BA7517', '#639922', '#0F8FA0'];
function tagColor(tag) {
  const custom = Object.entries(S.board?.tag_colors || {}).find(([k]) => norm(k) === norm(tag));
  if (custom) return custom[1];
  let h = 0;
  for (const ch of norm(tag)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
const chip = (tag, extra = '') => `<span class="chip" style="--tag:${esc(tagColor(tag))}">#${esc(tag)}${extra}</span>`;
const checks = (card) => card.body.filter(b => b.type === 'check');
const noteOf = (card) => card.body.filter(b => b.type === 'text').map(b => b.text).join('\n');

function matches(card) {
  const tags = tagsOf(card.title).map(norm);
  if (S.filter.size && ![...S.filter].some(f => tags.includes(f))) return false;
  const q = norm(S.search).trim();
  if (!q) return true;
  const hay = norm(card.title + '\n' + card.body.map(b => b.text).join('\n'));
  return q.split(/\s+/).every(tok => (tok.startsWith('#') && tok.length > 1)
    ? tags.some(t => t.startsWith(tok.slice(1)))
    : hay.includes(tok));
}
const visibleCount = () => S.board.columns.reduce((n, c) => n + c.cards.filter(matches).length, 0);

function visibleColumns() {
  const cols = S.board.columns.map((_, i) => i);
  if (!S.cfg.mini) return cols;
  const chosen = (S.cfg.mini_columns || [])
    .map(t => S.board.columns.findIndex(c => c.title === t)).filter(i => i >= 0).slice(0, 2);
  if (chosen.length) return chosen;
  const doing = S.board.columns.findIndex(c => /fazendo|doing|andamento/i.test(c.title));
  return [doing >= 0 ? doing : Math.min(1, cols.length - 1)];
}
function laneList() {
  if (!lanesOn()) return [undefined];
  return [...lanes(), null];
}
const laneKey = (l) => (l === null ? '__outros' : l);
const laneName = (l) => (l === null ? 'Outros' : `#${l}`);
const isCollapsed = (l) => (S.cfg.collapsed_lanes || []).includes(laneKey(l));

/* Spoken description of a card, used as its accessible name. */
function cardLabel(card) {
  const f = findCard(card.id);
  const parts = [plainText(stripTags(card.title)) || 'Sem título'];
  if (card.done) parts.push('concluído');
  const ts = tagsOf(card.title);
  if (ts.length) parts.push(`tags: ${ts.join(', ')}`);
  const ck = checks(card);
  if (ck.length) parts.push(`checklist ${ck.filter(c => c.done).length} de ${ck.length}`);
  if (noteOf(card).trim()) parts.push('tem nota');
  if (f) parts.push(`coluna ${S.board.columns[f.colIdx].title}`);
  return parts.join('. ');
}

/* ================================================================ inline markdown */
function inlineMd(s) {
  let h = esc(s);
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  h = h.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
  h = h.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a);
  h = h.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  return h;
}

/* ================================================================ announcements */
function announce(msg) {
  const el = $('#sr-live');
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 60);
}
let toastTimer = null;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ================================================================ theme & window chrome */
function effectiveTheme() {
  const pref = S.cfg?.theme || 'system';
  if (pref === 'system') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return pref;
}
function applyTheme() {
  const theme = effectiveTheme();
  document.documentElement.dataset.theme = theme;
  styleWindow(theme);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
let lastChrome = '';
function styleWindow(theme) {
  const name = S.board && S.file ? S.file.split(/[\\/]/).pop() : '';
  const title = name ? `${name} — kanbanMD` : 'kanbanMD';
  const key = `${theme}|${title}`;
  if (key === lastChrome || !booted) return;
  lastChrome = key;
  document.title = title;
  api.style_window(theme, title).catch(() => {});
}

function renderChrome() {
  applyTheme();
  document.body.classList.toggle('mini', !!S.cfg.mini);
  document.body.classList.toggle('dev', DEV);
  const hasBoard = !!S.board && S.view === 'board';
  $('#board-tools').hidden = !hasBoard;
  $('#skip-board').hidden = !hasBoard;
  const name = S.board ? (S.file || '').split(/[\\/]/).pop() : '';
  $('#file-name').textContent = name || 'kanbanMD';
  $('#file-name').title = S.file || '';
  $('#board-h').textContent = name ? `Quadro ${name}` : 'Quadro';
  $('#btn-pin').setAttribute('aria-pressed', String(!!S.cfg.on_top));
  $('#btn-mini').setAttribute('aria-pressed', String(!!S.cfg.mini));
  $('#btn-lanes').setAttribute('aria-pressed', String(lanesOn()));
  $('#btn-lanes').title = lanes().length ? 'Raias por tag' : 'Raias por tag (defina as raias no menu)';
  renderShortcuts();
}

function renderAll() {
  renderChrome();
  if (!S.board || S.view !== 'board') return;
  renderFilterbar();
  renderBoard();
  if (S.open) renderPanel();
}

/* ================================================================ shortcuts footer */
const ARROWS = '<span aria-hidden="true">↑↓←→</span><span class="sr-only">setas</span>';
const LR = '<span aria-hidden="true">←→</span><span class="sr-only">esquerda ou direita</span>';
const UD = '<span aria-hidden="true">↑↓</span><span class="sr-only">cima ou baixo</span>';
function renderShortcuts() {
  const foot = $('#shortcuts');
  if (!S.cfg || S.cfg.show_shortcuts === false) { foot.hidden = true; return; }
  const hk = esc(S.cfg.hotkey || 'Ctrl+Alt+K');
  let items;
  if (S.view !== 'board') {
    items = [['Tab', 'navegar'], ['Enter', 'ativar'], [hk, 'mostrar ou esconder o app']];
  } else if (S.open) {
    items = [['Esc', 'fechar editor'], ['Tab', 'próximo campo'], ['Enter', 'adicionar tag ou item'], [hk, 'mostrar ou esconder']];
  } else {
    items = [['N', 'novo card'], ['/', 'buscar'], [ARROWS, 'navegar'], ['Enter', 'abrir'], ['X', 'concluir'], ['Del', 'excluir'],
      [`Ctrl+${LR}`, 'mover de coluna'], [`Ctrl+${UD}`, 'reordenar'], [hk, 'mostrar ou esconder']];
  }
  foot.innerHTML = `<ul>${items.map(([k, d]) => `<li><kbd>${k}</kbd> ${d}</li>`).join('')}</ul>`;
  foot.hidden = false;
}

/* ================================================================ filter bar */
function renderFilterbar() {
  const fb = $('#filterbar');
  const tags = allTags();
  fb.hidden = !tags.length;
  if (!tags.length) return;
  const active = S.filter.size > 0;
  const focusedTag = document.activeElement?.closest?.('#filterbar [data-tag]')?.dataset.tag;
  fb.innerHTML = `<span class="lbl" aria-hidden="true">Tags</span>` + tags.map(t => {
    const on = S.filter.has(norm(t));
    return `<button type="button" class="chip ${!on && active ? 'off' : ''}" aria-pressed="${on}" style="--tag:${esc(tagColor(t))}" data-tag="${esc(t)}"><span class="sr-only">Filtrar por </span>#${esc(t)}</button>`;
  }).join('') + (active ? `<button type="button" class="link" data-clear style="font-size:12px;margin-left:4px">Limpar filtro</button>` : '');
  if (focusedTag) [...fb.querySelectorAll('[data-tag]')].find(b => b.dataset.tag === focusedTag)?.focus();
}
$('#filterbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tag]');
  if (b) {
    const k = norm(b.dataset.tag);
    S.filter.has(k) ? S.filter.delete(k) : S.filter.add(k);
  } else if (e.target.closest('[data-clear]')) S.filter.clear();
  else return;
  renderFilterbar();
  renderBoard();
  if (!S.filter.size) $('#filterbar [data-tag]')?.focus();
  announce(`${plural(visibleCount(), 'card visível', 'cards visíveis')}`);
});

/* ================================================================ board */
function cardsIn(colIdx, lane) {
  return S.board.columns[colIdx].cards.filter(c => (lane === undefined || laneOf(c) === lane) && matches(c));
}

function cardHtml(card, tabbable) {
  const ts = tagsOf(card.title).filter(t => !(lanesOn() && lanes().some(l => norm(l) === norm(t))));
  const ck = checks(card);
  const doneN = ck.filter(c => c.done).length;
  const meta = [
    ...ts.map(t => chip(t)),
    ck.length ? `<span class="c-count ${doneN === ck.length ? 'full' : ''}">${icon('checklist')}${doneN}/${ck.length}</span>` : '',
    noteOf(card).trim() ? `<span class="c-count" title="Tem nota">${icon('note')}</span>` : '',
  ].join('');
  const cls = ['card', card.done && 'done', S.sel === card.id && 'selected'].filter(Boolean).join(' ');
  const title = plainText(stripTags(card.title)) || 'Sem título';
  return `<li class="${cls}" draggable="true" data-id="${card.id}">
    <button type="button" class="chk" role="checkbox" aria-checked="${!!card.done}" tabindex="-1" data-act="toggle"
      aria-label="Concluído: ${esc(title)}">${ICONS.check}</button>
    <div class="c-open" role="button" tabindex="${tabbable ? 0 : -1}" data-id="${card.id}"
      aria-label="${esc(cardLabel(card))}" aria-describedby="card-hint">
      <span class="c-title" aria-hidden="true">${inlineMd(stripTags(card.title)) || '<span style="color:var(--muted)">Sem título</span>'}</span>
      <span class="c-meta" aria-hidden="true">${meta}</span>
    </div></li>`;
}

function renderBoard() {
  if (!S.board) return;
  const board = $('#board');
  const focusInBoard = board.contains(document.activeElement);
  const focusedOpen = document.activeElement?.classList?.contains('c-open');
  const cols = visibleColumns();
  const full = !S.cfg.mini;
  const firstVisible = cols.flatMap(ci => laneList().filter(l => !(l !== undefined && isCollapsed(l))).flatMap(l => cardsIn(ci, l)))[0];
  const tabId = (S.sel && findCard(S.sel) && matches(findCard(S.sel).card)) ? S.sel : firstVisible?.id;
  board.style.gridTemplateColumns = `repeat(${cols.length}, minmax(${full ? 240 : 0}px, ${full ? '320px' : '1fr'}))${full ? ' 40px' : ''}`;
  let h = '';
  for (const ci of cols) {
    const col = S.board.columns[ci];
    const n = col.cards.filter(matches).length;
    h += `<div class="col-head" data-col="${ci}">
      ${isDoneCol(ci) ? `<span class="col-done-mark" title="Coluna de concluídos">${icon('check')}<span class="sr-only">Coluna de concluídos:</span></span>` : ''}
      <h2 class="col-title" data-act="rename-col">${esc(col.title)}<span class="sr-only">, ${plural(n, 'card', 'cards')}</span></h2>
      <span class="col-count" aria-hidden="true">${n}</span><span class="spacer"></span>
      ${full ? `<button type="button" class="icon-btn" data-act="col-menu" aria-haspopup="menu" aria-expanded="false" aria-label="Opções da coluna ${esc(col.title)}">${ICONS.dots}</button>` : ''}
    </div>`;
  }
  if (full) h += `<div class="col-head"><button type="button" class="icon-btn add-col" data-act="add-col" title="Nova coluna" aria-label="Nova coluna">${ICONS.plus}</button></div>`;

  for (const lane of laneList()) {
    if (lane !== undefined) {
      const n = cols.reduce((a, ci) => a + cardsIn(ci, lane).length, 0);
      h += `<h2 class="sr-only">Raia ${esc(laneName(lane))}</h2>
        <button type="button" class="lane-head" aria-expanded="${!isCollapsed(lane)}" data-lane-toggle="${esc(laneKey(lane))}">
        ${icon('chevron')}<span>${lane === null ? 'Outros' : '#' + esc(lane)}</span> <span class="col-count">${n}<span class="sr-only"> cards. ${isCollapsed(lane) ? 'Recolhida' : 'Expandida'}</span></span></button>`;
      if (isCollapsed(lane)) continue;
    }
    for (const ci of cols) {
      const cards = cardsIn(ci, lane);
      const where = S.board.columns[ci].title + (lane !== undefined ? `, raia ${laneName(lane)}` : '');
      h += `<ul class="cell ${cards.length ? '' : 'empty'}" data-col="${ci}" data-lane="${lane === undefined ? '' : esc(laneKey(lane))}" aria-label="${esc(where)}">
        ${cards.map(c => cardHtml(c, c.id === tabId)).join('')}
        <li><button type="button" class="add-card" data-act="add-card" tabindex="-1">${icon('plus')}Adicionar card<span class="sr-only"> em ${esc(where)}</span></button></li></ul>`;
    }
    if (full) h += '<div></div>';
  }
  if (!visibleCount() && (S.search || S.filter.size)) h += `<p class="m-hint" style="grid-column:1/-1">Nenhum card corresponde ao filtro.</p>`;
  board.innerHTML = h;
  if (focusInBoard && focusedOpen && S.sel) focusCard(S.sel, false);
}

function focusCard(id, reveal = true) {
  const el = document.querySelector(`.c-open[data-id="${id}"]`);
  if (!el) return;
  document.querySelectorAll('#board .c-open[tabindex="0"]').forEach(x => x !== el && x.setAttribute('tabindex', '-1'));
  el.setAttribute('tabindex', '0');
  el.focus({ preventScroll: !reveal });
  if (reveal) el.closest('.card')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function laneFromKey(key) {
  if (key === '') return undefined;
  if (key === '__outros') return null;
  return key;
}

/* ---------------- board interactions */
$('#board').addEventListener('click', (e) => {
  const t = e.target;
  const laneBtn = t.closest('[data-lane-toggle]');
  if (laneBtn) {
    const k = laneBtn.dataset.laneToggle;
    const set = new Set(S.cfg.collapsed_lanes || []);
    set.has(k) ? set.delete(k) : set.add(k);
    S.cfg.collapsed_lanes = [...set];
    api.set_config('collapsed_lanes', S.cfg.collapsed_lanes);
    renderBoard();
    $(`[data-lane-toggle="${CSS.escape(k)}"]`)?.focus();
    return;
  }
  const act = t.closest('[data-act]')?.dataset.act;
  const cardEl = t.closest('.card');
  const cell = t.closest('.cell');
  const head = t.closest('.col-head');
  if (act === 'toggle' && cardEl) { toggleDone(cardEl.dataset.id); return; }
  if (act === 'add-card' && cell) { newCard(+cell.dataset.col, laneFromKey(cell.dataset.lane)); return; }
  if (act === 'add-col') { addColumn(); return; }
  if (act === 'rename-col' && head) { renameColumn(+head.dataset.col); return; }
  if (act === 'col-menu' && head) { columnMenu(+head.dataset.col, t.closest('button')); return; }
  if (cardEl) { S.sel = cardEl.dataset.id; openPanel(cardEl.dataset.id); }
});
$('#board').addEventListener('focusin', (e) => {
  const open = e.target.closest('.c-open');
  if (!open || S.sel === open.dataset.id) return;
  S.sel = open.dataset.id;
  document.querySelectorAll('#board .card.selected').forEach(c => c.classList.remove('selected'));
  open.closest('.card').classList.add('selected');
  focusCard(S.sel, false);
});

/* ---------------- drag and drop (mouse); keyboard users use Ctrl+arrows */
let dragId = null;
let dropLine = null;
$('#board').addEventListener('dragstart', (e) => {
  const c = e.target.closest('.card');
  if (!c) return;
  dragId = c.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragId);
  requestAnimationFrame(() => c.classList.add('dragging'));
});
$('#board').addEventListener('dragend', () => {
  dragId = null;
  dropLine?.remove();
  document.querySelectorAll('.dragging, .drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
});
function dropTarget(cell, y) {
  const cards = [...cell.querySelectorAll('.card:not(.dragging)')];
  return cards.find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
}
$('#board').addEventListener('dragover', (e) => {
  const cell = e.target.closest('.cell');
  if (!cell || !dragId) return;
  e.preventDefault();
  document.querySelectorAll('.drag-over').forEach(el => el !== cell && el.classList.remove('drag-over'));
  cell.classList.add('drag-over');
  const before = dropTarget(cell, e.clientY);
  dropLine = dropLine || Object.assign(document.createElement('li'), { className: 'drop-line', ariaHidden: 'true' });
  cell.insertBefore(dropLine, before || cell.querySelector('.add-card')?.closest('li'));
});
$('#board').addEventListener('drop', (e) => {
  const cell = e.target.closest('.cell');
  if (!cell || !dragId) return;
  e.preventDefault();
  const before = dropTarget(cell, e.clientY);
  moveCard(dragId, +cell.dataset.col, laneFromKey(cell.dataset.lane), before?.dataset.id || null);
});

/* ================================================================ mutations */
function commit({ panel = false } = {}) {
  renderFilterbar();
  renderBoard();
  if (panel && S.open) renderPanel();
  clearTimeout(S.saveTimer);
  S.saveTimer = setTimeout(save, 300);
}
async function save() {
  S.saveTimer = null;
  try {
    const r = await api.save(S.board);
    if (!r.ok) toast('Não foi possível salvar: ' + r.error, 5000);
  } catch (err) { toast('Não foi possível salvar: ' + err.message, 5000); }
}

function positionText(id) {
  const f = findCard(id);
  if (!f) return '';
  const lane = lanesOn() ? laneOf(f.card) : undefined;
  const ids = cardsIn(f.colIdx, lane).map(c => c.id);
  return `${f.col.title}${lane !== undefined ? `, raia ${laneName(lane)}` : ''}, posição ${ids.indexOf(id) + 1} de ${ids.length}`;
}

function moveCard(id, toCol, lane, beforeId) {
  const found = findCard(id);
  if (!found || beforeId === id) return;
  const { col, ci, card, colIdx: fromCol } = found;
  col.cards.splice(ci, 1);
  if (lane !== undefined) setLane(card, lane);
  const target = S.board.columns[toCol];
  let idx;
  if (beforeId) idx = target.cards.findIndex(c => c.id === beforeId);
  if (idx === undefined || idx < 0) {
    const same = target.cards.filter(c => lane === undefined || laneOf(c) === lane);
    idx = same.length ? target.cards.indexOf(same[same.length - 1]) + 1 : target.cards.length;
  }
  target.cards.splice(idx, 0, card);
  let note = '';
  if (isDoneCol(toCol) && !card.done) { card.done = true; note = '. Concluído'; }
  else if (isDoneCol(fromCol) && fromCol !== toCol && card.done) { card.done = false; note = '. Reaberto'; }
  commit({ panel: S.open === id });
  announce(`Movido para ${positionText(id)}${note}`);
}

function toggleDone(id) {
  const f = findCard(id);
  if (!f) return;
  const { col, ci, card, colIdx } = f;
  const doneIdx = doneColIdx();
  if (doneIdx < 0) { // no done column: just tick/untick in place
    card.done = !card.done;
    commit({ panel: S.open === id });
    if (!S.open) focusCard(id);
    toast(card.done ? 'Concluído' : 'Reaberto');
    return;
  }
  col.cards.splice(ci, 1);
  let msg;
  if (!card.done) {
    card.done = true;
    S.board.columns[doneIdx].cards.unshift(card);
    msg = colIdx !== doneIdx ? `Concluído e movido para ${S.board.columns[doneIdx].title}` : 'Concluído';
  } else {
    card.done = false;
    if (colIdx === doneIdx && doneIdx !== 0) { S.board.columns[0].cards.push(card); msg = `Reaberto e movido para ${S.board.columns[0].title}`; }
    else { col.cards.splice(ci, 0, card); msg = 'Reaberto'; }
  }
  const hadFocus = document.activeElement?.closest?.(`[data-id="${id}"]`);
  commit({ panel: S.open === id });
  if (hadFocus && !S.open) focusCard(id);
  toast(msg);
}

function newCard(colIdx, lane) {
  const card = { id: 'n' + S.idSeq++, done: isDoneCol(colIdx), title: '', indent: '', body: [] };
  if (lane) setLane(card, lane);
  const col = S.board.columns[colIdx];
  const same = lane === undefined ? col.cards : col.cards.filter(c => laneOf(c) === lane);
  const idx = same.length ? col.cards.indexOf(same[same.length - 1]) + 1 : col.cards.length;
  col.cards.splice(idx, 0, card);
  S.sel = card.id;
  if (S.filter.size || S.search) { S.filter.clear(); S.search = ''; $('#search').value = ''; }
  renderFilterbar();
  renderBoard();
  openPanel(card.id, { isNew: true });
}

function deleteCard(id) {
  const f = findCard(id);
  if (!f) return;
  const name = plainText(stripTags(f.card.title)) || 'Card';
  const next = f.col.cards[f.ci + 1]?.id || f.col.cards[f.ci - 1]?.id || null;
  f.col.cards.splice(f.ci, 1);
  S.sel = next;
  closePanel(true);
  commit();
  if (next) focusCard(next); else $('#board-wrap').focus();
  toast(`“${name}” excluído`);
}

function archiveCard(id) {
  const f = findCard(id);
  if (!f) return;
  const next = f.col.cards[f.ci + 1]?.id || f.col.cards[f.ci - 1]?.id || null;
  f.col.cards.splice(f.ci, 1);
  if (!S.board.archive) S.board.archive = { title: 'Archive', complete: false, extra: [], cards: [] };
  S.board.archive.cards.unshift(f.card);
  S.sel = next;
  closePanel(true);
  commit();
  if (next) focusCard(next); else $('#board-wrap').focus();
  toast('Card arquivado');
}

function addColumn() {
  S.board.columns.push({ title: 'Nova coluna', complete: false, extra: [], cards: [] });
  commit();
  renameColumn(S.board.columns.length - 1);
}

function renameColumn(ci) {
  const head = $(`.col-head[data-col="${ci}"]`);
  const title = head?.querySelector('.col-title');
  if (!title) return;
  const input = Object.assign(document.createElement('input'), { className: 'col-title-input', value: S.board.columns[ci].title });
  input.setAttribute('aria-label', 'Nome da coluna');
  title.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (ok) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (ok && v && v !== S.board.columns[ci].title) {
      const old = S.board.columns[ci].title;
      S.board.columns[ci].title = v;
      if (S.cfg.mini_columns?.includes(old)) {
        S.cfg.mini_columns = S.cfg.mini_columns.map(t => (t === old ? v : t));
        api.set_config('mini_columns', S.cfg.mini_columns);
      }
      commit({ panel: true });
      announce(`Coluna renomeada para ${v}`);
    } else renderBoard();
    $(`.col-head[data-col="${ci}"] [data-act="col-menu"]`)?.focus();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

function columnMenu(ci, anchor) {
  const col = S.board.columns[ci];
  const last = S.board.columns.length - 1;
  openPopover(anchor, `Opções da coluna ${col.title}`, [
    ['rename', 'edit', 'Renomear'],
    ci > 0 && ['left', 'left', 'Mover para a esquerda'],
    ci < last && ['right', 'right', 'Mover para a direita'],
    ['complete', 'check', `${col.complete ? 'Deixar de ser' : 'Marcar como'} coluna de concluídos`],
    ['delete', 'trash', `Excluir coluna${col.cards.length ? ` e ${plural(col.cards.length, 'card', 'cards')}` : ''}`, 'danger'],
  ].filter(Boolean), (a) => {
    const cols = S.board.columns;
    if (a === 'rename') return renameColumn(ci);
    let focusCol = ci;
    if (a === 'left' || a === 'right') {
      const j = a === 'left' ? ci - 1 : ci + 1;
      [cols[ci], cols[j]] = [cols[j], cols[ci]];
      focusCol = j;
      announce(`Coluna ${col.title} movida para a ${a === 'left' ? 'esquerda' : 'direita'}`);
    }
    if (a === 'complete') {
      const was = col.complete;
      cols.forEach(c => { c.complete = false; });
      col.complete = !was;
      announce(col.complete ? `${col.title} agora é a coluna de concluídos` : `${col.title} deixou de ser a coluna de concluídos`);
    }
    if (a === 'delete') {
      if (cols.length === 1) return toast('O quadro precisa de pelo menos uma coluna.');
      if (col.cards.length && !confirm(`Excluir a coluna “${col.title}” e seus ${col.cards.length} card(s)? Isso altera o arquivo .md.`)) return;
      cols.splice(ci, 1);
      if (S.open && !findCard(S.open)) closePanel(true);
      focusCol = Math.max(0, ci - 1);
      toast(`Coluna “${col.title}” excluída`);
    }
    commit({ panel: true });
    $(`.col-head[data-col="${focusCol}"] [data-act="col-menu"]`)?.focus();
  });
}

/* ---------------- accessible popup menu (role=menu, arrow keys, Esc) */
let popEl = null;
let popAnchor = null;
function openPopover(anchor, label, items, onPick) {
  closePopover(false);
  popAnchor = anchor;
  popEl = document.createElement('div');
  popEl.className = 'popover';
  popEl.setAttribute('role', 'menu');
  popEl.setAttribute('aria-label', label);
  popEl.innerHTML = items.map(([a, ic, text, cls]) =>
    `<button type="button" role="menuitem" tabindex="-1" class="m-item" data-a="${a}" ${cls === 'danger' ? 'style="color:var(--danger)"' : ''}>${icon(ic)}${esc(text)}</button>`).join('');
  document.body.appendChild(popEl);
  const r = anchor.getBoundingClientRect();
  popEl.style.minWidth = '230px';
  popEl.style.top = `${Math.min(r.bottom + 4, innerHeight - popEl.offsetHeight - 8)}px`;
  popEl.style.left = `${Math.max(8, Math.min(innerWidth - popEl.offsetWidth - 8, r.right - popEl.offsetWidth))}px`;
  anchor.setAttribute('aria-expanded', 'true');
  const btns = () => [...popEl.querySelectorAll('[role="menuitem"]')];
  btns()[0]?.focus();
  popEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    closePopover(false);
    onPick(b.dataset.a);
  });
  popEl.addEventListener('keydown', (e) => {
    const list = btns();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
    if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); }
    if (e.key === 'Tab') closePopover(false);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePopover(true); }
  });
}
function closePopover(returnFocus = true) {
  if (!popEl) return;
  popEl.remove();
  popEl = null;
  popAnchor?.setAttribute('aria-expanded', 'false');
  if (returnFocus) popAnchor?.focus();
  popAnchor = null;
}
document.addEventListener('mousedown', (e) => {
  if (popEl && !popEl.contains(e.target)) closePopover(false);
  const menu = $('#menu');
  if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#btn-menu')) closeMenu(false);
}, true);

/* ================================================================ side panel (card editor) */
function openPanel(id, { isNew = false } = {}) {
  S.open = id;
  S.sel = id;
  renderPanel();
  renderBoard();
  renderShortcuts();
  const ta = $('#panel .p-title');
  if (ta) { ta.focus(); if (isNew) ta.select(); }
}

function closePanel(skipCleanup = false) {
  const id = S.open;
  const wasOpen = !$('#panel').hidden;
  S.open = null;
  $('#panel').hidden = true;
  $('#panel').innerHTML = '';
  renderShortcuts();
  if (!skipCleanup && id && S.board) {
    const f = findCard(id);
    if (f && !stripTags(f.card.title).trim() && !f.card.body.length) {
      f.col.cards.splice(f.ci, 1);
      if (S.sel === id) S.sel = null;
      commit();
      announce('Card vazio descartado');
    }
  }
  if (S.pendingExternal) {
    const b = S.pendingExternal;
    S.pendingExternal = null;
    loadBoard(b, { keepSelection: false });
    toast('Quadro atualizado com as mudanças do arquivo.');
    return;
  }
  renderBoard();
  if (wasOpen && !skipCleanup) { if (S.sel && findCard(S.sel)) focusCard(S.sel); else $('#board-wrap').focus(); }
}

function autosize(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; }

function renderPanel() {
  const f = findCard(S.open);
  const panel = $('#panel');
  if (!f) { closePanel(true); return; }
  // remember which control had focus so re-rendering doesn't throw the user out of the panel
  const ae = document.activeElement;
  let restore = null;
  if (panel.contains(ae)) {
    restore = { key: ae.dataset.p || ae.dataset.f, row: ae.closest('.ck-row')?.dataset.i, start: ae.selectionStart, end: ae.selectionEnd };
  }
  const { card, colIdx } = f;
  const tags = tagsOf(card.title);
  const ck = checks(card);
  const doneN = ck.filter(c => c.done).length;
  const laneOpts = lanes().length
    ? `<div><label class="p-label" for="p-lane">Raia</label><select id="p-lane" data-f="lane">
        <option value="">Outros</option>${lanes().map(l => `<option ${norm(laneOf(card) || '') === norm(l) ? 'selected' : ''} value="${esc(l)}">#${esc(l)}</option>`).join('')}
      </select></div>` : '';
  panel.hidden = false;
  panel.innerHTML = `
    <h2 id="panel-h" class="sr-only">Editor do card</h2>
    <div class="p-head">
      <button type="button" class="chk" role="checkbox" aria-checked="${!!card.done}" data-p="toggle" aria-label="Concluído">${ICONS.check}</button>
      <span class="where">${esc(S.board.columns[colIdx].title)}${laneOf(card) ? ' · #' + esc(laneOf(card)) : ''}</span>
      <button type="button" class="icon-btn" data-p="close" title="Fechar (Esc)" aria-label="Fechar editor">${ICONS.x}</button>
    </div>
    <div>
      <label for="p-title" class="sr-only">Título do card</label>
      <textarea id="p-title" class="p-title" rows="1" data-f="title" placeholder="Título do card">${esc(stripTags(card.title))}</textarea>
    </div>
    <div role="group" aria-labelledby="p-tags-h">
      <h3 id="p-tags-h" class="p-label">Tags</h3>
      <div class="p-tags">
        ${tags.map(t => chip(t, `<button type="button" class="x" data-p="rm-tag" data-tag="${esc(t)}" aria-label="Remover tag ${esc(t)}">${ICONS.x}</button>`)).join('')}
        <label for="p-tag" class="sr-only">Adicionar tag</label>
        <input id="p-tag" data-f="tag" list="tag-list" placeholder="+ tag" spellcheck="false" aria-describedby="p-tag-hint">
        <span id="p-tag-hint" class="sr-only">Digite e pressione Enter</span>
        <datalist id="tag-list">${allTags().filter(t => !tags.some(x => norm(x) === norm(t))).map(t => `<option value="${esc(t)}">`).join('')}</datalist>
      </div>
    </div>
    <div>
      <label class="p-label" for="p-note">Nota</label>
      <textarea id="p-note" class="p-note" data-f="note" placeholder="Detalhes, links, contexto…">${esc(noteOf(card))}</textarea>
    </div>
    <div role="group" aria-labelledby="p-ck-h">
      <h3 id="p-ck-h" class="p-label">Checklist${ck.length ? `<span>, ${doneN} de ${ck.length} concluídos</span>` : ''}</h3>
      ${ck.length ? `<div class="progress" aria-hidden="true"><div style="width:${Math.round(doneN / ck.length * 100)}%"></div></div>` : ''}
      <ul class="checklist">
        ${ck.map((c, i) => `<li class="ck-row ${c.done ? 'done' : ''}" data-i="${i}">
          <button type="button" class="chk" role="checkbox" aria-checked="${!!c.done}" data-p="ck-toggle" aria-label="${esc(c.text || `Item ${i + 1}`)}">${ICONS.check}</button>
          <input type="text" data-f="ck-text" value="${esc(c.text)}" aria-label="Texto do item ${i + 1}">
          <button type="button" class="icon-btn" data-p="ck-up" aria-label="Subir ${esc(c.text || `item ${i + 1}`)}">${ICONS.up}</button>
          <button type="button" class="icon-btn" data-p="ck-down" aria-label="Descer ${esc(c.text || `item ${i + 1}`)}">${ICONS.down}</button>
          <button type="button" class="icon-btn" data-p="ck-del" aria-label="Remover ${esc(c.text || `item ${i + 1}`)}">${ICONS.x}</button>
        </li>`).join('')}
      </ul>
      <label for="p-ck-add" class="sr-only">Novo item da checklist</label>
      <input id="p-ck-add" class="ck-add" data-f="ck-add" placeholder="+ Adicionar item (Enter)">
    </div>
    <div class="p-grid">
      <div><label class="p-label" for="p-col">Coluna</label><select id="p-col" data-f="col">
        ${S.board.columns.map((c, i) => `<option value="${i}" ${i === colIdx ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
      </select></div>
      ${laneOpts}
    </div>
    <div class="p-actions">
      <button type="button" class="btn" data-p="archive">${icon('archive')}Arquivar</button>
      <button type="button" class="btn danger" data-p="delete">${icon('trash')}Excluir</button>
    </div>`;
  autosize($('.p-title', panel));
  if (restore) {
    let el = null;
    if (restore.row !== undefined) el = panel.querySelector(`.ck-row[data-i="${restore.row}"] [data-p="${restore.key}"], .ck-row[data-i="${restore.row}"] [data-f="${restore.key}"]`);
    if (!el && restore.key === 'rm-tag') el = $('#p-tag');
    if (!el && restore.key?.startsWith('ck-')) el = $('#p-ck-add');
    if (!el && restore.key) el = panel.querySelector(`[data-p="${restore.key}"], [data-f="${restore.key}"]`);
    if (el) {
      el.focus();
      if (restore.start != null && el.setSelectionRange) try { el.setSelectionRange(restore.start, restore.end); } catch { /* not a text field */ }
    }
  }
}

function setChecks(card, list) {
  card.body = [...card.body.filter(b => b.type === 'text'), ...list];
}

$('#panel').addEventListener('input', (e) => {
  const f = findCard(S.open);
  if (!f) return;
  const { card } = f;
  const field = e.target.dataset.f;
  if (field === 'title') {
    autosize(e.target);
    const text = e.target.value.replace(/\n/g, ' ');
    const tags = tagsOf(card.title);
    card.title = [text.trim(), ...tags.map(t => '#' + t)].filter(Boolean).join(' ');
    commit();
  } else if (field === 'note') {
    const lines = e.target.value ? e.target.value.split('\n') : [];
    card.body = [...lines.map(text => ({ type: 'text', text })), ...checks(card)];
    commit();
  } else if (field === 'ck-text') {
    const i = +e.target.closest('.ck-row').dataset.i;
    checks(card)[i].text = e.target.value;
    commit();
  }
});

$('#panel').addEventListener('change', (e) => {
  const f = findCard(S.open);
  if (!f) return;
  const field = e.target.dataset.f;
  if (field === 'col') {
    moveCard(f.card.id, +e.target.value, undefined, null);
    renderPanel();
  } else if (field === 'lane') {
    const lane = e.target.value || null;
    if (lanesOn()) moveCard(f.card.id, f.colIdx, lane, null);
    else { setLane(f.card, lane); commit(); announce(`Raia ${laneName(lane)}`); }
    renderPanel();
  }
});

$('#panel').addEventListener('keydown', (e) => {
  const f = findCard(S.open);
  if (!f || e.key !== 'Enter') return;
  const field = e.target.dataset.f;
  if (field === 'title') { e.preventDefault(); $('#p-tag')?.focus(); }
  if (field === 'tag') {
    e.preventDefault();
    const v = e.target.value.trim().replace(/^#+/, '').replace(/\s+/g, '-');
    if (v) { f.card.title = addTag(f.card.title, v); commit({ panel: true }); $('#p-tag')?.focus(); announce(`Tag ${v} adicionada`); }
  }
  if (field === 'ck-add') {
    e.preventDefault();
    const v = e.target.value.trim();
    if (v) {
      setChecks(f.card, [...checks(f.card), { type: 'check', done: false, text: v }]);
      commit({ panel: true });
      $('#p-ck-add')?.focus();
      announce(`Item ${v} adicionado`);
    }
  }
  if (field === 'ck-text') { e.preventDefault(); $('#p-ck-add')?.focus(); }
});

$('#panel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]');
  const f = findCard(S.open);
  if (!b || !f) return;
  const { card } = f;
  const a = b.dataset.p;
  const row = b.closest('.ck-row');
  const list = checks(card);
  const i = row ? +row.dataset.i : -1;
  if (a === 'close') return closePanel();
  if (a === 'toggle') { toggleDone(card.id); return; }
  if (a === 'rm-tag') { card.title = removeTag(card.title, b.dataset.tag); announce(`Tag ${b.dataset.tag} removida`); }
  if (a === 'ck-toggle') { list[i].done = !list[i].done; announce(list[i].done ? 'Item marcado' : 'Item desmarcado'); }
  if (a === 'ck-del') { announce(`Item ${list[i].text} removido`); list.splice(i, 1); }
  if (a === 'ck-up' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; row.dataset.i = i - 1; announce(`Posição ${i} de ${list.length}`); }
  if (a === 'ck-down' && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; row.dataset.i = i + 1; announce(`Posição ${i + 2} de ${list.length}`); }
  if (a.startsWith('ck-')) setChecks(card, list);
  if (a === 'archive') return archiveCard(card.id);
  if (a === 'delete') {
    if (b.dataset.confirm) return deleteCard(card.id);
    b.dataset.confirm = '1';
    b.innerHTML = `${icon('trash')}Confirmar exclusão`;
    announce('Pressione de novo para confirmar a exclusão');
    return;
  }
  commit({ panel: true });
});

/* ================================================================ keyboard */
function navGrid() {
  return visibleColumns().map(ci => laneList().flatMap(l => (l !== undefined && isCollapsed(l) ? [] : cardsIn(ci, l))).map(c => c.id));
}
function focusColumn() {
  const f = S.sel && findCard(S.sel);
  const cols = visibleColumns();
  return f && cols.includes(f.colIdx) ? f.colIdx : cols[0];
}
function selectAndReveal(id) {
  S.sel = id;
  renderBoard();
  focusCard(id);
}
function navigate(key) {
  const grid = navGrid();
  const cols = visibleColumns();
  let c = -1, r = -1;
  grid.forEach((ids, ci) => { const k = ids.indexOf(S.sel); if (k >= 0) { c = ci; r = k; } });
  if (c < 0) {
    const first = grid.findIndex(g => g.length);
    if (first >= 0) selectAndReveal(grid[first][0]); else announce('Nenhum card visível');
    return;
  }
  if (key === 'ArrowUp') r = Math.max(0, r - 1);
  if (key === 'ArrowDown') r = Math.min(grid[c].length - 1, r + 1);
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const d = key === 'ArrowLeft' ? -1 : 1;
    let nc = c + d;
    while (nc >= 0 && nc < cols.length && !grid[nc].length) nc += d;
    if (nc < 0 || nc >= cols.length) { announce(d < 0 ? 'Primeira coluna' : 'Última coluna'); return; }
    c = nc; r = Math.min(r, grid[c].length - 1);
  }
  selectAndReveal(grid[c][r]);
}
function moveByKeys(key) {
  const f = findCard(S.sel);
  if (!f) return;
  const cols = visibleColumns();
  const pos = cols.indexOf(f.colIdx);
  const lane = lanesOn() ? laneOf(f.card) : undefined;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const target = cols[pos + (key === 'ArrowLeft' ? -1 : 1)];
    if (target === undefined) { announce(key === 'ArrowLeft' ? 'Já está na primeira coluna' : 'Já está na última coluna'); return; }
    moveCard(f.card.id, target, lane, null);
  } else {
    const ids = cardsIn(f.colIdx, lane).map(c => c.id);
    const k = ids.indexOf(f.card.id);
    const other = ids[k + (key === 'ArrowUp' ? -1 : 1)];
    if (!other) { announce(key === 'ArrowUp' ? 'Já é o primeiro' : 'Já é o último'); return; }
    const cards = f.col.cards;
    const a = cards.indexOf(f.card), b = cards.findIndex(c => c.id === other);
    [cards[a], cards[b]] = [cards[b], cards[a]];
    commit({ panel: S.open === f.card.id });
    announce(`Posição ${positionText(f.card.id)}`);
  }
  selectAndReveal(f.card.id);
}

let pendingDelete = null;
let pendingDeleteTimer = null;
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Delete') pendingDelete = null;
  const typing = e.target.matches('input, textarea, select');
  if (e.key === 'Escape') {
    if (popEl) return closePopover(true);
    if (!$('#menu').hidden) { closeMenu(true); return; }
    if (e.target.id === 'search') { e.target.value = ''; S.search = ''; renderBoard(); focusCard(S.sel) || $('#board-wrap').focus(); return; }
    if (S.open) { closePanel(); return; }
    if (typing) { e.target.blur(); return; }
    return;
  }
  if (typing || !S.board || S.view !== 'board' || popEl || !$('#menu').hidden) return;
  if (e.target.closest('#panel')) return;
  const onCard = e.target.classList?.contains('c-open');
  if (e.key === '/') { e.preventDefault(); $('#search').focus(); return; }
  if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    const ci = focusColumn();
    const f = S.sel && findCard(S.sel);
    newCard(ci, lanesOn() ? (f && f.colIdx === ci ? laneOf(f.card) : (laneList()[0] ?? null)) : undefined);
    return;
  }
  if ((e.key === 'x' || e.key === 'X') && !e.ctrlKey && S.sel && findCard(S.sel)) { e.preventDefault(); toggleDone(S.sel); return; }
  if (e.key === 'Delete' && S.sel && findCard(S.sel)) {
    // two presses within 3 s, because deleting rewrites the .md file
    e.preventDefault();
    if (pendingDelete === S.sel) { clearTimeout(pendingDeleteTimer); pendingDelete = null; deleteCard(S.sel); return; }
    pendingDelete = S.sel;
    clearTimeout(pendingDeleteTimer);
    pendingDeleteTimer = setTimeout(() => { pendingDelete = null; }, 3000);
    const name = plainText(stripTags(findCard(S.sel).card.title)) || 'card sem título';
    toast(`Pressione Delete de novo para excluir “${name}”`, 3000);
    announce(`Pressione Delete de novo para excluir ${name}`);
    return;
  }
  if ((e.key === 'Enter' || (e.key === ' ' && onCard)) && S.sel && findCard(S.sel) && (onCard || e.target === document.body || e.target.id === 'board-wrap')) {
    e.preventDefault(); openPanel(S.sel); return;
  }
  if (e.key.startsWith('Arrow') && (onCard || e.target === document.body || e.target.id === 'board-wrap')) {
    e.preventDefault();
    if (e.ctrlKey) moveByKeys(e.key); else navigate(e.key);
  }
});

let searchAnnounce = null;
$('#search').addEventListener('input', (e) => {
  S.search = e.target.value;
  renderBoard();
  clearTimeout(searchAnnounce);
  searchAnnounce = setTimeout(() => { $('#search-count').textContent = plural(visibleCount(), 'card encontrado', 'cards encontrados'); announce($('#search-count').textContent); }, 500);
});
$('#search').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); navigate('ArrowDown'); } });
$('#skip-board').addEventListener('click', (e) => { e.preventDefault(); S.sel && findCard(S.sel) ? focusCard(S.sel) : navigate('ArrowDown'); });

/* ================================================================ title bar + menu */
$('#btn-pin').addEventListener('click', async () => {
  S.cfg.on_top = !S.cfg.on_top; renderChrome(); announce(S.cfg.on_top ? 'Sempre no topo ativado' : 'Sempre no topo desativado');
  await api.set_on_top(S.cfg.on_top);
});
$('#btn-mini').addEventListener('click', async () => {
  await api.set_mini(!S.cfg.mini);
  if (DEV) { S.cfg.mini = !S.cfg.mini; renderAll(); }
  announce(S.cfg.mini ? 'Modo mini' : 'Modo completo');
});
$('#btn-lanes').addEventListener('click', () => {
  if (!lanes().length) { openMenu(); $('#m-lanes')?.focus(); toast('Defina as raias (tags) no menu para ativá-las.'); return; }
  S.cfg.lanes_on = !S.cfg.lanes_on;
  api.set_config('lanes_on', S.cfg.lanes_on);
  renderAll();
  announce(S.cfg.lanes_on ? 'Raias ativadas' : 'Raias desativadas');
});
$('#btn-menu').addEventListener('click', () => ($('#menu').hidden ? openMenu() : closeMenu(true)));

function closeMenu(returnFocus) {
  $('#menu').hidden = true;
  $('#btn-menu').setAttribute('aria-expanded', 'false');
  if (returnFocus) $('#btn-menu').focus();
}

function openMenu() {
  const m = $('#menu');
  const hasBoard = !!S.board && S.view === 'board';
  const theme = S.cfg.theme || 'system';
  const miniSel = new Set(S.cfg.mini_columns || []);
  const keep = document.activeElement && m.contains(document.activeElement) ? (document.activeElement.id || null) : null;
  m.innerHTML = `
    ${hasBoard ? `<div class="m-sec"><h2 class="m-label">Arquivo</h2><div class="m-file">${esc(S.file)}</div>
      <div style="display:flex;gap:6px"><button type="button" class="btn" id="m-change" data-m="change">${icon('file')}Trocar</button><button type="button" class="btn" id="m-editor" data-m="editor">${icon('edit')}Abrir no editor</button></div></div>` : ''}
    <fieldset class="m-sec"><legend>Tema</legend><div class="seg">
      ${THEMES.map(([v, l]) => `<label><input type="radio" name="m-theme" id="m-theme-${v}" value="${v}" ${theme === v ? 'checked' : ''}>${l}</label>`).join('')}
    </div></fieldset>
    ${hasBoard ? `<div class="m-sec"><h2 class="m-label">Concluídos</h2>
      <label class="m-row"><input type="checkbox" id="m-lastdone" data-m="lastdone" aria-describedby="m-lastdone-hint" ${S.cfg.last_col_done !== false ? 'checked' : ''}>Última coluna é a de concluídos</label>
      <div class="m-hint" id="m-lastdone-hint">Mover um card para lá marca como feito; tirar de lá desmarca. Uma coluna marcada como de concluídos no arquivo tem prioridade.</div></div>` : ''}
    ${hasBoard ? `<div class="m-sec"><label class="m-label" for="m-lanes">Raias (tags separadas por vírgula)</label>
      <input id="m-lanes" data-m="lanes" style="width:100%" placeholder="trabalho, pessoal, estudo" value="${esc(lanes().join(', '))}" aria-describedby="m-lanes-hint">
      <div class="m-hint" id="m-lanes-hint">Cards sem nenhuma dessas tags ficam em “Outros”. Salvo no frontmatter do .md.</div>
      <label class="m-row"><input type="checkbox" id="m-lanes-on" data-m="lanes-on" ${S.cfg.lanes_on ? 'checked' : ''}>Mostrar raias</label></div>
    <fieldset class="m-sec"><legend>Modo mini: até 2 colunas</legend>
      ${S.board.columns.map((c, i) => `<label class="m-row"><input type="checkbox" id="m-mini-${i}" data-mini-col="${esc(c.title)}" ${miniSel.has(c.title) ? 'checked' : ''}>${esc(c.title)}</label>`).join('')}
      <label class="m-row"><input type="checkbox" id="m-mini" data-m="mini" ${S.cfg.mini ? 'checked' : ''}><b>Ativar modo mini</b></label></fieldset>` : ''}
    <fieldset class="m-sec"><legend>Janela</legend>
      <label class="m-row"><input type="checkbox" id="m-ontop" data-m="ontop" ${S.cfg.on_top ? 'checked' : ''}>Sempre no topo</label>
      <label class="m-row"><input type="checkbox" id="m-autostart" data-m="autostart" ${S.autostart ? 'checked' : ''}>Iniciar com o Windows</label>
      <label class="m-row"><input type="checkbox" id="m-shortcuts" data-m="shortcuts" ${S.cfg.show_shortcuts !== false ? 'checked' : ''}>Mostrar barra de atalhos</label>
    </fieldset>
    <div class="m-sec"><button type="button" class="m-item" id="m-quit" data-m="quit">${icon('power')}Sair do kanbanMD</button></div>`;
  m.hidden = false;
  $('#btn-menu').setAttribute('aria-expanded', 'true');
  (keep && document.getElementById(keep) || m.querySelector('button, input'))?.focus();
}

$('#menu').addEventListener('click', async (e) => {
  const a = e.target.closest('button[data-m]')?.dataset.m;
  if (a === 'change') { closeMenu(false); showStart('welcome'); }
  if (a === 'editor') api.open_in_editor();
  if (a === 'quit') api.quit();
});
$('#menu').addEventListener('change', async (e) => {
  const t = e.target;
  if (t.name === 'm-theme') {
    S.cfg.theme = t.value; applyTheme(); api.set_theme(S.cfg.theme);
    announce(`Tema ${THEMES.find(x => x[0] === t.value)[1]}`);
    return;
  }
  if (t.dataset.miniCol !== undefined) {
    let sel = [...$('#menu').querySelectorAll('[data-mini-col]:checked')].map(x => x.dataset.miniCol);
    if (sel.length > 2) { t.checked = false; sel = sel.filter(x => x !== t.dataset.miniCol); toast('O modo mini mostra no máximo 2 colunas.'); }
    S.cfg.mini_columns = S.board.columns.map(c => c.title).filter(x => sel.includes(x));
    api.set_config('mini_columns', S.cfg.mini_columns);
    renderAll();
  }
  const m = t.dataset.m;
  if (m === 'lanes') {
    S.board.lanes = [...new Set(t.value.split(',').map(s => s.trim().replace(/^#+/, '').replace(/\s+/g, '-')).filter(Boolean))];
    if (S.board.lanes.length && !S.cfg.lanes_on) { S.cfg.lanes_on = true; api.set_config('lanes_on', true); }
    commit({ panel: true });
    renderChrome();
    openMenu();
    announce(S.board.lanes.length ? `Raias: ${S.board.lanes.join(', ')}` : 'Raias removidas');
  }
  if (m === 'lanes-on') { S.cfg.lanes_on = t.checked; api.set_config('lanes_on', t.checked); renderAll(); }
  if (m === 'mini') { await api.set_mini(t.checked); if (DEV) { S.cfg.mini = t.checked; renderAll(); } }
  if (m === 'ontop') { S.cfg.on_top = t.checked; renderChrome(); api.set_on_top(t.checked); }
  if (m === 'autostart') { S.autostart = await api.set_autostart(t.checked); t.checked = S.autostart; }
  if (m === 'lastdone') { S.cfg.last_col_done = t.checked; api.set_config('last_col_done', t.checked); renderBoard(); announce(t.checked ? 'A última coluna marca os cards como feitos' : 'Mover para a última coluna não marca mais'); }
  if (m === 'shortcuts') { S.cfg.show_shortcuts = t.checked; api.set_config('show_shortcuts', t.checked); renderShortcuts(); }
});

/* ================================================================ start screen */
function showStart(mode, data = {}) {
  closePanel(true);
  closeMenu(false);
  S.view = 'start';
  $('#board-wrap').hidden = true;
  $('#filterbar').hidden = true;
  const st = $('#start');
  st.hidden = false;
  const box = (inner) => { st.innerHTML = `<div class="start-box">${inner}</div>`; };
  const cancel = S.board ? `<button type="button" class="btn" data-s="back">Voltar ao quadro</button>` : '';

  if (mode === 'welcome' || mode === 'missing') {
    box(`<span class="big" aria-hidden="true">${ICONS.kanban}</span>
      <h1 tabindex="-1">${mode === 'missing' ? 'Arquivo não encontrado' : S.board ? 'Trocar de quadro' : 'Nenhum quadro aberto'}</h1>
      ${mode === 'missing' ? `<p>O quadro que estava em uso foi movido ou apagado:</p><p class="path">${esc(data.file)}</p>`
        : '<p>O quadro é um arquivo Markdown. Aponte um .md que você já usa ou crie um novo com a estrutura pronta.</p>'}
      <div class="start-actions">
        <button type="button" class="btn primary" data-s="open">${icon('file')}Abrir arquivo .md</button>
        <button type="button" class="btn" data-s="create">${icon('plus')}Criar novo quadro</button>
        ${cancel}
      </div>`);
  } else if (mode === 'invalid') {
    const issues = [...data.issues].sort((a, b) => (a.level === b.level ? (a.line || 0) - (b.line || 0) : a.level === 'error' ? -1 : 1));
    const errors = issues.filter(i => i.level === 'error').length;
    box(`<span class="big" style="color:var(--warning)" aria-hidden="true">${ICONS.alert}</span>
      <h1 tabindex="-1">Esse arquivo não está no formato do quadro</h1>
      <p class="path">${esc(data.path)}</p>
      <p id="issues-h">${plural(errors, 'problema impede', 'problemas impedem')} a abertura${issues.length > errors ? `, mais ${plural(issues.length - errors, 'aviso', 'avisos')}` : ''}:</p>
      <ul class="issues" aria-labelledby="issues-h">${issues.map(i => `<li class="${i.level}"><span class="lvl">${i.level === 'error' ? 'erro' : 'aviso'}</span>
        <span class="ln">${i.line ? 'linha ' + i.line : ''}</span><span>${esc(i.msg)}</span></li>`).join('')}</ul>
      <div class="start-actions">
        ${data.fixable !== false ? `<button type="button" class="btn primary" data-s="fix" aria-describedby="fix-hint">Corrigir automaticamente</button>` : ''}
        <button type="button" class="btn" data-s="editor">Abrir no editor</button>
        <button type="button" class="btn" data-s="open">Escolher outro arquivo</button>
        ${cancel}
      </div>
      ${data.fixable !== false ? '<p class="m-hint" id="fix-hint" style="margin-top:12px">A correção mantém todo o texto, converte linhas soltas em cards e cria um backup .bak antes.</p>' : ''}`);
    st.dataset.path = data.path;
  } else if (mode === 'create') {
    box(`<span class="big" aria-hidden="true">${ICONS.folder}</span><h1 tabindex="-1">Criar novo quadro</h1>
      <p>O arquivo nasce com as colunas A fazer, Fazendo e Feito, compatível com o Obsidian Kanban.</p>
      <div class="form">
        <label for="c-folder">Pasta</label>
        <div class="row"><input id="c-folder" data-c="folder" value="${esc(data.folder || '')}" placeholder="C:\\Users\\voce\\Documents" spellcheck="false" aria-describedby="c-err">
          <button type="button" class="btn" data-s="browse">Escolher…<span class="sr-only"> pasta</span></button></div>
        <label for="c-name">Nome do arquivo</label>
        <input id="c-name" data-c="name" value="${esc(data.name || 'todo.md')}" spellcheck="false" aria-describedby="c-err">
        <div class="err" id="c-err" data-c="err" role="alert">${esc(data.error || '')}</div>
      </div>
      <div class="start-actions"><button type="button" class="btn primary" data-s="do-create">Criar quadro</button>
        <button type="button" class="btn" data-s="welcome">Voltar</button></div>`);
  }
  renderChrome();
  hydrateIcons(st);
  $('#start h1')?.focus();
}

async function pickFile() {
  if (DEV) return prompt('Caminho do arquivo .md');
  return api.pick_file();
}
async function tryOpen(path) {
  if (!path) return;
  const r = await api.open_board(path);
  if (r.ok) {
    loadBoard(r.board, { file: r.file });
    const warns = (r.issues || []).filter(i => i.level === 'warning');
    if (warns.length) toast(`Aberto com ${plural(warns.length, 'aviso', 'avisos')}: ${warns[0].msg}`, 6000);
  } else showStart('invalid', r);
}

$('#start').addEventListener('click', async (e) => {
  const a = e.target.closest('[data-s]')?.dataset.s;
  if (!a) return;
  const st = $('#start');
  if (a === 'open') tryOpen(await pickFile());
  if (a === 'create') showStart('create');
  if (a === 'welcome') showStart('welcome');
  if (a === 'back') showBoard();
  if (a === 'browse') {
    const folder = DEV ? prompt('Pasta') : await api.pick_folder();
    if (folder) $('#c-folder').value = folder;
    $('#c-folder')?.focus();
  }
  if (a === 'do-create') {
    const folder = $('#c-folder').value.trim();
    const name = $('#c-name').value.trim();
    const err = $('#c-err');
    if (!folder) { err.textContent = 'Escolha a pasta onde o arquivo será criado.'; $('#c-folder').setAttribute('aria-invalid', 'true'); $('#c-folder').focus(); return; }
    const r = await api.create_board(folder, name);
    if (r.ok) { loadBoard(r.board, { file: r.file }); toast('Quadro criado.'); }
    else err.textContent = r.error || (r.issues || []).map(i => i.msg).join(' ');
  }
  if (a === 'fix') {
    const r = await api.fix_file(st.dataset.path);
    if (r.ok) { loadBoard(r.board, { file: r.file }); toast(`Arquivo corrigido. Backup: ${r.backup.split(/[\\/]/).pop()}`, 5000); }
    else showStart('invalid', r);
  }
  if (a === 'editor') { if (!DEV) api.open_path(st.dataset.path); }
});
$('#start').addEventListener('input', (e) => {
  if (!e.target.dataset.c) return;
  const err = $('#c-err');
  if (err) err.textContent = '';
  e.target.removeAttribute('aria-invalid');
});

/* ================================================================ board lifecycle */
function showBoard() {
  S.view = 'board';
  $('#start').hidden = true;
  $('#board-wrap').hidden = false;
  renderAll();
}
function loadBoard(board, { file, keepSelection = true } = {}) {
  const firstLoad = S.view !== 'board';
  S.board = board;
  if (file) S.file = file;
  if (!keepSelection || (S.sel && !findCard(S.sel))) S.sel = null;
  if (S.open && !findCard(S.open)) S.open = null;
  showBoard();
  if (firstLoad) {
    $('#board-wrap').focus();
    announce(`Quadro ${(S.file || '').split(/[\\/]/).pop()} aberto. ${plural(S.board.columns.length, 'coluna', 'colunas')}, ${plural(visibleCount(), 'card', 'cards')}. Use as setas para navegar.`);
  }
}

/* ================================================================ messages from Python */
window.mk = {
  onExternalChange(board) {
    if (S.saveTimer) return; // our own pending save wins; it will overwrite shortly
    const editing = S.open || document.activeElement?.matches('#board input');
    if (editing) {
      S.pendingExternal = board;
      toast('O arquivo mudou fora do app. O quadro atualiza quando você fechar o editor.', 4000);
      return;
    }
    const sel = S.sel;
    const hadFocus = $('#board').contains(document.activeElement);
    loadBoard(board, { keepSelection: false });
    announce('Quadro atualizado com mudanças do arquivo');
    if (hadFocus && sel) $('#board-wrap').focus();
  },
  onExternalInvalid(data) {
    toast('O arquivo foi editado e ficou com problemas de formato.', 4000);
    showStart('invalid', { path: data.file, issues: data.issues });
  },
  onFileMissing(data) { S.board = null; showStart('missing', data); },
  onConfig(cfg) {
    S.autostart = cfg.autostart ?? S.autostart;
    S.cfg = { ...S.cfg, ...cfg };
    renderAll();
    if (!$('#menu').hidden) openMenu();
  },
  showStart() { showStart('welcome'); },
  onShown() {
    if (S.view === 'board' && !S.open) { S.sel && findCard(S.sel) ? focusCard(S.sel) : $('#board-wrap').focus(); }
  },
  onToast(msg) { toast(msg, 5000); },
};

/* ================================================================ boot */
let booted = false;
async function boot() {
  if (booted) return;
  booted = true;
  hydrateIcons();
  const st = await api.get_state();
  S.cfg = st.config;
  S.autostart = st.autostart;
  applyTheme();
  if (st.board) loadBoard(st.board, { file: st.file });
  else if (st.missing) showStart('missing', { file: st.file });
  else if (st.file && st.issues.length) showStart('invalid', { path: st.file, issues: st.issues });
  else showStart('welcome');
}
if (DEV) boot();
else if (window.pywebview?.api?.get_state) boot();
else window.addEventListener('pywebviewready', boot);
