import { createHash } from 'node:crypto'
import sharp from 'sharp'
import type { GenerationPlan, Report } from './schema'

const maxPixels = 16_000_000
const imageOptions = { limitInputPixels: maxPixels, failOn: 'error' as const }

export async function verifiedRaster(bytes: Buffer, requireAlpha = false) {
  const image = sharp(bytes, imageOptions)
  const meta = await image.metadata()
  if (!['png', 'jpeg', 'webp', 'heif', 'avif'].includes(meta.format ?? '') || (meta.pages ?? 1) !== 1 || !meta.width || !meta.height) {
    throw new Error('unsupported raster')
  }
  if (requireAlpha && !meta.hasAlpha) throw new Error('alpha channel required')
  return image
}

export async function hasCutout(image: ReturnType<typeof sharp>) {
  const pixels = await image.clone().toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let transparent = false
  let opaque = false
  const channels = pixels.info.channels
  for (let offset = channels - 1; offset < pixels.data.length; offset += channels) {
    const alpha = pixels.data[offset]
    transparent ||= alpha <= 8
    opaque ||= alpha >= 247
    if (transparent && opaque) return true
  }
  return false
}

export async function editInputs(background: Buffer, mask: Buffer, size: GenerationPlan['size']) {
  const [width, height] = size.split('x').map(Number)
  const visual = await verifiedRaster(background)
  const stencil = await verifiedRaster(mask, true)
  const source = await visual.metadata()
  const maskMeta = await stencil.metadata()
  if (source.width !== maskMeta.width || source.height !== maskMeta.height ||
      Math.abs(source.width! / source.height! - width / height) > 0.03) throw new Error('mask dimensions')
  if (!await hasCutout(stencil)) throw new Error('mask needs transparent and opaque areas')
  return {
    input: await visual.rotate().resize(width, height, { fit: 'fill' }).png().toBuffer(),
    mask: await stencil.resize(width, height, { fit: 'fill', kernel: 'nearest' }).png().toBuffer(),
  }
}

export async function restoreUnmasked(original: Buffer, mask: Buffer, generated: Buffer) {
  const metadata = await sharp(original).metadata()
  const width = metadata.width!
  const height = metadata.height!
  const [before, after, alpha] = await Promise.all([
    sharp(original).removeAlpha().toColourspace('srgb').raw().toBuffer(),
    (await verifiedRaster(generated)).resize(width, height, { fit: 'cover' }).removeAlpha().toColourspace('srgb').raw().toBuffer(),
    sharp(mask).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ])
  for (let p = 0; p < width * height; p++) {
    const weight = alpha.data[(p + 1) * alpha.info.channels - 1] / 255
    for (let channel = 0; channel < 3; channel++) {
      const offset = p * 3 + channel
      before[offset] = Math.round(before[offset] * weight + after[offset] * (1 - weight))
    }
  }
  return sharp(before, { raw: { width, height, channels: 3 } }).png().toBuffer()
}

async function colorDeviation(background: Buffer, palette: string[]) {
  const sample = await sharp(background).removeAlpha().toColourspace('srgb').resize(24, 24, { fit: 'fill' }).raw().toBuffer()
  const colors = palette.map(color => [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16)))
  let far = 0
  for (let i = 0; i < sample.length; i += 3) {
    const distance = Math.min(...colors.map(([r, g, b]) =>
      Math.hypot(sample[i] - r, sample[i + 1] - g, sample[i + 2] - b)))
    if (distance > 110) far++
  }
  return far / (sample.length / 3)
}

export async function renderImage(background: Buffer, plan: GenerationPlan, product?: Buffer) {
  const [width, height] = plan.size.split('x').map(Number)
  const source = await verifiedRaster(background)
  const meta = await source.metadata()
  const warnings: string[] = []
  if (meta.width! < width * .75 || meta.height! < height * .75) warnings.push('元の背景解像度が指定サイズを下回っています。')
  if (Math.abs((meta.width! / meta.height!) / (width / height) - 1) > .08) warnings.push('元の背景の縦横比が異なるため中央をトリミングしました。')
  const normalized = await source.rotate().resize(width, height, { fit: 'cover' }).webp({ quality: 94, lossless: plan.operation === 'edit' || plan.operation === 'outpaint' }).toBuffer()
  if (await colorDeviation(normalized, plan.creative.palette) > .65) {
    warnings.push('背景の色が企画パレットから大きく離れています。次の案では背景色と照明の色温度を揃えてください。')
  }
  let output = normalized
  if (product) {
    const layer = await verifiedRaster(product, true)
    if (!await hasCutout(layer)) throw new Error('product cutout needs a transparent background')
    const resized = await layer.rotate().resize(Math.round(width * .68), Math.round(height * plan.scale / 100),
      { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true })
    if (resized.info.height < height * .25) warnings.push('商品素材が小さいため、拡大せずに配置しました。ラベルの可読性を確認してください。')
    const x = plan.focal === 'left' ? .28 : plan.focal === 'right' ? .72 : .5
    const left = Math.max(0, Math.min(width - resized.info.width, Math.round(width * x - resized.info.width / 2)))
    const top = Math.round(height * .92) - resized.info.height
    output = await sharp(normalized).composite([{ input: resized.data, left, top }]).webp({ lossless: true }).toBuffer()
  }
  const sample = await sharp(output).resize(96, 96, { fit: 'fill' }).greyscale().png().toBuffer()
  const stats = await sharp(sample).stats()
  const brightness = Math.round(stats.channels[0].mean)
  const contrast = Math.round(stats.channels[0].stdev)
  if (brightness < 35 || brightness > 225) warnings.push('極端に暗い、または明るい画像です。露出を見直してください。')
  if (contrast < 18 || stats.entropy < 2) warnings.push('コントラストまたは細部情報が少ない画像です。照明や背景を見直してください。')
  if (output.length > 3_000_000) warnings.push('ファイルサイズが大きいため、書き出し後の表示速度を確認してください。')
  const report: Report = {
    width, height, bytes: output.length, brightness, contrast, entropy: Number(stats.entropy.toFixed(2)), warnings,
    sha256: createHash('sha256').update(output).digest('hex'), productComposite: !!product,
  }
  return { output, background: normalized, report }
}

export async function prepareOutpaint(input: Buffer, size: GenerationPlan['size']) {
  const [width, height] = size.split('x').map(Number)
  const inset = await (await verifiedRaster(input)).rotate().flatten({ background: '#fff' })
    .resize(Math.round(width * .7), Math.round(height * .7), { fit: 'inside', withoutEnlargement: true })
    .png().toBuffer({ resolveWithObject: true })
  const left = Math.floor((width - inset.info.width) / 2)
  const top = Math.floor((height - inset.info.height) / 2)
  const maskCenter = await sharp({
    create: { width: inset.info.width, height: inset.info.height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  }).png().toBuffer()
  const [image, mask] = await Promise.all([
    sharp({ create: { width, height, channels: 3, background: '#d9d9d9' } })
      .composite([{ input: inset.data, left, top }]).png().toBuffer(),
    sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: maskCenter, left, top }]).png().toBuffer(),
  ])
  return { input: image, mask }
}
