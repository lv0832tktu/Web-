# API設定と費用

| 機能 | 費用と必要条件 |
| --- | --- |
| 編集、デザイン案、手動素材のアップロードと合成、基本ZIP | アプリからの外部API発注なし。Node.jsとブラウザーで実行 |
| 出典付きの公開ページ調査 | アプリからの外部API発注なし。ソースの公開設定とrobotsルールに従う |
| 名前検索 | 管理者が用意したHTTPSのSearXNG JSON API。ホストの運用費は契約次第 |
| PC・SP撮影、Playwright／axeの検査 | Chromiumと同じサーバーで実行。クラウド上で動かす場合はその運用費が別途必要 |
| Ollama画像認識 | オプション。ローカルのディスク・メモリを消費するため8 GB環境では既定のブラウザー検査を利用可 |
| SupabaseのプロジェクトAPI、画像ジョブ管理 | 任意。Supabaseのアカウント、Auth、データベースが必要。利用枠と超過費用は契約で確認 |
| OpenAI GPT Image／ReplicateのFLUX | 有料になり得る。プロバイダーごとの価格、選択モデル、生成・編集条件、商用利用条件を確認して有効化 |

## 検索と画像認識

名前検索には `.env.local` の `STUDIO_SEARXNG_URL` に、自分で管理するSearXNGのHTTPS検索エンドポイントを指定します。既存のローカルOllamaを使う場合は `STUDIO_DESIGN_VISION_MODEL` と必要に応じてポートを設定します。対象画像の送信は利用者が評価画面から選択します。

## クラウド画像生成

1. 管理者が専用のSupabaseを用意し、[001](../supabase/001_projects.sql)、[002](../supabase/002_generation.sql)、[003](../supabase/003_creative_generation.sql) を番号順に適用します。
2. `.env.local` に `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、サーバー専用の `STUDIO_SUPABASE_SERVICE_KEY`、許可ユーザーUUIDの `STUDIO_GENERATION_USER_IDS` を設定します。
3. 使用するプロバイダーのAPIキー、モデルID、1件あたり上限見積もりを設定します。設定名とサポートする編集方法は [M3／M7の設定表](../README.md#m3-クラウド画像生成) を参照してください。金額の単位は100万分の1米ドルです。
4. ジョブ・プロジェクト・UTC日次上限を設定し、利用開始の承認を取ってから `STUDIO_IMAGE_GENERATION_ENABLED=true` にして再起動します。サービス側でも予算上限を設定してください。
5. 画像生成の画面で、許可されたSupabase Authユーザーの短期アクセストークンを入力します。見積もりでモデルと金額を読み、同意してから **承認して生成** を押します。利用件数と予約額は制作フローから、実請求額は外部サービスから確認します。

APIキーとサービス権限キーはサーバー設定だけに置きます。環境変数名に `NEXT_PUBLIC_` を付けたり、案件文、素材台帳、Git、ZIP、画面共有に貼り付けたりしないでください。利用を止める際は画像生成を無効化し、クラウド側の認証・課金設定も確認します。
