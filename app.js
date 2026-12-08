/* FormFlow - a Typeform-style form builder.
   Plain JavaScript, no libraries. Two views in one page:
     - the public form (default): one question at a time
     - the admin (yoursite.com/#admin): build the form, see responses, share it
   Everything people type is shown with textContent / value - never innerHTML. */
'use strict';

const $ = (id) => document.getElementById(id);
const TYPE_INFO = {
  short: { label: 'Short text', icon: 'Aa' },
  long: { label: 'Long text', icon: '¶' },
  email: { label: 'Email', icon: '@' },
  number: { label: 'Number', icon: '#' },
  choice: { label: 'Multiple choice', icon: '◉' },
  multi: { label: 'Checkboxes', icon: '☑' },
  rating: { label: 'Rating', icon: '★' },
  yesno: { label: 'Yes / No', icon: 'Y/N' },
  date: { label: 'Date', icon: '\u{1F4C5}' },
};
const LETTERS = 'ABCDEFGHIJKLMNOPQRST';

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2200);
}

/** In-page confirm dialog (never the browser's popup). Resolves true/false. */
function confirmBox(title, text, okLabel) {
  return new Promise((resolve) => {
    $('dialogTitle').textContent = title;
    $('dialogText').textContent = text;
    const actions = $('dialogActions');
    actions.textContent = '';
    const done = (v) => { $('dialog').hidden = true; document.removeEventListener('keydown', onKey, true); resolve(v); };
    const cancel = el('button', 'btn', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => done(false));
    const ok = el('button', 'btn danger', okLabel);
    ok.type = 'button';
    ok.addEventListener('click', () => done(true));
    actions.append(cancel, ok);
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(false); } };
    document.addEventListener('keydown', onKey, true);
    $('dialog').hidden = false;
    ok.focus();
  });
}

async function getJson(url, options) {
  let res;
  try { res = await fetch(url, options); } catch (e) { throw Object.assign(new Error('Couldn\'t reach the server. Check your connection and try again.'), { status: 0 }); }
  let data = {};
  try { data = await res.json(); } catch (e) { /* not JSON */ }
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || 'Something went wrong.'), { status: res.status, code: data.error });
  return data;
}

// =====================================================================
// PUBLIC FORM - one question at a time
// =====================================================================
const play = { form: null, index: -1, answers: {}, history: [], preview: false, sending: false };

// The upgrade changes these three to support several forms and skip logic.
function formUrl() { return '/api/form'; }
function submitUrl() { return '/api/submit'; }
function nextIndex(i) { return i + 1; }

async function startPlayer(previewForm) {
  $('player').hidden = false;
  $('admin').hidden = true;
  document.title = 'FormFlow';
  play.answers = {};
  play.history = [];
  play.preview = !!previewForm;
  if (previewForm) {
    play.form = previewForm;
    return showWelcome();
  }
  stageMessage('Loading...');
  try {
    play.form = await getJson(formUrl(), { cache: 'no-store' });
    showWelcome();
  } catch (e) {
    stageMessage(e.status === 404 ? 'This form isn\'t open right now.' : e.message, e.status === 404 ? 'Check back later, or ask the person who sent you the link.' : '');
  }
}

function stageMessage(title, text) {
  const s = $('stage');
  s.textContent = '';
  const box = el('div', 'screen welcome');
  box.appendChild(el('h1', '', title));
  if (text) box.appendChild(el('p', '', text));
  s.appendChild(box);
  $('playerNav').hidden = true;
  setProgress(0);
}

function setProgress(p) { $('progressFill').style.width = `${Math.round(p * 100)}%`; }

function showWelcome() {
  play.index = -1;
  document.title = play.form.title;
  const s = $('stage');
  s.textContent = '';
  const box = el('div', 'screen welcome');
  if (play.preview) box.appendChild(el('div', 'q-num', 'Preview - answers are not saved'));
  box.appendChild(el('h1', '', play.form.title));
  if (play.form.description) box.appendChild(el('p', '', play.form.description));
  const start = el('button', 'ok-btn', 'Start');
  start.type = 'button';
  start.addEventListener('click', () => go(nextIndex(-1), false));
  box.appendChild(start);
  const n = play.form.questions.length;
  box.appendChild(el('div', 'meta-line', `${n} question${n === 1 ? '' : 's'} - press Enter to begin`));
  s.appendChild(box);
  $('playerNav').hidden = true;
  setProgress(0);
  start.focus();
}

function go(i, back) {
  if (i >= play.form.questions.length) return submit();
  if (!back && play.index >= 0) play.history.push(play.index);
  play.index = i;
  renderQuestion(back);
}

function goBack() {
  if (!play.history.length) return showWelcome();
  go(play.history.pop(), true);
}

function renderQuestion(back) {
  const q = play.form.questions[play.index];
  const s = $('stage');
  s.textContent = '';
  const box = el('form', 'screen' + (back ? ' back' : ''));
  box.noValidate = true;
  const num = el('div', 'q-num', `${play.index + 1} →`);
  const title = el('h2', 'q-title', q.title);
  if (q.required) title.appendChild(el('span', 'req', ' *'));
  box.append(num, title);
  if (q.help) box.appendChild(el('p', 'q-help', q.help));
  else box.appendChild(el('div', 'q-help'));
  box.appendChild(buildAnswer(q));

  const actions = el('div', 'q-actions');
  const ok = el('button', 'ok-btn', play.index === play.form.questions.length - 1 ? 'Submit' : 'OK');
  ok.type = 'submit';
  actions.appendChild(ok);
  actions.appendChild(el('span', 'enter-hint', q.type === 'long' ? 'Shift + Enter for a new line' : 'press Enter ↵'));
  box.appendChild(actions);
  // a hidden field only bots fill in (they get ignored)
  const hp = el('input', 'honeypot');
  hp.name = 'website'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true');
  hp.addEventListener('input', () => { play.honeypot = hp.value; });
  box.appendChild(hp);
  box.addEventListener('submit', (e) => { e.preventDefault(); next(); });
  s.appendChild(box);

  $('playerNav').hidden = false;
  $('prevBtn').disabled = false;
  setProgress(play.index / play.form.questions.length);
  // Text answers get the cursor. For options and stars the question itself is focused,
  // so letter/number keys pick and Enter moves on (Tab still reaches every button).
  const input = box.querySelector('.answer-input');
  if (input) input.focus({ preventScroll: true });
  else { box.tabIndex = -1; box.focus({ preventScroll: true }); }
}

function buildAnswer(q) {
  const v = play.answers[q.id];
  const set = (val) => { play.answers[q.id] = val; clearError(); };
  switch (q.type) {
    case 'long': {
      const t = el('textarea', 'answer-input');
      t.rows = 1;
      t.maxLength = 5000;
      t.placeholder = 'Type your answer here...';
      t.value = v || '';
      const grow = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
      t.addEventListener('input', () => { set(t.value); grow(); });
      t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); next(); } });
      setTimeout(grow, 0);
      return t;
    }
    case 'short': case 'email': case 'number': case 'date': {
      const i = el('input', 'answer-input');
      i.type = { short: 'text', email: 'email', number: 'number', date: 'date' }[q.type];
      if (q.type === 'number') { i.inputMode = 'decimal'; i.step = 'any'; }
      if (q.type === 'email') i.autocomplete = 'email';
      i.placeholder = { short: 'Type your answer here...', email: 'name@example.com', number: 'Type a number...', date: '' }[q.type];
      i.maxLength = q.type === 'short' ? 500 : 254;
      i.value = v === undefined ? '' : v;
      i.addEventListener('input', () => set(i.value));
      return i;
    }
    case 'choice': case 'multi': case 'yesno': {
      const opts = q.type === 'yesno' ? ['Yes', 'No'] : q.options;
      const wrap = el('div', 'options');
      wrap.setAttribute('role', q.type === 'multi' ? 'group' : 'radiogroup');
      opts.forEach((o, idx) => {
        const selected = q.type === 'multi' ? (v || []).includes(o) : v === o;
        const b = el('button', 'option' + (selected ? ' selected' : ''));
        b.type = 'button';
        b.setAttribute(q.type === 'multi' ? 'aria-pressed' : 'aria-checked', String(selected));
        if (q.type !== 'multi') b.setAttribute('role', 'radio');
        b.appendChild(el('span', 'key', q.type === 'yesno' ? o[0] : LETTERS[idx]));
        b.appendChild(el('span', '', o));
        b.appendChild(el('span', 'tick', '✓'));
        b.addEventListener('click', () => pickOption(q, o));
        wrap.appendChild(b);
      });
      if (q.type === 'multi') wrap.appendChild(el('div', 'enter-hint', 'Choose as many as you like'));
      return wrap;
    }
    case 'rating': {
      const wrap = el('div');
      const row = el('div', 'rating');
      row.setAttribute('role', 'radiogroup');
      const label = el('div', 'star-label', v ? `${v} out of 5` : 'Choose 1 to 5 stars');
      for (let n = 1; n <= 5; n++) {
        const b = el('button', 'star' + (v >= n ? ' on' : ''), '★');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(v === n));
        b.setAttribute('aria-label', `${n} star${n === 1 ? '' : 's'}`);
        b.addEventListener('click', () => { set(n); renderQuestion(false); setTimeout(next, 350); });
        row.appendChild(b);
      }
      wrap.append(row, label);
      return wrap;
    }
    default:
      return el('div');
  }
}

function pickOption(q, o) {
  if (q.type === 'multi') {
    const cur = new Set(play.answers[q.id] || []);
    if (cur.has(o)) cur.delete(o); else cur.add(o);
    play.answers[q.id] = q.options.filter((x) => cur.has(x));
    renderQuestion(false);
    return;
  }
  play.answers[q.id] = o;
  renderQuestion(false);
  setTimeout(next, 350); // single choice moves on by itself, like Typeform
}

/** The same checks the server makes, so mistakes show up straight away. */
function problemWith(q, v) {
  const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'string' && !v.trim());
  if (empty) return q.required ? 'Please fill this in' : '';
  if (q.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim())) return 'Hmm... that email doesn\'t look right';
  if (q.type === 'number' && !Number.isFinite(Number(v))) return 'Please enter a number';
  return '';
}

function next() {
  const q = play.form.questions[play.index];
  if (!q) return;
  const problem = problemWith(q, play.answers[q.id]);
  if (problem) return showError(problem);
  go(nextIndex(play.index), false);
}

function showError(msg) {
  clearError();
  const box = $('stage').querySelector('.screen');
  const e = el('div', 'q-error', `⚠ ${msg}`);
  e.setAttribute('role', 'alert');
  box.appendChild(e);
}

function clearError() {
  const e = $('stage').querySelector('.q-error');
  if (e) e.remove();
}

async function submit() {
  if (play.sending) return;
  setProgress(1);
  if (play.preview) return showThanks();
  play.sending = true;
  stageMessage('Sending...');
  const answers = {};
  for (const q of play.form.questions) {
    let v = play.answers[q.id];
    if (v === undefined || v === '') continue;
    if (q.type === 'number' || q.type === 'rating') v = Number(v);
    answers[q.id] = v;
  }
  try {
    await getJson(submitUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers, website: play.honeypot || '' }) });
    showThanks();
  } catch (e) {
    stageMessage('Your answers weren\'t sent', e.message);
    const retry = el('button', 'ok-btn', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', () => { play.sending = false; submit(); });
    $('stage').querySelector('.screen').appendChild(retry);
  } finally {
    play.sending = false;
  }
}

function showThanks() {
  const s = $('stage');
  s.textContent = '';
  const box = el('div', 'screen welcome thanks');
  box.appendChild(el('div', 'big-tick', '✓'));
  box.appendChild(el('h1', '', play.preview ? 'Preview finished' : 'Thank you!'));
  box.appendChild(el('p', '', play.form.thankYou));
  if (play.preview) {
    const back = el('button', 'ok-btn', 'Back to editing');
    back.type = 'button';
    back.addEventListener('click', () => { location.hash = '#admin'; });
    box.appendChild(back);
  }
  s.appendChild(box);
  $('playerNav').hidden = true;
}

/** Keyboard shortcuts: letters pick options, 1-5 rate, Y/N answer yes-no questions. */
function onPlayerKey(e) {
  if ($('player').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (play.index === -1 && e.key === 'Enter' && play.form) { e.preventDefault(); go(nextIndex(-1), false); return; }
  const q = play.form && play.form.questions[play.index];
  if (!q) return;
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return; // the form itself handles Enter while typing
  if (tag === 'BUTTON' && e.key === 'Enter') return; // Enter "clicks" the focused button
  const k = e.key.toUpperCase();
  if (q.type === 'yesno' && (k === 'Y' || k === 'N')) { e.preventDefault(); pickOption(q, k === 'Y' ? 'Yes' : 'No'); }
  else if ((q.type === 'choice' || q.type === 'multi') && LETTERS.indexOf(k) > -1 && LETTERS.indexOf(k) < q.options.length && k.length === 1) { e.preventDefault(); pickOption(q, q.options[LETTERS.indexOf(k)]); }
  else if (q.type === 'rating' && /^[1-5]$/.test(e.key)) { e.preventDefault(); play.answers[q.id] = Number(e.key); renderQuestion(false); setTimeout(next, 350); }
  else if (e.key === 'Enter') { e.preventDefault(); next(); }
}

// =====================================================================
// ADMIN - build, responses, share
// =====================================================================
const admin = { password: '', form: null, responses: [], dirty: false, tab: 'build', loaded: false };
const PW_KEY = 'formflow:pw';

async function api(action, payload) {
  const data = await getJson('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: admin.password, action, payload }) });
  return data;
}

function startAdmin() {
  $('player').hidden = true;
  $('admin').hidden = false;
  document.title = 'FormFlow admin';
  let saved = '';
  try { saved = sessionStorage.getItem(PW_KEY) || ''; } catch (e) { /* ignore */ }
  if (admin.loaded) return showTab(admin.tab);
  if (saved) { admin.password = saved; login(true); } else showLogin();
}

function showLogin(msg) {
  $('loginView').hidden = false;
  for (const v of ['buildView', 'responsesView', 'shareView']) $(v).hidden = true;
  $('adminTabs').hidden = true;
  $('topActions').hidden = true;
  $('loginError').hidden = !msg;
  $('loginError').textContent = msg || '';
  $('adminPassword').focus();
}

async function login(silent) {
  $('loginBtn').disabled = true;
  try {
    const { form } = await api('getForm');
    try { sessionStorage.setItem(PW_KEY, admin.password); } catch (e) { /* ignore */ }
    admin.form = form;
    admin.loaded = true;
    $('loginView').hidden = true;
    $('adminTabs').hidden = false;
    $('topActions').hidden = false;
    renderBuilder();
    showTab('build');
    loadResponses(true);
  } catch (e) {
    try { sessionStorage.removeItem(PW_KEY); } catch (e2) { /* ignore */ }
    showLogin(silent && e.status === 401 ? '' : e.message);
  } finally {
    $('loginBtn').disabled = false;
  }
}

function showTab(tab) {
  admin.tab = tab;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  $('buildView').hidden = tab !== 'build';
  $('responsesView').hidden = tab !== 'responses';
  $('shareView').hidden = tab !== 'share';
  if (tab === 'responses') loadResponses();
  if (tab === 'share') renderShare();
}

function markDirty() {
  admin.dirty = true;
  $('saveState').textContent = 'Unsaved changes';
  $('saveState').className = 'save-state dirty';
}

async function saveForm() {
  $('saveBtn').disabled = true;
  $('saveBtn').textContent = 'Saving...';
  try {
    const { form } = await api('saveForm', { form: admin.form });
    admin.form = form;
    admin.dirty = false;
    $('saveState').textContent = 'All changes saved';
    $('saveState').className = 'save-state';
    renderBuilder();
    renderShare();
    toast('Saved');
  } catch (e) {
    if (e.status === 401) return showLogin('Please log in again.');
    toast(e.message);
  } finally {
    $('saveBtn').disabled = false;
    $('saveBtn').textContent = 'Save';
  }
}

// ---------- builder ----------
function newQuestion(type) {
  const q = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, title: '', help: '', required: false };
  if (type === 'choice' || type === 'multi') q.options = ['Option 1', 'Option 2', 'Option 3'];
  return q;
}

function renderBuilder() {
  const f = admin.form;
  $('formTitle').value = f.title;
  $('formDescription').value = f.description;
  $('formThanks').value = f.thankYou;
  const list = $('questionList');
  list.textContent = '';
  if (!f.questions.length) list.appendChild(el('div', 'q-empty', 'No questions yet. Add your first one below.'));
  f.questions.forEach((q, i) => list.appendChild(buildQuestionCard(q, i)));
}

function buildQuestionCard(q, i) {
  const f = admin.form;
  const card = el('div', 'q-card');
  card.dataset.id = q.id;
  const head = el('div', 'q-card-head');
  head.appendChild(el('span', 'q-index', String(i + 1)));
  const type = el('select');
  type.setAttribute('aria-label', 'Question type');
  for (const [k, info] of Object.entries(TYPE_INFO)) {
    const o = el('option', '', info.label);
    o.value = k;
    if (k === q.type) o.selected = true;
    type.appendChild(o);
  }
  type.addEventListener('change', () => {
    q.type = type.value;
    if ((q.type === 'choice' || q.type === 'multi') && !q.options) q.options = ['Option 1', 'Option 2'];
    markDirty();
    renderBuilder();
  });
  head.appendChild(type);
  const req = el('label', 'req-toggle');
  const reqBox = el('input');
  reqBox.type = 'checkbox';
  reqBox.checked = q.required;
  reqBox.addEventListener('change', () => { q.required = reqBox.checked; markDirty(); });
  req.append(reqBox, document.createTextNode('Required'));
  head.appendChild(req);
  head.appendChild(el('span', 'spacer'));
  const btn = (label, title, onClick, disabled, cls) => {
    const b = el('button', 'icon-btn' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.disabled = !!disabled;
    b.addEventListener('click', onClick);
    head.appendChild(b);
  };
  btn('↑', 'Move up', () => { [f.questions[i - 1], f.questions[i]] = [f.questions[i], f.questions[i - 1]]; markDirty(); renderBuilder(); }, i === 0);
  btn('↓', 'Move down', () => { [f.questions[i + 1], f.questions[i]] = [f.questions[i], f.questions[i + 1]]; markDirty(); renderBuilder(); }, i === f.questions.length - 1);
  btn('⎘', 'Duplicate', () => { const copy = JSON.parse(JSON.stringify(q)); copy.id = newQuestion(q.type).id; f.questions.splice(i + 1, 0, copy); markDirty(); renderBuilder(); });
  btn('✕', 'Delete question', async () => {
    if (await confirmBox('Delete this question?', `"${q.title || 'Untitled question'}" will be removed when you save. Answers already collected stay in your responses.`, 'Delete')) {
      f.questions.splice(i, 1); markDirty(); renderBuilder();
    }
  }, false, 'danger');
  card.appendChild(head);

  const title = el('input');
  title.type = 'text';
  title.maxLength = 200;
  title.placeholder = 'Your question';
  title.value = q.title;
  title.setAttribute('aria-label', 'Question');
  title.addEventListener('input', () => { q.title = title.value; markDirty(); });
  card.appendChild(title);
  const help = el('input');
  help.type = 'text';
  help.maxLength = 500;
  help.placeholder = 'Description (optional)';
  help.value = q.help;
  help.setAttribute('aria-label', 'Description');
  help.addEventListener('input', () => { q.help = help.value; markDirty(); });
  card.appendChild(help);

  if (q.type === 'choice' || q.type === 'multi') {
    const lab = el('label', '', 'Options - one per line');
    const opts = el('textarea');
    opts.rows = Math.max(3, q.options.length);
    opts.value = q.options.join('\n');
    opts.addEventListener('input', () => { q.options = opts.value.split('\n').map((s) => s.trim()).filter(Boolean); markDirty(); });
    lab.appendChild(opts);
    card.appendChild(lab);
  }
  extendQuestionCard(card, q, i); // the upgrade adds skip logic here
  return card;
}

function extendQuestionCard() {}

function addQuestion(type) {
  admin.form.questions.push(newQuestion(type));
  markDirty();
  renderBuilder();
  const cards = $('questionList').querySelectorAll('.q-card');
  const last = cards[cards.length - 1];
  last.scrollIntoView({ behavior: 'smooth', block: 'center' });
  last.querySelector('input[type="text"]').focus({ preventScroll: true });
}

// ---------- responses ----------
async function loadResponses(quiet) {
  if (!quiet) $('responsesTitle').textContent = 'Responses (loading...)';
  try {
    const { responses } = await api('getResponses');
    admin.responses = responses;
    $('responseBadge').textContent = responses.length ? String(responses.length) : '';
    renderResponses();
  } catch (e) {
    if (e.status === 401) return showLogin('Please log in again.');
    if (!quiet) toast(e.message);
  }
}

function answerText(q, v) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (q && q.type === 'rating') return `${v} / 5`;
  return String(v);
}

function renderResponses() {
  const qs = admin.form.questions;
  const rs = admin.responses.slice().reverse(); // newest first
  $('responsesTitle').textContent = `Responses (${rs.length})`;
  $('responsesEmpty').hidden = rs.length > 0;
  $('tableWrap').hidden = rs.length === 0;
  const table = $('responsesTable');
  table.textContent = '';
  if (!rs.length) return;
  const head = el('tr');
  head.appendChild(el('th', '', 'Submitted'));
  for (const q of qs) { const th = el('th', '', q.title); th.title = q.title; head.appendChild(th); }
  head.appendChild(el('th', '', ''));
  const thead = el('thead');
  thead.appendChild(head);
  table.appendChild(thead);
  const body = el('tbody');
  for (const r of rs) {
    const tr = el('tr');
    tr.appendChild(el('td', 'when', new Date(r.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })));
    for (const q of qs) tr.appendChild(el('td', '', answerText(q, r.answers[q.id])));
    const td = el('td');
    const del = el('button', 'row-del', '✕');
    del.type = 'button';
    del.title = 'Delete this response';
    del.setAttribute('aria-label', 'Delete this response');
    del.addEventListener('click', async () => {
      if (!(await confirmBox('Delete this response?', 'It will be removed for good.', 'Delete'))) return;
      try { await api('deleteResponse', { id: r.id }); admin.responses = admin.responses.filter((x) => x.id !== r.id); renderResponses(); $('responseBadge').textContent = admin.responses.length || ''; } catch (e) { toast(e.message); }
    });
    td.appendChild(del);
    tr.appendChild(td);
    body.appendChild(tr);
  }
  table.appendChild(body);
}

function downloadCsv() {
  const qs = admin.form.questions;
  // a leading = + - or @ makes spreadsheets run the cell as a formula, so prefix those with '
  const cell = (s) => { let t = String(s); if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  const lines = [['Submitted', ...qs.map((q) => q.title)].map(cell).join(',')];
  for (const r of admin.responses) lines.push([r.at, ...qs.map((q) => answerText(q, r.answers[q.id]))].map(cell).join(','));
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(admin.form.title || 'form').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-responses.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- share ----------
function publicLink() { return location.href.split('#')[0]; }

function renderShare() {
  if (!admin.form) return;
  $('publishedToggle').checked = admin.form.published;
  $('shareLink').value = publicLink();
  $('publishHint').textContent = admin.form.published
    ? (admin.form.questions.length ? 'Visitors can fill in the form now.' : 'Add at least one question so visitors have something to answer.')
    : 'The form is closed: visitors see "This form isn\'t open right now".';
}

// ---------- events ----------
function setupAdmin() {
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); admin.password = $('adminPassword').value; login(false); });
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  $('saveBtn').addEventListener('click', saveForm);
  $('previewBtn').addEventListener('click', () => {
    if (!admin.form.questions.length) return toast('Add a question first.');
    location.hash = '#preview';
  });
  $('refreshBtn').addEventListener('click', () => loadResponses());
  $('csvBtn').addEventListener('click', downloadCsv);
  $('formTitle').addEventListener('input', () => { admin.form.title = $('formTitle').value; markDirty(); });
  $('formDescription').addEventListener('input', () => { admin.form.description = $('formDescription').value; markDirty(); });
  $('formThanks').addEventListener('input', () => { admin.form.thankYou = $('formThanks').value; markDirty(); });
  $('publishedToggle').addEventListener('change', async () => {
    admin.form.published = $('publishedToggle').checked;
    await saveForm();
  });
  $('copyLink').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('shareLink').value); toast('Link copied'); } catch (e) { $('shareLink').select(); toast('Press Ctrl+C to copy'); }
  });
  const tb = $('typeButtons');
  for (const [k, info] of Object.entries(TYPE_INFO)) {
    const b = el('button', 'btn small', `${info.icon}  ${info.label}`);
    b.type = 'button';
    b.addEventListener('click', () => addQuestion(k));
    tb.appendChild(b);
  }
  window.addEventListener('beforeunload', (e) => { if (admin.dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !$('admin').hidden && admin.loaded) { e.preventDefault(); saveForm(); }
  });
}

// =====================================================================
// Routing: #admin opens the admin, #preview previews, anything else is the form
// =====================================================================
function route() {
  const h = location.hash;
  if (h === '#admin') return startAdmin();
  if (h === '#preview' && admin.form) return startPlayer(JSON.parse(JSON.stringify(admin.form)));
  startPlayer();
}

setupAdmin();
$('prevBtn').addEventListener('click', goBack);
$('nextBtn').addEventListener('click', next);
document.addEventListener('keydown', onPlayerKey);
window.addEventListener('hashchange', route);
route();
