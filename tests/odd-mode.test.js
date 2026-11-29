// Режим «Зайве слово»: три слова з однієї теми й одне з іншої, усі однієї частини мови.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const W = (fr, src, pos = 'nom masculin', r = 2) => ({ id: fr, fr, uk: 'пер:' + fr, def: '', ex: '', syn: [], pos, src, r, iv: r ? 3 : 0, ef: 2.5, l: 0, due: Date.now() + 86400000, t: 1 });
const BASE = () => [
  W('le pain', 'Їжа'), W('le lait', 'Їжа'), W('le fromage', 'Їжа'),
  W('le train', 'Дорога'), W('le bus', 'Дорога'), W('le métro', 'Дорога'),
  W('manger', 'Їжа', 'verbe'), W('aller', 'Дорога', 'verbe')
];
const set = async words => { const a = await loadApp(); a.api.state.words = words; return a; };
const ids = ws => ws.map(w => w.fr).sort();

function open(a, restored = null) {
  const handlers = {};
  const container = {
    innerHTML: '',
    querySelector(sel) { return { addEventListener(ev, fn) { handlers[sel + ':' + ev] = fn; }, focus() {}, value: '' }; },
    querySelectorAll(sel) {
      if (sel !== '[data-i]') return [];
      return (container.innerHTML.match(/data-i="\d"/g) || []).map(m => { const v = m.split('"')[1]; return { dataset: { i: v }, addEventListener(ev, fn) { handlers['i:' + v + ':' + ev] = fn; } }; });
    }
  };
  a.fn('runOddMode')(container, restored);
  return { container, handlers };
}
const optionWords = c => (c.innerHTML.match(/class="opt-word">([^<]+)</g) || []).map(m => m.replace(/.*>([^<]+)<$/, '$1'));
const topicOf = (a, fr) => a.api.state.words.find(w => w.fr === fr).src;
// індекс «зайвого» варіанта: слово, тема якого зустрічається один раз
function oddIndex(a, c) {
  const ws = optionWords(c); const topics = ws.map(f => topicOf(a, f));
  return topics.findIndex(t => topics.filter(x => x === t).length === 1);
}

test('Питання: двоє з теми слова + одне з іншої; однакова частина мови; без самого себе', async () => {
  const a = await set(BASE()); const pool = a.api.state.words;
  const w = pool.find(x => x.fr === 'le pain');
  for (let i = 0; i < 30; i++) {
    const q = a.fn('buildOddQuestion')(w, pool, pool);
    assert.equal(q.mates.length, 2);
    assert.ok(q.mates.every(m => m.src === 'Їжа' && m.fr !== 'le pain' && m.pos === 'nom masculin'), 'друзі: та сама тема й частина мови, не дієслово manger');
    assert.notEqual(q.odd.src, 'Їжа');
    assert.equal(q.odd.pos, 'nom masculin', 'зайве — теж іменник, не дієслово aller');
  }
});

test('Питання неможливе: мало слів у темі, немає іншої теми, немає теми чи частини мови', async () => {
  const a = await set(BASE()); const pool = a.api.state.words; const b = a.fn('buildOddQuestion');
  assert.equal(b(pool.find(x => x.fr === 'manger'), pool, pool), null, 'єдине дієслово теми: немає двох друзів');
  assert.equal(b(W('x', '', 'nom masculin'), pool, pool), null, 'без теми');
  assert.equal(b(W('x', 'Їжа', ''), pool, pool), null, 'без частини мови');
  const onlyFood = pool.filter(x => x.src === 'Їжа' && x.pos === 'nom masculin');
  assert.equal(b(onlyFood[0], onlyFood, onlyFood), null, 'немає слова з іншої теми');
});

test('Друзі беруться з навчального пулу: невивчені слова теми не стають частиною трійки', async () => {
  const words = BASE(); words.find(w => w.fr === 'le lait').r = 0; words.find(w => w.fr === 'le fromage').r = 0;
  words.find(w => w.fr === 'manger').r = 0; words.find(w => w.fr === 'aller').r = 0; // вивчених 4 (<5): ширший пул дистракторів = усі слова
  const a = await set(words);
  for (let i = 0; i < 25; i++) {
    open(a);
    const st = JSON.parse(JSON.stringify(a.api.fn('activeRoundState')));
    for (const q of st.q) {
      for (const id of [q.w].concat(q.m)) assert.ok(a.api.state.words.find(w => w.id === id).r > 0, id + ' — невивчене слово у трійці');
    }
  }
});

test('Раунд: чотири варіанти, один зайвий; правильна відповідь і помилка показують теми й переклади', async () => {
  const a = await set(BASE());
  const { container, handlers } = open(a);
  assert.equal(optionWords(container).length, 4);
  assert.doesNotMatch(container.innerHTML, /odd-reveal/, 'до відповіді тем не видно');
  const oi = oddIndex(a, container);
  handlers['i:' + oi + ':click']();
  assert.match(container.innerHTML, /option-btn correct/);
  assert.match(container.innerHTML, /Зайве: [^<]* · тема «/);
  assert.match(container.innerHTML, /Решта з теми «/);
  assert.match(container.innerHTML, /<b>[^<]+<\/b> · пер:/, 'переклади всіх чотирьох');
  handlers['#bNx:click']();
  const oi2 = oddIndex(a, container);
  handlers['i:' + ((oi2 + 1) % 4) + ':click']();     // навмисна помилка
  assert.match(container.innerHTML, /option-btn wrong/);
  assert.match(container.innerHTML, /option-btn correct/);
});

test('Підсумок і активність дня; розклад слів не змінюється; подвійне натискання не дублює', async () => {
  const words = BASE(); const a = await set(words);
  const before = JSON.stringify(words.map(w => [w.r, w.iv, w.due, w.ef, w.l]));
  const n0 = a.api.state.stats.answersToday;
  const { container, handlers } = open(a);
  const total = Number(container.innerHTML.match(/1 \/ (\d+)/)[1]);
  handlers['i:' + oddIndex(a, container) + ':click'](); handlers['i:0:click']();
  assert.equal(a.api.state.stats.answersToday, n0 + 1, 'друге натискання ігнорується');
  for (let k = 0; k < total; k++) {
    if (k > 0) handlers['i:' + ((oddIndex(a, container) + 1) % 4) + ':click']();
    handlers['#bNx:click']();
  }
  assert.match(container.innerHTML, /Підсумок раунду/);
  assert.equal(JSON.stringify(words.map(w => [w.r, w.iv, w.due, w.ef, w.l])), before, 'SRS не змінено');
  const day = a.api.state.stats.days[Object.keys(a.api.state.stats.days).pop()];
  assert.equal(day.a, total); assert.equal(day.c, 1);
});

test('Немає придатних тем: режим не відкривається', async () => {
  const a = await set([W('le pain', 'Їжа'), W('le train', 'Дорога')]);
  const { container } = open(a);
  assert.equal(container.innerHTML.includes('Зайве слово'), false);
});

test('Режим є в плитках, має іконку; сесія відновлюється з тими самими питаннями', async () => {
  const a = await set(BASE());
  assert.ok(a.api.MODES_META.some(m => m.id === 'odd' && m.name === 'Зайве слово'));
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /\n    odd:\s+'<circle/);
  assert.match(html, /modeId === 'odd'\) runOddMode\(main, restoredState\)/);
  const { container } = open(a, { mode: 'odd', q: [{ w: 'le pain', m: ['le lait', 'le fromage'], o: 'le train' }, { w: 'le bus', m: ['le train', 'le métro'], o: 'le lait' }], idx: 1, results: [{ id: 'le pain', ok: true }] });
  assert.match(container.innerHTML, /Зайве слово · 2 \/ 2/);
  assert.deepEqual(ids(a.api.state.words.filter(w => optionWords(container).includes(w.fr))), ['le bus', 'le lait', 'le métro', 'le train']);
});
