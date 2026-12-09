# LP Auto Studio M9 納品と最終検証

全5案件は架空の制作デモです。ページ内に表示し、注文・問い合わせフォーム、実在者のレビュー、販売実績、効能の主張は掲載していません。各デモのCGはリポジトリ内のBlenderスクリプトで制作し、第三者の写真、ロゴ、商品説明を使用していません。スタジオの利用およびサンプルの再書き出しにはBlenderや生成AIの契約は不要です。

## サンプル

ページ全体を縦長で撮影しました。ブランドサイトの下層ページも各フォルダーに収録しています。ZIPを展開して静的HTTPサーバーから開くと、LP Auto Studioを起動せずに確認できます。展開・起動方法は[操作マニュアル](../../apps/lp-auto-studio/docs/USER-GUIDE-JA.md)の最終手順を参照してください。

| 検証案件 | 採用構図・意図 | PC・スマートフォン・静的サイト |
| --- | --- | --- |
| 高級スキンケア公式サイト **KASANE / 重ね** | 見開き。琥珀の輪郭と明朝の縦組み。器のストーリーから素材情報へ | [PC](01-kasane/index-desktop.webp) · [スマートフォン](01-kasane/index-mobile.webp) · [ZIP](01-kasane/site.zip) |
| 縦長美容液LP **LUOME / 露面** | 額装。寒色の写真と文字の重なり。使用イメージから購入前のFAQへ | [PC](02-luome/index-desktop.webp) · [スマートフォン](02-luome/index-mobile.webp) · [ZIP](02-luome/site.zip) |
| サプリメントLP **Grain Note / 粒のノート** | 情報の二軸。容器と表示情報。購入前の確認事項を優先 | [PC](03-grain-note/index-desktop.webp) · [スマートフォン](03-grain-note/index-mobile.webp) · [ZIP](03-grain-note/site.zip) |
| コーポレートサイト **間割設計室** | 一列。大きな見出しから建築模型へ。事業と相談準備を分ける | [PC](04-mawari/index-desktop.webp) · [スマートフォン](04-mawari/index-mobile.webp) · [ZIP](04-mawari/site.zip) |
| サービス紹介 **ORBITE / オービット** | 大判。暗い紙面上の立体作品と明朝の導入。制作の流れへ | [PC](05-orbite/index-desktop.webp) · [スマートフォン](05-orbite/index-mobile.webp) · [ZIP](05-orbite/site.zip) |

[PCのファーストビュー比較](compare-desktop.jpg) · [スマートフォンのファーストビュー比較](compare-mobile.jpg)

各フォルダーの `design.json` は3つの候補とスコア、`quality-report.json` は3画面幅の測定値と検査結果です。レポートの `files` は元の納品ZIPの撮影一覧です。この納品フォルダーでは静的サイトのZIPと、別置きの閲覧用WebPにまとめました。スタジオの納品機能では全体PNG、WebP、セクション別PNGも出力できます。

## 手順と検証記録

- [Windowsでの導入](../../apps/lp-auto-studio/docs/WINDOWS-JA.md)
- [初心者向け日本語マニュアル](../../apps/lp-auto-studio/docs/USER-GUIDE-JA.md)
- [API設定と無料・有料の機能一覧](../../apps/lp-auto-studio/docs/API-SETUP-JA.md)
- [テスト結果・確認範囲・既知の課題](TEST-RESULTS.md)
- [スタジオのソースコード](../../apps/lp-auto-studio) と [デモの再現テスト](../../apps/lp-auto-studio/tests/m9.spec.ts)
