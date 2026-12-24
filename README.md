# 学割×分割きっぷ

JRの乗車券を、学割も含めて一番安く分割する方法を計算する静的サイト。サーバー側の処理はなく、計算はすべてブラウザ内で行う。

公開先：https://kenn46-bit.github.io/gakuwari-bunkatsu/

## 動かす

    python3 -m http.server 8791 --directory docs

http://localhost:8791 を開く。GitHub Pages では `main` ブランチの `/docs` を公開する。

## 仕組み

- `docs/core.js`：経路探索と分割の最適化
- `docs/pool.js`・`docs/worker.js`：全駅ペアの運賃を並列に計算
- `docs/app.js`：画面
- `docs/engine/`：運賃計算エンジン [Farert](https://github.com/farert/farert-pwa)（26.10、AGPL-3.0）。WebAssembly のソースは [farert](https://github.com/farert/farert) と [farert-wasm](https://github.com/farert/farert-wasm) にある。変更したのは `farert.data` の距離データだけ
- `tools/fix_distances.py`：Farert の駅間距離などの誤り18件を直す
- `tools/build_graph.py`：エンジンのDBから `docs/data/graph.json` を作る
- `tests/`：bunkatsu.info との照合データ48件（`reference.json`）と照合コード（`check.js`）

## 運賃が改定されたら

`docs/engine/` を新しい Farert に差し替え、`fix_distances.py`、`build_graph.py` の順に実行し、照合する。

## ライセンス

AGPL-3.0（`docs/LICENSE.txt`）。改変して公開するときは、利用者がソースを入手できるようにする必要がある。
