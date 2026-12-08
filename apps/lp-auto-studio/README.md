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
- M0／M1 のアプリは単一ページの制作、手動アップロード、ローカル下書き、基本 ZIP 出力までを扱います。画像生成、リサーチ、フルページ画像出力、マルチページ、Lighthouse の計測は後続範囲です。画像生成プロバイダーとの通信・費用は発生しません。

## ロールバック

アプリと CI は `apps/lp-auto-studio/` と `.github/workflows/lp-auto-studio-ci.yml` に独立しています。取り消す場合は該当差分を revert します。Supabase に SQL を適用した場合は、テーブルを消す前にデータをバックアップしてください。ローカル保存はブラウザー側に残り、必要に応じてサイトデータ設定から消去できます。
