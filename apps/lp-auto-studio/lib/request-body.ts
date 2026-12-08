export async function limitedBody(request: Request, maximum: number) {
  if (Number(request.headers.get('content-length')) > maximum) throw new RangeError('body limit')
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      total += part.value.byteLength
      if (total > maximum) throw new RangeError('body limit')
      chunks.push(part.value)
    }
    return Uint8Array.from(Buffer.concat(chunks, total))
  } finally { await reader.cancel() }
}
