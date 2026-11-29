// «Що тренуємо»: режими беруть лише вивчені слова (або й нові), теми обираються кілька разів.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const D = 86400000;
const W = (id, src, r, extra = {}) => Object.assign({ id, fr: 'mot' + id, uk: 'слово' + id, def: 'def ' + id, ex: 'Un [mot' + id + '] ici.', syn: ['s' + id], pos: 'nom masculin', src, r, iv: r ? 3 : 0, ef: 2.5, l: 0, due: Date.now() + D, t: 1 }, extra);
const set = async (words, settings = {}) => { const a = await loadApp(); a.api.state.words = words; Object.assign(a.api.state.settings, settings); return a; };
const ids = ws => ws.map(w => w.id).sort();

const MIX = () => [W('a1', 'Адмін', 2), W('a2', 'Адмін', 0), W('n1', 'Нотр-Дам', 3), W('n2', 'Нотр-Дам', 0), W('p1', 'Парк', 1)];

test('Теми: порожній вибір = усі; кілька тем = їх об’єднання', async () => {
  const a = await set(MIX());
  assert.equal(a.fn('getActiveWordsPool')().length, 5);
  a.fn('setFocusTopics')(['Адмін', 'Нотр-Дам']);
  assert.deepEqual(ids(a.fn('getActiveWordsPool')()), ['a1', 'a2', 'n1', 'n2']);
  a.fn('setFocusTopics')([]);
  assert.equal(a.fn('getActiveWordsPool')().length, 5);
});

test('Старе налаштування однієї теми читається як список з однієї', async () => {
  const a = await set(MIX(), { focusTopic: 'Парк', focusTopics: null });
  assert.deepEqual(ids(a.fn('getActiveWordsPool')()), ['p1']);
  const b = await set(MIX(), { focusTopic: 'all', focusTopics: null });
  assert.equal(b.fn('getActiveWordsPool')().length, 5);
});

test('За замовчуванням режими беруть лише вивчені слова', async () => {
  const a = await set(MIX());
  assert.equal(a.fn('trainScope')(), 'review');
  assert.deepEqual(ids(a.fn('getTrainingPool')()), ['a1', 'n1', 'p1']);
  for (let i = 0; i < 20; i++) assert.ok(a.fn('pickStudyWords')(10).every(w => w.r > 0), 'нове слово потрапило в раунд');
});

test('«Вивчені + нові»: у раунд потрапляють і нові; обмеження темами діє', async () => {
  const a = await set(MIX(), { trainScope: 'all' });
  assert.equal(a.fn('getTrainingPool')().length, 5);
  assert.ok(a.fn('pickStudyWords')(10).some(w => w.r === 0));
  a.fn('setFocusTopics')(['Адмін']);
  assert.deepEqual(ids(a.fn('getTrainingPool')()), ['a1', 'a2']);
  const b = await set(MIX());
  b.fn('setFocusTopics')(['Адмін', 'Нотр-Дам']);
  assert.deepEqual(ids(b.fn('getTrainingPool')()), ['a1', 'n1'], 'дві теми, лише повторення');
});

test('Хибні варіанти не підтягують невчені слова, коли вивчених досить', async () => {
  const many = Array.from({ length: 8 }, (_, i) => W('k' + i, 'T', 2)).concat([W('new1', 'T', 0)]);
  const a = await set(many);
  assert.ok(a.fn('getDistractorPool')().every(w => w.r > 0));
  const few = await set([W('k1', 'T', 2), W('k2', 'T', 2), W('new1', 'T', 0), W('new2', 'T', 0)]);
  assert.equal(few.fn('getDistractorPool')().length, 4, 'вивчених менше 5 → варіанти з усіх слів тем');
});

test('Режим не стартує, якщо вивчених слів ще немає; «Картки» стартують', async () => {
  const a = await set([W('x1', 'T', 0), W('x2', 'T', 0)]);
  const main = { innerHTML: 'ДО', querySelector: () => ({ addEventListener() {}, focus() {}, value: '' }), querySelectorAll: () => [] };
  a.sandbox.document.getElementById = id => id === 'mainView' ? main : null;
  a.fn('startMode')('choice');
  assert.equal(main.innerHTML, 'ДО', 'режим «Вибір» не мав стартувати');
  a.fn('startMode')('cards');
  assert.notEqual(main.innerHTML, 'ДО', '«Картки» мають стартувати');
});

// ───────────── головний екран ─────────────
function dash(a) {
  const handlers = {}; const chips = []; const scopes = [];
  const container = {
    innerHTML: '',
    querySelector(sel) { return { scrollLeft: 0, addEventListener(ev, fn) { handlers[sel + ':' + ev] = fn; }, focus() {} }; },
    querySelectorAll(sel) {
      if (sel === '#topicChips [data-topic]') return (container.innerHTML.match(/data-topic="[^"]*"/g) || []).map(m => { const t = m.slice(12, -1); return { dataset: { topic: t }, addEventListener(ev, fn) { handlers['topic:' + t] = fn; } }; });
      if (sel === '.scope-btn') return (container.innerHTML.match(/data-scope="[a-z]+"/g) || []).map(m => { const t = m.slice(12, -1); return { dataset: { scope: t }, addEventListener(ev, fn) { handlers['scope:' + t] = fn; } }; });
      return [];
    }
  };
  a.fn('renderStudyDashboard')(container);
  return { container, handlers };
}

test('Головний екран: чипи тем, кілька можна обрати, «Усі» скидає', async () => {
  const a = await set(MIX());
  let { container, handlers } = dash(a);
  assert.match(container.innerHTML, /data-topic="Адмін"[^>]*>Адмін · 2</);
  assert.match(container.innerHTML, /data-topic=""[^>]*aria-pressed="true">Усі · 5</);
  handlers['topic:Адмін']();
  handlers['topic:Нотр-Дам']();
  assert.deepEqual(Array.from(a.fn('focusTopicsList')()), ['Адмін', 'Нотр-Дам']);
  ({ container, handlers } = dash(a));
  assert.match(container.innerHTML, /data-topic="Адмін"[^>]*aria-pressed="true"/);
  assert.match(container.innerHTML, /data-topic=""[^>]*aria-pressed="false"/);
  handlers['topic:Адмін']();                       // зняти одну
  assert.deepEqual(Array.from(a.fn('focusTopicsList')()), ['Нотр-Дам']);
  handlers['topic:']();                            // «Усі»
  assert.deepEqual(Array.from(a.fn('focusTopicsList')()), []);
});

test('Якщо обрано всі теми по одній, це те саме, що «Усі»', async () => {
  const a = await set(MIX());
  a.fn('setFocusTopics')(['Адмін', 'Нотр-Дам', 'Парк']);
  dash(a);
  assert.deepEqual(Array.from(a.fn('focusTopicsList')()), []);
});

test('Перемикач «Вивчені / Вивчені + нові» показує лічильники й зберігається', async () => {
  const a = await set(MIX());
  let { container, handlers } = dash(a);
  assert.match(container.innerHTML, /data-scope="review" aria-pressed="true"><span>Вивчені<\/span><b>3<\/b>/);
  assert.match(container.innerHTML, /data-scope="all" aria-pressed="false"><span>Вивчені \+ нові<\/span><b>5<\/b>/);
  handlers['scope:all']();
  assert.equal(a.api.state.settings.trainScope, 'all');
  ({ container } = dash(a));
  assert.match(container.innerHTML, /data-scope="all" aria-pressed="true"/);
});

test('Без вивчених слів головний екран підказує почати з «Карток»', async () => {
  const a = await set([W('x1', 'T', 0)]);
  const { container } = dash(a);
  assert.match(container.innerHTML, /Вивчених слів ще немає/);
});

test('Синоніми в картці: окремі чипи кольору, похідного від акценту, з обведенням', async () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  const chip = /\.syn-chip \{[^}]*\}/.exec(html)[0];
  assert.match(chip, /font-family:var\(--font-ui\)/, 'без засічок: окремий від прикладу');
  assert.match(chip, /font-size:\s*1rem/);
  assert.match(chip, /color:\s*var\(--syn\)/);
  assert.match(chip, /background:\s*var\(--syn-soft\)/);
  assert.match(chip, /border:\s*1\.5px solid var\(--syn-border\)/);
  assert.match(html, /--syn:\s*oklch\([^)]*calc\(var\(--accent-h\) \+ 150\)/);
  assert.doesNotMatch(chip, /bg-elevated/);
  // кожен синонім — окремий чип
  assert.match(html, /w\.syn\.map\(x => `<span class="syn-chip">\$\{escapeHtml\(x\)\}<\/span>`\)\.join\(''\)/);
});
