"""farert.data (SQLite) から、経路探索用の docs/data/graph.json を作る。"""
import json, os, sqlite3
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs')
db = sqlite3.connect('file:%s?mode=ro' % os.path.join(root, 'engine', 'farert.data'), uri=True)
# 分岐特例・新幹線上の在来線分岐・非表示の駅は、実際に停まれる駅ではない
HIDE = (1 << 17) | (1 << 18) | (1 << 31)
def kind(i):
    if i > 0x4000: return None          # BRT は対象外
    if i > 0x2000: return 2             # 通過連絡運輸の会社線
    return 1 if i > 0x1000 else 0       # 1: 新幹線, 0: 在来線
stations, ids, lines = [], {}, []
def sid(r):
    if r[0] not in ids:
        ids[r[0]] = len(stations)
        stations.append([r[1], r[2], r[3], r[4], 1 if r[5] <= 6 else 0])
    return ids[r[0]]
for lid, name in db.execute('select rowid,name from t_line order by rowid').fetchall():
    k = kind(lid)
    if k is None: continue
    rows = db.execute('''select s.rowid,s.name,s.samename,s.kana,p.name,s.company_id,t.sales_km,t.calc_km
      from t_lines t join t_station s on s.rowid=t.station_id join t_prefect p on p.rowid=s.prefect_id
      where t.line_id=? and (t.lflg & ?)=0 order by t.sales_km''', (lid, HIDE)).fetchall()
    if len(rows) < 2: continue
    # calc_km は地方交通線だけ営業キロより長い。0 は「営業キロと同じ」
    lines.append([name, k, [sid(r) for r in rows], [r[6] for r in rows],
                  [r[7] if r[7] > 0 else r[6] for r in rows]])
ver = db.execute('select name,db_createdate from t_dbsystem').fetchone()
json.dump({'version': ver[1][:10], 'stations': stations, 'lines': lines},
          open(os.path.join(root, 'data', 'graph.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(stations), 'stations', len(lines), 'lines', ver)
