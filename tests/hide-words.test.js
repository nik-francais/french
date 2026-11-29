// «Приховати слово»: слово лишається у словнику, але не бере участі в навчанні.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const D = 86400000;
const W = (id, src, extra = {}) => Object.assign({ id, dbId: 'db' + id, fr: 'mot' + id, uk: 'слово' + id, def: '', ex: '', syn: [], pos: 'nom masculin', src, r: 2, iv: 3, ef: 2.5, l: 0, due: Date.now() - 1000, t: 1, hidden: false }, extra);
const rowsOf = ws => ws.map(w => ({ id: w.dbId, user_email: 's@x.com', fr: w.fr, uk: w.uk, src: w.src, r: w.r, iv: w.iv, ef: w.ef, l: w.l, due: w.due, t: w.t, hidden: w.hidden }));
const set = async (words, opts = {}) => {
  const a = await loadApp({ supabase: Object.assign({ rows: rowsOf(words) }, opts) });
  a.api.state.words = words; return a;
};

test('Дані: поле hidden читається з рядка бази; його відсутність = не приховано', async () => {
  const a = await loadApp();
  const n = a.fn('normalizeWordRow');
  assert.equal(n({ id: 'x', fr: 'le chat', uk: 'кіт', hidden: true }).hidden, true);
  assert.equal(n({ id: 'x', fr: 'le chat', uk: 'кіт', hidden: false }).hidden, false);
  assert.equal(n({ id: 'x', fr: 'le chat', uk: 'кіт' }).hidden, false);
});

test('Приховане слово не потрапляє в черги, режими, підрахунки й бейдж', async () => {
  const a = await set([W('a', 'T'), W('b', 'T', { hidden: true }), W('c', 'U', { r: 0, iv: 0, due: 0, hidden: true })]);
  assert.deepEqual(a.fn('getActiveWordsPool')().map(w => w.id), ['a']);
  const q = a.fn('getDueAndNewQueues')();
  assert.deepEqual(q.combined.map(w => w.id), ['a'], 'у черзі лише неприховане');
  assert.deepEqual(a.fn('getTrainingPool')().map(w => w.id), ['a']);
  for (let i = 0; i < 10; i++) assert.ok(a.fn('pickStudyWords')(10).every(w => !w.hidden));
  a.api.state.settings.trainScope = 'all';
  assert.ok(a.fn('getTrainingPool')().every(w => !w.hidden));
  assert.equal(a.fn('noMoreDueCards')(), false);
  a.api.state.words[0].due = Date.now() + D;
  assert.equal(a.fn('noMoreDueCards')(), true, 'прострочене приховане слово не тримає «картки є»');
});

test('Приховування записується в базу й знімається', async () => {
  const words = [W('a', 'T')];
  const a = await set(words);
  assert.equal(await a.fn('setWordHidden')(words[0], true), true);
  assert.equal(words[0].hidden, true);
  assert.equal(a.db.rows.find(r => r.id === 'dba').hidden, true);
  assert.deepEqual(JSON.parse(JSON.stringify(a.db.log.filter(l => l.op === 'update').pop().payload)), { hidden: true }, 'шлемо лише hidden, прогрес не чіпаємо');
  assert.equal(await a.fn('setWordHidden')(words[0], false), true);
  assert.equal(a.db.rows.find(r => r.id === 'dba').hidden, false);
});

test('Якщо база не прийняла зміну, слово лишається як було', async () => {
  const words = [W('a', 'T')];
  const a = await set(words, { canUpdate: false });
  assert.equal(await a.fn('setWordHidden')(words[0], true), false);
  assert.equal(words[0].hidden, false, 'без підтвердження від бази слово не ховаємо');
  const b = await set([W('b', 'T')]);
  b.db.tableError = { cards: { code: '42703', message: 'column "hidden" of relation "cards" does not exist' } };
  const w = b.api.state.words[0];
  assert.equal(await b.fn('setWordHidden')(w, true), false);
  assert.equal(w.hidden, false, 'колонки в базі ще немає → слово не ховається');
});

test('Прогрес не ламається: оцінка слова не надсилає поле hidden', async () => {
  const words = [W('a', 'T')];
  const a = await set(words);
  const payload = a.fn('progressPayload')(words[0]);
  assert.equal('hidden' in payload, false, 'інакше без SQL-міграції зламалось би збереження прогресу');
});

// ───────────── вкладка «Слова» ─────────────
function openWords(a) {
  const els = {}; const handlers = {};
  const get = sel => els[sel] || (els[sel] = {
    value: '', style: {}, innerHTML: '', classList: { toggle() {}, add() {}, remove() {} },
    addEventListener(ev, fn) { handlers[sel + ':' + ev] = fn; },
    querySelector() { return null; },
    querySelectorAll(s) {
      const html = (els['#wordsListContainer'] || {}).innerHTML || '';
      if (sel !== '#wordsListContainer') return [];
      if (s === '[data-hide]') return (html.match(/data-hide="[^"]*"/g) || []).map(m => { const id = m.slice(11, -1); return { dataset: { hide: id }, addEventListener(ev, fn) { handlers['hide:' + id + ':' + ev] = fn; } }; });
      return [];
    }
  });
  const container = { innerHTML: '', querySelector: get, querySelectorAll: () => [] };
  a.fn('renderWordsTab')(container);
  return { container, list: () => get('#wordsListContainer').innerHTML, handlers, get };
}
const setStatus = (a, v) => a.api.fn("(wordFilterStatus = '" + v + "')");

test('У списку «Слова» приховані не видно, поки не обрати статус «Приховані»', async () => {
  const a = await set([W('a', 'T'), W('b', 'T', { hidden: true })]);
  setStatus(a, 'all');
  let v = openWords(a);
  assert.match(v.list(), /mota/); assert.doesNotMatch(v.list(), /motb/);
  assert.match(v.container.innerHTML, /Мої слова \(1\)/, 'у заголовку лише активні');
  assert.match(v.container.innerHTML, /Усі статуси \(1\)/);
  assert.match(v.container.innerHTML, /value="hidden"[^>]*>Приховані \(1\)</);
  setStatus(a, 'hidden');
  v = openWords(a);
  assert.match(v.list(), /motb/); assert.doesNotMatch(v.list(), /mota/);
  assert.match(v.list(), /data-hide="b"[^>]*>Повернути</);
  assert.match(v.list(), /Приховано</);
  setStatus(a, 'all');
});

test('Без прихованих слів пункту «Приховані» у фільтрі немає, а кнопка називається «Приховати»', async () => {
  const a = await set([W('a', 'T')]);
  setStatus(a, 'all');
  const v = openWords(a);
  assert.doesNotMatch(v.container.innerHTML, /value="hidden"/);
  assert.match(v.list(), /data-hide="a"[^>]*>Приховати</);
});

test('Кнопка «Приховати» ховає слово, «Повернути» повертає', async () => {
  const words = [W('a', 'T'), W('b', 'T')];
  const a = await set(words);
  setStatus(a, 'all');
  let v = openWords(a);
  await v.handlers['hide:a:click']();
  assert.equal(words[0].hidden, true);
  assert.equal(a.db.rows.find(r => r.id === 'dba').hidden, true);
  setStatus(a, 'hidden');
  v = openWords(a);
  await v.handlers['hide:a:click']();
  assert.equal(words[0].hidden, false);
  setStatus(a, 'all');
});

test('Теми на головному екрані рахують лише неприховані слова', async () => {
  const a = await set([W('a', 'T'), W('b', 'T', { hidden: true }), W('c', 'U')]);
  const container = { innerHTML: '', querySelector: () => ({ addEventListener() {}, scrollLeft: 0 }), querySelectorAll: () => [] };
  a.fn('renderStudyDashboard')(container);
  assert.match(container.innerHTML, /Усі · 2</);
  assert.match(container.innerHTML, /data-topic="T"[^>]*>T · 1</);
});

test('Міграція для бази лежить у репозиторії й нічого не видаляє', () => {
  const sql = require('fs').readFileSync(require('path').join(__dirname, '..', 'supabase', '005_hidden_cards.sql'), 'utf8');
  assert.match(sql, /add column if not exists hidden boolean not null default false/);
  assert.doesNotMatch(sql, /\b(drop|delete|truncate)\b\s+(table|from)/i);
});
