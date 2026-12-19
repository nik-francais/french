// «Слова»: три вигляди на вибір: компактний список, розгорнутий список і стопка карток («Фокус»).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadApp } = require('./harness');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const W = (id, src, extra = {}) => Object.assign({ id, dbId: 'db' + id, fr: 'mot' + id, uk: 'слово' + id, def: '', ex: 'Voici [mot' + id + '] ici.', context_translation: 'Ось тут слово ' + id, syn: [], pos: 'nom masculin', src, r: 2, iv: 3, ef: 2.5, l: 0, due: Date.now() - 1000, t: 1 }, extra);

// Мінімальний DOM: контейнер вкладки + список, у якому можна «натискати» кнопки за атрибутами
function mount(a) {
  const click = {};
  const list = {
    innerHTML: '', classes: new Set(),
    classList: { toggle(c, on) { on ? list.classes.add(c) : list.classes.delete(c); }, add(c) { list.classes.add(c); }, remove(c) { list.classes.delete(c); } },
    querySelectorAll(sel) {
      const m = /^\[(data-[a-z]+)\]$/.exec(sel); if (!m) return [];
      const re = new RegExp(m[1] + '="([^"]*)"', 'g');
      return [...list.innerHTML.matchAll(re)].map(x => ({ dataset: { [m[1].slice(5)]: x[1] }, addEventListener(ev, fn) { click[m[1] + ':' + x[1]] = fn; } }));
    },
    querySelector(sel) { return sel === '#stackFront' && /id="stackFront"/.test(list.innerHTML) ? { addEventListener() {} } : null; }
  };
  const inert = () => ({ addEventListener() {}, value: '', innerHTML: '' });
  const container = { innerHTML: '', querySelector: sel => sel === '#wordsListContainer' ? list : inert(), querySelectorAll: () => [] };
  return { container, list, click };
}
const open = async (words, view) => {
  const a = await loadApp();
  a.api.state.words = words;
  a.api.state.settings.wordsView = view;
  const m = mount(a);
  a.fn('renderWordsTab')(m.container);
  return { a, ...m };
};

test('Перемикач має три вигляди з мітками; активний один', async () => {
  const { container } = await open([W('a', 'T')], 'stack');
  assert.match(container.innerHTML, /id="btnViewCompact" aria-pressed="false"/);
  assert.match(container.innerHTML, /id="btnViewFull" aria-pressed="false"/);
  assert.match(container.innerHTML, /id="btnViewStack" aria-pressed="true"[^>]*aria-label="Стопка карток"/);
});

test('Невідоме значення вигляду читається як «розгорнутий»', async () => {
  const a = await loadApp();
  a.api.state.settings.wordsView = 'щось';
  assert.equal(a.fn('wordsViewMode')(), 'full');
  a.api.state.settings.wordsView = 'stack';
  assert.equal(a.fn('wordsViewMode')(), 'stack');
});

test('Стопка: показує одне слово, лічильник «1 / N», «Назад» вимкнено', async () => {
  const { list } = await open([W('a', 'T'), W('b', 'T'), W('c', 'U')], 'stack');
  assert.ok(list.classes.has('is-stack'));
  assert.match(list.innerHTML, /id="stackFront"/);
  assert.equal((list.innerHTML.match(/class="stack-card stack-front"/g) || []).length, 1);
  assert.match(list.innerHTML, /1 \/ 3/);
  assert.match(list.innerHTML, /data-stack="-1"[^>]*disabled/);
  assert.doesNotMatch(list.innerHTML, /data-stack="1"[^>]*disabled/);
  assert.match(list.innerHTML, /Ось тут слово/, 'переклад прикладу показано');
});

test('Стопка: «Далі» гортає, на останньому слові кнопка вимикається, «Назад» повертає', async () => {
  const { list, click } = await open([W('a', 'T'), W('b', 'T'), W('c', 'T')], 'stack');
  click['data-stack:1']();
  assert.match(list.innerHTML, /2 \/ 3/);
  click['data-stack:1']();
  assert.match(list.innerHTML, /3 \/ 3/);
  assert.match(list.innerHTML, /data-stack="1"[^>]*disabled/);
  click['data-stack:1']();   // свайп за межі: лишаємось на останньому
  assert.match(list.innerHTML, /3 \/ 3/);
  click['data-stack:-1']();
  assert.match(list.innerHTML, /2 \/ 3/);
});

test('Стопка: «Ще» відкриває «Редагувати» і «Видалити»; видалення з підтвердженням', async () => {
  const { list, click } = await open([W('a', 'T')], 'stack');
  assert.doesNotMatch(list.innerHTML, /data-edit=/);
  click['data-stackmore:a']();
  assert.match(list.innerHTML, /data-edit="a"/);
  assert.match(list.innerHTML, /data-askdel="a"/);
  click['data-askdel:a']();
  assert.match(list.innerHTML, /data-confirmdel="a"/);
  assert.match(list.innerHTML, /data-canceldel="a"/);
});

test('Список: коли тем кілька, слова діляться заголовками тем із лічильниками', async () => {
  const { list } = await open([W('a', 'Їжа'), W('b', 'Дім'), W('c', 'Дім')], 'compact');
  const titles = [...list.innerHTML.matchAll(/word-group-title">([^<]*) <span>(\d+)</g)].map(m => [m[1], m[2]]);
  assert.deepEqual(titles, [['Дім', '2'], ['Їжа', '1']]);
  assert.ok(!list.classes.has('is-stack'));
});

test('Список: одна тема або вибрана тема, заголовків немає', async () => {
  const { list } = await open([W('a', 'Дім'), W('b', 'Дім')], 'compact');
  assert.doesNotMatch(list.innerHTML, /word-group-title/);
});

test('Свайп і доступність: ціль кнопок 44px, зміни не ламають старі режими', () => {
  assert.match(HTML, /\.stack-pager \.icon-btn \{ width: 44px; height: 44px; \}/);
  assert.match(HTML, /touchstart[\s\S]*touchend/);
  assert.match(HTML, /aria-label="Попереднє слово"/);
});
