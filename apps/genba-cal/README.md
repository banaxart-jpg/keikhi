# 現場カレンダー（/genba-cal/）

小西・名取の予定、現場ログ（連絡・決定）、タスクを iPhone で一目で見るための **見るだけ** のアプリ。
書き換えるのは AI だけなので、画面には編集ボタンを置かない。

> 予定・ログ・タスクは今は **ダミーデータ**（design handoff のプロトタイプのサンプル 12/8〜12/19、「今日」= 2026-12-11 固定）。
> **音声指示だけは本物**: 録音を止めるとサーバーに送られ（GCS 保存 + Gemini で文字起こし）、`genba_voice` に「未処理」で入る。
> AI は MCP の `genba_voice_list` / `genba_voice_set` で読んで処理し、結果が画面の音声指示一覧に出る（サーバー側は `apps/keihi/server/genba-lib/voice.js`）。
> 実データへの差し替えは `data.js` の中身だけを変える（下の「差し替え」）。

## 使い方
- ランチャーから [現場カレンダー] をタップ（iPhone はホーム画面に追加すると PWA で開く）
- 下のタブで カレンダー / 現場ログ / タスク を切り替え
- カレンダー: 日表示は左右スワイプで前後の日へ。小西・名取・職人のピルで表示の ON/OFF、職人の ▾ で絞り込み
- 黒い帯「前回からの変更」→ 変わった予定の一覧。「全部見た」で印が消える
- 右上のマイクで録音開始 / 停止。録音中にタブを切り替えても止まらない。録音中に見た画面・タップした予定は記録される
- 30 秒ごとに差分を取りに行き、AI の処理結果が入ると上から通知が出る

## ファイル構成
- `index.html` — CSS（色はライト / ダーク両対応）とログイン（社内メールのみ）
- `app.js` — 画面とロジック（Vue 3、CDN・ビルドなし）
- `data.js` — データ層。今はダミー
- `manifest.webmanifest` / `icon.svg` — PWA 用

## 差し替え（バックエンドを作るとき）
`data.js` の export だけを本物にする。画面側は変えなくてよい。
- `loadInitial()` → 予定・ログ・タスク・音声指示の初期値
- `pollChanges(since)` → `GET /genba/changes?since=` 相当。変わった分（events / logs / tasks / voices）と、出すなら toast
- `uploadVoice(blob, context)` → `POST /api/genba-cal/voice`（本物。失敗したら 3 回まで送り直す）
- 音声指示の一覧 → `GET /api/genba-cal/voice`（本物。30 秒ごと）
- `markSeen(tab)` → 「全部見た」で LastSeen を更新
- データの形は `data.js` 冒頭のコメントとサンプルを参照。日付は `YYYY-MM-DD`

## ローカル確認
`apps/` で静的サーバーを立てて `http://localhost:<port>/genba-cal/?dev`（localhost の `?dev` だけログインを飛ばす）。`&theme=dark` でダーク固定。

## 残課題
- [ ] 実データにつなぐ（genba_log / Google カレンダー / 新テーブルのどれを正にするか決める）
- [ ] 「前回見た」を人 × タブで保存（今は端末のメモリだけ。再読み込みで戻る）
- [ ] 節目のピル（オープンまで n日）をデータから出す（今は固定）
- [ ] 「全部見た」ボタンの色は design system の primary が手元に無いので仮（ライト #0284c7 / ダーク #0a84ff）
