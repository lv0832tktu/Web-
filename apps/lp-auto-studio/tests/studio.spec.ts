import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import path from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { unzipSync, strFromU8 } from 'fflate'

test('edits, saves, recovers and exports an independent sales page', async ({ page }, info) => {
  const failures: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  const preview = page.frameLocator('iframe[title="ページプレビュー"]')
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText(/夕日に/)
  await expect.poll(() => preview.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(960)
  await page.screenshot({ path: info.outputPath('studio-desktop.png') })
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(axe.violations.map(item => item.id)).toEqual([])

  await page.getByRole('button', { name: '新規プロジェクト' }).click()
  await page.getByLabel('プロジェクト名').fill('テスト販売ページ')
  await page.getByRole('radio', { name: '販売 LP' }).check()
  await page.getByRole('button', { name: '作成する' }).click()
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText('テスト販売ページ')

  await preview.getByRole('heading', { level: 1 }).dblclick()
  await preview.locator('[contenteditable="plaintext-only"]').fill('商品を手に取る')
  await preview.locator('[contenteditable="plaintext-only"]').press('Control+Enter')
  await expect(page.getByRole('textbox', { name: '見出し', exact: true })).toHaveValue('商品を手に取る')
  await page.getByRole('button', { name: '元に戻す' }).click()
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText('テスト販売ページ')
  await page.getByRole('button', { name: 'やり直す' }).click()
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText('商品を手に取る')

  await page.locator('summary').filter({ hasText: /^画像$/ }).click()
  await page.getByLabel('利用許諾・出典メモ').fill('既存制作素材、テスト利用')
  await page.getByLabel('画像をアップロード').setInputFiles(path.resolve('public/studio/terrace.webp'))
  await page.getByLabel('代替テキスト').fill('夕暮れの海')
  await page.getByLabel('代替テキスト').press('Tab')
  await expect(preview.getByRole('img', { name: '夕暮れの海' })).toBeVisible()

  await page.getByRole('button', { name: 'セクションを追加' }).click()
  await page.getByRole('button', { name: '使い方 商品・特長' }).click()
  await page.getByRole('textbox', { name: '見出し', exact: true }).fill('ご利用方法')
  await page.getByRole('textbox', { name: '見出し', exact: true }).press('Tab')
  await page.getByRole('button', { name: '上へ移動' }).click()
  await expect(page.locator('.outline-select').nth(1)).toHaveText('使い方')
  const handle = page.getByRole('button', { name: '使い方を並べ替え' })
  await handle.press('Space')
  await expect(handle).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => handle.evaluate(button => button.closest('li')?.style.transform)).toMatch(/^translate3d/)
  await page.keyboard.press('Space')
  await expect(page.locator('.outline-select').nth(2)).toHaveText('使い方')
  await page.getByRole('button', { name: '複製' }).click()
  await page.getByRole('button', { name: '非表示にする' }).click()
  await expect(preview.getByRole('heading', { name: 'ご利用方法' })).toHaveCount(1)
  await page.getByRole('button', { name: '削除', exact: true }).click()
  await expect(page.locator('.save-status')).toContainText('保存済み')
  await page.reload()
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText('商品を手に取る')
  await expect(preview.getByRole('heading', { name: 'ご利用方法' })).toBeVisible()
  await page.getByRole('button', { name: '保存履歴' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /復元/ }).first()).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: /復元/ }).first().click()
  await expect(page.locator('.outline-select').filter({ hasText: '使い方' })).toHaveCount(2)
  await page.getByRole('button', { name: '元に戻す' }).click()

  await page.getByRole('button', { name: 'タブレット' }).click()
  await expect.poll(() => preview.locator('html').evaluate(html => html.ownerDocument.defaultView?.innerWidth)).toBe(768)
  await page.getByRole('button', { name: 'モバイル' }).click()
  await expect.poll(() => preview.locator('html').evaluate(html => html.ownerDocument.defaultView?.innerWidth)).toBe(375)
  await expect(preview.getByRole('img', { name: '夕暮れの海' })).toBeVisible()

  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '書き出し', exact: true }).click()
  const zip = await downloaded
  const archive = unzipSync(await readFile((await zip.path())!))
  expect(strFromU8(archive['index.html'])).toContain('商品を手に取る')
  expect(JSON.parse(strFromU8(archive['manifest.json'])).assets[0].license).toBe('既存制作素材、テスト利用')
  const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp' }
  const site = createServer((request, response) => {
    const name = request.url?.slice(1) || 'index.html'
    const bytes = archive[name]
    if (!(bytes instanceof Uint8Array)) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': mime[path.extname(name)] ?? 'application/octet-stream' }).end(bytes)
  })
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  try {
    const address = site.address()
    if (!address || typeof address === 'string') throw new Error('Static site did not start')
    await page.goto(`http://127.0.0.1:${address.port}/`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('商品を手に取る')
    await expect.poll(() => page.getByRole('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(960)
    await page.screenshot({ path: info.outputPath('export-desktop.png'), fullPage: true })
    await page.setViewportSize({ width: 375, height: 812 })
    await expect.poll(() => page.locator('body').evaluate(body => body.scrollWidth)).toBe(375)
    await page.screenshot({ path: info.outputPath('export-mobile.png'), fullPage: true })
  } finally {
    site.close()
  }
  expect(failures).toEqual([])
})

test('mobile editing layout fits 375px and opens the saved brand project', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const preview = page.frameLocator('iframe[title="ページプレビュー"]')
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText(/夕日に/)
  await expect(page.getByRole('button', { name: 'モバイル' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => page.locator('body').evaluate(body => body.scrollWidth)).toBe(375)
  await expect.poll(() => preview.locator('html').evaluate(html => html.scrollWidth)).toBe(375)
  await expect.poll(() => preview.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(960)
  await page.screenshot({ path: info.outputPath('studio-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: '海鳴り珈琲' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '海鳴り珈琲 ブランドサイト' }).click()
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText(/夕日に/)
})
