export function contrastRatio(a: string, b: string) {
  const luminance = (hex: string) => [1, 3, 5].map((offset, index) => {
    const linear = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return (linear <= .04045 ? linear / 12.92 : ((linear + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][index]
  }).reduce((sum, weight) => sum + weight, 0)
  const first = luminance(a)
  const second = luminance(b)
  return (Math.max(first, second) + .05) / (Math.min(first, second) + .05)
}

export function readableOn(background: string) {
  const light = contrastRatio('#ffffff', background)
  const dark = contrastRatio('#171b19', background)
  if (light >= dark && light >= 4.5) return '#ffffff'
  return dark >= 4.5 ? '#171b19' : '#000000'
}
