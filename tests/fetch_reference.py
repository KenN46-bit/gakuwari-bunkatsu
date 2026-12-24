"""bunkatsu.info の計算結果を照合用に取得する（負荷をかけないよう少数・間隔あり）。"""
import json, re, time, html, urllib.request, urllib.parse, sys
U = 'https://bunkatsu.info/cpg.cgi'
def post(line, a, b, kind):
    d = dict(sta0=a, staold0=a, line1=line, lineold1=line, sta1=b, staold1=b, ticketkind=kind, ticketkindold=kind, maxdiv=-1, maxdivold=-1)
    r = urllib.request.Request(U, urllib.parse.urlencode(d).encode(), {'User-Agent': 'Mozilla/5.0'})
    time.sleep(1.5); return urllib.request.urlopen(r, timeout=30).read().decode('utf-8')
def opts(s, name):
    m = re.search(r'<select name="%s".*?</select>' % name, s, re.S)
    return [(v, html.unescape(t)) for v, t in re.findall(r'<option value="(\d+)"[^>]*>([^<]*)<', m.group(0))]
def parse(s):
    s = re.sub(r'(?s)<select.*?</select>', '', s); s = html.unescape(re.sub(r'<[^>]+>', ' ', s)); s = re.sub(r'\s+', ' ', s)
    a, b = s.split('分割後の運賃と差額', 1)
    row = r'(\S+) ⇒ (\S+) ([\d,]+) 円 ([\d.]+) キロ'
    n = lambda x: int(x.replace(',', ''))
    t = re.search(r'枚運賃合計 ([\d,]+) 円', b)
    return dict(whole=[(x[0], x[1], n(x[2]), float(x[3])) for x in re.findall(row, a)],
                split=[(x[0], x[1], n(x[2]), float(x[3])) for x in re.findall(row, b)], total=n(t.group(1)))
out = []
# (先方の路線番号, こちらの路線名)
for line, name in [(1,'東海道線'),(3,'中央西線'),(17,'東北線'),(4,'高山線'),(12,'中央東線'),(39,'上越線'),(43,'奥羽線'),(13,'紀勢線'),(33,'阪和線'),(46,'常磐線'),(71,'飯田線'),(36,'羽越線')]:
    try:
        first = post(line, 0, 0, 0); st = opts(first, 'sta0')
        for a, b in [(0, len(st) - 1), (len(st) // 5, len(st) * 4 // 5)]:
            A, B = st[a], st[b]
            for k in (0, 1):
                out.append(dict(line=name, a=A[1], b=B[1], student=k, **parse(post(line, A[0], B[0], k))))
        print(name, len(st), st[0][1], st[-1][1], out[-1]['total'], flush=True)
    except Exception as e: print('NG', name, repr(e), flush=True)
json.dump(out, open(sys.argv[1], 'w'), ensure_ascii=False, indent=0)
