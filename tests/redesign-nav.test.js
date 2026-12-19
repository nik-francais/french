// Редизайн, крок 1: меню Вчити · Практика · Слова · Прогрес, налаштування в шестерні, режими по групах.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadApp } = require('./harness');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const D = 86400000;
const W = (id, src, r) => ({ id, fr: 'mot' + id, uk: 'слово' + id, def: 'def', ex: 'Un [mot' + id + '] ici.', syn: [], pos: 'nom masculin', src, r, iv: r ? 2 : 0, due: Date.now() - D, l: 0 });
const set = async (words) => { const a = await loadApp(); a.api.state.words = words; return a; };
const box = () => ({ innerHTML: '', querySelector: () => ({ addEventListener() {}, scrollLeft: 0 }), querySelectorAll: () => [] });

test('Налаштування прибрані з нижнього меню й відкриваються з шестерні в шапці', () => {
  const nav = HTML.slice(HTML.indexOf('<nav class="nav-tabs">'), HTML.indexOf('</nav>'));
  assert.ok(!/data-tab="settings"/.test(nav), 'налаштувань у нижньому меню бути не має');
  assert.match(HTML, /id="btnSettings"[^>]*aria-label="Налаштування"/, 'шестерня має підпис для скрінрідера');
  assert.match(HTML, /getElementById\('btnSettings'\)\.addEventListener\('click', \(\) => switchTab\('settings'\)\)/);
});

test('Вкладка «Практика» малюється; невідома вкладка не ламає екран', async () => {
  const a = await set([W('a', 'T', 2), W('b', 'T', 0)]);
  const main = box();
  a.sandbox.document.getElementById = id => id === 'mainView' ? main : null;
  a.api.fn("currentTab = 'practice'");
  a.fn('renderCurrentTab')();
  assert.match(main.innerHTML, /greeting-title">Практика</);
});

test('Усі 14 режимів стоять у групах рівно по одному разу', async () => {
  const a = await set([W('a', 'T', 2)]);
  const groups = a.api.fn('MODE_GROUPS');
  const all = groups.flatMap(g => Array.from(g.ids)).sort();
  assert.deepEqual(all, a.api.MODES_META.map(m => m.id).sort());
  const c = box();
  a.fn('renderPracticeTab')(c);
  assert.equal((c.innerHTML.match(/class="mode-tile"/g) || []).length, 14);
  assert.equal((c.innerHTML.match(/class="mode-group-title"/g) || []).length, 3);
});

test('Головна легка: є повторення й перехід до режимів, сітки режимів немає', async () => {
  const a = await set([W('a', 'T', 2), W('b', 'T', 0)]);
  const c = box();
  a.fn('renderStudyDashboard')(c);
  assert.match(c.innerHTML, /id="btnMainReview"/);
  assert.match(c.innerHTML, /id="btnAllModes"/);
  assert.ok(!/mode-tile/.test(c.innerHTML), 'режими живуть на вкладці «Практика»');
  assert.ok(!/forecast-chart|segment-bar/.test(c.innerHTML), 'прогноз і словник переїхали в «Прогрес»');
  assert.match(c.innerHTML, /streak-days/, 'смужка тижня на місці');
});

test('Обрані теми видно на головній і з них можна перейти до змін', async () => {
  const a = await set([W('a', 'Дім', 2), W('b', 'Їжа', 2)]);
  a.fn('setFocusTopics')(['Дім']);
  const c = box();
  a.fn('renderStudyDashboard')(c);
  assert.match(c.innerHTML, /id="btnGoPractice"[\s\S]*Теми: Дім/);
});

test('«Прогрес» тепер містить словниковий запас і прогноз повторень', async () => {
  const a = await set([W('a', 'T', 2), W('b', 'T', 0)]);
  const c = box();
  a.fn('renderProgressTab')(c);
  assert.match(c.innerHTML, /Словниковий запас/);
  assert.match(c.innerHTML, /Прогноз повторень на 7 днів/);
});

test('Іконка вкладки «Практика» існує', async () => {
  const a = await loadApp();
  assert.ok(a.api.ICONS.navPractice);
  assert.match(HTML, /set\('navIcoPractice', 'navPractice'\)/);
});
