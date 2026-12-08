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
`

export const editingCss = `
[data-section]{cursor:default}[data-section][data-selected]{outline:2px solid #38776a;outline-offset:-2px}
[data-edit][contenteditable="plaintext-only"]{outline:2px dashed #38776a;outline-offset:3px;cursor:text}
`
