"""
farert.data の駅間距離の誤りを直す。
別系統のデータ（きっぷナビの駅間キロ）と全駅間を突き合わせ、食い違った駅だけを
Wikipedia のキロ程、換算キロ（営業キロ×1.1）の規則とも照合して確定した。
値は 0.1km 単位。もう一度実行しても結果は変わらない。
"""
import os, sqlite3
db = sqlite3.connect(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs', 'engine', 'farert.data'))
FIX = [  # 路線, 駅, 列, 誤, 正
 ('武蔵野線','越谷レイクタウン','sales_km',462,463), ('鹿児島線','新宮中央','sales_km',637,634),
 ('日豊線','日向市','sales_km',2766,2767), ('日豊線','下ノ江','sales_km',1610,1611),
 ('福知山線','草野','sales_km',502,505), ('奈良線','六地蔵','sales_km',251,252),
 ('筑豊線','新入','sales_km',227,228), ('筑豊線','筑前植木','sales_km',211,212), ('筑豊線','鞍手','sales_km',192,187),
 ('飯田線','七久保','sales_km',1524,1523), ('八戸線','金浜','sales_km',248,243), ('芸備線','市岡','sales_km',64,65),
 ('高徳線','勝瑞','sales_km',670,669), ('土讃線','薊野','sales_km',1245,1244), ('紀勢線','広川ビーチ','sales_km',3419,3413),
 ('小海線','馬流','calc_km',546,549), ('大湊線','吹越','calc_km',233,253), ('弥彦線','矢作','calc_km',29,25),
]
for line, st, col, old, new in FIX:
    w = '''line_id=(select rowid from t_line where name=?) and station_id in (select rowid from t_station where name=?)'''
    cur = db.execute(f'select {col} from t_lines where {w}', (line, st)).fetchall()
    assert cur in ([(old,)], [(new,)]), (line, st, cur)
    db.execute(f'update t_lines set {col}=? where {w}', (new, line, st))
db.commit(); print('ok', len(FIX))
