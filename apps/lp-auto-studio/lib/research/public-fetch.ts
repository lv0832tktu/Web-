import { lookup } from 'node:dns/promises'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import ipaddr from 'ipaddr.js'
import robotsParser from 'robots-parser'

const agent = 'LPAutoStudioResearch'
const maxBytes = 700_000
let activeResearch = 0

export async function limitedResearch<T>(task: () => Promise<T>): Promise<T> {
  if (activeResearch >= 3) throw new Error('調査が混雑しています。少し待って再試行してください。')
  activeResearch++
  try { return await task() } finally { activeResearch-- }
}

export function assertPublicAddress(value: string) {
  if (!ipaddr.isValid(value) || ipaddr.process(value).range() !== 'unicast') {
    throw new Error('公開アドレスのみ調査できます。')
  }
}

function safeUrl(raw: string) {
  const url = new URL(raw)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.port || /(^|\.)(localhost|local|internal|test|invalid|example|onion)\.?$/i.test(url.hostname)) {
    throw new Error('公開されている HTTP(S) URL を指定してください。')
  }
  url.hash = ''
  return url
}

function addressesFor(host: string, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<{ address: string; family: number }[]>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    lookup(host, { all: true }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

async function read(url: URL, mime: RegExp, signal: AbortSignal, limit = maxBytes, method: 'GET' | 'HEAD' = 'GET') {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = ipaddr.isValid(host)
    ? [{ address: host, family: ipaddr.parse(host).kind() === 'ipv6' ? 6 : 4 }]
    : await addressesFor(host, signal)
  if (!addresses.length) throw new Error('URL の接続先を確認できません。')
  addresses.forEach(({ address }) => assertPublicAddress(address))
  const selected = addresses.find(address => address.family === 4) ?? addresses[0]
  return new Promise<{ status: number; text: string; location?: string }>((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http
    const req = transport(url, {
      signal, method, agent: false, family: selected.family,
      lookup: (_hostname, _options, callback) => callback(null, selected.address, selected.family),
      headers: { 'User-Agent': agent, Accept: '*/*', 'Accept-Encoding': 'identity' },
    }, response => {
      const status = response.statusCode ?? 0
      if (status !== 200) {
        response.destroy()
        resolve({ status, text: '', location: response.headers.location })
        return
      }
      if (method === 'HEAD') { response.resume(); resolve({ status, text: '' }); return }
      if (!mime.test(response.headers['content-type'] ?? '') || Number(response.headers['content-length']) > limit ||
          (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')) {
        response.destroy()
        reject(new Error('調査対象の形式または容量が上限を超えています。'))
        return
      }
      const chunks: Buffer[] = []
      let size = 0
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > limit) req.destroy(new Error('調査対象の容量が上限を超えています。'))
        else chunks.push(chunk)
      })
      response.on('error', reject)
      response.on('end', () => resolve({ status, text: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.end()
  })
}

export function publicReader(signal = AbortSignal.timeout(12_000)) {
  const robotsByOrigin = new Map<string, Promise<ReturnType<typeof robotsParser>>>()
  async function rules(url: URL) {
    const location = new URL('/robots.txt', url)
    const response = await read(location, /^text\/plain\b/i, signal, 80_000)
    if (response.status === 404 || response.status === 410) return robotsParser(location.href, '')
    if (response.status !== 200) throw new Error('robots.txt の許可を確認できません。')
    return robotsParser(location.href, response.text)
  }
  return async (raw: string, kind: 'html' | 'css' | 'link' = 'html') => {
    let url = safeUrl(raw)
    for (let hop = 0; hop < 4; hop++) {
      let policy = robotsByOrigin.get(url.origin)
      if (!policy) {
        policy = rules(url)
        robotsByOrigin.set(url.origin, policy)
      }
      const robots = await policy
      if (robots.isAllowed(url.href, agent) === false || (robots.getCrawlDelay(agent) ?? 0) > 0) {
        throw new Error('サイトのクロールポリシーにより収集できません。')
      }
      const result = await read(url, kind === 'html' ? /^(text\/html|application\/xhtml\+xml)\b/i : /^text\/css\b/i,
        signal, kind === 'css' ? 120_000 : maxBytes, kind === 'link' ? 'HEAD' : 'GET')
      if (result.status === 200) return { url: url.href, text: result.text }
      if (kind === 'link' && (result.status === 404 || result.status === 410)) throw new Error('公開 URL が見つかりません。')
      if (![301, 302, 303, 307, 308].includes(result.status) || !result.location) {
        throw new Error('公開ページを取得できません。アクセス制限や URL を確認してください。')
      }
      const next = safeUrl(new URL(result.location, url).href)
      if (url.protocol === 'https:' && next.protocol !== 'https:') throw new Error('安全な転送先を確認できません。')
      if (kind === 'css' && next.origin !== url.origin) throw new Error('同一サイトのスタイルだけ収集できます。')
      url = next
    }
    throw new Error('転送回数の上限に達しました。')
  }
}
