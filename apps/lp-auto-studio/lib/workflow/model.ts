import type { Job } from '../generation/schema'
export const steps = [
 ['orchestrator','制作管理'],['requirements','要件整理'],['design-research','参考調査'],['creative-director','ブランド分析'],
 ['ui-ux','構成設計'],['copy-seo','コピー・SEO'],['visual-assets','画像制作'],['motion-designer','演出設計'],
 ['frontend','ページ構築'],['responsive','レスポンシブ'],['quality-assurance','品質検査'],['design-review','デザイン確認'],['delivery','書き出し'],
] as const
export type Step = typeof steps[number][0]
export type Mode = 'auto'|'approval'|'manual'
export type Entry = { state:'running'|'done'|'review'|'error'|'paused'; started:string; input:unknown; output?:unknown; error?:string }
export type Run = {
 id:string; mode:Mode; created:string; paused:boolean; budget:number; cursor:number; entries:Partial<Record<Step,Entry>>;
 logs:{step:Step; entry:Entry}[]; jobs:Job[]; finished?:string;
}
export function newRun(mode:Mode,budget:number):Run {
 return {id:crypto.randomUUID(),mode,budget,created:new Date().toISOString(),paused:false,cursor:0,entries:{},logs:[],jobs:[]}
}
export function record(run:Run,step:Step,entry:Entry):Run {
 return {...run,entries:{...run.entries,[step]:entry},logs:[...run.logs,{step,entry}].slice(-65)}
}
export function saveJob(run:Run,job:Job):Run {
 return {...run,jobs:[...run.jobs.filter(item=>item.id!==job.id),job].slice(-60)}
}
export function reservedCost(run:Run) {
 return run.jobs.filter(job=>job.reserved_at||['running','succeeded','failed'].includes(job.status) || job.status==='cancelled' && job.failure==='reserved').reduce((sum,job)=>sum+job.estimate,0)
}
