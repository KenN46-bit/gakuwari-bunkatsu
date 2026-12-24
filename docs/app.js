import { makeGraph, findRoutes, script, pairs, optimize, cheapest } from './core.js';
import { FarePool } from './pool.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const yen = n => n.toLocaleString('ja-JP') + '円';
const norm = s => s.normalize('NFKC').trim().toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/駅$/, '');

const pool = new FarePool();
const loading = fetch('data/graph.json').then(r => { if (!r.ok) throw new Error('駅データを読み込めませんでした'); return r.json(); }).then(makeGraph);
let G, index = [], routes = [], selected = null, picked = false, token = 0;
const limit = { tickets: 0, student: 6 };

/* ---------- 駅の入力 ---------- */
const dup = new Map();
function search(q) {
  const k = norm(q); if (!k) return [];
  const score = s => s.n === k ? 0 : s.y === k ? 1 : s.n.startsWith(k) ? 2 : s.y.startsWith(k) ? 3 : s.n.includes(k) ? 4 : 9;
  return index.map(s => [score(s), s]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].y.length - b[1].y.length || a[1].s.id - b[1].s.id).slice(0, 12).map(x => x[1].s);
}
const label = s => dup.get(s.name) > 1 ? `${s.name}（${s.pref}）` : s.name;
function combo(id) {
  const input = $(id), list = $(id + '-list'); let items = [], cur = -1; const me = { input, value: null };
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const choose = s => { me.set(s); close(); };
  me.set = s => { me.value = s; input.value = s ? label(s) : ''; };
  const mark = i => {
    cur = i;
    [...list.children].forEach((li, k) => { li.setAttribute('aria-selected', k === i); if (k === i) { li.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', li.id); } });
  };
  input.addEventListener('input', () => {
    me.value = null; items = search(input.value); cur = -1;
    list.replaceChildren(...items.map((s, i) => {
      const li = el('li', { id: `${id}-o${i}`, role: 'option' }, s.name, el('small', { textContent: `${s.kana}　${s.pref}` }));
      li.addEventListener('pointerdown', e => { e.preventDefault(); choose(s); }); return li;
    }));
    list.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length)); if (items.length) mark(0);
  });
  input.addEventListener('keydown', e => {
    if (e.isComposing || list.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark((cur + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length); }
    else if (e.key === 'Enter' && cur >= 0) { e.preventDefault(); choose(items[cur]); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => { me.resolve(); close(); });
  // 候補を選ばずに入力しただけでも、駅が一つに決まるなら受け付ける
  me.resolve = () => {
    if (me.value || !input.value.trim()) return me.value;
    const hit = index.filter(x => x.n === norm(input.value));
    if (hit.length === 1) me.set(hit[0].s);
    return me.value;
  };
  return me;
}
const from = combo('from'), to = combo('to'), via = combo('via');
$('swap').onclick = () => { const a = from.resolve(), b = to.resolve(), ta = from.input.value, tb = to.input.value; from.set(b); to.set(a); if (!b) from.input.value = tb; if (!a) to.input.value = ta; };

/* ---------- 計算 ---------- */
const fail = m => { $('error').textContent = m; $('error').hidden = !m; };
$('form').addEventListener('submit', async e => {
  e.preventDefault(); fail('');
  try { await loading; } catch (x) { return fail(x.message); }
  for (const [c, n] of [[from, '乗車駅'], [to, '降車駅'], [via, '通る駅']]) {
    c.resolve();
    if (!c.value && (c !== via || c.input.value.trim())) { fail(`${n}を候補から選んでください。`); return c.input.focus(); }
  }
  const stops = [from.value, via.value, to.value].filter(Boolean).map(s => s.id);
  if (new Set(stops).size < stops.length) return fail('同じ駅が重なっています。別の駅を選んでください。');
  run(stops);
});

async function run(stops) {
  const my = ++token; pool.cancel(); routes = []; selected = null; picked = false; $('result').hidden = true;
  let found = findRoutes(G, stops, { company: $('company').checked });
  // 大湊線など、第三セクター線を通らないと着けない駅は自動で条件を広げる
  if (!found.length && !$('company').checked) { found = findRoutes(G, stops, { company: true }); if (found.length) $('company').checked = document.querySelector('details').open = true; }
  const company = $('company').checked;
  const q = new URLSearchParams({ from: from.value.key, to: to.value.key }); if (via.value) q.set('via', via.value.key); if (company) q.set('company', '1');
  history.replaceState(null, '', '?' + q);
  if (!found.length) return fail('この条件では経路が見つかりませんでした。通る駅を変えて試してください。');
  const jobs = found.map(r => ({ r, p: pairs(r) })), total = jobs.reduce((a, j) => a + j.p.length, 0);
  let done = 0; const show = n => { $('progress').querySelector('i').style.width = n / total * 100 + '%'; $('progress').querySelector('p').textContent = `${found.length}経路・${total.toLocaleString()}通りの区間運賃を計算中`; };
  $('progress').hidden = false; show(0);
  try {
    for (const { r, p } of jobs) {
      const f = await pool.fares(p.map(([i, j]) => script(G, r.st, r.lineOf, i, j)), x => my === token && show(done + p.length * x));
      const [whole] = await pool.detail([r.key]);
      if (my !== token) return;
      done += p.length; show(done);
      r.fares = p.map((q, k) => f[k] && [...q, ...f[k]]).filter(Boolean); r.whole = whole; r.free = cheapest(optimize(r.st.length, r.fares));
      if (!r.free) continue;
      routes.push(r); routes.sort((a, b) => a.free.total - b.free.total || a.km.at(-1) - b.km.at(-1));
      if (!picked) selected = routes[0];
      render();
    }
    if (!routes.length) fail('この経路の運賃は計算できませんでした。別の経路や駅で試してください。');
  } catch (x) { if (my === token && x.name !== 'AbortError') fail('計算中に問題が起きました。ページを再読み込みしてください。（' + x.message + '）'); }
  finally { if (my === token) $('progress').hidden = true; }
}

/* ---------- 表示 ---------- */
const lineName = r => r.legs.map(l => G.lines[l.line].name.replace(/[（(].*?[）)]$/, '')).filter((n, i, a) => n !== a[i - 1]);
const viaText = names => names.length > 6 ? [...names.slice(0, 3), `…ほか${names.length - 5}線`, ...names.slice(-2)].join('、') : names.join('、');
const km = x => (x / 10).toFixed(1) + 'キロ';

function render() {
  const r = selected, n = r.st.length, box = $('result');
  const adult = optimize(n, r.fares, { maxStudent: 0, maxTickets: limit.tickets })[0];
  const best = cheapest(optimize(n, r.fares, { maxStudent: limit.student, maxTickets: limit.tickets }));
  const useStu = limit.student > 0 && r.whole?.student > 0, base = r.whole ? (useStu ? r.whole.student : r.whole.fare) : 0, name = i => G.stations[r.st[i]].name;

  const list = el('div', { className: 'routes', role: 'group', ariaLabel: '経路' }, ...routes.map(x => {
    const b = el('button', { type: 'button' }, el('span', { className: 'via', textContent: viaText(lineName(x)) }), el('b', { textContent: yen(x.free.total) }),
      el('small', { textContent: `${km(x.km.at(-1))}${x.shinkansen ? '・新幹線を含む' : ''}${x.company ? '・第三セクター線を含む' : ''}` }));
    b.setAttribute('aria-pressed', x === r); b.onclick = () => { selected = x; picked = true; render(); }; return b;
  }));

  const rows = [['通しで買う', r.whole?.fare], ['通しで買う（学割）', r.whole?.student], ['分割（学割なし）', adult?.total], ['分割＋学割', best.total]];
  const low = Math.min(...rows.map(x => x[1] || Infinity));
  const table = el('table', { className: 'compare' }, el('tbody', {}, ...rows.map(([t, v]) =>
    el('tr', { className: v === low ? 'win' : '' }, el('th', { scope: 'row', textContent: t }), el('td', { textContent: v ? yen(v) : t.includes('学割') ? '対象外' : '計算不可' })))));
  const saved = base - best.total, students = best.students;
  const how = best.tickets.length === 1 ? (students ? '通しの学割が最安' : '通しが最安') : `${best.tickets.length}枚に分けて、${students ? `うち${students}枚に学割` : '学割は使わない'}`;
  const answer = el('div', { className: 'answer' }, el('div', {}, el('p', { textContent: how }), el('div', { className: 'price' }, best.total.toLocaleString(), el('span', { textContent: '円' })),
    el('p', { className: 'save', textContent: saved > 0 ? `通しの${useStu ? '学割' : 'きっぷ'}より${yen(saved)}安い` : base ? '分けても安くなりません' : '' })), table);

  const sel = (text, key, opts) => { const s = el('select', {}, ...opts.map(([v, t]) => el('option', { value: v, textContent: t, selected: +v === limit[key] }))); s.onchange = () => { limit[key] = +s.value; const id = s.id; render(); $(id).focus(); }; s.id = 'limit-' + key; return el('label', {}, text, s); };
  const limits = el('div', { className: 'limits' },
    sel('きっぷの枚数', 'tickets', [[0, '制限なし'], [2, '2枚まで'], [3, '3枚まで'], [4, '4枚まで'], [5, '5枚まで']]),
    sel('学割を使う枚数', 'student', [[6, '制限なし'], [0, '使わない'], [1, '1枚まで'], [2, '2枚まで'], [3, '3枚まで']]));

  const strip = el('div', { className: 'strip', ariaHidden: 'true' }, ...best.tickets.map(t => { const i = el('i', { className: t.student ? 'stu' : '' }); i.style.flex = String(r.km[t.j] - r.km[t.i]); return i; }));
  const metas = [];
  const tickets = el('ol', { className: 'tickets' }, ...best.tickets.map(t => {
    const names = r.legs.filter(l => l.start < t.j && l.end > t.i).map(l => G.lines[l.line].name.replace(/[（(].*?[）)]$/, '')).filter((x, i, a) => x !== a[i - 1]);
    const meta = el('div', { className: 'meta', textContent: `${viaText(names)}経由・${km(r.km[t.j] - r.km[t.i])}` }); metas.push(meta);
    const y = el('div', { className: 'yen' }); if (t.student) { const s = el('span', { className: 'stamp', textContent: '学' }); s.setAttribute('role', 'img'); s.setAttribute('aria-label', '学割を使う'); y.append(s); } y.append(yen(t.price));
    return el('li', { className: 'ticket' }, el('div', { className: 'od' }, name(t.i), el('em', { textContent: '→' }), name(t.j)), meta, y);
  }));
  // 「東京都区内」など、券面の駅名が変わるきっぷには注記を付ける
  pool.detail(best.tickets.map(t => script(G, r.st, r.lineOf, t.i, t.j))).then(d => d.forEach((x, k) => {
    if (!x) return; const t = best.tickets[k], strip = s => s.replace(/\[.*?\]/g, ''), a = strip(x.begin), b = strip(x.end), zone = s => /(市内|区内|線内)$/.test(s);
    if (zone(a) || zone(b)) metas[k].textContent += `・券面は「${zone(a) ? a : name(t.i)}→${zone(b) ? b : name(t.j)}」`;
  })).catch(() => {});

  const need = el('p', { className: 'need', textContent: students ? `学割証は${students === 1 ? '1枚' : `${Math.ceil(students / 2)}〜${students}枚`}必要です。${students > 1 ? '1枚で片道2枚まで同時に買えます。' : ''}` : '学割証は使いません。' });

  // 枚数ごとの最安
  const steps = []; let prev = null;
  for (let m = 1; m <= 8; m++) { const b = cheapest(optimize(n, r.fares, { maxTickets: m, maxStudent: limit.student })); if (b && (!prev || b.total < prev)) { steps.push([b.tickets.length, b]); prev = b.total; } }
  const curve = steps.length > 1 ? [el('h2', { textContent: '枚数と値段' }), el('table', { className: 'table' },
    el('thead', {}, el('tr', {}, ...['枚数', 'うち学割', '合計', '1つ上との差'].map(t => el('th', { scope: 'col', textContent: t })))),
    el('tbody', {}, ...steps.map(([m, b], i) => el('tr', { className: b.total === best.total ? 'win' : '' }, ...[`${m}枚`, b.students ? `${b.students}枚` : 'なし', yen(b.total), i ? '−' + yen(steps[i - 1][1].total - b.total) : ''].map(t => el('td', { textContent: t }))))))] : [];

  box.replaceChildren(el('h2', { textContent: `${name(0)}から${name(n - 1)}まで` }), list, answer, limits, strip, tickets, need, ...curve); box.hidden = false;
}

/* ---------- 起動 ---------- */
loading.then(g => {
  G = g; for (const s of g.stations) if (s.jr) dup.set(s.name, (dup.get(s.name) || 0) + 1);
  index = g.stations.filter(s => s.jr).map(s => ({ s, n: norm(s.name), y: norm(s.kana) }));
  $('version').textContent = `運賃データ：${g.version}時点。`;
  const q = new URLSearchParams(location.search), get = k => g.byKey.get(q.get(k));
  if (get('from')) from.set(get('from')); if (get('to')) to.set(get('to'));
  if (get('via')) via.set(get('via')); if (q.get('company')) $('company').checked = true;
  if (via.value || $('company').checked) document.querySelector('details').open = true;
  if (from.value && to.value) $('form').requestSubmit();
}).catch(e => fail(e.message));
