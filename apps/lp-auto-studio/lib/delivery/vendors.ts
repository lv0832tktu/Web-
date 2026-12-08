import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const modules = () => join(process.cwd(), 'node_modules')
export const runtimeFiles = ['gsap.min.js', 'three.module.js', 'three.core.js', 'three.txt'] as const
export type RuntimeFile = typeof runtimeFiles[number]

export async function readRuntime(file: RuntimeFile) {
  if (file === 'gsap.min.js') return readFile(join(modules(), 'gsap', 'dist', file))
  const build = join(modules(), 'three', 'build')
  return readFile(file === 'three.txt' ? join(build, '..', 'LICENSE') : join(build, file))
}

export async function vendors(needs: { gsap: boolean; three: boolean }) {
  const files: import('./site').SiteFiles = {}
  if (needs.gsap) files['scripts/gsap.min.js'] = await readRuntime('gsap.min.js')
  if (needs.three) {
    files['scripts/three.module.js'] = await readRuntime('three.module.js')
    files['scripts/three.core.js'] = await readRuntime('three.core.js')
    files['licenses/three.txt'] = await readRuntime('three.txt')
  }
  return files
}
