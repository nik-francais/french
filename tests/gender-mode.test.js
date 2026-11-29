// Режим «Рід»: le чи la? Береться з іменників з позначеним родом.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const N = (fr, pos, extra = {}) => Object.assign({ id: fr, fr, uk: 'пер:' + fr, def: '', ex: '', syn: [], pos, src: 'T', r: 2, iv: 3, ef: 2.5, l: 0, due: Date.now() + 86400000, t: 1 }, extra);
const WORDS = () => [
  N('le blouson', 'nom masculin'), N('la maison', 'nom féminin'), N("l'hôpital", 'nom masculin'),
  N('les bâtiments officiels', 'nom masculin pluriel'), N('un élève', 'nom masculin/féminin'),
  N('parler', 'verbe'), N('grand', 'adjectif'), N('à travail égal', 'expression'), N('la salle de bain', 'nom féminin')
];
const set = async words => { const a = await loadApp(); a.api.state.words = words; return a; };
const J = x => JSON.parse(JSON.stringify(x));

test('Рід визначається з частини мови; без роду чи з обома родами слово не питається', async () => {
  const a = await set(WORDS()); const g = a.fn('genderOf');
  const by = fr => a.api.state.words.find(w => w.fr === fr);
  assert.equal(g(by('le blouson')), 'm');
  assert.equal(g(by('la maison')), 'f');
  assert.equal(g(by('les bâtiments officiels')), 'm', 'множина теж має рід');
  assert.equal(g(by('un élève')), null, 'обидва роди → не питаємо');
  assert.equal(g(by('parler')), null);
  assert.equal(g(by('à travail égal')), null);
  assert.equal(g({ fr: 'x', pos: '' }), null, 'без частини мови не вгадуємо');
});

test('Артикль прибирається, елізія теж', async () => {
  const a = await set([]); const s = a.fn('stripArticle');
  assert.equal(s('le blouson'), 'blouson');
  assert.equal(s('la maison'), 'maison');
  assert.equal(s("l'hôpital"), 'hôpital');
  assert.equal(s('l’hôpital'), 'hôpital', 'типографський апостроф');
  assert.equal(s('les bâtiments officiels'), 'bâtiments officiels');
  assert.equal(s('une chanson'), 'chanson');
  assert.equal(s('lundi'), 'lundi', '«lu…» не артикль');
  assert.equal(s('laitier'), 'laitier', '«la…» без пробілу не артикль');
});

test('Підказка за суфіксом: правило, виняток, мовчання', async () => {
  const a = await set([]); const h = a.fn('genderHint');
  const w = (fr, pos) => ({ fr, pos });
  assert.match(h(w('la formation', 'nom féminin')).text, /-tion ➜ féminin/);
  assert.equal(h(w('la formation', 'nom féminin')).kind, 'rule');
  const ex = h(w('le comité', 'nom masculin'));
  assert.equal(ex.kind, 'exception'); assert.match(ex.text, /Виняток.*-té.*féminin.*masculin/);
  assert.equal(h(w('la page', 'nom féminin')).kind, 'exception', '-age ➜ masculin, але la page');
  assert.match(h(w('le logement', 'nom masculin')).text, /-ment ➜ masculin/);
  assert.equal(h(w('le blouson', 'nom masculin')), null, 'немає надійного правила');
  assert.equal(h(w('la salle de bain', 'nom féminin')), null, 'словосполучення без підказки');
  assert.equal(h(w('les nations', 'nom féminin pluriel')), null, 'множина без підказки');
  assert.equal(h(w('le bastion', 'nom masculin')), null, 'невідповідність правилу й даних: мовчимо, щоб не вчити хибного');
});

test('Раунд бере лише іменники з родом і лише з вивчених (за областю)', async () => {
  const a = await set(WORDS());
  const picked = a.fn('pickStudyWords')(10, w => a.fn('genderOf')(w));
  assert.deepEqual(picked.map(w => w.fr).sort(), ["l'hôpital", 'la maison', 'la salle de bain', 'le blouson', 'les bâtiments officiels']);
  a.api.state.words.find(w => w.fr === 'la maison').r = 0;
  assert.ok(!a.fn('pickStudyWords')(10, w => a.fn('genderOf')(w)).some(w => w.fr === 'la maison'), 'нове слово не береться у «Вивчені»');
});

function open(a, restored = null) {
  const handlers = {};
  const container = {
    innerHTML: '',
    querySelector(sel) { return { addEventListener(ev, fn) { handlers[sel + ':' + ev] = fn; }, focus() {}, value: '' }; },
    querySelectorAll(sel) {
      if (sel !== '[data-g]') return [];
      return (container.innerHTML.match(/data-g="[mf]"/g) || []).map(m => { const k = m.slice(8, -1); return { dataset: { g: k }, addEventListener(ev, fn) { handlers['g:' + k + ':' + ev] = fn; } }; });
    }
  };
  a.fn('runGenderMode')(container, restored);
  return { container, handlers };
}
const current = (c) => (c.innerHTML.match(/class="study-prompt">([^<]*)</) || [])[1];

test('Питання показує слово без артикля та переклад; відповідь підсвічується й показує повну форму', async () => {
  const a = await set([N('la maison', 'nom féminin')]);
  const { container, handlers } = open(a);
  assert.equal(current(container), 'maison');
  assert.match(container.innerHTML, /пер:la maison/);
  assert.doesNotMatch(container.innerHTML, /gender-full/, 'повна форма до відповіді прихована');
  handlers['g:m:click']();                                    // помилка
  assert.match(container.innerHTML, /gender-full">la maison</);
  assert.match(container.innerHTML, /option-btn wrong/);
  assert.match(container.innerHTML, /option-btn correct/);
  assert.match(container.innerHTML, /Підсумок|Далі/);
});

test('Правильна відповідь і помилка рахуються в підсумку; SRS не змінюється, активність дня зростає', async () => {
  const words = [N('la maison', 'nom féminin'), N('le blouson', 'nom masculin')];
  const a = await set(words);
  const before = JSON.stringify(words.map(w => [w.r, w.iv, w.due, w.ef, w.l]));
  const answersBefore = a.api.state.stats.answersToday;
  const { container, handlers } = open(a);
  const first = current(container);
  const right = first === 'maison' ? 'f' : 'm', wrong = right === 'f' ? 'm' : 'f';
  handlers['g:' + right + ':click']();
  handlers['#bNx:click']();
  handlers['g:' + (current(container) === 'maison' ? 'm' : 'f') + ':click']();   // друге питання: навмисна помилка
  handlers['#bNx:click']();
  assert.match(container.innerHTML, /Підсумок раунду/);
  assert.equal((container.innerHTML.match(/class="summary-row/g) || []).length, 2);
  assert.equal(JSON.stringify(words.map(w => [w.r, w.iv, w.due, w.ef, w.l])), before, 'розклад слів не змінився');
  assert.equal(a.api.state.stats.answersToday, answersBefore + 2, 'обидві відповіді в активності дня');
  const day = a.api.state.stats.days[Object.keys(a.api.state.stats.days).pop()];
  assert.equal(day.a, 2); assert.equal(day.c, 1);
});

test('Подвійне натискання не дублює відповідь', async () => {
  const a = await set([N('la maison', 'nom féminin'), N('le blouson', 'nom masculin')]);
  const { container, handlers } = open(a);
  handlers['g:m:click'](); handlers['g:f:click']();
  assert.equal(a.api.state.stats.answersToday, 1);
});

test('Підказка за суфіксом з’являється лише після відповіді', async () => {
  const a = await set([N('la formation', 'nom féminin')]);
  const { container, handlers } = open(a);
  assert.doesNotMatch(container.innerHTML, /gender-hint/);
  handlers['g:f:click']();
  assert.match(container.innerHTML, /gender-hint rule">Підказка: -tion ➜ féminin\./);
});

test('Немає придатних слів: режим не відкривається, а головний екран лишається', async () => {
  const a = await set([N('parler', 'verbe'), N('grand', 'adjectif')]);
  const { container } = open(a);
  assert.doesNotMatch(container.innerHTML, /Рід ·/);
});

test('Режим є в плитках і запускається; відновлення сесії працює', async () => {
  const a = await set(WORDS());
  assert.ok(a.api.MODES_META.some(m => m.id === 'gender' && m.name === 'Рід'));
  const { container } = open(a, { mode: 'gender', wordIds: ['le blouson', 'la maison'], idx: 1, results: [{ id: 'le blouson', ok: true }] });
  assert.match(container.innerHTML, /Рід · 2 \/ 2/);
});

test('Іконка режиму існує', async () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /\n    gender:\s+'<rect/);
});
