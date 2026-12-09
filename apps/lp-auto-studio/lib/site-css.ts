export const siteCss = `
*{box-sizing:border-box}html{color-scheme:light}
body{margin:0;background:var(--c-bg);color:var(--c-text);font:16px/1.8 system-ui,"Hiragino Kaku Gothic ProN",sans-serif;overflow-wrap:anywhere}
a{color:inherit}a:focus-visible,summary:focus-visible,video:focus-visible{outline:3px solid currentColor;outline-offset:4px}
.site-nav{padding:16px clamp(24px,6vw,88px);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
header{border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent)}
footer{border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.site-nav nav{display:flex;gap:16px;flex-wrap:wrap}
.site-nav a{display:inline-flex;align-items:center;min-height:44px;text-underline-offset:4px}
.site-nav img{width:auto;max-width:120px;max-height:64px}.wordmark{font-weight:700;letter-spacing:.08em}
.block{padding-block:var(--block-space,clamp(48px,8vw,112px));padding-inline:clamp(24px,6vw,88px)}
.tone-surface{background:var(--c-surface)}.tone-primary{background:var(--c-primary);color:var(--c-on-primary)}
.space-compact{--block-space:clamp(24px,4vw,48px)}.space-airy{--block-space:clamp(64px,12vw,144px)}
.inner{max-width:1200px;margin:auto}.copy{min-width:0}
.center .copy{margin-inline:auto;max-width:760px;text-align:center}
.split .inner,.reverse .inner{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:clamp(32px,6vw,96px)}
.reverse .media{order:-1}
h1,h2{font-family:var(--font-head);font-weight:600;line-height:1.13;letter-spacing:-.035em;text-wrap:balance;white-space:pre-line;margin:0}
h1{font-size:calc(clamp(2.5rem,6.5vw,6rem) * var(--head-scale,1))}h2{font-size:calc(clamp(2rem,4.5vw,4.5rem) * var(--head-scale,1))}
.block{font-size:var(--body-size,16px)}
p{white-space:pre-line;margin:16px 0 0}
.eyebrow{font-size:.875rem;letter-spacing:.18em;font-weight:700;margin:0 0 20px}
.cta-link{background:var(--c-accent);color:var(--c-on-accent);display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:8px 24px;border-radius:4px;text-decoration:none;font-weight:700;margin-top:24px}
.tone-primary .cta-link{border:1px solid currentColor}
.media{margin:0;min-width:0}.center .media{max-width:720px;margin:40px auto 0}
.media img,.media video{display:block;width:100%;height:auto;background:var(--c-surface)}
.split img,.reverse img{aspect-ratio:5 / 6;height:auto}
.hero.split,.hero.reverse{padding-block:clamp(32px,5vw,80px)}
.hero .media{box-shadow:0 16px 40px color-mix(in srgb,var(--c-text) 13%,transparent)}
.entries{margin:40px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:24px;list-style-position:inside}
.entries li,.entries div{border-top:1px solid color-mix(in srgb,currentColor 35%,transparent);padding-top:16px}
.entries p,.entries dd{margin:8px 0 0;white-space:pre-line}.entries h3,.entries dt{margin:0;font-weight:700}
.faq{max-width:760px;margin:32px auto 0}.faq details{border-top:1px solid color-mix(in srgb,currentColor 35%,transparent)}
.faq summary{cursor:pointer;padding:12px 0;min-height:44px;font-weight:700}.faq p{margin:0 0 16px}
.comparison{width:100%;border-collapse:collapse;margin-top:32px}.comparison th,.comparison td{border-bottom:1px solid color-mix(in srgb,currentColor 35%,transparent);text-align:left;padding:12px;white-space:pre-line}
.sources{display:flex;flex-wrap:wrap;gap:16px;margin:24px 0 0;padding:0;list-style:none}.sources a{display:inline-flex;align-items:center;min-height:44px}
.feature .inner{display:grid;gap:24px}.feature .copy{max-width:850px}.feature .media{width:100%}.feature img{max-height:70vh;aspect-ratio:16/9}
.page-title{max-width:1200px;margin:0 auto;padding:clamp(24px,6vw,80px)}
.skip-link{position:absolute;top:8px;left:8px;z-index:10;transform:translateY(-200%);background:var(--c-bg);color:var(--c-text);padding:12px}.skip-link:focus{transform:none}
.stage-toggle{display:block;justify-self:start;margin:16px 0 0;padding:12px 18px;min-height:44px;background:var(--c-bg);color:var(--c-text);border:1px solid currentColor;border-radius:4px;cursor:pointer}
.media img[hidden]{display:none}.site-stage{width:100%;height:clamp(220px,48vw,480px);display:block;background:var(--c-surface)}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important}}
@media(max-width:640px){.split .inner,.reverse .inner{grid-template-columns:1fr}.reverse .media{order:0}.split img,.reverse img{aspect-ratio:4 / 3}}

/* Art direction changes the section structure while preserving editor markup. */
[data-direction] .site-nav{padding-inline:clamp(20px,6vw,96px)}
[data-direction] .page-title{letter-spacing:-.035em}
[data-direction] .cta-link{border-radius:1px}
[data-direction] h1,[data-direction] h2{font-kerning:normal;font-feature-settings:"palt";text-spacing-trim:trim-start;text-wrap:balance}
[data-type-pair="serif"] h1,[data-type-pair="serif"] h2,
[data-type-pair="mixed"] h1,[data-type-pair="mixed"] h2{font-family:"Yu Mincho","Hiragino Mincho ProN","Noto Serif CJK JP",Georgia,serif;font-weight:600}
[data-type-pair="mixed"] .eyebrow,[data-type-pair="mixed"] .wordmark{font-family:system-ui,sans-serif;letter-spacing:.14em}
[data-type-pair="sans"] h1,[data-type-pair="sans"] h2{font-family:"Hiragino Sans","Yu Gothic","Noto Sans CJK JP",system-ui,sans-serif;font-weight:660}
[data-direction] [data-vertical]{writing-mode:vertical-rl;text-orientation:mixed;letter-spacing:.03em;line-height:1.35;inline-size:clamp(220px,38svh,330px);width:fit-content;max-width:100%;overflow-wrap:anywhere;text-wrap:wrap;margin-inline:0;font-feature-settings:"vpal","vert"}
[data-direction] .block h1[data-vertical],[data-direction] .block h2[data-vertical]{font-size:clamp(1.8rem,3.8vw,3.3rem)}
[data-direction] .block:not(.hero) h2{font-size:calc(clamp(1.7rem,3.5vw,3.65rem) * var(--head-scale,1))}
[data-direction] .eyebrow{max-width:38rem}
[data-direction] .copy p:not(.eyebrow){max-inline-size:35em}
[data-direction] .center .copy p{margin-inline:auto}
[data-direction] [data-layout]{isolation:isolate}
[data-direction] [data-layout] .inner{max-width:1280px}
[data-direction] [data-layout] .media{order:0}
[data-rhythm="quiet"] [data-layout]{padding-block:clamp(40px,6vw,96px)}
[data-rhythm="modular"] [data-layout]{padding-block:clamp(32px,5vw,72px)}
[data-rhythm="expansive"] [data-layout]{padding-block:clamp(64px,9vw,140px)}
[data-direction] [data-layout].space-compact{padding-block:clamp(28px,4vw,56px)}
[data-direction] [data-layout].space-airy{padding-block:clamp(60px,8vw,134px)}
[data-direction] [data-layout="column"] .inner,
[data-direction] [data-layout="frame"] .inner,
[data-direction] [data-layout="rail"] .inner{display:block}
[data-direction] [data-layout="column"] .copy{text-align:start;max-inline-size:56rem;margin-inline:0}
[data-direction] [data-layout="column"] .media{margin:2.25rem 0 0 auto;width:min(100%,52rem)}
[data-direction] [data-layout="frame"] .inner{display:grid;grid-template-columns:minmax(0,1fr);gap:0}
[data-direction] [data-layout="frame"] .copy{margin-inline:auto;text-align:center;padding:0 0 clamp(28px,6vw,68px)}
[data-direction] [data-layout="frame"] .media{max-width:none;width:100%;margin:0}
[data-direction] [data-layout="frame"] .media img{aspect-ratio:16/8;height:auto}
[data-direction] [data-layout="rail"] .copy{margin-inline:0;text-align:start;max-inline-size:57rem}
[data-direction] .hero[data-layout="rail"]:has(.media) .inner{display:grid;grid-template-columns:minmax(0,6fr) minmax(0,4fr);align-items:start;gap:clamp(32px,7vw,112px)}
[data-direction] .hero[data-layout="rail"] .media{margin:0;max-width:none}
[data-direction] .hero[data-layout="rail"] img{aspect-ratio:1;height:auto}
[data-direction] [data-layout="rail"] .media{margin:24px 0 0;max-inline-size:650px}
[data-direction] [data-layout="rail"] .entries{display:block;max-inline-size:1040px;margin-inline:auto}
[data-direction] [data-layout="rail"] .entries li,[data-direction] [data-layout="rail"] .entries div{padding-block:clamp(14px,2.4vw,28px)}
[data-direction] [data-layout="rail"] .entries div{display:grid;grid-template-columns:minmax(7rem,1fr) minmax(0,3fr);gap:16px}
[data-direction] [data-layout="spread"]:has(.media) .inner,
[data-direction] [data-layout="inset"]:has(.media) .inner{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(24px,5vw,88px);align-items:center}
@media(min-width:701px){
  [data-direction] :is([data-layout="spread"],[data-layout="inset"])[data-align="left"]:has(.media) .inner{grid-template-columns:minmax(0,7fr) minmax(0,5fr)}
  [data-direction] :is([data-layout="spread"],[data-layout="inset"],[data-layout="rail"])[data-align="left"] .media{order:-1}
  [data-direction] .hero[data-layout="frame"].space-airy{padding-block-start:clamp(36px,4.6vw,72px)}
  [data-direction] .hero[data-layout="frame"] .copy{padding-block-end:clamp(24px,3vw,48px)}
  [data-direction] .hero[data-layout="frame"] .copy h1:not([data-vertical]){font-size:calc(clamp(2.4rem,4.7vw,4.75rem) * var(--head-scale,1))}
}
[data-direction] [data-layout="spread"]:has(.media) .copy,
[data-direction] [data-layout="inset"]:has(.media) .copy{margin:0;text-align:start}
[data-direction] [data-layout="spread"] .media,[data-direction] [data-layout="inset"] .media{margin:0;width:100%;max-width:none}
[data-direction] [data-layout="spread"] img{aspect-ratio:5/6;height:auto}
[data-direction] [data-layout="inset"] img{aspect-ratio:7/6;height:auto}
@supports(font-size:1cqi){
  [data-direction] [data-layout="spread"]:has(.media) .copy,
  [data-direction] [data-layout="inset"]:has(.media) .copy,
  [data-direction] .hero[data-layout="rail"]:has(.media) .copy{container-type:inline-size}
  [data-direction] :is([data-layout="spread"],[data-layout="inset"],.hero[data-layout="rail"]):has(.media) .copy h1:not([data-vertical]){font-size:min(calc(clamp(2.5rem,6.5vw,6rem) * var(--head-scale,1)),max(2rem,14cqi))}
}
[data-direction] [data-layout="inset"]:has(.media) .copy{position:relative;z-index:1;background:var(--inset-bg,var(--c-bg));padding:clamp(18px,3vw,48px)}
[data-direction] [data-layout="inset"]:has(.media):not([data-align="left"]) .copy{margin-inline-end:clamp(-128px,-8vw,-48px)}
[data-direction] [data-layout="inset"]:has(.media)[data-align="left"] .copy{margin-inline-start:clamp(-128px,-8vw,-48px)}
[data-direction] [data-layout="column"][data-align="left"] .media{margin-inline:0 auto}
[data-direction] .hero[data-layout="column"] .media img{aspect-ratio:16/10}
[data-direction] .hero[data-layout][data-align="full"]:has(.media) .inner{grid-template-columns:minmax(0,1fr)}
[data-direction] [data-layout][data-align="full"] .media{max-width:none;width:100%;margin-inline:0}
[data-direction] [data-layout][data-image-style="full"] img{aspect-ratio:16/9}
[data-direction] .hero[data-layout="inset"][data-align="full"]:has(.media) .copy{margin:0;padding-inline:0}
[data-direction] [data-image-style="border"] .media{border:1px solid currentColor;padding:clamp(8px,1.4vw,22px)}
[data-direction] .tone-surface{--inset-bg:var(--c-surface)}
[data-direction] .tone-primary{--inset-bg:var(--c-primary)}
[data-direction] .hero .media,[data-direction] .hero img{box-shadow:none}
[data-direction] [data-layout] .sources{max-width:1280px;margin-inline:auto}
@media(max-width:700px){
  [data-direction] [data-layout="inset"]:has(.media) .inner,[data-direction] [data-layout="spread"]:has(.media) .inner,
  [data-direction] [data-layout][data-align="left"]:has(.media) .inner,
  [data-direction] .hero[data-layout="rail"]:has(.media) .inner{grid-template-columns:minmax(0,1fr);gap:24px}
  [data-direction] [data-layout] .media,[data-direction] [data-layout][data-align="left"] .media{order:0}
  [data-direction] [data-layout="inset"]:has(.media):not([data-align="left"]) .copy,
  [data-direction] [data-layout="inset"]:has(.media)[data-align="left"] .copy{margin-inline:0;padding:0}
  [data-direction] .hero[data-layout="inset"]:has(.media) .inner{display:flex;flex-direction:column;gap:0;align-items:stretch}
  [data-direction] .hero[data-layout="inset"]:has(.media) .inner .copy{width:calc(100% - 18px);padding:12px 12px 21px 0;margin:0 0 -14px;background:var(--inset-bg,var(--c-bg))}
  [data-direction] .hero[data-layout="inset"] .media{width:calc(100% - 12px);margin-left:auto}
  [data-direction] .hero[data-layout="column"] .media{width:90%;margin-inline-start:auto}
  [data-direction] [data-layout="spread"] img{aspect-ratio:5/6}
  [data-direction] [data-layout="inset"] img{aspect-ratio:7/6}
  [data-direction] [data-layout="column"] img{aspect-ratio:4/3}
  [data-direction] [data-layout="rail"] img{aspect-ratio:1}
  [data-direction] [data-layout="frame"] img{aspect-ratio:16/9}
  [data-direction] [data-layout="rail"] .entries div{grid-template-columns:minmax(0,1fr);gap:4px}
  [data-direction] [data-layout] img[data-orientation="portrait"]{aspect-ratio:4/5}
  [data-direction] [data-layout] .copy:has([data-vertical]){display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:12px}
  [data-direction] [data-layout] .copy:has([data-vertical]) .eyebrow{grid-column:1/-1}
  [data-direction] [data-layout] .copy:has([data-vertical]) [data-vertical]{grid-column:2;grid-row:span 3;inline-size:clamp(10rem,48vw,16rem);margin:0 auto;align-self:start;font-size:clamp(1.65rem,7vw,2.6rem)}
  [data-direction] [data-layout] .copy:has([data-vertical]) p:not(.eyebrow),[data-direction] [data-layout] .copy:has([data-vertical]) .cta-link{grid-column:1;margin-inline:0}
}
`

export const editingCss = `
[data-section]{cursor:default}[data-section][data-selected]{outline:2px solid #38776a;outline-offset:-2px}
[data-edit][contenteditable="plaintext-only"]{outline:2px dashed #38776a;outline-offset:3px;cursor:text}
`
