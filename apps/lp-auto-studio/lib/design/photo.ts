import type { DesignAspect, DesignObservation } from './observation-schema'

type PixelStats = {
  colors: string[]
  mean: number
  shadows: number
  highlights: number
  sides: [number, number, number, number]
  borderDetail: number
  centerDetail: number
  maxCell: number
  share: number
}

const luminance = (r: number, g: number, b: number) => .2126 * r + .7152 * g + .0722 * b
const round = (value: number) => Math.round(value)

function readPixels(rgba: Uint8ClampedArray, width: number, height: number): PixelStats | null {
  if (width < 3 || height < 3 || rgba.length !== width * height * 4) return null
  const colors = new Map<number, { count: number; r: number; g: number; b: number }>()
  const lumas = new Float32Array(width * height).fill(-1)
  const sumSides = [0, 0, 0, 0]
  const countSides = [0, 0, 0, 0]
  let opaque = 0
  let totalLuma = 0
  let shadows = 0
  let highlights = 0
  for (let i = 0; i < lumas.length; i++) {
    if (rgba[i * 4 + 3] < 128) continue
    const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]
    const luma = luminance(r, g, b)
    lumas[i] = luma
    opaque++
    totalLuma += luma
    if (luma < 55) shadows++
    if (luma > 205) highlights++
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
    const count = colors.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
    count.count++
    count.r += r
    count.g += g
    count.b += b
    colors.set(key, count)
    const xSide = i % width < width / 2 ? 0 : 1
    const ySide = Math.floor(i / width) < height / 2 ? 2 : 3
    for (const side of [xSide, ySide]) {
      sumSides[side] += luma
      countSides[side]++
    }
  }
  if (!opaque) return null

  const detailCells = Array<number>(9).fill(0)
  const cellCounts = Array<number>(9).fill(0)
  let borderDetail = 0
  let centerDetail = 0
  let borderCount = 0
  let centerCount = 0
  for (let y = 1; y + 1 < height; y++) {
    for (let x = 1; x + 1 < width; x++) {
      const i = y * width + x
      const boundary = [lumas[i], lumas[i - 1], lumas[i + 1], lumas[i - width], lumas[i + width]]
      if (boundary.some(value => value < 0)) continue
      const value = (Math.abs(boundary[1] - boundary[2]) + Math.abs(boundary[3] - boundary[4])) / 2
      const cell = Math.floor(y * 3 / height) * 3 + Math.floor(x * 3 / width)
      detailCells[cell] += value
      cellCounts[cell]++
      if (x / width < .2 || x / width > .8 || y / height < .2 || y / height > .8) {
        borderDetail += value
        borderCount++
      } else {
        centerDetail += value
        centerCount++
      }
    }
  }

  const means = detailCells.map((value, index) => value / (cellCounts[index] || 1))
  const maxCell = means.indexOf(Math.max(...means))
  const detailMean = means.reduce((a, b) => a + b) / means.length
  const hex = (n: number) => round(n).toString(16).padStart(2, '0')
  return {
    colors: [...colors.values()].sort((a, b) => b.count - a.count).slice(0, 5)
      .map(({ count, r, g, b }) => `#${hex(r / count)}${hex(g / count)}${hex(b / count)} ${round(count / opaque * 100)}%`),
    mean: round(totalLuma / opaque),
    shadows: round(shadows / opaque * 100),
    highlights: round(highlights / opaque * 100),
    sides: sumSides.map((sum, index) => countSides[index] ? round(sum / countSides[index]) : -1) as PixelStats['sides'],
    borderDetail: round(borderDetail / (borderCount || 1)),
    centerDetail: round(centerDetail / (centerCount || 1)),
    maxCell,
    share: detailMean >= 1.5 ? means[maxCell] / detailMean : 0,
  }
}

const cellNames = ['左上', '上中央', '右上', '左中央', '中央', '右中央', '左下', '下中央', '右下']

export function observePhotoPixels(rgba: Uint8ClampedArray, width: number, height: number, ratio = width / height): DesignObservation[] {
  const row = (aspect: DesignAspect, status: DesignObservation['status'], detail: string): DesignObservation => ({ aspect, status, detail })
  const stats = readPixels(rgba, width, height)
  if (!stats) return [row('composition', 'unverified', '解析可能な不透明画素を取得できません。')]
  const aspect = ratio > 1.2 ? '横長' : ratio < 1 / 1.2 ? '縦長' : '正方形に近い'
  const area = cellNames[stats.maxCell]
  const sides = stats.sides.every(side => side >= 0)
    ? `。左右の平均 ${stats.sides[0]} / ${stats.sides[1]}、上下の平均 ${stats.sides[2]} / ${stats.sides[3]}`
    : ''
  return [
    row('composition', 'observed', `画像は${aspect}（幅/高さ ${ratio.toFixed(2)}）。`),
    row('palette', 'observed', `参照画像の有効画素面積、RGB概算（上位）${stats.colors.join('、')}。`),
    row('gaze', stats.share >= 1.45 ? 'inferred' : 'unverified', stats.share >= 1.45
      ? `明暗の境界が比較的多いのは${area}。第一注視位置の候補。` : '一か所に強く集中する明暗の境界は検出できませんでした。'),
    row('placement', stats.share >= 1.45 ? 'inferred' : 'unverified', stats.share >= 1.45
      ? `${area}の細部が目立ちます。被写体の位置候補であり、商品自体は同定していません。`
      : '商品そのものを同定できないため、配置は目視で確認してください。'),
    row('texture', 'inferred', `明暗の変化量は周辺 ${stats.borderDetail}、中央 ${stats.centerDetail}（近傍輝度差の平均）。背景の粒度の手掛かりで、素材は未確認。`),
    row('lighting', 'observed', `平均明度 ${stats.mean}（0〜255）、暗部 ${stats.shadows}%、明部 ${stats.highlights}%${sides}。撮影光源の実位置は未確認。`),
  ]
}

export async function observeReferencePhoto(file: Blob): Promise<DesignObservation[]> {
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = 64 / Math.max(image.width, image.height)
    canvas.width = Math.max(3, round(image.width * scale))
    canvas.height = Math.max(3, round(image.height * scale))
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return [{ aspect: 'composition', status: 'unverified', detail: '画像を解析するキャンバスが利用できません。' }]
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return observePhotoPixels(context.getImageData(0, 0, canvas.width, canvas.height).data,
      canvas.width, canvas.height, image.width / image.height)
  } finally { image.close() }
}
