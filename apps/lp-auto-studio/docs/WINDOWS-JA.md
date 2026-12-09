# WindowsでLP Auto Studioを始める

Windows 10／11の64ビット版、Git for Windows、Node.js 22.12以降を使います。Node.jsはLTS版を選べます。通常の編集、画像合成、納品には専用GPUもクラウドAPIキーも不要です。以下はPowerShellで実行します。

## 1. インストール

```powershell
git clone --branch feat/lp-auto-studio-engine --single-branch https://github.com/lv0832tktu/Web-.git
Set-Location .\Web-\apps\lp-auto-studio
node --version
npm.cmd ci
Copy-Item .env.example .env.local
```

すでに取得済みの場合は、該当ブランチの `apps/lp-auto-studio` に移動し、既存の `.env.local` を保存して使います。PowerShellの実行ポリシーに抵触しにくいよう、コマンドは `npm.cmd` と `npx.cmd` で実行します。

## 2. 起動

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

[http://localhost:3000/](http://localhost:3000/) を開きます。停止はPowerShellで **Ctrl+C** です。初期画面には架空カフェが表示されます。下書きを再開する際は同じブラウザープロファイル・URLを使用してください。

## 3. 品質検査・スクリーンショットを有効にする

```powershell
npx.cmd playwright install chromium
```

`.env.local` の `STUDIO_DELIVERY_ENABLED` を `true` にしてスタジオを再起動します。Playwrightがブラウザーを見つけられないときは `STUDIO_CHROMIUM` にインストール済みChromiumの実行ファイルの絶対パスを設定します。編集、基本のZIP、ローカル下書きはこの設定なしで利用できます。

動作確認は `npm.cmd run typecheck`、`npm.cmd test`、`npm.cmd run build`、`npm.cmd run test:e2e` の順です。ブラウザーテストは通常の編集サーバーとは別のポート3151を使用します。8 GBメモリのPCでは、一度の品質検査または書き出しが完了してから次を実行すると、複数のブラウザーワーカーの同時起動を避けられます。

- [初心者向け操作マニュアル](USER-GUIDE-JA.md)
- [API設定と費用](API-SETUP-JA.md)
