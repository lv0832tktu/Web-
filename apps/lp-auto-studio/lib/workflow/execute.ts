import type { Project } from '../contracts'
import { buildComposition, imageTasks, sectionsForPage } from '../composition'
import { applyProposal } from '../design/apply'
import { proposalResultSchema } from '../design/planner-schema'
import { inspectContent, repairProject } from '../delivery/quality'
import { publishedAssets, publishedPages } from '../delivery/site'
import { parseProjectBrief } from '../research/brief'
import { propose } from '../research/creative'
import { emptyResearch, factSchema, referenceSchema } from '../research/schema'
import { library } from '../library'
import { readImage } from '../storage'
import type { Step } from './model'
import { z } from 'zod'

export async function checked(url:string,options?:RequestInit) {
 const response=await fetch(url,options)
 if (!response.ok) {
  const body=await response.json().catch(()=>null)
  throw new Error(typeof body?.error==='string'?body.error:`処理失敗（HTTP ${response.status}）`)
 }
 return response
}
const json=(value:unknown,signal:AbortSignal)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value),signal})
export async function projectForm(project:Project) {
 const form=new FormData()
 form.set('project',JSON.stringify(project))
 for(const id of publishedAssets(project)){
  const image=await readImage(id)
  if(!image) throw new Error('掲載画像を読み込めません。素材を確認してください。')
  form.set(id,image,project.assets[id].name)
 }
 return form
}
type Outcome={project?:Project; output:unknown; review?:boolean}
type Context={signal:AbortSignal; approved:boolean; outputs:Record<string,unknown>}
export async function execute(step:Step,project:Project,{signal,approved,outputs}:Context):Promise<Outcome>{
 const research=project.research??emptyResearch
 switch(step){
 case 'orchestrator': return {output:{projectId:project.id,roles:13}}
 case 'requirements': {
  const imported=parseProjectBrief(research.notes)
  const facts=[...research.facts,...imported.facts.filter(f=>!research.facts.some(old=>old.field===f.field&&old.value===f.value))].slice(0,40)
  const next={...research,facts,productName:research.productName||imported.facts.find(item=>item.field==='name')?.value.slice(0,120)||project.name,
   productUrl:research.productUrl||imported.productUrl, referenceInput:research.referenceInput||imported.references.join('\n')}
  return {project:{...project,research:next},output:{product:next.productName,facts:facts.length,images:next.referenceImages?.length??0}}
 }
 case 'design-research':{
  const data=z.object({facts:z.array(factSchema),references:z.array(referenceSchema),errors:z.array(z.string()),candidates:z.array(z.string())}).parse(await (await checked('/api/research',json({
   productName:research.productName,productUrl:research.productUrl.trim(),references:research.referenceInput.split('\n').map(v=>v.trim()).filter(Boolean).slice(0,3),
  },signal))).json())
  const facts=[...research.facts,...data.facts.filter(f=>!research.facts.some(old=>old.field===f.field&&old.value===f.value&&old.source===f.source))].slice(0,40)
  return {project:{...project,research:{...research,facts,references:data.references.length?data.references:research.references}},output:{...data,unconfirmed:facts.filter(f=>f.status==='needs-confirmation').length}}
 }
 case 'creative-director': {
  const plans=proposalResultSchema.parse(await (await checked('/api/design-proposals',json({project},signal))).json())
  return {output:plans}
 }
 case 'ui-ux': {
  const creative=research.creative??propose(research,project.type)
  // A machine-selected draft does not automatically acquire commercial generation approval.
  return {project:{...project,research:{...research,creative:{...creative,approvedAt:research.creative?.approvedAt??null}}},
   output:{outline:creative.outline,needsConfirmation:research.facts.filter(f=>f.status==='needs-confirmation').length}}
 }
 case 'copy-seo': {
  const usable=research.facts.filter(f=>f.status!=='needs-confirmation')
  const creative=research.creative??propose(research,project.type)
  const draft=buildComposition(project,{...creative,approvedAt:new Date().toISOString()},project.type==='brand')
  return {project:draft,output:{description:draft.description,verified:usable.length,unconfirmed:research.facts.length-usable.length}}
 }
 case 'visual-assets': {
  const response=await checked('/api/generation?capabilities',{signal})
  const capability=await response.json()
  const ids=imageTasks(project).map(section=>section.id)
  return {review:capability.enabled&&ids.length>0&&!approved,
   output:{ids,targets:project.order.filter(id=> !project.sections[id].hidden && library[project.sections[id].type].image && !['Header','Video'].includes(project.sections[id].type)),cloud:capability.enabled,providers:capability.providers,manual:!capability.enabled}}
 }
 case 'motion-designer': {
  const plan=proposalResultSchema.safeParse(outputs['creative-director'])
  const hero=plan.success?plan.data.proposals.find(item=>item.id===plan.data.recommendedId)?.motion:undefined
  return {output:{hero:hero??'none',reducedMotion:true}}
 }
 case 'frontend': {
  const result=proposalResultSchema.safeParse(outputs['creative-director'])
  const plan=result.success?result.data.proposals.find(item=>item.id===result.data.recommendedId):undefined
  const motion=(outputs['motion-designer'] as {hero?:'none'|'reveal'|'image'}|undefined)?.hero
  const next=plan&&result.success?applyProposal(project,{...plan,motion:motion??plan.motion},result.data.sector):project
  return {project:next,output:{sections:next.order.length,design:next.design?.name,pages:publishedPages(next)}}
 }
 case 'responsive': {
  const fixes=repairProject(project)
  return {project:fixes.project,output:{widths:[1440,768,375],fixes:fixes.fixes}}
 }
 case 'quality-assurance': {
  const form=await projectForm(project)
  const report=await (await checked('/api/delivery?action=qa',{method:'POST',body:form,signal})).json()
  return {output:report}
 }
 case 'design-review':{
  const qa=outputs['quality-assurance'] as {findings?:{severity:string}[]}|undefined
  const findings=[...inspectContent(project),...(qa?.findings??[])]
  const errors=findings.filter(f=>f.severity==='error').length
  if(errors) throw new Error(`品質検査に未修正のエラーが ${errors} 件あります。編集後に品質検査から再実行してください。`)
  const form=await projectForm(project)
  form.set('projects',JSON.stringify([{id:'workflow',project}]))
  form.set('page','index')
  const review=await (await checked('/api/design-review',{method:'POST',body:form,signal})).json()
  const snapshot=review.reviews?.[0]
  if(!snapshot?.coverage||!snapshot.scores) throw new Error('デザイン撮影結果を取得できませんでした。')
  return {output:{warnings:findings.length,reviewedByHuman:!!project.design?.approval,blocks:sectionsForPage(project,'index').length,
   scores:snapshot.scores,coverage:snapshot.coverage,findings:snapshot.findings}}

 }
 case 'delivery': {
  const form=await projectForm(project)
  const zip=await (await checked('/api/delivery?action=zip',{method:'POST',body:form,signal})).blob()
  return {output:zip}
 }
 }
}
