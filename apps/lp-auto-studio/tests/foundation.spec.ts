import { expect, test } from '@playwright/test'

test('studio boots without external credentials', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'LP Auto Studio' })).toBeVisible()
  expect((await request.get('/api/projects')).status()).toBe(401)
})
