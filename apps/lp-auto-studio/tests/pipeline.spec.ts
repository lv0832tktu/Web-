import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('uses a source ledger, manual facts, approved plan and no-key fallback', async ({ page, request }, info) => {
  const collected = {
    field: 'name', value: '山の茶', source: 'https://store.example.org/tea',
    confidence: .9, status: 'needs-confirmation', retrievedAt: new Date().toISOString(),
  }
  await page.route('**/api/research', async route => route.fulfill({ json: {
    facts: [collected], errors: [], candidates: [],
    references: [{
      url: 'https://design.example.org/lp', retrievedAt: collected.retrievedAt,
      blocks: ['section / hero', 'section / faq'], palette: ['#127344'],
      typography: ['font-family: serif'], spacing: ['gap: 32px'], media: { images: 6, videos: 0, landscape: 5, portrait: 1, square: 0 }, ctas: 2,
    }],
  } }))
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.getByRole('button', { name: 'リサーチと企画' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '商品名', exact: true }).fill('山のハーブ茶')
  await dialog.getByRole('textbox', { name: '商品 URL', exact: true }).fill(collected.source)
  await dialog.getByRole('button', { name: '公開情報を収集' }).click()
  await expect(dialog.getByText('商品名 · 要確認 · 90%')).toBeVisible()
  await dialog.getByRole('button', { name: '出典を確認した' }).click()
  await dialog.getByText('商品情報を手入力', { exact: true }).click()
  await dialog.getByRole('textbox', { name: '内容' }).fill('香りを楽しむ、山の茶。')
  await dialog.getByRole('button', { name: '情報を追加' }).click()
  await dialog.getByRole('button', { name: '確認済みの商品名・説明をヒーローに反映' }).click()
  await dialog.getByRole('button', { name: '企画案を作る' }).click()
  await expect(dialog.getByRole('button', { name: 'ページ構成に反映' })).toHaveCount(0)
  await dialog.getByRole('button', { name: '企画と構成を承認' }).click()
  await dialog.getByRole('button', { name: 'ページ構成に反映' }).click()
  await page.screenshot({ path: info.outputPath('research-mobile.png') })
  await dialog.getByRole('button', { name: '閉じる' }).click()
  const frame = page.frameLocator('iframe[title="ページプレビュー"]')
  await expect(frame.getByRole('heading', { level: 1 })).toHaveText('山の茶')
  await expect(frame.getByText('香りを楽しむ、山の茶。')).toBeVisible()
  await page.getByRole('button', { name: 'このセクションの画像を生成' }).click()
  await expect(page.getByRole('dialog').getByText(/クラウド画像生成は未設定/)).toBeVisible()
  expect((await request.post('/api/generation?action=quote', { data: {} })).status()).toBe(401)
})

test('renders a quote, waits for explicit consent, and requires visual approval before applying', async ({ page }, info) => {
  const image = await readFile('public/studio/terrace.webp')
  let starts = 0
  let quote: Record<string, unknown>
  let quotedPlan: Record<string, unknown>
  await page.route('**/api/generation?*', async route => {
    const url = new URL(route.request().url())
    const params = url.searchParams
    if (params.has('capabilities')) return route.fulfill({ json: {
      enabled: true, providers: [{ id: 'openai', model: 'gpt-image-preview-fixture', edit: true, cost: 50000 }],
    } })
    if (params.get('action') === 'quote') {
      quotedPlan = route.request().postDataJSON()
      quote = {
        id: '00000000-0000-4000-8000-000000000012', project_id: quotedPlan.projectId,
        plan: quotedPlan, status: 'quoted', model: 'gpt-image-preview-fixture', provider: 'openai', estimate: 50000,
        prompt: 'fixture prompt', created_at: new Date().toISOString(), report: null, failure: null,
      }
      return route.fulfill({ json: quote })
    }
    if (params.get('action') === 'start') {
      starts++
      expect(route.request().postData()).toContain('\r\nyes\r\n')
      expect(route.request().postData()).toContain('\r\n50000\r\n')
      return route.fulfill({ status: 202, json: { status: 'running' } })
    }
    if (params.has('image')) return route.fulfill({ contentType: 'image/webp', body: image })
    return route.fulfill({ json: {
      ...quote, status: 'succeeded', report: {
        width: 960, height: 1280, bytes: image.length, brightness: 120, contrast: 52, entropy: 7, warnings: [],
        sha256: 'a'.repeat(64), productComposite: false,
      },
    } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'リサーチと企画' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '商品名', exact: true }).fill('海鳴り珈琲')
  await dialog.getByRole('button', { name: '企画案を作る' }).click()
  await dialog.getByRole('button', { name: '企画と構成を承認' }).click()
  await dialog.getByRole('button', { name: '閉じる' }).click()
  await page.getByRole('button', { name: 'このセクションの画像を生成' }).click()
  await dialog.getByLabel('許可された Supabase セッショントークン').fill('fixture-token')
  await dialog.getByRole('button', { name: '1枚の見積もりを作る' }).click()
  await expect(dialog.getByText(/USD 0.0500/)).toBeVisible()
  const start = dialog.getByRole('button', { name: '承認して生成' })
  await expect(start).toBeDisabled()
  expect(starts).toBe(0)
  await dialog.getByRole('checkbox', { name: /この見積額/ }).check()
  await start.click()
  await expect(dialog.getByRole('img', { name: '生成候補の確認画像' })).toBeVisible({ timeout: 8000 })
  expect(starts).toBe(1)
  await page.screenshot({ path: info.outputPath('generation-desktop.png') })
  const use = dialog.getByRole('button', { name: '承認してセクションに適用' })
  await expect(use).toBeDisabled()
  await dialog.getByRole('textbox', { name: '生成画像の代替テキスト' }).fill('確認済みの夕景')
  await dialog.getByRole('textbox', { name: '素材の利用条件・出典メモ' }).fill('テスト素材')
  await dialog.getByRole('checkbox', { name: /目視確認した/ }).check()
  await use.click()
  await expect(dialog.getByText('承認した画像をセクションに適用しました。')).toBeVisible()
  await dialog.getByRole('button', { name: '閉じる' }).click()
  await expect(page.frameLocator('iframe[title="ページプレビュー"]').getByRole('img', { name: '確認済みの夕景' })).toBeVisible()
})
