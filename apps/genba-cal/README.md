# 現場カレンダー（/genba-cal/）

小西・名取の予定、現場ログ（連絡・決定）、タスクを iPhone で一目で見るための **見るだけ** のアプリ。
書き換えるのは AI だけなので、画面には編集ボタンを置かない。

> 予定・ログ・タスクは今は **ダミーデータ**（design handoff のプロトタイプのサンプル 12/8〜12/19、「今日」= 2026-12-11 固定）。
> **音声指示だけは本物**: 録音を止めるとサーバーに送られ（GCS 保存 + Gemini で文字起こし）、`genba_voice` に「未処理」で入る。
> AI は MCP の `genba_voice_list` / `genba_voice_set` で読んで処理し、結果が画面の音声指示一覧に出る（サーバー側は `apps/keihi/server/genba-lib/voice.js`）。
> 実データへの差し替えは `data.js` の中身だけを変える（下の「差し替え」）。

## 使い方
- ランチャーから [現場カレンダー] をタップ（iPhone はホーム画面に追加すると PWA で開く）
- 下のタブで カレンダー / 現場ログ / タスク / 画像 を切り替え
- カレンダー: 日表示は前後の日がカードで少し見える。左右スワイプ（か、はみ出している隣の日をタップ）で前後の日へ。上の週の帯は左右スワイプで 1 週間ずつ。月表示は左右スワイプで 1 か月ずつ。小西・名取・職人のピルで表示の ON/OFF、職人の ▾ で絞り込み
- 現場ログ: 左右スワイプで 全部 → 連絡 → 決定だけ。写真・資料はサムネイル、タップで大きく（大きい画面でも左右スワイプで前後へ）
- 画像: 現場の写真・図面・資料の一覧（**本物**: genba_files。LINE 等から上がったもの。PDF・動画はタップで開く／再生）
- 黒い帯「前回からの変更」→ 変わった予定の一覧。「全部見た」で印が消える
- 右上のマイクで録音開始 / 停止。録音中にタブを切り替えても止まらない。録音中に見た画面・タップした予定は記録される
- 30 秒ごとに差分を取りに行き、AI の処理結果が入ると上から通知が出る

## ファイル構成
- `index.html` — CSS（色はライト / ダーク両対応）とログイン（社内メールのみ）
- `app.js` — 入口。部品を並べて起動するだけ（Vue 3、CDN・ビルドなし）
- `store.js` — 状態とロジック（アプリ全体で 1 つ。録音もここ）。部品はどれも `useStore()` で同じものを使う
- `components/` — 画面の部品（1 ファイル 1 部品、テンプレートは文字列）
  - `AppHeader.js` 見出し・マイク / `CalendarTab.js` カレンダー（日・月）/ `LogTab.js` 現場ログ / `TaskTab.js` タスク / `ImageTab.js` 画像
  - `TabBar.js` 下タブ / `PhotoViewer.js` 画像を大きく / `ToastCard.js` 通知 / `SheetPanel.js` 下から出るシート
- `data.js` — データの出入り（予定・ログ・タスクはまだダミー、画像・音声指示・現場は本物）
- `manifest.webmanifest` / `icon.svg` — PWA 用

## 差し替え（バックエンドを作るとき）
`data.js` の export だけを本物にする。画面側は変えなくてよい。
- `loadInitial()` → 予定・ログ・タスク・音声指示の初期値
- `pollChanges(since)` → `GET /genba/changes?since=` 相当。変わった分（events / logs / tasks / voices）と、出すなら toast
- `uploadVoice(blob, context)` → `POST /api/genba-cal/voice`（本物。失敗したら 3 回まで送り直す）
- 音声指示の一覧 → `GET /api/genba-cal/voice`（本物。30 秒ごと）
- `markSeen(tab)` → 「全部見た」で LastSeen を更新
- データの形は `data.js` 冒頭のコメントとサンプルを参照。日付は `YYYY-MM-DD`

## 設計メモ（本番データにつなぐとき）

### 切り替えの順番（2026-12-14 決定）
- 予定（カレンダー）は、切り替えるなら一斉に切り替える必要があってリスクが高いので **2027-01-01 を目安** に切り替える
- それまでは他から順に本物にする: ① 画像（済）→ 現場ログ・タスク（genba_log）→ … → 予定
- 画像の仕組み: `GET /api/genba-cal/files` で一覧、画像は `/genba-cal/f/<id>.<期限>.<署名>`（認証なし、HMAC で守る。見えたときに GCS へ 302）。サーバーは `apps/keihi/server/genba-lib/cal.js`

### 予定の追加・変更・削除は、必ずコードを通して全部ログに残す（小西の方針 2026-12-09）
- 予定（genba_events）を書き換えるのは、サーバーの 1 か所の関数だけにする。MCP ツール（`genba_event_add` / `genba_event_fix` / `genba_event_void` など）も、Google カレンダーからの取り込みも、全部そこを通す。SQL を直接書いて予定を変えない
- その関数は、書き換えと同じトランザクションで `genba_changes` に 1 行入れる：何を（entity / entity_id）・追加 / 変更 / 削除・どの項目が何から何へ（field / from_value / to_value）・なぜ（reason。例「12/8 15:20 決定（通話）」）・出どころ（source_ref。通話・LINE・音声指示の ID）・誰が・いつ
- 削除は物理削除しない（voided_at で隠す）。履歴から前の状態に戻せるようにする
- 画面の「前回から変わったこと」・「新」「変更」の印・差分取得（30 秒ごと）は、この `genba_changes` を読む
- ログとタスク（genba_log）も同じ考え方（今も edits / voided_at / supersedes で履歴が残る）。`genba_changes` にも入れるかは実装時に決める

### テーブルの案
- そのまま使う: `sites`（+ color）、`genba_log`（現場ログ・タスク。+ conversation_id / category / important）、`genba_files`（画像）、`genba_voice`（音声指示）
- 新しく作る: `genba_events`（予定。複数日は start_date〜end_date の 1 行）、`genba_conversations`（通話・LINE のまとめ）、`genba_changes`（上の変更ログ）、`genba_cal_last_seen` / `genba_cal_ack`（既読。`genba_seen` は LINE の目録で使用済みなので別名）
- 未決: 予定の正本を DB（genba_events → Google カレンダーへ書き出し）にするか、Google カレンダーのままにするか。案は DB

## ローカル確認
`apps/` で静的サーバーを立てて `http://localhost:<port>/genba-cal/?dev`（localhost の `?dev` だけログインを飛ばす）。`&theme=dark` でダーク固定。

## 残課題
- [ ] 実データにつなぐ（genba_log / Google カレンダー / 新テーブルのどれを正にするか決める）
- [ ] 「前回見た」を人 × タブで保存（今は端末のメモリだけ。再読み込みで戻る）
- [ ] 「全部見た」ボタンの色は design system の primary が手元に無いので仮（ライト #0284c7 / ダーク #0a84ff）
