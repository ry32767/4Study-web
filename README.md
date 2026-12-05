# 4Study Web

教科別の復習・学習記録・得点率分析用の静的Webアプリ。GitHub PagesとSupabase Auth/PostgreSQLを使用します。

このリポジトリには、画面と公開用に確認した暗記ワークシートを収録します。学校の原本と個人の成績は本人の保管領域に置きます。動作確認用のサンプル問題は合成データです。

ダッシュボードには24時間に占める学習の割合、日曜始まりの週間時間割、目標のタイムライン、テスト対策のToDoが並びます。「今日の学習」で日ごとの学習時間と計画に入れる候補を選べます。ブラウザの戻る・進むで画面を移動でき、スマホでは上部の「メニュー」から各画面を開けます。

週間時間割では勉強できる時間を塗って登録できます。Google カレンダーの使用中の時間帯を取得でき、選んだ学習予定を登録できます。直接連携には Google Calendar API とウェブ用 OAuth クライアントの設定が必要です。予定を .ics として取り込む方法も使えます。

教科別の演習と暗記シートでは、教科→教材→分野・単元の順に選択します。各欄で全選択でき、絞り込み全体をまとめて開閉できます。

## 開発

`cd web` → `npm ci` → `npm run dev`。
検証: `npm test`、`npm run check`、`npm run test:ui`、`npm run build`。

## Supabase

専用プロジェクトで `supabase/migrations` のSQLをファイル名順に適用します。
ブラウザに使うのは公開用Publishable keyだけです。本人用アカウントとRLSで個人データを分離します。
GitHub Actions Variablesの `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` を設定後、Pages workflowを手動実行します。
接続前はサンプルモードで動作し、クラウド保存は行いません。

## データ登録

「教科別の演習 → 問題演習」で教科、分野・単元、教材を複数選択できます。4択・短答は回答すると自動採点して次問へ進み、記述式は部分点を入力できます。解説と採点履歴はあとから確認できます。
「教科別の演習 → 暗記シート」では本文や図の答えを付箋で隠します。「間違えた ＋1」を箇所ごとに累積し、正答でも減らしません。
暗記イベントは演習の点数と分離し、`recall_events` に保存します。
問題JSONの任意項目は `choices`（重複しない4択、`answer` と1項目が一致）、
`blanks`（`{id,before,answer,after}` の配列）、`source_question`（原問題番号）、
`original_result`（`correct`/`incorrect`/`partial`/`ungraded`/`unknown`）。
正解した原問題も再出題でき、教科・単元・元の結果で絞り込めます。旧JSONは引き続き使用できます。
旧DBには追加で `202610250002_practice_memory.sql`、`202610250003_recall_permissions.sql` を順に適用してください。既存行は保持します。

「設定とデータ」から問題JSONとテスト記録JSONを取り込めます。内容と保存先の確認後に登録します。
テスト記録は `{ "schema_version": 1, "test_results": [...] }`。受験日不明は `taken_on: null` とし、全期間だけに集計します。
同じIDの同一記録は追加せず、異なる内容は上書きを拒否します。訂正は画面から行います。
原本や氏名を含む資料を公開成果物へ置かないでください。未同期時は同期を完了してからブラウザのデータを整理してください。

## 公開ワークシートの追加

1. 内容と出典を照合し、暗記用の `{sheet, questions}` を作成します。画像を使う場合は公開用に確認した図だけを収録します。
2. `web/src/worksheet-catalog.json` に教材ID、公開版、タイトル、科目、空欄数を登録し、`web/public/study/worksheets/<小文字の教材ID>-<公開版>.json` に教材を配置します。空欄の問題IDと問題版をシートから参照します。
3. 図をファイルで配信する場合は、同じフォルダの `<小文字の教材ID>/<20桁の小文字16進数>.<png・jpeg・webpのいずれか>` に置きます。登録済みの暗記シートが参照する図のURLは維持します。
4. 「暗記シート」の公開ワークシートから追加できることを確認し、Pages workflowを実行します。更新時は教材IDを維持して公開版を上げ、問題内容の変更箇所は問題版を上げます。

[情報Ⅰ](https://ry32767.github.io/4Study-web/?worksheet=INFO1-LESSON-MEMORY-20261205)（151空欄・4択31問・1か所穴埋め151問）と[Active Writing](https://ry32767.github.io/4Study-web/?worksheet=LE2-ACTIVE-WRITING-MEMORY-20261205)（73空欄・文中穴埋め16問・並べ替え16問・1か所穴埋め73問）を公開ワークシートから追加できます。各単元から演習を開けます。追加した穴埋めは暗記シート内の全空欄を1問ずつ練習するための問題で、原本の全問題収録を意味しません。

## 公開

PagesのSourceはGitHub Actions。push時は検証のみ、公開はworkflow_dispatchで実施します。
本番Supabaseの認証・RLS・端末間同期とバックアップは、各導入環境で別途確認が必要です。
