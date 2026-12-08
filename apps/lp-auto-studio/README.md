# LP Auto Studio

LP Auto Studio は、既存の制作キットに追加した、ブランドサイトと販売 LP の手動制作アプリです。手順と実装範囲は [製品・技術仕様](../../products/lp-auto-studio/PRODUCT-ENGINEERING-SPEC.md) を参照してください。

## 起動

Node.js 22.12 以上を使用します。リポジトリルートから次のコマンドを実行してください。

```sh
cd apps/lp-auto-studio
npm ci
npm run dev
```

ローカル開発ではブラウザーで `http://localhost:3000/` を開きます。初回は架空カフェ「海鳴り珈琲」の編集例が開きます。上部の **＋** からブランドサイトまたは販売 LP を作成できます。手動編集に API キー、Docker、GPU は不要です。

## 編集と書き出し

- 左のページ構成からブロックを選択します。ドラッグハンドルはキーボードでも操作できます。インスペクターには上下移動、複製、表示切り替え、削除があります。
- インスペクターでコンテンツとスタイルを変更できます。キャンバスの見出し・ラベル・本文はダブルクリックで直接編集できます。入力欄から移動したときに変更を反映します。キャンバスでは Ctrl／Command＋Enter でも確定できます。
- 画像は JPEG、PNG、WebP、AVIF に対応し、1 枚あたり 12 MB、4,000 万画素、各辺 12,000 px までです。利用許諾・出典メモと代替テキストを入力してください。アップロード原本を保持し、大きな画像のプレビューには最大辺 960 px の縮小画像を使用します。
- お客様の声と受賞・認証は、HTTPS の出典と掲載許可を確認してから表示します。原稿を変更すると再確認が必要です。
- 下書き・画像・直近 12 件の保存履歴をブラウザーの IndexedDB に保存します。プロジェクトは上部のフォルダーから開けます。保存済みの下書きは同じブラウザープロファイルとオリジンで利用できます。
- **書き出し** で独立した HTML、CSS、使用画像、素材・出典マニフェスト、配置手順を ZIP にまとめます。展開後に `index.html` を直接開けます。ZIP は公開用で、スタジオへの再インポート用のバックアップではありません。

## Supabase オプション

任意で `.env.example` を `.env.local` にコピーし、`SUPABASE_URL` と `SUPABASE_PUBLISHABLE_KEY` を設定します。後者には publishable key または従来の anon key を使います。両方を空にするとローカル編集のみで起動します。既存の Supabase プロジェクトで [マイグレーション](supabase/001_projects.sql) を適用すると、ログイン済みユーザーのアクセストークンを Bearer ヘッダーで渡して `PUT /api/projects` と `GET /api/projects?id=<uuid>` を利用できます。共有 Zod スキーマで文書を検証し、RLS で所有者を制限します。M1 の UI はブラウザー保存を使います。認証 UI、クラウド同期、クラウド画像保存には別途実装が必要です。

## 確認コマンド

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Chromium が既にある環境では `STUDIO_CHROMIUM` に実行ファイルのパスを指定できます。Playwright は本番ビルドを起動し、ブラウザー操作、axe の検査、書き出したページの単体表示を確認します。画像付きの PC／モバイル画面を `test-results/` に出力します。

## 制作資産と範囲

- [既存の制作フロー](../../production/README.md) と [デザインレビュー基準](../../production/REVIEW-RUBRIC.md) を参照し、レイアウト・書体・配色のルール、素材の権利記録を取り入れました。初期ページテーマは [制作テンプレートの配色](../../production/template/src/tokens.css) を継承しています。
- サンプルの `public/studio/terrace.webp` は、リポジトリ内の [海鳴り珈琲のイラスト](../../projects/20261011-uminari-coffee/index.html)（`concept` セクション）を再配色して WebP にしたものです。出典と利用条件は ZIP の `manifest.json` に記録されます。
- 単一ページの制作、ローカル下書き、基本 ZIP 出力に、リサーチ・企画・オプションのクラウド画像生成を追加しています。フルページ画像出力、マルチページ、Lighthouse の計測は後続範囲です。

## ロールバック

アプリと CI は `apps/lp-auto-studio/` と `.github/workflows/lp-auto-studio-ci.yml` に独立しています。取り消す場合は該当差分を revert します。Supabase に SQL を適用した場合は、テーブルを消す前にデータをバックアップしてください。ローカル保存はブラウザー側に残り、必要に応じてサイトデータ設定から消去できます。

## M2 リサーチと企画

**リサーチと企画** に商品名、公式の商品 URL、参考 LP の URL、ブランドの指示を入力します。商品 URL から Product JSON-LD とページのメタデータを集め、出典・収集時刻・確度・確認状態を記録します。商品名だけで検索する場合は、JSON API を有効にした HTTPS の SearXNG を `STUDIO_SEARXNG_URL`（検索パスまで）に指定します。結果は選択候補として表示します。検索サービスの利用条件と運用費は管理者が確認してください。

参考 LP は公開 HTML、インラインスタイル、同一オリジンの CSS 最大2件から、ランドマーク・見出しの順番、色、書体指定、余白指定、画像の縦横比、ボタン候補を分析します。JavaScript 描画後の computed style、実際の画像内容、フォントの出典までは判定しません。クロール制限、接続制限、非 UTF-8、動的描画などで情報が取れない場合は手入力してください。商品説明・価格などは画面で出典を確認してから使用します。

企画案は商品名、確認済みの情報、ブリーフ、参考ページに見られた構成上の傾向から提案します。4つのデザイン方針から選び、商品名とブリーフで構図・照明・並び・余白を変えます。構成と配色・書体を編集して承認し、**ページ構成に反映** します。既存の原稿と素材を保持します。掲載を許可された商品名・説明は明示操作でヒーローの HTML テキスト欄に反映できます。

## M3 クラウド画像生成

手動アップロードは従来どおり利用できます。クラウド生成には管理者による以下の設定が必要です。

1. Supabase で [マイグレーション](supabase/002_generation.sql) を適用し、専用の Auth ユーザーを作成します。
2. `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY` とサーバー用の `STUDIO_SUPABASE_SERVICE_KEY` を設定します。許可する Auth ユーザーの UUID を `STUDIO_GENERATION_USER_IDS` にカンマ区切りで指定します。専用の最小権限プロジェクトを使用してください。
3. 使うプロバイダーの認証情報、モデル ID、出力1枚の上限見積もりを設定します。数値単位は 100万分の1 USD です。モデル、サイズ、品質、入力画像を含む編集の料金を確認し、最も高い条件の見積もりを入力してください。プロバイダーには別途利用上限を設定してください。
4. `STUDIO_JOB_MAX_MICROUSD`、`STUDIO_PROJECT_MAX_MICROUSD`、`STUDIO_DAILY_MAX_MICROUSD` を設定してから `STUDIO_IMAGE_GENERATION_ENABLED=true` を設定します。プロジェクト予算は累積、日次予算は UTC で、実行予約したジョブを保守的に集計します。
5. Supabase Auth で発行された許可ユーザーの短期アクセストークンを画像生成ダイアログに入力します。例として、既存のサインインクライアントの `supabase.auth.getSession()` が返す `session.access_token` を使用できます。スタジオはトークンをブラウザーの永続ストレージへ保存しません。

| サービス | 使用範囲 | 設定 |
|---|---|---|
| [OpenAI Images](https://platform.openai.com/docs/guides/image-generation) | 高品質生成、別案、画像と透過マスクによる部分修正 | `OPENAI_API_KEY`、`STUDIO_OPENAI_IMAGE_MODEL`（画像生成と編集に対応する GPT Image モデル）、`STUDIO_OPENAI_IMAGE_MAX_MICROUSD` |
| [Replicate Predictions](https://replicate.com/docs/topics/predictions/create-a-prediction) / [FLUX 1.1 Pro](https://replicate.com/black-forest-labs/flux-1.1-pro/api) | FLUX 背景生成・別案、状態ポーリングとキャンセル | `REPLICATE_API_TOKEN`、`STUDIO_REPLICATE_FLUX_MODEL`（`aspect_ratio` と `output_format` に対応するモデル）、`STUDIO_REPLICATE_IMAGE_MAX_MICROUSD` |

[DALL·E を含む OpenAI Images の公開 SDK 型定義](https://github.com/openai/openai-node/blob/master/src/resources/images.ts) で画像編集、マスク、出力形式のコントラクトを確認しました。[Replicate の公開 SDK](https://github.com/replicate/replicate-javascript) のモデル指定・予測状態 API を参照しました。調査は [Cheerio](https://cheerio.js.org/)、IP 分類は ipaddr.js、公開クロール規則は robots-parser、合成・画像検査は [Sharp](https://sharp.pixelplumbing.com/) を使います。Chromium で他社ページをレンダリングする方式より軽い構成で、生成用 GPU やローカルモデルは不要です。

セクションの **画像 → このセクションの画像を生成** から設定します。承認済み企画と共通の色・光・撮影方針をプロンプトに使い、役割、画角、被写体、局所修正の指示を個別に指定します。見積もりは10分で失効します。上限額へのチェックと **承認して生成** の操作後にのみプロバイダーへ送信します。実請求額はプロバイダーの利用明細で確認してください。キャンセル後も送信済み処理に費用がかかることがあり、OpenAI の送信済み同期リクエストは停止を保証できません。

商品合成には切り抜き済みの透過 PNG／WebP が必要です。商品素材を生成 API に送らず、Sharp で縦横比を維持して背景へ重ねます。部分修正は元の背景（または履歴の生成背景）と同寸の白黒透過マスクを使います。色にかかわらず透明部分だけを修正し、不透明な外側の画素は再合成で保持します。マスクを添付しない場合は、背景プレビューで矩形の位置と大きさを入力します。アップロード合計の上限は 4.2 MB です。再生成も毎回見積もりと承認が必要です。

出力は解像度・縦横比・容量・極端な露出・コントラスト・情報量・完全一致の重複・企画パレットからの大きな色の差を検査し、その結果を別案の修正指示に反映できます。画像に含まれる文字、類似構図、人物、ラベルの読みやすさ、商用権利は人がレビューします。確認に合格した画像だけをスタジオへ取り込み、出典とパラメーターを ZIP のマニフェストに保存します。ジョブ履歴と結果は Supabase に保存します。処理には Next.js の `after()` と最大240秒の実行時間を使います。ホスティングで実行時間を確保できない場合は同等のバックグラウンド実行基盤が必要です。

M2/M3 のロールバックは該当コミットを revert し、クラウド生成を無効にします。Supabase のジョブ、バケット、合成画像は既存の下書きで参照されるため、バックアップと利用状況を確認してから削除してください。
