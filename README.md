# vital  

腕のバンドの心拍を、眼の前で流れるグラフにする。  
JibunDev で作った「動く商品サンプル」の 1 つ（デモ。医療機器ではない）。  

## 系  

```  
入力: HUAWEI Band 11 の心拍（Bluetooth の標準の心拍サービス 0x180D）  
      または Gadgetbridge の書き出し（SQLite）  
関数: web/live.html（ライブ）／ tools/（記録の取り出し・異常の検出・頁づくり）  
出力: スマホの Chrome に流れるグラフと、帯の外に出たときの知らせ  
```  

- ライブの心拍はスマホの中だけで扱う。サーバーは頁を配るだけで、心拍を受け取らない  
- メーカーのアプリとクラウドを通さない（Gadgetbridge は No-vendor pair、ライブはバンドの「心拍数データ共有」）  

## 使い方  

ライブ: Android の Chrome で https://vital.jibundev.starship.jp/live.html を開く。  
バンドで「設定 > 心拍数データ共有（HR Data Broadcasts）」を入れてから「バンドにつなぐ」。  
バンドが無ければ「デモ」で架空の心拍が流れる。  
帯の範囲は URL で変える: `live.html?low=45&high=120`  

記録（Gadgetbridge の書き出しから）:  

```  
tools/vital_sample_fake.sh _fake/Gadgetbridge 7 1          # 架空の DB（本物と同じ表）  
tools/vital_bundle_build.sh _fake/Gadgetbridge > web/_data.json   # 4 画面ぶんの JSON  
tools/vital_sample_extract.sh _fake/Gadgetbridge 24 tsv > _fake/samples.tsv  
tools/vital_alert_check.sh 45 120 5 < _fake/samples.tsv     # 帯の外に 5 分以上  
tools/vital_page_build.sh 'バイタル（デモ）' 45 120 < _fake/samples.tsv > _site/index.html  
```  

サーバーに頁を置く: `tools/vital_server_setup.sh jibundev-vital vital.jibundev.starship.jp`  

## 道具  

| 道具 | 何をするか |  
|---|---|  
| web/live.html | 5 画面（今・昨夜・1 日・1 週間・記録紙）。記録紙は 7 日を縦の時間軸 1 本に並べ、真ん中の線で全部の値を読む。今はバンドから 1 秒ごとの心拍を受けて流れるグラフにし、帯の外に 10 秒いると知らせる。ほかは web/_data.json を描く。脇役の数字を押すと主役のグラフになる |  
| tools/vital_sample_fake.sh | Gadgetbridge と同じ表（HUAWEI_ACTIVITY_SAMPLE・睡眠・ストレス・皮膚温）の架空の DB を作る |
| tools/vital_bundle_build.sh | DB から 4 画面ぶん（睡眠・24 時間・7 日）を JSON 1 つにまとめる |  
| tools/vital_sample_extract.sh | DB から心拍・SpO2・歩数を 1 分ごとに取り出す（tsv / json） |  
| tools/vital_alert_check.sh | 心拍が帯の外に続いた区間を拾う |  
| tools/vital_page_build.sh | 記録のグラフの頁（スクリプトも外部ファイルも無い 1 枚）を作る |  
| tools/vital_server_setup.sh | web/ をサーバーに置き、Caddy で https にする（冪等） |  
