import { assetSchema } from './contracts'

export async function inspectImage(file: File, license: string): Promise<{ asset: ReturnType<typeof assetSchema.parse>; thumbnail?: Blob }> {
  if (file.size === 0 || file.size > 12 * 1024 * 1024) {
    throw new Error('12 MB 以下の画像を選択してください。')
  }
  const signature = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  const text = new TextDecoder().decode(signature)
  const mime = text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP' ? 'image/webp'
    : signature[0] === 0x89 && text.slice(1, 4) === 'PNG' ? 'image/png'
    : signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff ? 'image/jpeg'
    : text.slice(4, 8) === 'ftyp' && /avif|avis/.test(text.slice(8)) ? 'image/avif' : null
  if (!mime) throw new Error('JPEG、PNG、WebP、AVIF の画像を選択してください。')
  const image = await createImageBitmap(file)
  try {
    if (image.width * image.height > 40_000_000 || image.width > 12000 || image.height > 12000) {
      throw new Error('4,000 万画素以下、各辺 12,000 px 以下の画像を選択してください。')
    }
    const asset = assetSchema.parse({
      id: crypto.randomUUID(), name: file.name.slice(0, 255), mime,
      width: image.width, height: image.height, source: 'ユーザーアップロード',
      license, createdAt: new Date().toISOString(),
    })
    const scale = Math.min(1, 960 / Math.max(image.width, image.height))
    if (scale === 1) return { asset }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) return { asset }
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const thumbnail = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.88))
    return { asset, thumbnail: thumbnail ?? undefined }
  } finally {
    image.close()
  }
}

export async function referenceBrightness(file: Blob) {
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 32
    const context = canvas.getContext('2d')
    if (!context) return 127
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 32, 32)
    context.drawImage(image, 0, 0, 32, 32)
    const pixels = context.getImageData(0, 0, 32, 32).data
    let sum = 0
    for (let i = 0; i < pixels.length; i += 4) {
      sum += pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722
    }
    return Math.round(sum / (32 * 32))
  } finally { image.close() }
}
