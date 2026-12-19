// «Розминка дня» і «Помилки» на головному: короткі раунди через «Вибір», без зміни розкладу повторень.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const D = 86400000;
const W = (id, o = {}) => Object.assign({ id, fr: 'mot' + id, uk: 'слово' + id, def: 'd', ex: 'Un [mot' + id + '].', syn: [], pos: 'nom masculin', src: 'T', r: 2, iv: 3, ef: 2.5, l: 0, due: Date.now() - D, t: 1 }, o);
const set = async (words) => { const a = await loadApp(); a.api.state.words = words; return a; };
const box = () => { const h = {}; const c = { innerHTML: '', h, querySelector: sel => ({ addEventListener(ev, fn) { h[sel + ':' + ev] = fn; }, focus() {}, scrollLeft: 0 }), querySelectorAll: () => [] }; return c; };

test('Помилки: лише слова зі збоями, що ще «Вчу»; найбільше збоїв першими; засвоєні й нові не входять', async () => {
  const a = await set([W('a', { l: 1 }), W('b', { l: 3 }), W('m', { l: 2, iv: 40 }), W('k', { l: 1, iv: 10 }), W('n', { r: 0, iv: 0, l: 5 }), W('z')]);
  assert.deepEqual(a.fn('mistakeWords')().map(w => w.id), ['b', 'a']);
});

test('Помилки: приховані слова не беруть участі', async () => {
  const a = await set([W('a', { l: 1, hidden: true }), W('b', { l: 1 })]);
  assert.deepEqual(a.fn('mistakeWords')().map(w => w.id), ['b']);
});

test('Розминка: до 5 вивчених слів, нових у ній немає', async () => {
  const a = await set([W('a'), W('b'), W('c'), W('d'), W('e'), W('f'), W('g'), W('n', { r: 0, iv: 0 })]);
  for (let i = 0; i < 20; i++) {
    const ws = a.fn('warmupWords')();
    assert.equal(ws.length, 5);
    assert.ok(ws.every(w => w.r > 0));
    assert.equal(new Set(ws.map(w => w.id)).size, 5, 'без повторів');
  }
});

test('Головна: картки «Розминка» й «Помилки» з лічильником; без слів вони вимкнені', async () => {
  const a = await set([W('a', { l: 1 }), W('b'), W('c')]);
  let c = box(); a.fn('renderStudyDashboard')(c);
  assert.match(c.innerHTML, /id="btnWarmup">/);
  assert.match(c.innerHTML, /id="btnMistakes">[\s\S]*1 слово до повторення/);
  const b = await set([W('a', { r: 0, iv: 0 })]);
  c = box(); b.fn('renderStudyDashboard')(c);
  assert.match(c.innerHTML, /id="btnWarmup" disabled/);
  assert.match(c.innerHTML, /Потрібно 3 вивчені слова/);
  assert.match(c.innerHTML, /id="btnMistakes" disabled/);
  assert.match(c.innerHTML, /Помилок немає/);
});

test('Запуск розминки відкриває «Вибір» з розміткою «Розминка · 1 / 5», «Помилок» «Помилки · 1 / N»', async () => {
  const a = await set([W('a', { l: 2 }), W('b', { l: 1 }), W('c'), W('d'), W('e'), W('f')]);
  const main = box();
  a.sandbox.document.getElementById = id => id === 'mainView' ? main : null;
  a.fn('startQuick')('warmup');
  assert.match(main.innerHTML, /Розминка · 1 \/ 5/);
  a.fn('startQuick')('mistakes');
  assert.match(main.innerHTML, /Помилки · 1 \/ 2/);
});

test('Звичайний «Вибір» після швидкого запуску знову має назву «Вибір» і свій розмір раунду', async () => {
  const a = await set([W('a', { l: 2 }), W('b'), W('c'), W('d'), W('e'), W('f')]);
  const main = box();
  a.sandbox.document.getElementById = id => id === 'mainView' ? main : null;
  a.fn('startQuick')('mistakes');
  a.fn('startMode')('choice');
  assert.match(main.innerHTML, /Вибір · 1 \/ 6/);
});

test('Розминка не стартує, якщо вивчених слів менше трьох', async () => {
  const a = await set([W('a'), W('b')]);
  const main = box(); main.innerHTML = 'ДО';
  a.sandbox.document.getElementById = id => id === 'mainView' ? main : null;
  a.fn('startQuick')('warmup');
  assert.equal(main.innerHTML, 'ДО');
});

test('Швидкі запуски не пишуть у розклад: той самий «Вибір», що й раніше', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  const start = html.indexOf('function startQuick');
  const body = html.slice(start, html.indexOf('function startMode', start));
  assert.ok(!/applySm2|\.due\s*=|saveLocalStats|\.l\s*=/.test(body), 'startQuick лише відкриває режим');
});
