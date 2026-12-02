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

/* ================================================================ icons */
const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  kanban: P('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 7v8M12 7v5M16 7v3"/>'),
  search: P('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.5-4.5"/>'),
  lanes: P('<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/>'),
  mini: P('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>'),
  pin: P('<path d="M15 4.5 19.5 9l-3.5 3.5-1 4.5-2-2-4.5 4.5M7.5 11.5l5 5M15 4.5l-4 2-3.5 5"/>'),
  dots: P('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  minus: P('<path d="M5 12h14"/>'),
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
const icon = (n, cls = 'ico') => `<span class="${cls}">${ICONS[n] || ''}</span>`;
function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = ICONS[el.dataset.icon] || ''; el.removeAttribute('data-icon'); });
}

/* ================================================================ state */
const S = {
  board: null, cfg: null, file: null, autostart: false,
  sel: null, open: null, filter: new Set(), search: '',
  pendingExternal: null, saveTimer: null, idSeq: 1,
};
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* ================================================================ model helpers */
const TAG_RE = /(^|[^\w#])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu;
function tagsOf(title) {
  const out = [];
  for (const m of String(title).matchAll(TAG_RE)) if (!/^\d+$/.test(m[2])) out.push(m[2]);
  return out;
}
const stripTags = (title) => String(title).replace(TAG_RE, (m, pre, t) => (/^\d+$/.test(t) ? m : pre)).replace(/\s{2,}/g, ' ').trim();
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
  for (const col of S.board.columns) {
    const ci = col.cards.findIndex(c => c.id === id);
    if (ci >= 0) return { col, ci, card: col.cards[ci], colIdx: S.board.columns.indexOf(col) };
  }
  return null;
}
const completeColIdx = () => {
  const i = S.board.columns.findIndex(c => c.complete);
  return i >= 0 ? i : S.board.columns.length - 1;
};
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
const isCollapsed = (l) => (S.cfg.collapsed_lanes || []).includes(laneKey(l));

/* ================================================================ inline markdown */
function inlineMd(s) {
  let h = esc(s);
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
  h = h.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a);
  h = h.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  return h;
}

/* ================================================================ render: shell */
function applyTheme() {
  const pref = S.cfg?.theme || 'system';
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  styleWindow(dark);
}
let lastChrome = '';
function styleWindow(dark) {
  const name = S.board && S.file ? S.file.split(/[\\/]/).pop() : '';
  const title = name ? `${name} — md-kanban` : 'md-kanban';
  const key = `${dark}|${title}`;
  if (key === lastChrome || !booted) return;
  lastChrome = key;
  api.style_window(dark, title).catch(() => {});
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

function renderChrome() {
  applyTheme();
  document.body.classList.toggle('mini', !!S.cfg.mini);
  document.body.classList.toggle('dev', DEV);
  const hasBoard = !!S.board;
  $('#board-tools').hidden = !hasBoard;
  $('#file-name').textContent = hasBoard ? (S.file || '').split(/[\\/]/).pop() : 'md-kanban';
  $('#file-name').title = S.file || '';
  $('#btn-pin').classList.toggle('on', !!S.cfg.on_top);
  $('#btn-mini').classList.toggle('on', !!S.cfg.mini);
  $('#btn-lanes').classList.toggle('on', lanesOn());
  $('#btn-lanes').title = lanes().length ? 'Raias por tag' : 'Raias por tag (defina as raias no menu)';
}

function renderAll() {
  applyTheme();
  renderChrome();
  if (!S.board) return;
  renderFilterbar();
  renderBoard();
  if (S.open) renderPanel();
}

/* ================================================================ render: filter bar */
function renderFilterbar() {
  const fb = $('#filterbar');
  const tags = allTags();
  fb.hidden = !tags.length;
  if (!tags.length) return;
  const active = S.filter.size > 0;
  fb.innerHTML = `<span class="lbl">Tags</span>` + tags.map(t => {
    const on = S.filter.has(norm(t));
    return `<button class="chip ${on ? 'active' : active ? 'off' : ''}" style="--tag:${esc(tagColor(t))}" data-tag="${esc(t)}">#${esc(t)}</button>`;
  }).join('') + (active ? `<button class="link" data-clear style="font-size:12px;margin-left:4px">Limpar</button>` : '');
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
});

/* ================================================================ render: board */
function cardsIn(colIdx, lane) {
  return S.board.columns[colIdx].cards.filter(c => (lane === undefined || laneOf(c) === lane) && matches(c));
}

function cardHtml(card) {
  const ts = tagsOf(card.title).filter(t => !(lanesOn() && lanes().some(l => norm(l) === norm(t))));
  const ck = checks(card);
  const doneN = ck.filter(c => c.done).length;
  const meta = [
    ...ts.map(t => chip(t)),
    ck.length ? `<span class="c-count ${doneN === ck.length ? 'full' : ''}">${icon('checklist')}${doneN}/${ck.length}</span>` : '',
    noteOf(card).trim() ? `<span class="c-count" title="Tem nota">${icon('note')}</span>` : '',
  ].join('');
  const cls = ['card', card.done && 'done', S.sel === card.id && 'selected', S.open === card.id && 'open'].filter(Boolean).join(' ');
  return `<div class="${cls}" draggable="true" data-id="${card.id}">
    <button class="chk ${card.done ? 'on' : ''}" data-act="toggle" aria-label="${card.done ? 'Desmarcar' : 'Concluir'}">${ICONS.check}</button>
    <div class="c-main"><div class="c-title">${inlineMd(stripTags(card.title)) || '<span style="color:var(--muted)">Sem título</span>'}</div>
    <div class="c-meta">${meta}</div></div></div>`;
}

function renderBoard() {
  if (!S.board) return;
  const board = $('#board');
  const cols = visibleColumns();
  const full = !S.cfg.mini;
  board.style.gridTemplateColumns = `repeat(${cols.length}, minmax(${full ? 240 : 0}px, ${full ? '320px' : '1fr'}))${full ? ' 40px' : ''}`;
  let h = '';
  for (const ci of cols) {
    const col = S.board.columns[ci];
    const n = col.cards.filter(matches).length;
    h += `<div class="col-head" data-col="${ci}">
      ${col.complete ? `<span class="col-done-mark" title="Coluna de concluídos">${icon('check')}</span>` : ''}
      <span class="col-title" data-act="rename-col" title="Clique para renomear">${esc(col.title)}</span>
      <span class="col-count">${n}</span><span class="spacer"></span>
      ${full ? `<button class="icon-btn" data-act="col-menu" aria-label="Opções da coluna">${ICONS.dots}</button>` : ''}
    </div>`;
  }
  if (full) h += `<div class="col-head"><button class="icon-btn add-col" data-act="add-col" title="Nova coluna" aria-label="Nova coluna">${ICONS.plus}</button></div>`;

  for (const lane of laneList()) {
    if (lane !== undefined) {
      const n = cols.reduce((a, ci) => a + cardsIn(ci, lane).length, 0);
      h += `<button class="lane-head ${isCollapsed(lane) ? 'collapsed' : ''}" data-lane-toggle="${esc(laneKey(lane))}">
        ${icon('chevron')}${lane === null ? 'Outros' : '#' + esc(lane)} <span class="col-count">${n}</span></button>`;
      if (isCollapsed(lane)) continue;
    }
    for (const ci of cols) {
      const cards = cardsIn(ci, lane);
      h += `<div class="cell ${cards.length ? '' : 'empty'}" data-col="${ci}" data-lane="${lane === undefined ? '' : esc(laneKey(lane))}">
        ${cards.map(cardHtml).join('')}
        <button class="add-card" data-act="add-card">${icon('plus')}Adicionar card</button></div>`;
    }
    if (full) h += '<div></div>';
  }
  board.innerHTML = h;
}

function laneFromKey(key) {
  if (key === '') return undefined;
  if (key === '__outros') return null;
  return key;
}

/* ================================================================ board interactions */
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

/* ---------------- drag and drop */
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
  dropLine = dropLine || Object.assign(document.createElement('div'), { className: 'drop-line' });
  cell.insertBefore(dropLine, before || cell.querySelector('.add-card'));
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
    if (!r.ok) toast('Não foi possível salvar: ' + r.error);
  } catch (err) { toast('Não foi possível salvar: ' + err.message); }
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
  if (target.complete) card.done = true;
  else if (S.board.columns[fromCol].complete && fromCol !== toCol) card.done = false;
  commit({ panel: S.open === id });
}

function toggleDone(id) {
  const f = findCard(id);
  if (!f) return;
  const { col, ci, card, colIdx } = f;
  const doneIdx = completeColIdx();
  col.cards.splice(ci, 1);
  if (!card.done) {
    card.done = true;
    S.board.columns[doneIdx].cards.unshift(card);
    if (colIdx !== doneIdx) toast(`Movido para “${S.board.columns[doneIdx].title}”`);
  } else {
    card.done = false;
    if (colIdx === doneIdx && doneIdx !== 0) S.board.columns[0].cards.push(card);
    else col.cards.splice(ci, 0, card);
  }
  commit({ panel: S.open === id });
}

function newCard(colIdx, lane) {
  const card = { id: 'n' + S.idSeq++, done: !!S.board.columns[colIdx].complete, title: '', indent: '', body: [] };
  if (lane) setLane(card, lane);
  const col = S.board.columns[colIdx];
  const same = lane === undefined ? col.cards : col.cards.filter(c => laneOf(c) === lane);
  const idx = same.length ? col.cards.indexOf(same[same.length - 1]) + 1 : col.cards.length;
  col.cards.splice(idx, 0, card);
  S.sel = card.id;
  if (S.filter.size || S.search) { S.filter.clear(); S.search = ''; $('#search').value = ''; }
  renderFilterbar();
  renderBoard();
  openPanel(card.id, { focusTitle: true });
}

function deleteCard(id) {
  const f = findCard(id);
  if (!f) return;
  f.col.cards.splice(f.ci, 1);
  if (S.sel === id) S.sel = null;
  closePanel(true);
  commit();
}

function archiveCard(id) {
  const f = findCard(id);
  if (!f) return;
  f.col.cards.splice(f.ci, 1);
  if (!S.board.archive) S.board.archive = { title: 'Archive', complete: false, extra: [], cards: [] };
  S.board.archive.cards.unshift(f.card);
  closePanel(true);
  commit();
  toast('Card arquivado');
}

function addColumn() {
  S.board.columns.push({ title: 'Nova coluna', complete: false, extra: [], cards: [] });
  commit();
  renameColumn(S.board.columns.length - 1);
}

function renameColumn(ci) {
  const head = $(`.col-head[data-col="${ci}"]`);
  const span = head?.querySelector('.col-title');
  if (!span) return;
  const input = Object.assign(document.createElement('input'), { className: 'col-title-input', value: S.board.columns[ci].title });
  span.replaceWith(input);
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
    } else renderBoard();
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
  openPopover(anchor, `
    <button class="m-item" data-a="rename">${icon('edit')}Renomear</button>
    ${ci > 0 ? `<button class="m-item" data-a="left">${icon('left')}Mover para a esquerda</button>` : ''}
    ${ci < last ? `<button class="m-item" data-a="right">${icon('right')}Mover para a direita</button>` : ''}
    <button class="m-item" data-a="complete">${icon('check')}${col.complete ? 'Deixar de ser' : 'Marcar como'} coluna de concluídos</button>
    <button class="m-item" data-a="delete" style="color:var(--danger)">${icon('trash')}Excluir coluna${col.cards.length ? ` e ${col.cards.length} card(s)` : ''}</button>`,
  (a) => {
    const cols = S.board.columns;
    if (a === 'rename') return renameColumn(ci);
    if (a === 'left' || a === 'right') {
      const j = a === 'left' ? ci - 1 : ci + 1;
      [cols[ci], cols[j]] = [cols[j], cols[ci]];
    }
    if (a === 'complete') {
      const was = col.complete;
      cols.forEach(c => { c.complete = false; });
      col.complete = !was;
    }
    if (a === 'delete') {
      if (cols.length === 1) return toast('O quadro precisa de pelo menos uma coluna.');
      if (col.cards.length && !confirm(`Excluir a coluna “${col.title}” e seus ${col.cards.length} card(s)? Isso altera o arquivo .md.`)) return;
      cols.splice(ci, 1);
      if (S.open && !findCard(S.open)) closePanel(true);
    }
    commit({ panel: true });
  });
}

/* ---------------- generic popover */
let popEl = null;
function openPopover(anchor, html, onPick) {
  closePopover();
  popEl = Object.assign(document.createElement('div'), { className: 'popover', innerHTML: html });
  document.body.appendChild(popEl);
  const r = anchor.getBoundingClientRect();
  popEl.style.minWidth = '220px';
  popEl.style.top = `${r.bottom + 4}px`;
  popEl.style.left = `${Math.max(8, Math.min(innerWidth - popEl.offsetWidth - 8, r.right - popEl.offsetWidth))}px`;
  popEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    closePopover();
    onPick(b.dataset.a);
  });
}
function closePopover() { popEl?.remove(); popEl = null; }
document.addEventListener('mousedown', (e) => {
  if (popEl && !popEl.contains(e.target)) closePopover();
  const menu = $('#menu');
  if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#btn-menu')) menu.hidden = true;
}, true);

/* ================================================================ side panel */
function openPanel(id, { focusTitle = false } = {}) {
  S.open = id;
  S.sel = id;
  renderPanel();
  renderBoard();
  const ta = $('#panel .p-title');
  if (focusTitle && ta) { ta.focus(); ta.select(); }
}

function closePanel(skipCleanup = false) {
  const id = S.open;
  S.open = null;
  $('#panel').hidden = true;
  $('#panel').innerHTML = '';
  if (!skipCleanup && id && S.board) {
    const f = findCard(id);
    if (f && !stripTags(f.card.title).trim() && !f.card.body.length) {
      f.col.cards.splice(f.ci, 1);
      if (S.sel === id) S.sel = null;
      commit();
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
}

function autosize(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; }

function renderPanel() {
  const f = findCard(S.open);
  const panel = $('#panel');
  if (!f) { closePanel(true); return; }
  const { card, colIdx } = f;
  const tags = tagsOf(card.title);
  const ck = checks(card);
  const doneN = ck.filter(c => c.done).length;
  const laneOpts = lanes().length
    ? `<label><div class="p-label">Raia</div><select data-f="lane">
        <option value="">Outros</option>${lanes().map(l => `<option ${norm(laneOf(card) || '') === norm(l) ? 'selected' : ''} value="${esc(l)}">#${esc(l)}</option>`).join('')}
      </select></label>` : '';
  panel.hidden = false;
  panel.innerHTML = `
    <div class="p-head">
      <button class="chk ${card.done ? 'on' : ''}" data-p="toggle" aria-label="Concluído">${ICONS.check}</button>
      <span class="where">${esc(S.board.columns[colIdx].title)}${laneOf(card) ? ' · #' + esc(laneOf(card)) : ''}</span>
      <button class="icon-btn" data-p="close" title="Fechar (Esc)" aria-label="Fechar">${ICONS.x}</button>
    </div>
    <textarea class="p-title" rows="1" data-f="title" placeholder="Título do card">${esc(stripTags(card.title))}</textarea>
    <div>
      <div class="p-label">Tags</div>
      <div class="p-tags">
        ${tags.map(t => chip(t, `<button class="x" data-p="rm-tag" data-tag="${esc(t)}" aria-label="Remover #${esc(t)}">${ICONS.x}</button>`)).join('')}
        <input data-f="tag" list="tag-list" placeholder="+ tag" spellcheck="false">
        <datalist id="tag-list">${allTags().filter(t => !tags.some(x => norm(x) === norm(t))).map(t => `<option value="${esc(t)}">`).join('')}</datalist>
      </div>
    </div>
    <div>
      <div class="p-label">Nota</div>
      <textarea class="p-note" data-f="note" placeholder="Detalhes, links, contexto…">${esc(noteOf(card))}</textarea>
    </div>
    <div>
      <div class="p-label">Checklist ${ck.length ? `<span>${doneN}/${ck.length}</span>` : ''}</div>
      ${ck.length ? `<div class="progress"><div style="width:${Math.round(doneN / ck.length * 100)}%"></div></div>` : ''}
      <div class="checklist">
        ${ck.map((c, i) => `<div class="ck-row ${c.done ? 'done' : ''}" data-i="${i}">
          <button class="chk ${c.done ? 'on' : ''}" data-p="ck-toggle" aria-label="Marcar item">${ICONS.check}</button>
          <input type="text" data-f="ck-text" value="${esc(c.text)}">
          <button class="icon-btn" data-p="ck-up" aria-label="Subir">${ICONS.up}</button>
          <button class="icon-btn" data-p="ck-down" aria-label="Descer">${ICONS.down}</button>
          <button class="icon-btn" data-p="ck-del" aria-label="Remover item">${ICONS.x}</button>
        </div>`).join('')}
      </div>
      <input class="ck-add" data-f="ck-add" placeholder="+ Adicionar item (Enter)">
    </div>
    <div class="p-grid">
      <label><div class="p-label">Coluna</div><select data-f="col">
        ${S.board.columns.map((c, i) => `<option value="${i}" ${i === colIdx ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
      </select></label>
      ${laneOpts}
    </div>
    <div class="p-actions">
      <button class="btn" data-p="archive">${icon('archive')}Arquivar</button>
      <button class="btn danger" data-p="delete">${icon('trash')}Excluir</button>
    </div>`;
  autosize($('.p-title', panel));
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
    moveCard(f.card.id, f.colIdx, lanesOn() ? lane : undefined, null);
    if (!lanesOn()) { setLane(f.card, lane); commit(); }
    renderPanel();
  }
});

$('#panel').addEventListener('keydown', (e) => {
  const f = findCard(S.open);
  if (!f || e.key !== 'Enter') return;
  const field = e.target.dataset.f;
  if (field === 'title') { e.preventDefault(); e.target.blur(); }
  if (field === 'tag') {
    e.preventDefault();
    const v = e.target.value.trim().replace(/^#+/, '').replace(/\s+/g, '-');
    if (v) { f.card.title = addTag(f.card.title, v); commit({ panel: true }); $('#panel [data-f="tag"]')?.focus(); }
  }
  if (field === 'ck-add') {
    e.preventDefault();
    const v = e.target.value.trim();
    if (v) {
      setChecks(f.card, [...checks(f.card), { type: 'check', done: false, text: v }]);
      commit({ panel: true });
      $('#panel [data-f="ck-add"]')?.focus();
    }
  }
  if (field === 'ck-text') { e.preventDefault(); $('#panel [data-f="ck-add"]')?.focus(); }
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
  if (a === 'rm-tag') { card.title = removeTag(card.title, b.dataset.tag); }
  if (a === 'ck-toggle') list[i].done = !list[i].done;
  if (a === 'ck-del') list.splice(i, 1);
  if (a === 'ck-up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
  if (a === 'ck-down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
  if (a.startsWith('ck-')) setChecks(card, list);
  if (a === 'archive') return archiveCard(card.id);
  if (a === 'delete') {
    if (b.dataset.confirm) return deleteCard(card.id);
    b.dataset.confirm = '1';
    b.innerHTML = `${icon('trash')}Confirmar exclusão`;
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
  document.querySelector(`.card[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function navigate(key) {
  const grid = navGrid();
  const cols = visibleColumns();
  let c = -1, r = -1;
  grid.forEach((ids, ci) => { const k = ids.indexOf(S.sel); if (k >= 0) { c = ci; r = k; } });
  if (c < 0) { const first = grid.findIndex(g => g.length); if (first >= 0) selectAndReveal(grid[first][0]); return; }
  if (key === 'ArrowUp') r = Math.max(0, r - 1);
  if (key === 'ArrowDown') r = Math.min(grid[c].length - 1, r + 1);
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const d = key === 'ArrowLeft' ? -1 : 1;
    let nc = c + d;
    while (nc >= 0 && nc < cols.length && !grid[nc].length) nc += d;
    if (nc < 0 || nc >= cols.length) return;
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
    if (target === undefined) return;
    moveCard(f.card.id, target, lane, null);
  } else {
    const ids = cardsIn(f.colIdx, lane).map(c => c.id);
    const k = ids.indexOf(f.card.id);
    const other = ids[k + (key === 'ArrowUp' ? -1 : 1)];
    if (!other) return;
    const cards = f.col.cards;
    const a = cards.indexOf(f.card), b = cards.findIndex(c => c.id === other);
    [cards[a], cards[b]] = [cards[b], cards[a]];
    commit({ panel: S.open === f.card.id });
  }
  selectAndReveal(f.card.id);
}

document.addEventListener('keydown', (e) => {
  const typing = e.target.matches('input, textarea, select');
  if (e.key === 'Escape') {
    if (popEl) return closePopover();
    if (!$('#menu').hidden) { $('#menu').hidden = true; return; }
    if (e.target.id === 'search') { e.target.value = ''; S.search = ''; e.target.blur(); renderBoard(); return; }
    if (S.open) { closePanel(); return; }
    if (typing) { e.target.blur(); return; }
    if (S.sel) { S.sel = null; renderBoard(); }
    return;
  }
  if (typing || !S.board || $('#board-wrap').hidden) return;
  if (e.key === '/') { e.preventDefault(); $('#search').focus(); return; }
  if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    const ci = focusColumn();
    const f = S.sel && findCard(S.sel);
    newCard(ci, lanesOn() ? (f && f.colIdx === ci ? laneOf(f.card) : (laneList()[0] ?? null)) : undefined);
    return;
  }
  if (e.key === 'Enter' && S.sel && findCard(S.sel)) { e.preventDefault(); openPanel(S.sel); return; }
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    if (e.ctrlKey) moveByKeys(e.key); else navigate(e.key);
  }
});

$('#search').addEventListener('input', (e) => { S.search = e.target.value; renderBoard(); });
$('#search').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.target.blur(); navigate('ArrowDown'); } });

/* ================================================================ title bar + menu */
$('#btn-pin').addEventListener('click', async () => { S.cfg.on_top = !S.cfg.on_top; renderChrome(); await api.set_on_top(S.cfg.on_top); });
$('#btn-mini').addEventListener('click', async () => { await api.set_mini(!S.cfg.mini); if (DEV) { S.cfg.mini = !S.cfg.mini; renderAll(); } });
$('#btn-lanes').addEventListener('click', () => {
  if (!lanes().length) { openMenu(); $('#menu [data-m="lanes"]')?.focus(); toast('Defina as raias (tags) no menu para ativá-las.'); return; }
  S.cfg.lanes_on = !S.cfg.lanes_on;
  api.set_config('lanes_on', S.cfg.lanes_on);
  renderAll();
});
$('#btn-menu').addEventListener('click', () => ($('#menu').hidden ? openMenu() : ($('#menu').hidden = true)));

function openMenu() {
  const m = $('#menu');
  const hasBoard = !!S.board;
  const theme = S.cfg.theme || 'system';
  const miniSel = new Set(S.cfg.mini_columns || []);
  m.innerHTML = `
    ${hasBoard ? `<div class="m-sec"><div class="m-label">Arquivo</div><div class="m-file">${esc(S.file)}</div>
      <div style="display:flex;gap:6px"><button class="btn" data-m="change">${icon('file')}Trocar</button><button class="btn" data-m="editor">${icon('edit')}Abrir no editor</button></div></div>` : ''}
    <div class="m-sec"><div class="m-label">Tema</div><div class="seg">
      ${[['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, l]) => `<button class="${theme === v ? 'on' : ''}" data-theme-v="${v}">${l}</button>`).join('')}
    </div></div>
    ${hasBoard ? `<div class="m-sec"><div class="m-label">Raias (tags separadas por vírgula)</div>
      <input data-m="lanes" style="width:100%" placeholder="trabalho, pessoal, estudo" value="${esc(lanes().join(', '))}">
      <div class="m-hint">Cards sem nenhuma dessas tags ficam em “Outros”. Salvo no frontmatter do .md.</div>
      <label class="m-row"><input type="checkbox" data-m="lanes-on" ${S.cfg.lanes_on ? 'checked' : ''}>Mostrar raias</label></div>
    <div class="m-sec"><div class="m-label">Modo mini: até 2 colunas</div>
      ${S.board.columns.map(c => `<label class="m-row"><input type="checkbox" data-mini-col="${esc(c.title)}" ${miniSel.has(c.title) ? 'checked' : ''}>${esc(c.title)}</label>`).join('')}
      <label class="m-row"><input type="checkbox" data-m="mini" ${S.cfg.mini ? 'checked' : ''}><b>Ativar modo mini</b></label></div>` : ''}
    <div class="m-sec">
      <label class="m-row"><input type="checkbox" data-m="ontop" ${S.cfg.on_top ? 'checked' : ''}>Sempre no topo</label>
      <label class="m-row"><input type="checkbox" data-m="autostart" ${S.autostart ? 'checked' : ''}>Iniciar com o Windows</label>
    </div>
    <div class="m-sec"><div class="m-label">Atalhos</div>
      <div class="m-hint" style="line-height:2"><kbd>N</kbd> novo card · <kbd>/</kbd> buscar · <kbd>↑↓←→</kbd> navegar · <kbd>Enter</kbd> abrir<br>
      <kbd>Ctrl</kbd>+<kbd>←→</kbd> mover de coluna · <kbd>Ctrl</kbd>+<kbd>↑↓</kbd> reordenar<br><kbd>${esc(S.cfg.hotkey || 'Ctrl+Alt+K')}</kbd> mostrar/esconder (global)</div></div>
    <div class="m-sec"><button class="m-item" data-m="quit">${icon('power')}Sair do md-kanban</button></div>`;
  m.hidden = false;
}

$('#menu').addEventListener('click', async (e) => {
  const tb = e.target.closest('[data-theme-v]');
  if (tb) { S.cfg.theme = tb.dataset.themeV; applyTheme(); api.set_theme(S.cfg.theme); openMenu(); return; }
  const a = e.target.closest('button[data-m]')?.dataset.m;
  if (a === 'change') { $('#menu').hidden = true; showStart('welcome'); }
  if (a === 'editor') api.open_in_editor();
  if (a === 'quit') api.quit();
});
$('#menu').addEventListener('change', async (e) => {
  const t = e.target;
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
  }
  if (m === 'lanes-on') { S.cfg.lanes_on = t.checked; api.set_config('lanes_on', t.checked); renderAll(); }
  if (m === 'mini') { await api.set_mini(t.checked); if (DEV) { S.cfg.mini = t.checked; renderAll(); } }
  if (m === 'ontop') { S.cfg.on_top = t.checked; renderChrome(); api.set_on_top(t.checked); }
  if (m === 'autostart') { S.autostart = await api.set_autostart(t.checked); t.checked = S.autostart; }
});

/* ================================================================ start screen */
function showStart(mode, data = {}) {
  closePanel(true);
  $('#board-wrap').hidden = true;
  $('#filterbar').hidden = true;
  const st = $('#start');
  st.hidden = false;
  const box = (inner) => { st.innerHTML = `<div class="start-box">${inner}</div>`; };
  const cancel = S.board ? `<button class="btn" data-s="back">Voltar ao quadro</button>` : '';

  if (mode === 'welcome' || mode === 'missing') {
    box(`<span class="big">${ICONS.kanban}</span>
      <h1>${mode === 'missing' ? 'Arquivo não encontrado' : S.board ? 'Trocar de quadro' : 'Nenhum quadro aberto'}</h1>
      ${mode === 'missing' ? `<p>O quadro que estava em uso foi movido ou apagado:</p><p class="path">${esc(data.file)}</p>`
        : '<p>O quadro é um arquivo Markdown. Aponte um .md que você já usa ou crie um novo com a estrutura pronta.</p>'}
      <div class="start-actions">
        <button class="btn primary" data-s="open">${icon('file')}Abrir arquivo .md</button>
        <button class="btn" data-s="create">${icon('plus')}Criar novo quadro</button>
        ${cancel}
      </div>`);
  } else if (mode === 'invalid') {
    const errors = data.issues.filter(i => i.level === 'error').length;
    box(`<span class="big" style="color:var(--warning)">${ICONS.alert}</span>
      <h1>Esse arquivo não está no formato do quadro</h1>
      <p class="path">${esc(data.path)}</p>
      <p>${errors} problema(s) impedem a abertura${data.issues.length > errors ? ', mais avisos' : ''}:</p>
      <ul class="issues">${data.issues.map(i => `<li class="${i.level}"><span class="lvl">${i.level === 'error' ? 'erro' : 'aviso'}</span>
        <span class="ln">${i.line ? 'linha ' + i.line : ''}</span><span>${esc(i.msg)}</span></li>`).join('')}</ul>
      <div class="start-actions">
        ${data.fixable !== false ? `<button class="btn primary" data-s="fix">Corrigir automaticamente</button>` : ''}
        <button class="btn" data-s="editor">Abrir no editor</button>
        <button class="btn" data-s="open">Escolher outro arquivo</button>
        ${cancel}
      </div>
      ${data.fixable !== false ? '<p class="m-hint" style="margin-top:12px">A correção mantém todo o texto, converte linhas soltas em cards e cria um backup .bak antes.</p>' : ''}`);
    st.dataset.path = data.path;
  } else if (mode === 'create') {
    box(`<span class="big">${ICONS.folder}</span><h1>Criar novo quadro</h1>
      <p>O arquivo nasce com as colunas A fazer, Fazendo e Feito, compatível com o Obsidian Kanban.</p>
      <div class="form">
        <label>Pasta<div class="row"><input data-c="folder" value="${esc(data.folder || '')}" placeholder="C:\\Users\\voce\\Documents" spellcheck="false">
          <button class="btn" data-s="browse">Escolher…</button></div></label>
        <label>Nome do arquivo<input data-c="name" value="${esc(data.name || 'todo.md')}" spellcheck="false"></label>
        <div class="err" data-c="err">${esc(data.error || '')}</div>
      </div>
      <div class="start-actions"><button class="btn primary" data-s="do-create">Criar quadro</button>
        <button class="btn" data-s="welcome">Voltar</button></div>`);
  }
  renderChrome();
  $('#board-tools').hidden = true;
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
    if (warns.length) toast(`Aberto com ${warns.length} aviso(s): ${warns[0].msg}`, 6000);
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
    if (folder) $('[data-c="folder"]', st).value = folder;
  }
  if (a === 'do-create') {
    const folder = $('[data-c="folder"]', st).value.trim();
    const name = $('[data-c="name"]', st).value.trim();
    if (!folder) { $('[data-c="err"]', st).textContent = 'Escolha a pasta onde o arquivo será criado.'; return; }
    const r = await api.create_board(folder, name);
    if (r.ok) { loadBoard(r.board, { file: r.file }); toast('Quadro criado.'); }
    else $('[data-c="err"]', st).textContent = r.error || (r.issues || []).map(i => i.msg).join(' ');
  }
  if (a === 'fix') {
    const r = await api.fix_file(st.dataset.path);
    if (r.ok) { loadBoard(r.board, { file: r.file }); toast(`Arquivo corrigido. Backup: ${r.backup.split(/[\\/]/).pop()}`, 5000); }
    else showStart('invalid', r);
  }
  if (a === 'editor') {
    if (DEV) return;
    api.open_path(st.dataset.path);
  }
});
$('#start').addEventListener('input', (e) => { if (e.target.dataset.c) { const err = $('#start [data-c="err"]'); if (err) err.textContent = ''; } });

/* ================================================================ board lifecycle */
function showBoard() {
  $('#start').hidden = true;
  $('#board-wrap').hidden = false;
  renderAll();
}
function loadBoard(board, { file, keepSelection = true } = {}) {
  S.board = board;
  if (file) S.file = file;
  if (!keepSelection || (S.sel && !findCard(S.sel))) S.sel = null;
  if (S.open && !findCard(S.open)) S.open = null;
  showBoard();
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
    loadBoard(board, { keepSelection: false });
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
  onShown() { if (S.board && !S.open) $('#board-wrap').focus?.(); },
  onToast(msg) { toast(msg, 5000); },
};

let toastTimer = null;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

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
