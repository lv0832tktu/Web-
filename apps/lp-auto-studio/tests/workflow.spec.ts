import { unzipSync, strFromU8 } from 'fflate'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('orchestrates all roles, performs real browser QA and restores the delivery after reload', async ({page})=>{
 test.setTimeout(100_000)
 await page.route('**/api/research',route=>route.fulfill({json:{candidates:[],references:[],errors:[],facts:[{
  field:'price',value:'99,999円',source:'https://example.com/',retrievedAt:new Date().toISOString(),status:'needs-confirmation',confidence:.5,
 }]}}))
 await page.goto('/')
 await page.getByRole('button',{name:'制作フロー',exact:true}).click()
 const dialog=page.getByRole('dialog')
 await dialog.getByLabel('商品名',{exact:true}).fill('海鳴り珈琲')
 await dialog.getByRole('button',{name:'制作を開始',exact:true}).click()
 await expect(dialog.getByText(/進捗 13 \/ 13/)).toBeVisible({timeout:85_000})
 const download=page.waitForEvent('download')
 await dialog.getByRole('button',{name:'納品 ZIP を保存'}).click()
 const file=await download
 expect(file.suggestedFilename()).toBe('lp-auto-studio-delivery.zip')
 const archive=unzipSync(await readFile((await file.path())!))
 expect(strFromU8(archive['index.html'])).not.toContain('99,999円')
 expect(strFromU8(archive['manifest.json'])).not.toContain('99,999円')
 expect(archive['quality-report.json']).toBeDefined()
 await page.reload()
 await page.getByRole('button',{name:'制作フロー',exact:true}).click()
 await expect(dialog.getByText(/進捗 13 \/ 13/)).toBeVisible()
 await expect(dialog.getByRole('button',{name:'納品 ZIP を保存'})).toBeVisible()
})

test('approval mode waits and a failed step can be rerun in isolation',async ({page})=>{
 let calls=0
 await page.route('**/api/research',route=>{
  calls++
  return calls===1?route.fulfill({status:503,json:{error:'fixture unavailable'}}):route.fulfill({json:{candidates:[],references:[],errors:[],facts:[]}})
 })
 await page.goto('/')
 await page.getByRole('button',{name:'制作フロー',exact:true}).click()
 const dialog=page.getByRole('dialog')
 await dialog.getByLabel('制作モード').selectOption('approval')
 await dialog.getByRole('button',{name:'制作を開始',exact:true}).click()
 await expect(dialog.getByText(/進捗 0 \/ 13/)).toBeVisible()
 await dialog.getByRole('button',{name:'中断',exact:true}).click()
 await expect(dialog.getByRole('status').filter({hasText:'中断中'})).toBeVisible()
 await page.reload()
 await page.getByRole('button',{name:'制作フロー',exact:true}).click()
 await expect(dialog.getByText(/進捗 0 \/ 13/)).toBeVisible()
 const advance=dialog.getByRole('button',{name:'この工程を承認して実行'})
 for(const count of [1,2]){
  await advance.click()
  await expect(dialog.getByText(new RegExp('進捗 '+count+' / 13'))).toBeVisible()
 }
 await advance.click()
 await expect(dialog.getByRole('alert')).toHaveText('fixture unavailable')
 const stage=dialog.locator('details').filter({has:page.locator('summary').filter({hasText:/^参考調査 · 失敗$/})})
 await stage.locator('summary').click()
 await stage.getByRole('button',{name:'この工程を再試行'}).click()
 await expect(dialog.getByText(/進捗 3 \/ 13/)).toBeVisible()
 expect(calls).toBe(2)
})

test('auto mode pauses at paid image generation and applies a reviewed result via a mocked provider',async ({page})=>{
 test.setTimeout(60_000)
 let starts=0
 let status='quoted'
 let quote:Record<string,unknown>
 const id='00000000-0000-4000-8000-000000000099'
 const picture=await (await import('node:fs/promises')).readFile('public/studio/terrace.webp')
 await page.route('**/api/research',route=>route.fulfill({json:{candidates:[],references:[],errors:[],facts:[]}}))
 await page.route('**/api/generation?*',route=>{
  const url=new URL(route.request().url())
  if(url.searchParams.has('capabilities'))return route.fulfill({json:{enabled:true,providers:[{id:'openai',model:'fixture',cost:50000}]}})
  if(url.searchParams.get('action')==='quote'){
   const plan=route.request().postDataJSON()
   expect(plan.workflowBudget).toBe(100000)
   quote={id,project_id:plan.projectId,model:'fixture',provider:'openai',estimate:50000,
    plan,prompt:'fixture',created_at:new Date().toISOString(),report:null,failure:null}
   return route.fulfill({json:{...quote,status}})
  }
  if(url.searchParams.get('action')==='start'){
   starts++
   expect(route.request().postData()).toContain('\r\nyes\r\n')
   status='succeeded'
   return route.fulfill({status:202,json:{id,status:'running'}})
  }
  if(url.searchParams.has('image'))return route.fulfill({body:picture,contentType:'image/webp'})
  return route.fulfill({json:{...quote,status,report:status==='succeeded'?{
   width:960,height:1280,bytes:picture.length,brightness:120,contrast:40,entropy:4,warnings:[],sha256:'a'.repeat(64),productComposite:false,
  }:null}})
 })
 await page.goto('/')
 await page.getByRole('button',{name:'リサーチと企画',exact:true}).click()
 const dialog=page.getByRole('dialog')
 await dialog.getByRole('textbox',{name:'商品名',exact:true}).fill('海鳴り珈琲')
 await dialog.getByRole('button',{name:'企画案を作る'}).click()
 await dialog.getByRole('button',{name:'企画と構成を承認'}).click()
 await dialog.getByRole('button',{name:'閉じる'}).click()
 await page.getByRole('button',{name:'制作フロー',exact:true}).click()
 await dialog.getByLabel('クラウド画像の予算上限（USD）').fill('0.10')
 await dialog.getByRole('button',{name:'制作を開始',exact:true}).click()
 await expect(dialog.getByText('画像制作 · 確認待ち',{exact:true})).toBeVisible()
 await dialog.getByLabel('Supabase セッショントークン').fill('fixture')
 await dialog.getByRole('button',{name:'画像1枚の見積もり'}).click()
 const pay=dialog.getByRole('button',{name:'承認して1枚を生成'})
 await expect(pay).toBeDisabled()
 expect(starts).toBe(0)
 await dialog.getByRole('checkbox',{name:'この見積もりを承認する'}).check()
 await pay.click()
 await dialog.getByRole('button',{name:'実行状況を更新'}).click()
 await dialog.getByRole('button',{name:'生成画像を確認'}).click()
 await expect(dialog.getByRole('img',{name:'掲載前の生成候補'})).toBeVisible()
 await dialog.getByLabel('生成画像の代替テキスト').fill('夕暮れ')
 await dialog.getByLabel('素材の利用条件').fill('fixture')
 await dialog.getByRole('checkbox',{name:'掲載内容・権利を確認した'}).check()
 await dialog.getByRole('button',{name:'確認済みの画像を適用'}).click()
 await expect(dialog.getByRole('img',{name:'掲載前の生成候補'})).toHaveCount(0)
 expect(starts).toBe(1)
})
