// Режим «Склади речення»: збирання французького речення зі слів за українським перекладом.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const S = (id, ex, tr, extra = {}) => Object.assign({ id, fr: id, uk: 'пер:' + id, def: '', ex, context_translation: tr, syn: [], pos: 'verbe', src: 'T', r: 2, iv: 3, ef: 2.5, l: 0, due: Date.now() + 86400000, t: 1 }, extra);
const WORDS = () => [
  S('décider', 'Elle [a décidé] de partir.', 'Вона вирішила піти.'),
  S('manger', 'Nous [mangeons] ensemble ce soir.', 'Ми їмо разом цього вечора.')
];
const set = async words => { const a = await loadApp(); a.api.state.words = words; return a; };

function open(a, restored = null) {
  const handlers = {};
  const container = {
    innerHTML: '',
    querySelector(sel) { return { addEventListener(ev, fn) { handlers[sel + ':' + ev] = fn; }, focus() {}, value: '' }; },
    querySelectorAll(sel) {
      const attr = sel === '[data-bank]' ? 'bank' : sel === '[data-placed]' ? 'placed' : null;
      if (!attr) return [];
      return (container.innerHTML.match(new RegExp('data-' + attr + '="\\d+"', 'g')) || []).map(m => {
        const v = m.split('"')[1];
        return { dataset: { [attr]: v }, addEventListener(ev, fn) { handlers[attr + ':' + v + ':' + ev] = fn; } };
      });
    }
  };
  a.fn('runSentenceMode')(container, restored);
  return { container, handlers };
}
const bankIdx = c => (c.innerHTML.match(/data-bank="(\d+)"/g) || []).map(m => Number(m.match(/\d+/)[0]));
const placedCount = c => (c.innerHTML.match(/data-placed="/g) || []).length;
// Складає речення в правильному порядку (індекси слів 0..n-1 і є правильним порядком).
const assemble = (c, h, n) => { for (let i = 0; i < n; i++) h['bank:' + i + ':click'](); };

test('Слово підходить, якщо є приклад із перекладом і 3–14 слів; дужки ігноруються', async () => {
  const a = await set([]); const t = a.fn('sentenceTokens');
  assert.deepEqual(JSON.parse(JSON.stringify(t(S('x', 'Elle [a décidé] de partir.', 'Вона.')))), ['Elle', 'a', 'décidé', 'de', 'partir.']);
  assert.equal(t(S('x', 'Elle [a décidé] de partir.', '')), null, 'без перекладу не питаємо');
  assert.equal(t(S('x', '', 'Привіт.')), null, 'без прикладу');
  assert.equal(t(S('x', 'Il [part].', 'Він іде.')), null, 'надто коротке (2 слова)');
  assert.equal(t(S('x', Array(15).fill('mot').join(' ') + '.', 'Довге.')), null, 'надто довге (15 слів)');
  assert.equal(t(S('x', Array(14).fill('mot').join(' '), 'Межа.')).length, 14, '14 слів ще можна');
});

test('Правильність: точний порядок, ’ і \' рівні, однакові слова взаємозамінні, неповне не рахується', async () => {
  const a = await set([]); const ok = a.fn('sentenceCorrect');
  const toks = ['Elle', "l'a", 'dit', 'à', 'sa', 'mère.'];
  assert.equal(ok(toks, [0, 1, 2, 3, 4, 5]), true);
  assert.equal(ok(toks, [0, 2, 1, 3, 4, 5]), false);
  assert.equal(ok(['Il', 'dit', 'qu’il', 'vient.'], [0, 1, 2, 3]), true);
  assert.equal(ok(['Il', "dit", "qu'il", 'vient.'], [0, 1, 2, 3]), true, 'типографський апостроф у джерелі');
  assert.equal(ok(['de', 'jour', 'de', 'nuit'], [2, 1, 0, 3]), true, 'два «de» взаємозамінні');
  assert.equal(ok(["l’a", 'vu', "l'a"], [2, 1, 0]), true, 'однакове слово з різним апострофом взаємозамінне');
  assert.equal(ok(toks, [0, 1, 2]), false, 'неповне речення');
});

test('Перемішане речення ніколи не збігається з правильним', async () => {
  const a = await set([]); const bank = a.fn('sentenceBank'); const ok = a.fn('sentenceCorrect');
  const toks = ['Je', 'vais', 'au', 'marché.'];
  for (let i = 0; i < 100; i++) assert.equal(ok(toks, Array.from(bank(toks))), false);
});

test('Слова додаються торканням і повертаються назад; «Перевірити» активна лише коли складено все', async () => {
  const a = await set([WORDS()[0]]);
  const { container, handlers } = open(a);
  assert.match(container.innerHTML, /Вона вирішила піти\./, 'показано переклад');
  assert.equal(bankIdx(container).length, 5);
  assert.match(container.innerHTML, /id="bCheck" disabled/);
  assert.match(container.innerHTML, /id="bReset" disabled/);
  handlers['bank:2:click']();
  assert.equal(placedCount(container), 1);
  assert.equal(bankIdx(container).length, 4);
  handlers['placed:0:click']();                       // повернути слово
  assert.equal(placedCount(container), 0);
  assert.equal(bankIdx(container).length, 5);
  [0, 1, 2, 3].forEach(i => handlers['bank:' + i + ':click']());
  assert.match(container.innerHTML, /id="bCheck" disabled/, 'ще не все складено');
  handlers['bank:4:click']();
  assert.doesNotMatch(container.innerHTML, /id="bCheck" disabled/);
  handlers['#bReset:click']();
  assert.equal(placedCount(container), 0);
  assert.equal(bankIdx(container).length, 5, 'скидання повертає всі слова');
});

test('Правильна відповідь: зелено, речення показано з виділеним словом; помилка: показано правильний варіант', async () => {
  const a = await set([WORDS()[0], WORDS()[1]]);
  const { container, handlers } = open(a);
  const isFirst = /Вона вирішила/.test(container.innerHTML);
  assemble(container, handlers, isFirst ? 5 : 5);
  handlers['#bCheck:click']();
  assert.match(container.innerHTML, /sent-slot ok/);
  assert.match(container.innerHTML, /Вірно:/);
  assert.match(container.innerHTML, /class="hl-word"/);
  handlers['#bNx:click']();
  // друге питання: навмисний неправильний порядок (обернений)
  const n = bankIdx(container).length;
  for (let i = n - 1; i >= 0; i--) handlers['bank:' + i + ':click']();
  handlers['#bCheck:click']();
  assert.match(container.innerHTML, /sent-slot err/);
  assert.match(container.innerHTML, /Правильно:/);
});

test('Підсумок, активність дня; SRS-розклад слів не змінюється; подвійна перевірка не дублює', async () => {
  const words = WORDS(); const a = await set(words);
  const before = JSON.stringify(words.map(w => [w.r, w.iv, w.due, w.ef, w.l]));
  const answers0 = a.api.state.stats.answersToday;
  const { container, handlers } = open(a);
  const n1 = bankIdx(container).length;
  assemble(container, handlers, n1);
  handlers['#bCheck:click'](); handlers['#bCheck:click']();
  assert.equal(a.api.state.stats.answersToday, answers0 + 1, 'друге натискання ігнорується');
  handlers['#bNx:click']();
  const n2 = bankIdx(container).length;
  for (let i = n2 - 1; i >= 0; i--) handlers['bank:' + i + ':click']();
  handlers['#bCheck:click']();
  handlers['#bNx:click']();
  assert.match(container.innerHTML, /Підсумок раунду/);
  assert.equal((container.innerHTML.match(/class="summary-row/g) || []).length, 2);
  assert.equal(JSON.stringify(words.map(w => [w.r, w.iv, w.due, w.ef, w.l])), before, 'розклад не змінився');
  const day = a.api.state.stats.days[Object.keys(a.api.state.stats.days).pop()];
  assert.equal(day.a, 2); assert.equal(day.c, 1);
});

test('Непридатні слова не потрапляють у раунд; якщо придатних немає — режим не відкривається', async () => {
  const a = await set([WORDS()[0], S('court', 'Il [part].', 'Він іде.'), S('notr', 'Elle [mange] bien ce soir.', '')]);
  const { container } = open(a);
  assert.equal(bankIdx(container).length, 5, 'лише «décider» (5 слів)');
  assert.match(container.innerHTML, /1 \/ 1/);
  const b = await set([S('court', 'Il [part].', 'Він іде.')]);
  const o = open(b);
  assert.equal(o.container.innerHTML.includes('sent-slot'), false);
});

test('Режим є в плитках, має іконку; сесія відновлюється', async () => {
  const a = await set(WORDS());
  assert.ok(a.api.MODES_META.some(m => m.id === 'sentence' && m.name === 'Склади речення'));
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /\n    sentence:\s+'<path/);
  assert.match(html, /modeId === 'sentence'\) runSentenceMode\(main, restoredState\)/);
  const { container } = open(a, { mode: 'sentence', wordIds: ['décider', 'manger'], idx: 1, results: [{ id: 'décider', ok: true }] });
  assert.match(container.innerHTML, /Склади речення · 2 \/ 2/);
  assert.match(container.innerHTML, /Ми їмо разом/);
});
