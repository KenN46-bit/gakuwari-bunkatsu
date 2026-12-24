// 経路探索と分割の最適化。DOM に依存しない。

export function makeGraph(raw) {
  const stations = raw.stations.map(([name, same, kana, pref, jr], id) =>
    ({ id, name, same, kana, pref, jr: !!jr, key: name + same }));
  const lines = raw.lines.map(([name, kind]) => ({ name, kind }));
  const adj = stations.map(() => []);
  raw.lines.forEach(([, , st, km, ck], line) => {
    for (let i = 1; i < st.length; i++) {
      const d = km[i] - km[i - 1], c = Math.max(d, ck[i] - ck[i - 1]);
      adj[st[i - 1]].push({ to: st[i], line, km: d, ckm: c });
      adj[st[i]].push({ to: st[i - 1], line, km: d, ckm: c });
    }
  });
  const byKey = new Map(stations.map(s => [s.key, s]));
  return { stations, lines, adj, byKey, version: raw.version };
}

class Heap {
  constructor() { this.a = []; }
  push(k, v) {
    const a = this.a; let i = a.length; a.push([k, v]);
    while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        let c = 2 * i + 1; if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++;
        if (a[i][0] <= a[c][0]) break;
        [a[i], a[c]] = [a[c], a[i]]; i = c;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

const edgeKey = (a, b) => a < b ? a + '-' + b : b + '-' + a;

// weight(edge, from) が Infinity なら通らない。状態は「駅 × 乗っている路線」。
function shortest(g, from, to, weight, transfer, blocked = new Set()) {
  const L = g.lines.length, S = (s, l) => s * (L + 1) + l + 1;
  const dist = new Map([[S(from, -1), 0]]), prev = new Map(), h = new Heap();
  h.push(0, S(from, -1));
  while (h.size) {
    const [d, k] = h.pop();
    if (d > dist.get(k)) continue;
    const s = Math.floor(k / (L + 1)), l = k % (L + 1) - 1;
    if (s === to) {
      const hops = [];
      for (let c = k; prev.has(c);) { const p = prev.get(c); hops.push({ from: p.s, ...p.e }); c = p.k; }
      return hops.reverse();
    }
    for (const e of g.adj[s]) {
      if (blocked.has(e.to)) continue;
      const w = weight(e, s);
      if (w === Infinity) continue;
      const nd = d + w + (l !== -1 && l !== e.line ? transfer : 0), nk = S(e.to, e.line);
      if (nd < (dist.get(nk) ?? Infinity)) { dist.set(nk, nd); prev.set(nk, { k, s, e }); h.push(nd, nk); }
    }
  }
  return null;
}

// 乗車順の駅列（stops）を必ず通る経路。同じ駅を二度通る経路は返さない。
function through(g, stops, weight, transfer) {
  const hops = [], seen = new Set();
  for (let i = 1; i < stops.length; i++) {
    const blocked = new Set([...seen, ...stops.slice(i + 1)]);
    const part = shortest(g, stops[i - 1], stops[i], weight, transfer, blocked);
    if (!part) return null;
    for (const h of part) seen.add(h.from);
    hops.push(...part);
  }
  return hops;
}

const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);

function describe(g, hops) {
  const st = [hops[0].from, ...hops.map(h => h.to)];
  const km = [0]; for (const h of hops) km.push(km[km.length - 1] + h.km);
  const legs = [];
  hops.forEach((h, i) => {
    const last = legs[legs.length - 1];
    if (last && last.line === h.line) last.end = i + 1; else legs.push({ line: h.line, start: i, end: i + 1 });
  });
  return {
    st, km, legs, lineOf: hops.map(h => h.line),
    ckm: sum(hops, h => h.ckm), key: script(g, st, hops.map(h => h.line), 0, hops.length),
    shinkansen: hops.some(h => g.lines[h.line].kind === 1),
    company: hops.some(h => g.lines[h.line].kind === 2),
    // 会社線の途中駅では切らない（JRの運賃規則で通過連絡運輸として扱うため）
    cut: st.map(s => g.stations[s].jr),
  };
}

export function findRoutes(g, stops, { company = false } = {}) {
  const kind = e => g.lines[e.line].kind, out = [];
  const comp = company ? 1 : Infinity;
  const add = hops => {
    if (!hops || !hops.length) return;
    const r = describe(g, hops);
    if (!out.some(o => o.key === r.key)) out.push(r);
    return r;
  };
  // 在来線優先。青函など在来線のない区間だけ新幹線が残る。
  const conv = e => e.ckm * [1, 5, comp][kind(e)];
  const bullet = e => e.ckm * [1, 0.45, comp][kind(e)];
  const a = through(g, stops, conv, 20), first = add(a);
  add(through(g, stops, conv, 300)); // 乗り換えの少ない経路
  add(through(g, stops, bullet, 150));
  if (first) {
    const limit = first.ckm > 3000 ? 1.1 : 1.25; // 長距離で極端な遠回りを出さない
    const used = new Set(a.map(h => edgeKey(h.from, h.to)));
    for (const f of [1.35, 2.2]) {
      const alt = through(g, stops,
        (e, s) => conv(e) * (used.has(edgeKey(s, e.to)) ? f : 1), 20);
      if (alt && sum(alt, h => h.ckm) <= first.ckm * limit) add(alt);
      if (alt) alt.forEach(h => used.add(edgeKey(h.from, h.to)));
    }
  }
  return out.slice(0, 5);
}

// 計算エンジンに渡す経路文字列「駅,路線,駅,路線,駅」
export function script(g, st, lineOf, i, j) {
  let s = g.stations[st[i]].key;
  for (let k = i; k < j; k++)
    if (k === j - 1 || lineOf[k + 1] !== lineOf[k]) s += ',' + g.lines[lineOf[k]].name + ',' + g.stations[st[k + 1]].key;
  return s;
}

// 切ってよい駅のすべての組み合わせ
export function pairs(route) {
  const n = route.st.length, ok = i => i === 0 || i === n - 1 || route.cut[i], out = [];
  for (let i = 0; i < n - 1; i++) if (ok(i)) for (let j = i + 1; j < n; j++) if (ok(j)) out.push([i, j]);
  return out;
}

/*
 * 運賃表 fares: [i, j, 普通運賃, 学割運賃(なければ0)] の配列から最安の分け方を求める。
 * 戻り値 best[k] は「学割きっぷをちょうど k 枚使うときの最安」。金額が同じなら枚数の少ない方。
 * maxTickets を渡すと、その枚数以内に限る。
 */
export function optimize(n, fares, { maxStudent = 6, maxTickets = 0 } = {}) {
  const into = Array.from({ length: n }, () => []);
  for (const f of fares) into[f[1]].push(f);
  const M = maxTickets || 1, K = maxStudent + 1, W = M * K;
  const T = 1e4; // 費用 × T + 枚数 で「安い順、同額なら少ない順」にする
  const cost = new Float64Array(n * W).fill(Infinity), back = new Array(n * W);
  // 枚数制限ありのとき m は「使った枚数」。制限なしのときは m を使わない。
  const at = (i, m, k) => i * W + m * K + k;
  for (let j = 1; j < n; j++) for (const [i, , fare, stu] of into[j]) {
    const relax = (price, disc) => {
      const lim = maxTickets ? M - 1 : 0;
      for (let m = 0; m <= lim; m++) for (let k = disc; k < K; k++) {
        let base;
        if (i === 0) { if (m !== 0 || k !== disc) continue; base = 0; }
        else { const pm = maxTickets ? m - 1 : 0; if (pm < 0) continue; base = cost[at(i, pm, k - disc)]; }
        const c = base + price * T + 1, x = at(j, m, k);
        if (c < cost[x]) { cost[x] = c; back[x] = [i, m, k, price, disc]; }
      }
    };
    relax(fare, 0);
    if (stu > 0) relax(stu, 1);
  }
  const best = [];
  for (let k = 0; k < K; k++) {
    let m = 0;
    for (let x = 1; x < M; x++) if (cost[at(n - 1, x, k)] < cost[at(n - 1, m, k)]) m = x;
    if (cost[at(n - 1, m, k)] === Infinity) { best.push(null); continue; }
    const tickets = [];
    for (let j = n - 1, mm = m, kk = k; j > 0;) {
      const [i, , , price, disc] = back[at(j, mm, kk)];
      tickets.push({ i, j, price, student: !!disc });
      j = i; kk -= disc; if (maxTickets) mm--;
    }
    tickets.reverse();
    best.push({ total: sum(tickets, t => t.price), tickets, students: k });
  }
  return best;
}

export const cheapest = list => list.reduce((a, b) => !b ? a : !a ? b :
  b.total < a.total || (b.total === a.total && b.tickets.length < a.tickets.length) ? b : a, null);
