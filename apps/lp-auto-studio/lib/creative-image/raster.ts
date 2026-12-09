import sharp from 'sharp'
import { verifiedRaster } from '../generation/quality'
import type { CreativeEdit, CreativeReport } from './schema'

type Dimensions = { width: number; height: number }
const cap = 2560
const geometry = (edit: CreativeEdit) => ({
  width: edit.ratio === 'portrait' ? Math.round(edit.resolution * 2 / 3) : edit.resolution,
  height: edit.ratio === 'wide' ? Math.round(edit.resolution * 2 / 3) : edit.resolution,
})

async function open(bytes: Buffer) {
  const raster = await verifiedRaster(bytes)
  const metadata = await raster.metadata()
  const source = metadata.autoOrient ?? { width: metadata.width!, height: metadata.height! }
  return { raster, source }
}

// Remove only pixels connected to the image border that match a sampled backdrop tone.
export function removeEdgeBackground(pixels: Buffer, { width, height }: Dimensions, tolerance: number) {
  const total = width * height
  const visited = new Uint8Array(total)
  const queue = new Int32Array(total)
  const corners = [0, width - 1, (height - 1) * width, total - 1]
  const color = corners.map(index => [...pixels.subarray(index * 4, index * 4 + 3)])
  const distance = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0)
  const groups = color.map(sample => color.filter(other => distance(sample, other) <= tolerance ** 2))
  const group = groups.reduce((best, next) => next.length > best.length ? next : best)
  const palette = group.length >= 2 ? group : [color[0]]
  let end = 0
  function add(index: number) {
    if (visited[index]) return
    visited[index] = 1
    const p = index * 4
    if (pixels[p + 3] < 10 || palette.some(([r, g, b]) =>
      (pixels[p] - r) ** 2 + (pixels[p + 1] - g) ** 2 + (pixels[p + 2] - b) ** 2 <= tolerance ** 2)) {
      pixels[p + 3] = 0
      queue[end++] = index
    }
  }
  for (let x = 0; x < width; x++) { add(x); add((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { add(y * width); add(y * width + width - 1) }
  for (let start = 0; start < end; start++) {
    const index = queue[start]
    if (index >= width) add(index - width)
    if (index < total - width) add(index + width)
    if (index % width) add(index - 1)
    if (index % width !== width - 1) add(index + 1)
  }
  return end
}

export async function prepareProduct(bytes: Buffer, edit: CreativeEdit) {
  const { raster, source } = await open(bytes)
  const normalized = await raster.rotate().resize({ width: cap, height: cap, fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb').ensureAlpha().png().toBuffer({ resolveWithObject: true })
  const { width, height } = normalized.info
  let selected: Buffer = normalized.data
  let removed = 0
  if (edit.cutout === 'edge') {
    const rgba = await sharp(selected).raw().toBuffer()
    removed = removeEdgeBackground(rgba, { width, height }, edit.keyTolerance) / (width * height)
    selected = await sharp(rgba, { raw: { width, height, channels: 4 } }).png().toBuffer()
  } else if (edit.cutout === 'polygon') {
    const points = edit.polygon.map(point => `${point.x * width},${point.y * height}`).join(' ')
    const mask = Buffer.from(`<svg width="${width}" height="${height}"><polygon points="${points}" fill="white"/></svg>`)
    selected = await sharp(selected).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
  }
  const left = Math.floor(edit.crop.left * width)
  const top = Math.floor(edit.crop.top * height)
  const cropped = await sharp(selected).extract({ left, top, width: Math.max(1, Math.floor(edit.crop.right * width) - left),
    height: Math.max(1, Math.floor(edit.crop.bottom * height) - top) }).png().toBuffer()
  const { data, info } = await sharp(cropped).raw().toBuffer({ resolveWithObject: true })
  let opaque = 0
  for (let i = 3; i < data.length; i += info.channels) if (data[i] >= 12) opaque++
  if (!opaque) throw new Error('商品の有効な部分が残っていません。切り抜き範囲または背景除去の強さを調整してください。')
  return { layer: cropped, source, removed }
}

function groundingShadow(width: number, height: number, x: number, y: number, radius: number, opacity: number) {
  return Buffer.from(`<svg width="${width}" height="${height}"><defs><radialGradient id="shadow"><stop stop-opacity="${opacity}"/><stop offset="1" stop-opacity="0"/></radialGradient></defs><ellipse cx="${x}" cy="${y}" rx="${radius}" ry="${radius * .16}" fill="url(#shadow)"/></svg>`)
}

export async function composeCreative(edit: CreativeEdit, background?: Buffer, product?: Buffer) {
  const { width, height } = geometry(edit)
  const warnings: string[] = []
  let sourceBackground: Dimensions | undefined
  let sourceProduct: Dimensions | undefined
  let integrity: number | null = null
  let cutout: Buffer | undefined
  let backdrop = sharp({ create: { width, height, channels: 3, background: edit.fill } })
  if (edit.backgroundVisible && background) {
    const original = await open(background)
    sourceBackground = original.source
    const gain = [1 + edit.warmth, 1, 1 - edit.warmth]
    const base = await original.raster.rotate().resize(width, height, { fit: edit.backgroundMode, background: edit.fill })
      .flatten({ background: edit.fill }).toColourspace('srgb')
      .modulate({ brightness: edit.brightness, saturation: edit.saturation }).linear(gain, [0, 0, 0]).png().toBuffer()
    backdrop = sharp(base)
    if (sourceBackground.width < width || sourceBackground.height < height) warnings.push('背景は補間拡大されています。元画像に存在しない細部は復元されません。')
  }
  const back = await backdrop.removeAlpha().png().toBuffer()
  let output = back
  if (edit.productVisible && product) {
    const prepared = await prepareProduct(product, edit)
    sourceProduct = prepared.source
    cutout = prepared.layer
    if (edit.cutout === 'edge' && prepared.removed < .03) warnings.push('均一な背景を検出できませんでした。輪郭を手動で指定してください。')
    if (prepared.removed > .9) warnings.push('90%以上が透明になりました。輪郭とラベルの欠損を確認してください。')
    const layer = await sharp(cutout).resize(Math.round(width * .88), Math.round(height * edit.scale), {
      fit: 'inside', withoutEnlargement: true,
    }).png().toBuffer({ resolveWithObject: true })
    const left = Math.max(0, Math.min(width - layer.info.width, Math.round(width * edit.x - layer.info.width / 2)))
    const top = Math.max(0, Math.min(height - layer.info.height, Math.round(height * edit.y - layer.info.height)))
    if (!left || !top || left + layer.info.width === width || top + layer.info.height === height) {
      warnings.push('商品レイヤーが端に接しています。余白とパッケージの輪郭を確認してください。')
    }
    if (layer.info.height < height * Math.min(.28, edit.scale * .65)) warnings.push('商品画像は原寸以上に拡大していません。ラベルの可読性を確認してください。')
    const shadow = edit.shadow ? [{ input: groundingShadow(width, height, left + layer.info.width / 2,
      top + layer.info.height, layer.info.width * .64, edit.shadow) }] : []
    output = await sharp(back).composite([...shadow, { input: layer.data, left, top }]).removeAlpha().png().toBuffer()
    const area = await sharp(output).extract({ left, top, width: layer.info.width, height: layer.info.height }).raw().toBuffer()
    const rgba = await sharp(layer.data).ensureAlpha().raw().toBuffer()
    let opaque = 0
    let matches = 0
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      if (rgba[i + 3] !== 255) continue
      opaque++
      if (rgba[i] === area[j] && rgba[i + 1] === area[j + 1] && rgba[i + 2] === area[j + 2]) matches++
    }
    integrity = opaque ? Math.round(10000 * matches / opaque) / 100 : null
    if (integrity !== null && integrity < 99) warnings.push('不透明な商品画素の一部が合成時に変化しました。原本と見比べてください。')
  }
  const stats = await analyzeCreative(back, edit.palette)
  warnings.push(...stats.warnings)
  const image = await sharp(output).webp({ lossless: !!cutout, quality: 93 }).toBuffer()
  const report: CreativeReport = {
    width, height, sourceBackground, sourceProduct, ...stats, warnings, productIntegrity: integrity,
    review: ['原本とロゴ・ラベル・輪郭・色を目視照合', '人物の手指、表情、商品を持つ姿勢と権利を目視確認',
      '影の向きと接地、商品と背景の光源を比較', 'ブランドとの整合とHTML文字用の余白を確認'],
  }
  return { image, cutout, report }
}

export async function analyzeCreative(bytes: Buffer, palette: string[]) {
  const source = await open(bytes)
  const sample = await source.raster.rotate().resize(80, 80, { fit: 'fill' }).flatten({ background: '#ffffff' })
    .toColourspace('srgb').raw().toBuffer()
  const targets = palette.map(hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)))
  let sum = 0
  let squares = 0
  let dark = 0
  let light = 0
  let brand = 0
  const thirds = [0, 0, 0]
  let previousY = 0
  for (let i = 0; i < sample.length; i += 3) {
    const [r, g, b] = [sample[i], sample[i + 1], sample[i + 2]]
    const y = .2126 * r + .7152 * g + .0722 * b
    const x = (i / 3) % 80
    if (x > 0) thirds[Math.min(2, Math.floor(x * 3 / 80))] += Math.abs(y - previousY)
    previousY = y
    sum += y
    squares += y * y
    if (y < 35) dark++
    if (y > 235) light++
    if (targets.some(([a, c, d]) => (a - r) ** 2 + (c - g) ** 2 + (d - b) ** 2 < 78 ** 2)) brand++
  }
  const n = sample.length / 3
  const luminosity = Math.round(sum / n)
  const contrast = Math.round(Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2)))
  const shadowShare = Math.round(100 * dark / n)
  const highlightShare = Math.round(100 * light / n)
  const brandShare = targets.length ? Math.round(100 * brand / n) : null
  const maxDetail = Math.max(...thirds)
  const totalDetail = thirds.reduce((sum, count) => sum + count, 0)
  const detailZone: CreativeReport['detailZone'] = totalDetail > 300 && maxDetail / totalDetail > .44
    ? (['left', 'center', 'right'] as const)[thirds.indexOf(maxDetail)] : 'undetermined'
  const warnings: string[] = []
  const revision: string[] = []
  if (shadowShare > 55) { warnings.push('背景の暗部が多めです。'); revision.push('黒つぶれを抑え、反射光で暗部の階調を残す。') }
  if (highlightShare > 55) { warnings.push('背景の明部が多めです。'); revision.push('強い白飛びを抑え、ハイライトに素材の階調を残す。') }
  if (contrast < 16) { warnings.push('背景の明暗差が小さめです。単色背景が意図通りか確認してください。'); revision.push('必要な場合は、被写体が立つ箇所に柔らかい明暗差を設ける。') }
  if (brandShare !== null && brandShare < 38) { warnings.push('ブランド色との近似面積が小さめです。'); revision.push(`背景色をブランド色（${palette.join('、')}）に寄せる。`) }
  const revisionPrompt = [...revision, '実物の商品・ロゴ・ラベルは描き直さず、HTML見出し用の余白を残す。画像内の文字は追加しない。'].join('')
  return { luminosity, contrast, shadowShare, highlightShare, brandShare, detailZone, warnings, revisionPrompt }
}
