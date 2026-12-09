import { createReadStream } from 'node:fs'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, dirname, join } from 'node:path'
import { createGunzip } from 'node:zlib'
import { createInterface } from 'node:readline'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const project = resolve(app, '../..')
const sectors = JSON.parse(await readFile(join(app, 'lib/design/planner-sectors.json'), 'utf8'))
const sectorMatchers = sectors.map(sector => [sector.id, new RegExp(sector.match, 'i')])
const groups = new Map()
const counts = {}
const identifiers = new Set()
const genres = ['01-banner-sns', '02-lp', '03-website', '04-uiux']
const layoutMatchers = [
  ['frame', /全面|フルブリード|フルスクリーン|大判|背景動画|背景写真|没入|fullscreen/],
  ['spread', /エディトリアル|雑誌|左右|スプリット|分割|Z型|非対称|split|editorial/],
  ['rail', /グリッド|表|ステップ|比較|レール|スペック|grid|rail/],
  ['column', /1カラム|一列|中央集中|センター|縦長|シングル|column/],
  ['inset', /余白|額縁|額装|パネル|インセット|inset/],
]
const stringify = key => JSON.stringify(key ?? '')
for (const genreDir of genres) {
  const folder = join(project, 'genres', genreDir, 'db', 'references')
  const files = (await readdir(folder)).filter(file => file.endsWith('.jsonl.gz')).sort()
  if (!files.length) throw new Error(`Missing recipe data for ${genreDir}`)
  for (const file of files) {
    const reader = createInterface({ input: createReadStream(join(folder, file)).pipe(createGunzip()), crlfDelay: Infinity })
    for await (const line of reader) {
      if (!line.trim()) continue
      const recipe = JSON.parse(line)
      if (!/^(BNR|LP|WEB|UI)-\d{5}$/.test(recipe.id) || identifiers.has(recipe.id)) throw new Error(`Invalid or repeated recipe ${recipe.id}`)
      identifiers.add(recipe.id)
      counts[recipe.genre] = (counts[recipe.genre] ?? 0) + 1
      const sectorText = [recipe.industry, recipe.app_type, recipe.site_type, ...(recipe.tags ?? [])].filter(Boolean).join(' ')
      const targets = sectorMatchers.filter(([, pattern]) => pattern.test(sectorText)).map(([sector]) => sector)
      const geometry = stringify(recipe.first_view?.pattern ?? recipe.hero ?? recipe.layout) + stringify(recipe.grid ?? recipe.components) + stringify(recipe.graphics)
      const foundLayout = layoutMatchers.find(([, pattern]) => pattern.test(geometry))?.[0] ?? 'inset'
      const fonts = /Mincho|Serif|Playfair|Bodoni|Cormorant|Antique|Kaisei|Garamond/i.test(recipe.fonts?.head ?? '') ? 'serif' : 'sans'
      const motion = (recipe.motion?.length ?? 0) > 0 ? 'animated' : 'still'
      for (const sector of ['*', ...targets]) {
        const key = [sector, recipe.genre, foundLayout].join('/')
        let group = groups.get(key)
        if (!group) {
          group = { n: 0, styles: new Map(), serif: 0, animated: 0 }
          groups.set(key, group)
        }
        group.n++
        if (fonts === 'serif') group.serif++
        if (motion === 'animated') group.animated++
        const style = recipe.style_id || 'mixed'
        const entry = group.styles.get(style) ?? { n: 0, sample: recipe.id }
        entry.n++
        group.styles.set(style, entry)
      }
    }
  }
}
const index = {
  version: 1,
  count: identifiers.size,
  byGenre: counts,
  groups: Object.fromEntries([...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, group]) => [
    key, [group.n, group.serif, group.animated, [...group.styles.entries()]
      .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
      .slice(0, 3).map(([id, { n, sample }]) => [id, n, sample])],
  ])),
}
const json = '{\n' + [
  `"version":${index.version}`,
  `"count":${index.count}`,
  `"byGenre":${JSON.stringify(index.byGenre)}`,
  '"groups":{\n' + Object.entries(index.groups).map(([key, group]) => `  ${JSON.stringify(key)}:${JSON.stringify(group)}`).join(',\n') + '\n}',
].join(',\n') + '\n}\n'
await writeFile(join(app, 'lib/design/planner-recipe-index.json'), json)
console.log(`Design recipe index: ${index.count} records, ${groups.size} groups`)
