// ブラウザで実行: 照合データとの一致と、最適化の正しさを確かめる。
export async function check(C, P, G, ref) {
  const idByLine = (line, name) => {
    const n = x => x.replaceAll('ヶ', 'ケ').replaceAll('ケ', 'ケ').replace(/[（(].*/, '');
    return G.raw.lines.find(l => l[0] === line)[2].find(i => n(G.stations[i].name) === n(name));
  };
  const bad = []; let ok = 0, brute = 0;
  for (const r of ref.filter(x => !x.student)) {
    const li = G.raw.lines.findIndex(l => l[0] === r.line), L = G.raw.lines[li];
    const a = L[2].indexOf(idByLine(r.line, r.a)), b = L[2].indexOf(idByLine(r.line, r.b));
    if (a < 0 || b < 0) { bad.push(['駅なし', r.line, r.a, r.b]); continue; }
    const st = a < b ? L[2].slice(a, b + 1) : L[2].slice(b, a + 1).reverse(), route = { st, lineOf: Array(st.length - 1).fill(li), cut: st.map(() => true) };
    const p = C.pairs(route), f = await P.fares(p.map(([i, j]) => C.script(G, st, route.lineOf, i, j)));
    const fs = p.map((q, k) => f[k] && [...q, ...f[k]]).filter(Boolean), n = st.length;
    const best = C.optimize(n, fs), stu = C.cheapest(best);
    const other = ref.find(x => x.student && x.line === r.line && x.a === r.a && x.b === r.b);
    for (const [k, got, want, R] of [['大人', best[0].total, r.total, r], ['学割', stu.total, other.total, other]])
      got === want ? ok++ : bad.push([k, r.line, r.a, r.b, got, want, R.split, (k === '大人' ? best[0] : stu).tickets.map(t => G.stations[st[t.i]].name + '-' + G.stations[st[t.j]].name + ':' + t.price)]);
    // 独立した素朴な DP と比べる
    const d = Array(n).fill(Infinity); d[0] = 0;
    for (let j = 1; j < n; j++) for (const x of fs) if (x[1] === j) d[j] = Math.min(d[j], d[x[0]] + (x[3] || x[2]));
    if (d[n - 1] === C.cheapest(C.optimize(n, fs, { maxStudent: 6 })).total) brute++; else bad.push(['DP', r.a, r.b, d[n - 1]]);
    // 枚数制限 3 枚: 総当たり
    let m3 = Infinity; const M = new Map(fs.map(x => [x[0] * 1000 + x[1], x[3] || x[2]])), v = (i, j) => M.get(i * 1000 + j) ?? Infinity;
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) m3 = Math.min(m3, (i ? v(0, i) : 0) + (j > i && j < n - 1 ? v(i, j) + v(j, n - 1) : j === n - 1 && i < j ? v(i, j) : j === i && i > 0 && i < n - 1 ? v(i, n - 1) : Infinity));
    const l3 = C.cheapest(C.optimize(n, fs, { maxTickets: 3 }));
    if (l3.total !== m3 || l3.tickets.length > 3) bad.push(['3枚', r.a, r.b, l3.total, m3]);
  }
  return { ok, brute, bad };
}
