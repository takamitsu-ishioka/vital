# JibunDevVital  

> [!IMPORTANT]  
> **【責務分界】**  
> **JibunDevVital は、すべて参照実装である。**  
> サーバーも、スマホも、病院の PC も、ユーザー（病院）が自分で立て、自分で運用する。  
> vital.jibundev.starship.jp は、見本である。患者の本番の記録には使わないこと。  
>
> - 改変は自由（AGPL-3.0 の範囲で）。  
> - 参照実装のバグ・改良案は [issue](https://github.com/takamitsu-ishioka/vital/issues) で受け付けます。対応の保証はしません。  
> - 9,800 円。使ってみて、役に立ったら。受け付けは 2027-04-01 から。  

**自分で作れる・直せる気がしなくても、大丈夫です。** どうしたいかを教えてください。作者がお手伝いします。見積もりは無料です。→ [サービスメニューと連絡先](https://jibundev.starship.jp/services.html)  

短い呼び方は vital、患者のスマホでは「バイタル」。  

腕のバンドの心拍を、眼の前で流れるグラフにする。  
JibunDev（玉ねぎ = 開発主体）で作った物（開発対象）の 1 つ。JibunDev に手本として同梱する予定（デモ。医療機器ではない）。  

## 方針: 参照実装  

ここにあるのは参照実装である。付けるのは最低限の機能だけ。それ以上の願いは、使う人が自分で実現する。  

- 付ける: バンドの記録を読む・見る・ファイルに取り出す。人とバンドの対応表（ブラウザーの中だけ）。見本の人  
- 付ける: 患者のスマホから病院の PC へ届ける道（下の「届け方」）。サーバーは中身を読めない  
- 付ける: 患者が「見せる」を押している間だけ、今の心拍を病院の画面で動かす（同じ鍵の、もう 1 つの箱。2 秒ごとに直近 2 分を上書きし、病院の PC には残さない）。それ以外に病院で見えるのは、届いた記録  
- 付けない: ログイン、見張り、急変の知らせ。記録は 1 日に 1 回ほど届くもので、診察で振り返るためにある  
- バンドから読めた値は、意味が分からなくても捨てず、番号のまま病院の画面とファイルまで通す  
- 「脈のリズムを測る」で測った 1 分から最初のストレスの点数を計算し、「これからは自分で測る」ようにバンドに伝える（`web/stress.js`）。点数はメーカーの考えたもので、診断ではない  
- 画面は、数えたことだけを出す。病名は出さない（病名を言うのは人）  
- バンド本体の操作・表示・測定の精度は、メーカーの責任  
- 対応機種の一覧は作らない。確かめた事実: 2026-12-24 に HUAWEI Band 11 の 1 本で動いた。ほかのバンドに対応するかを決めるのも、そのために書き換えるのも、使う人（病院）  
- スマホのページは、使う人ごとに分ける: 患者は band.html、このプログラムを直す人は band_dev.html（通信の記録が見える。どこにも送らない）。バンドと話す手順だけを `web/link.js` で共有する  
- 続きの作り方: band_dev.html の「測った値をファイルに出す」で JSON を取り出し、好きな所で使う。形は `web/records.js` を見る  

## 届け方  

```  
病院の PC（clinic.html）──QR（公開鍵＋書き込みの証明）──→ 患者のスマホ（band.html）──Bluetooth── バンド  
        ↑                                        │  
        └──── サーバー（server/、暗号の箱）←──────┘  
```  

- 目的が 2 つなので、鍵も 2 組  
  - 他人に読まれないため: 秘密鍵は**読む人**（病院の PC）が持つ（X25519）。患者のスマホは閉めるだけで、開けられない  
  - 誰が決めたかを示すため: 秘密鍵は**決める人**（患者のスマホ）が持つ（ECDSA）。病院は患者別に公開鍵を保管し、署名を確かめる  
- 患者の意思は「いつから」「いつまで」の署名つきで届く。「やめる」は先にだけ効き、それまでに届いた記録は病院の PC に残る  
- サーバーが知るのは、箱の番号・書き込みの証明・暗号だけ。秘密鍵も公開鍵も、名前も値も知らない  
- ただし画面のプログラムを配るのは同じサーバーなので、これは配るプログラムが正しい間だけ成り立つ  
- 秘密鍵の控えは、病院が「対応表を書き出す」で取る。無くすと、届いた記録を開けない  
- 患者が「送る」を押した時より前の記録は、バンドから読まず、送らない  
- どちらからでも終えられる。終えた箱は消え、二度と使えない。書き込みが 60 日無い箱も消える  
- 置き方: `tools/vital_box_setup.sh <ssh_host>` の後に `tools/vital_server_setup.sh <ssh_host> <domain>`  
- 検査: `tests/box_chrome.sh 8932`（本物の Chrome で、登録から終わりまで）  

## 系  

```  
入力: HUAWEI Band 11 の心拍（Bluetooth の標準の心拍サービス 0x180D）  
      または Gadgetbridge の書き出し（SQLite）  
関数: web/live.html（ライブ）／ tools/（記録の取り出し・異常の検出・頁づくり）  
出力: スマホの Chrome に流れるグラフと、帯の外に出たときの知らせ  
```  

- ライブの心拍はスマホの中だけで扱う。患者が「見せる」を押している間だけ、暗号にして病院へ届ける（上の「方針」）  
- メーカーのアプリとクラウドを通さない（Gadgetbridge は No-vendor pair、ライブはバンドの「心拍数データ共有」）  

## 使い方  

ライブ: Android の Chrome で https://vital.jibundev.starship.jp/live.html を開く。  
バンドで「設定 > 心拍数データ共有（HR Data Broadcasts）」を入れてから「バンドにつなぐ」。  
バンドが無ければ、`web/clinic.html` の一覧から見本の人を選んで見る。  
帯の範囲は URL で変える: `live.html?low=45&high=120`  

記録（Gadgetbridge の書き出しから）:  

```  
tools/vital_sample_fake.sh _fake/Gadgetbridge 7 1          # 架空の DB（本物と同じ表）  
tools/vital_bundle_build.sh _fake/Gadgetbridge > _fake/data.json   # 4 画面ぶんの JSON  
tools/vital_sample_extract.sh _fake/Gadgetbridge 24 tsv > _fake/samples.tsv  
tools/vital_alert_check.sh 45 120 5 < _fake/samples.tsv     # 帯の外に 5 分以上  
tools/vital_page_build.sh 'バイタル（デモ）' 45 120 < _fake/samples.tsv > _site/index.html  
```  

サーバーに頁を置く: `tools/vital_server_setup.sh jibundev-vital vital.jibundev.starship.jp`  

## 道具  

| 道具 | 何をするか |  
|---|---|  
| web/live.html | 5 画面（今・昨夜・1 日・1 週間・記録紙）。記録紙は 7 日を縦の時間軸 1 本に並べ、真ん中の線で全部の値を読む。今はバンドから 1 秒ごとの心拍を受けて流れるグラフにし、帯の外に 10 秒いると知らせる。ほかはバンドから読んだ記録を描く。脇役の数字を押すと主役のグラフになる |  
| web/index.html | サーバーの名前だけを打った人を、医師・看護師の画面へ送る |
| web/clinic.html, clinic.js | 医師・看護師の画面。人の一覧（先に見る人が上）→ クリックでその人の記録。30 日の推移・メモ・印刷。実在の人と見本の人を区別し、見本には必ず札を付ける。**人とバンドの対応表はブラウザーだけが持ち、サーバーに送らない** |  
| tools/vital_sample_fake.sh | Gadgetbridge と同じ表（HUAWEI_ACTIVITY_SAMPLE・睡眠・ストレス・皮膚温）の架空の DB を作る |
| tools/vital_bundle_build.sh | DB から 4 画面ぶん（睡眠・24 時間・7 日）を JSON 1 つにまとめる |  
| tools/vital_sample_extract.sh | DB から心拍・SpO2・歩数を 1 分ごとに取り出す（tsv / json） |  
| tools/vital_alert_check.sh | 心拍が帯の外に続いた区間を拾う |  
| tools/vital_page_build.sh | 記録のグラフの頁（スクリプトも外部ファイルも無い 1 枚）を作る |  
| tools/vital_server_setup.sh | web/ をサーバーに置き、Caddy で https にする（冪等） |  
| tools/vital_tests_run.sh | 全部の検査を流す（Node の検査は同時に、本物の Chrome での通しは単独で） |  
| tools/vital_web_deploy.sh | web/ の変わったファイルだけをサーバーに置く。置く前に「yes」を待ち、控えを取り、置いた後に全ファイルの一致を確かめる |  
| tools/vital_app_handover.sh | Android アプリを組み立て、「yes」を待って、スマホから見えるフォルダに置く |  
| tools/vital_map_build.sh | 全体と責務の境界の図（SVG）を描く。部品の一覧は実装から拾う |  

## ライセンス  

AGPL-3.0（`LICENSE`）。使うのも、書き換えるのも、商売に使うのも自由。書き換えた版を配ったり、ネットワーク越しに使わせたりするときは、その中身も同じ条件で見せること。  
バンドとの話し方（`web/huawei.js`・`web/hichain.js`・`web/link.js`・`web/records.js`・`web/stress.js`）は、[Gadgetbridge](https://codeberg.org/Freeyourgadget/Gadgetbridge)（AGPL-3.0）のプログラムを読んで書いた。  
