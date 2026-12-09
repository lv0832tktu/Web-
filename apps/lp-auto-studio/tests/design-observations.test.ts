import { describe, expect, test } from 'vitest'
import { extractPage } from '../lib/research/extract'
import { referenceSchema, researchSchema, emptyResearch } from '../lib/research/schema'
import { designAspectLabels, type DesignAspect } from '../lib/design/observation-schema'
import { observePhotoPixels } from '../lib/design/photo'

describe('M6 reference evidence', () => {
  test('parses nested CSS declarations without treating comments, selectors or asset fragments as palette colors', () => {
    const html = `
      <header><nav><a href="#catalog">ナビゲーション</a></nav></header>
      <main>
        <section class="hero"><h1>流用禁止の固有コピー</h1><img alt="固有の画像" src="/private-photo.jpg" width="1200" height="800">
          <a class="cta" href="/checkout/acme">注文</a></section>
        <section class="feature" style="padding:4rem"><h2>特徴</h2><a class="button" href="#catalog">見る</a></section>
        <section class="offer"><h2>購入</h2></section>
      </main>
    `
    const styles = `
      /* color:#ffdbfe; animation: nonexistent; */
      #ffffff:focus { outline-width:2px; }
      .hero { background:#111; color:#eee; gap:24px; grid-template-columns:1fr 2fr; }
      .feature { background:url("/photo-black#bad"); color:#eee; gap:24px; }
      @media (min-width:48rem) {
        h1 { color:#111; font-family:"Shippori Mincho",serif; font-size:3rem; writing-mode:vertical-rl; letter-spacing:.08em; }
        p { font-family:"Noto Sans JP",sans-serif; line-height:1.7; }
        img { object-position:right center; box-shadow:0 8px 24px #111; }
      }
      .cta { animation:fade 1s; }
      @keyframes fade { from{opacity:0} to{opacity:1} }
      @media (prefers-reduced-motion:reduce) { .cta { animation:none; } }
    `
    const analysis = extractPage(html, 'https://example.org/reference', styles).analysis
    const parsed = referenceSchema.parse(analysis)
    const signals = new Map(parsed.design?.map(signal => [signal.aspect, signal]))
    expect(signals.size).toBe(Object.keys(designAspectLabels).length)
    const observation = (aspect: DesignAspect) => signals.get(aspect)!
    expect(observation('palette')).toMatchObject({ status: 'observed' })
    expect(observation('palette').detail).toContain('#111111 60%')
    expect(observation('palette').detail).toContain('#eeeeee 40%')
    expect(observation('palette').detail).not.toMatch(/#ffffff|#ffdbfe|#bbaadd/)
    expect(observation('typesetting').detail).toContain('writing-mode: vertical-rl')
    expect(observation('font-pairing').detail).toContain('Shippori Mincho')
    expect(observation('density').detail).toContain('24px×2')
    expect(observation('gaze')).toMatchObject({ status: 'inferred' })
    expect(observation('conversion').detail).toContain('購入・予約の語句候補 1')
    expect(observation('motion').detail).toContain('キーフレーム 1 件')
    expect(JSON.stringify(parsed.design)).not.toMatch(/流用禁止の固有コピー|private-photo|checkout\/acme/)
    expect(researchSchema.safeParse({ ...emptyResearch, references: [parsed] }).success).toBe(true)
  })

  test('reports unavailable CSS and visual data instead of inventing values', () => {
    const parsed = extractPage('<p>plain</p>', 'https://example.org/minimal').analysis
    expect(parsed.design?.find(value => value.aspect === 'lighting')?.status).toBe('unverified')
    expect(parsed.design?.find(value => value.aspect === 'palette')?.status).toBe('unverified')
    expect(parsed.design?.find(value => value.aspect === 'motion')?.status).toBe('unverified')
  })

  test('quantizes visible image areas, measures light, and identifies detail without asserting a product was recognized', () => {
    const rgba = new Uint8ClampedArray(30 * 20 * 4)
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 30; x++) {
        const black = x < 6 && y < 6 && (x + y) % 2 === 0
        const k = (y * 30 + x) * 4
        rgba.set(black ? [16, 16, 16, 255] : [238, 220, 188, 255], k)
      }
    }
    const signals = observePhotoPixels(rgba, 30, 20)
    expect(signals.find(signal => signal.aspect === 'palette')?.detail).toContain('#eedcbc 97%')
    expect(signals.find(signal => signal.aspect === 'composition')?.detail).toContain('横長')
    expect(signals.find(signal => signal.aspect === 'lighting')?.detail).toMatch(/暗部 3%、明部 97%/)
    const placement = signals.find(signal => signal.aspect === 'placement')
    expect(placement?.detail).toContain('同定')
    expect(placement?.status).not.toBe('observed')
    expect(observePhotoPixels(new Uint8ClampedArray(4 * 12), 4, 3)).toEqual([
      { aspect: 'composition', status: 'unverified', detail: '解析可能な不透明画素を取得できません。' },
    ])
  })
})
