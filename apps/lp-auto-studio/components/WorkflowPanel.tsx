'use client'

import { useEffect, useRef, useState } from 'react'
import type { Asset, Project } from '../lib/contracts'
import { useEditor } from '../lib/editor-store'
import { dollars, jobSchema, type Job, type Provider } from '../lib/generation/schema'
import { library } from '../lib/library'
import { saveFile } from '../lib/export'
import { emptyResearch } from '../lib/research/schema'
import { readWorkflow, writeWorkflow, type WorkflowArchive } from '../lib/storage'
import { checked, execute } from '../lib/workflow/execute'
import { newRun, record, reservedCost, saveJob, steps, type Mode, type Step } from '../lib/workflow/model'

const modeLabels={auto:'自動制作',approval:'工程ごとに承認',manual:'手動編集'}
const states={running:'実行中',done:'完了',review:'確認待ち',error:'失敗',paused:'中断'}
const title=(step:Step)=>steps.find(([id])=>id===step)?.[1]??step
const show=(value:unknown)=> value instanceof Blob ? {file:'納品 ZIP',bytes:value.size} : value
type VisualOutput={ids:string[];targets?:string[]; cloud:boolean; providers:{id:Provider;model:string;cost:number}[]}

export function WorkflowPanel({project,update,openResearch,openEditor,apply}:{
 project:Project;update:(change:(current:Project)=>Project)=>void;openResearch:()=>void;openEditor:(id:string)=>void;
 apply:(sectionId:string,file:File,generation:Asset['generation'],alt:string,license:string)=>Promise<void>
}){
 const [archive,setArchive]=useState<WorkflowArchive|null>(null)
 const state=useRef<WorkflowArchive|null>(null)
 const queue=useRef<Promise<void>>(Promise.resolve())
 const controller=useRef<AbortController|null>(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [mode,setMode]=useState<Mode>('auto')
 const [budget,setBudget]=useState('0')
 const [token,setToken]=useState('')
 const [section,setSection]=useState('')
 const [provider,setProvider]=useState<Provider>('openai')
 const [proof,setProof]=useState<{job:Job;image:Blob;url:string}|null>(null)
 const [consent,setConsent]=useState(false)
 const [alt,setAlt]=useState('')
 const [license,setLicense]=useState('')
 const research=project.research??emptyResearch
 const run=archive?.current
 const step=steps[run?.cursor??0]?.[0]
 const visual=run?.entries['visual-assets']?.output as VisualOutput|undefined
 const targets=(visual?.targets??visual?.ids??[]).filter(id=>project.sections[id])
 const activeSection=targets.includes(section)?section:(visual?.ids.find(id=>targets.includes(id))??targets[0])
 const latest=run?.jobs.at(-1)
 const delivery=run?.entries.delivery
 const zip=(delivery?.input as {updatedAt?:string}|undefined)?.updatedAt===project.updatedAt?delivery?.output:undefined
 const pending=run?.jobs.find(job=>job.status==='running'||job.status==='quoted')

 useEffect(()=>{
  let active=true
  void readWorkflow(project.id).then(value=>{
   if(!value||!active)return
   const entries={...value.current.entries}
   for(const key of Object.keys(entries) as Step[]) if(entries[key]?.state==='running') entries[key]={...entries[key]!,state:'paused'}
   const recovered={...value,current:{...value.current,entries,paused:!value.current.finished}}
   state.current=recovered
   setArchive(recovered)
   setMode(recovered.current.mode)
   setBudget(String(recovered.current.budget/1_000_000))
  }).catch(()=>{if(active)setError('制作履歴を読み込めませんでした。')})
  return ()=>{active=false;controller.current?.abort()}
 },[project.id])
 useEffect(()=>()=>{if(proof)URL.revokeObjectURL(proof.url)},[proof])
 function persist(value:WorkflowArchive){
  state.current=value
  setArchive(value)
  const saving=queue.current.catch(()=>{}).then(()=>writeWorkflow(project.id,value))
  queue.current=saving
  return saving
 }
 function change(fn:(value:WorkflowArchive['current'])=>WorkflowArchive['current']){
  if(!state.current) return Promise.reject(new Error('制作を開始してください。'))
  return persist({...state.current,current:fn(state.current.current)})
 }
 async function work(task:()=>Promise<void>){
  setBusy(true);setError('')
  try{await task()}catch(error){setError(error instanceof Error?error.message:'実行できませんでした。')}
  finally{setBusy(false)}
 }
 async function drive(single?:Step, approved=false){
  const abort=new AbortController()
  controller.current=abort
  await change(run=>({...run,paused:false}))
  try {
   while(!abort.signal.aborted){
    const current=state.current!.current
    const next=single??steps[current.cursor]?.[0]
    if(!next)break
    const doc=useEditor.getState().project
    if(!doc || doc.id!==project.id)break
    if(next==='visual-assets'&&current.jobs.some(job=>job.status==='running'||job.status==='quoted')){
     throw new Error('実行中の画像ジョブまたは見積もりを先に確認してください。')
    }
    const entry={state:'running' as const,started:new Date().toISOString(),input:{project:doc.id,updatedAt:doc.updatedAt,
      mode:current.mode,approved,sections:doc.order.length,product:doc.research?.productName, budget:current.budget}}
    await change(run=>record(run,next,entry))
    try{
     const verified=(id:Step)=>{
      const evidence=current.entries[id]
      return evidence?.state==='done'&&(evidence.input as {updatedAt?:string}).updatedAt===doc.updatedAt
     }
     if((next==='design-review'||next==='delivery')&&!verified('quality-assurance')){
      throw new Error('現在の原稿に対して品質検査を実行してください。')
     }
     if(next==='delivery'&&!verified('design-review')){
      throw new Error('現在の原稿に対してデザイン確認を実行してください。')
     }
     const outputs=Object.fromEntries(Object.entries(current.entries).map(([id,item])=>[id,item.output]))
     const result=await execute(next,doc,{signal:abort.signal,approved,outputs})
     if(abort.signal.aborted) throw new Error('中断')
     if(result.project)update(()=>result.project!)
     await change(run=>{
      const done=record(run,next,{...entry,state:result.review?'review':'done',output:result.output})
      const cursor=!result.review&&next===steps[run.cursor]?.[0]?run.cursor+1:run.cursor
      return {...done,cursor,finished:cursor===steps.length?new Date().toISOString():undefined}
     })
     if(result.review||single||current.mode!=='auto')break
     approved=false
    }catch(cause){
     const message=cause instanceof Error?cause.message:'処理に失敗しました。'
     await change(run=>record(run,next,{...entry,state:abort.signal.aborted?'paused':'error',error:message}))
     if(!abort.signal.aborted)throw cause
     break
    }
   }
  }finally{controller.current=null}
 }
 async function start(){
  const micros=Math.round(Number(budget)*1_000_000)
  if(!Number.isSafeInteger(micros)||micros<0||micros>100_000_000)throw new Error('予算は USD 0〜100 の範囲で入力してください。')
  const old=state.current
  if(old?.current.jobs.some(job=>job.status==='running'||job.status==='quoted'))throw new Error('既存の画像ジョブ・見積もりを確認してください。')
  await persist({current:newRun(mode,micros),history:old?[{
   ...old.current, entries:Object.fromEntries(Object.entries(old.current.entries).map(([id,entry])=>[id,{...entry,output:show(entry.output)}])),
   logs:old.current.logs.map(log=>({...log,entry:{...log.entry,output:show(log.entry.output)}})),
  },...old.history].slice(0,5):[]})
  if(mode==='auto')await drive()
 }
 async function assetRequest(query:string,init?:RequestInit){
  if(!token.trim())throw new Error('クラウド生成用の Supabase セッショントークンを入力してください。')
  const headers=new Headers(init?.headers);headers.set('Authorization','Bearer '+token.trim())
  return checked('/api/generation?'+query,{...init,headers})
 }
 async function quote(){
  const current=state.current!.current
  const doc=useEditor.getState().project!
  const item=doc.sections[activeSection??'']
  const service=visual?.providers.find(p=>p.id===provider)??visual?.providers[0]
  if(!item||!service||!current.budget||reservedCost(current)+service.cost>current.budget) throw new Error('対象セクションまたは制作予算を確認してください。')
  const creative=doc.research?.creative
  if(!creative?.approvedAt)throw new Error('リサーチと企画で、先に企画と構成を承認してください。')
  const job=jobSchema.parse(await (await assetRequest('action=quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
   projectId:doc.id,sectionId:item.id,provider:service.id,operation:'generate',workflowBudget:current.budget,
   size:'1536x1024',role:item.type==='Hero'?'hero':'background',project:doc.name,subject:(item.heading||library[item.type].label).slice(0,240),
   revision:'商品パッケージ、ロゴ、ラベル、文字を描かず、背景のみを作る。',creative,package:false,sourceAssetId:null,focal:'center',scale:60,
  })})).json())
  await change(run=>saveJob(run,job))
  setConsent(false)
 }
 async function refresh(job:Job){
  const updated=jobSchema.parse(await (await assetRequest('id='+job.id)).json())
  await change(run=>saveJob(run,updated))
  return updated
 }
 async function purchase(job:Job){
  if(!consent)return
  // Reconcile remote state before starting, including after a lost response or reload.
  const fresh=await refresh(job)
  if(fresh.status!=='quoted') throw new Error('この見積もりはすでに処理されています。')
  const form=new FormData();form.set('approve','yes');form.set('approvedEstimate',String(fresh.estimate))
  const current=state.current!.current
  if(reservedCost(current)+fresh.estimate>current.budget)throw new Error('制作予算を超えています。')
  await assetRequest('action=start&id='+fresh.id,{method:'POST',body:form})
  await change(run=>saveJob(run,{...fresh,status:'running'}))
  setConsent(false)
 }
 async function preview(job:Job){
  const image=await (await assetRequest('image&id='+job.id)).blob()
  setProof({job,image,url:URL.createObjectURL(image)});setConsent(false);setAlt('');setLicense('')
 }
 function intake(key:'productName'|'productUrl'|'notes'|'referenceInput',value:string){
  update(doc=>({...doc,research:{...(doc.research??emptyResearch),[key]:value,creative:null}}))
 }
 return <div className="pipeline">
  <fieldset disabled={busy}>
   <legend>制作条件</legend>
   {([['productName','商品名'],['productUrl','商品 URL'],['notes','案件文'],['referenceInput','参考サイト URL（1行に1件）']] as const).map(([key,label])=>
    <label className="field" key={key}><span>{label}</span>{key==='notes'||key==='referenceInput'?<textarea maxLength={key==='notes'?2000:6500} value={research[key]} onChange={e=>intake(key,e.target.value)}/>:<input maxLength={key==='productName'?120:2048} value={research[key]} onChange={e=>intake(key,e.target.value)}/>}</label>)}
   <label className="field"><span>制作モード</span><select value={mode} onChange={e=>setMode(e.target.value as Mode)}>{Object.entries(modeLabels).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
   <label className="field"><span>クラウド画像の予算上限（USD）</span><input type="number" min="0" max="100" step="0.000001" value={budget} onChange={e=>setBudget(e.target.value)}/></label>
  </fieldset>
  <button className="button" onClick={openResearch} disabled={busy}>参考画像・商品情報の確認を開く</button>
  <button className="button primary" disabled={busy||!!pending} onClick={()=>void work(start)}>{run?'履歴を残して新規制作':'制作を開始'}</button>
  {run&&!run.finished&&<div className="pipeline-actions">
   <button className="button" disabled={busy||!step||run.mode==='manual'||run.entries['visual-assets']?.state==='review'&&step==='visual-assets'} onClick={()=>void work(()=>drive(undefined,true))}>{run.mode==='approval'?'この工程を承認して実行':'制作を再開'}</button>
   <button className="button" onClick={()=>{controller.current?.abort();void change(run=>({...run,paused:true})).catch(()=>setError('中断状態を保存できませんでした。'))}}>中断</button>
  </div>}
  {error&&<p role="alert">{error}</p>}
  {run&&<>
   <p role="status">進捗 {steps.filter(([id])=>run.entries[id]?.state==='done').length} / 13 · {modeLabels[run.mode]} {run.paused?'· 中断中':''}</p>
   <ol className="workflow-steps">
   {steps.map(([id,name])=>{const entry=run.entries[id];return <li key={id}>
    <details><summary>{name} · {entry?states[entry.state]:'未実行'}</summary>
      {entry&&<><p>{entry.error}</p><pre>{JSON.stringify({入力:entry.input,出力:show(entry.output)},null,2)}</pre></>}
      <button className="button" disabled={busy} onClick={()=>void work(()=>drive(id))}>{entry?.state==='error'?'この工程を再試行':'この工程だけ実行'}</button>
    </details></li>})}
   </ol>
   {visual&&<section><h3>セクション画像と利用量</h3>
    <p>制作予算 {dollars(run.budget)} · 予約額（この履歴） {dollars(reservedCost(run))} · API開始済み {run.jobs.filter(job=>job.reserved_at||['running','succeeded','failed'].includes(job.status)||job.failure==='reserved').length} 件</p>
    <p className="hint">実請求額はプロバイダー側で確認できます。画像が不要なセクションは編集画面から調整できます。</p>
    <div className="pipeline-actions">{targets.map(id=>project.sections[id]&&<button key={id} className="button" disabled={busy} onClick={()=>openEditor(id)}>{library[project.sections[id].type].label}を編集・再生成</button>)}</div>
    {visual.cloud&&targets.length>0&&<>
     <label className="field"><span>生成するセクション</span><select value={activeSection??''} onChange={e=>setSection(e.target.value)}>{targets.map(id=><option key={id} value={id}>{project.sections[id]?.heading||id}</option>)}</select></label>
     <label className="field"><span>生成サービス</span><select value={provider} onChange={e=>setProvider(e.target.value as Provider)}>{visual.providers.map(item=><option key={item.id} value={item.id}>{item.model} · {dollars(item.cost)}</option>)}</select></label>
     <label className="field"><span>Supabase セッショントークン</span><input type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)}/></label>
     <button className="button" disabled={busy||!!pending||!run.budget} onClick={()=>void work(quote)}>画像1枚の見積もり</button>
    </>}
    {pending?.status==='quoted'&&<>
     <p>見積額 {dollars(pending.estimate)} · {pending.model} · 1枚</p>
     <label className="check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>この見積もりを承認する</label>
     <button className="button primary" disabled={busy||!consent} onClick={()=>void work(()=>purchase(pending))}>承認して1枚を生成</button>
    </>}
    {pending&&<button className="button" disabled={busy} onClick={()=>void work(async()=>{
     const fresh=await refresh(pending)
     if(fresh.status==='quoted'||fresh.status==='running'){
      await assetRequest('action=cancel&id='+fresh.id,{method:'POST'})
      await change(run=>saveJob(run,{...fresh,status:'cancelled',failure:fresh.status==='running'?'reserved':null}))
     }
    })}>見積もり・ジョブを取り消す</button>}
    {latest&&<p>最終ジョブ <code>{latest.status}</code> <button className="button" disabled={busy} onClick={()=>void work(async()=>{await refresh(latest)})}>実行状況を更新</button>
       {latest.status==='succeeded'&&<button className="button" onClick={()=>void work(()=>preview(latest))}>生成画像を確認</button>}</p>}
    {proof&&<>
     <img className="generation-preview" src={proof.url} alt="掲載前の生成候補"/>
     <label className="field"><span>生成画像の代替テキスト</span><input value={alt} onChange={e=>setAlt(e.target.value)} maxLength={500}/></label>
     <label className="field"><span>素材の利用条件</span><input value={license} onChange={e=>setLicense(e.target.value)} maxLength={512}/></label>
     <label className="check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>掲載内容・権利を確認した</label>
     <button className="button" disabled={busy||!consent||!alt.trim()||!license.trim()} onClick={()=>void work(async()=>{
      const job=proof.job
      if(!job.report)return
      await apply(job.plan.sectionId,new File([proof.image],'workflow-creative.webp',{type:'image/webp'}),{
       jobId:job.id,provider:job.provider,model:job.model,promptVersion:1,prompt:job.prompt,sourceAssetIds:[],
       operation:job.plan.operation,size:job.plan.size,role:job.plan.role,estimateMicrousd:job.estimate,actualMicrousd:null,review:job.report,approvedAt:new Date().toISOString()
      },alt.trim(),license.trim());setProof(null);setConsent(false)
     })}>確認済みの画像を適用</button>
    </>}
    {step==='visual-assets'&&run.entries['visual-assets']?.state==='review'&&<button className="button" disabled={busy||!!pending} onClick={()=>void work(()=>drive(undefined,true))}>画像工程を確認して続ける</button>}
   </section>}
   {zip instanceof Blob&&<button className="button primary" onClick={()=>saveFile(zip,'lp-auto-studio-delivery.zip')}>納品 ZIP を保存</button>}
   <details><summary>工程別の実行ログ（{run.logs.length}件）</summary>
    <ul>{run.logs.map(({step,entry},i)=><li key={i}>{new Date(entry.started).toLocaleString('ja-JP')} · {title(step)} · {states[entry.state]} {entry.error}</li>)}</ul>
   </details>
   <details><summary>過去の制作履歴（{archive?.history.length??0}件）</summary>
    {archive?.history.map(item=><details key={item.id}><summary>{new Date(item.created).toLocaleString('ja-JP')} · {modeLabels[item.mode]}</summary>
     <pre>{JSON.stringify(Object.fromEntries(Object.entries(item.entries).map(([id,e])=>[id,{...e,output:show(e.output)}])),null,2)}</pre></details>)}
   </details>
  </>}
 </div>
}
