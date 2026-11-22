/**
 * GitHub REST 的通用封装：取某个仓库的 tag 列表与某个 release 的正文，全程不克隆仓库。
 *
 * 走 REST API 而不是 `git ls-remote`：后者能拿到 tag 名却拿不到 release 正文，
 * 而「查看 release 说明」要展示的正是 release 正文，一次 HTTP 往返正好两者都能覆盖。
 *
 * **本文件不认识任何具体仓库，也不决定走不走代理**：仓库、User-Agent、代理地址都由调用方传入，
 * 因此它是一段可以整体搬到另一个插件的通用代码。
 */
import { proxiedFetch } from './fetch.ts'

/** API 单页返回条数，取 GitHub 允许的上限，减少翻页次数。 */
const PER_PAGE = 100

/** 一次 GitHub 查询的目标仓库与调用方标识。 */
export interface RepoRef {
  /** `拥有者/仓库名`，例如 `octocat/Hello-World`。 */
  repo: string
  /** 请求的 User-Agent；GitHub 要求匿名请求也带上，通常填调用方的包名。 */
  userAgent: string
  /**
   * GitHub token；空串表示匿名。
   *
   * 放在这里而不是每个函数各加一个参数：所有请求都要用它，而 `RepoRef` 本来就随每次调用传递。
   * 匿名额度只有每小时 60 次，带 token 是 5000 次；是否有 token 由 `credentials.ts` 决定。
   */
  token: string
}

/**
 * 组装请求头。有 token 就带上 `Authorization`，让 GitHub 按该凭据计额度；没有则保持匿名。
 */
function headersOf(ref: RepoRef): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': ref.userAgent,
    Accept: 'application/vnd.github+json',
  }
  if (ref.token !== '') headers.Authorization = `Bearer ${ref.token}`
  return headers
}

/**
 * 拼 GitHub API 地址：base 与 path 分开传入，query 参数直接设在对象上。
 */
function apiUrl(ref: RepoRef, path: string, query: Record<string, string | number>): URL {
  const url = new URL(`https://api.github.com/repos/${ref.repo}${path}`)
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value))
  return url
}

/**
 * 把失败响应体整理成一行可读的错误说明。
 *
 * **JSON 错误体不截断。** GitHub 的 403 会给出 `message` 与 `documentation_url`，后者是一个具体
 * 的帮助链接——按字符数切会把链接切成半截，用户既读不到完整说明也点不开。这类体通常只有几百
 * 字符，留着不会把屏幕撑坏。
 *
 * **非 JSON 才截断**：出错时也可能返回一整页 HTML（代理拦截、网关错误页），几千字符全塞进错误
 * 信息会把菜单提示语挤没。这种情况下保留开头一段就够判断性质。
 */
function failureReason(body: string): string {
  const trimmed = body.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return trimmed.replace(/\s+/g, ' ')
  return `${trimmed.slice(0, 200).replace(/\s+/g, ' ')}${trimmed.length > 200 ? '…' : ''}`
}

/**
 * 请求一个 API 地址并解析 JSON。
 *
 * 401/403 在匿名请求下通常是触发了速率限制，此时 GitHub 会带上说明原因的响应体，
 * 把它带进错误信息比只报状态码有用。
 */
async function fetchJson(ref: RepoRef, url: URL, proxyUrl: string): Promise<unknown> {
  const response = await proxiedFetch(proxyUrl, url.href, { headers: headersOf(ref) })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`GitHub API ${String(response.status)}：${failureReason(body)}`)
  }
  return response.json()
}

/**
 * 从一个 tag 条目里取名字，非字符串或结构不符时为 undefined。
 */
function tagNameOf(entry: unknown): string | undefined {
  if (typeof entry !== 'object' || entry === null) return undefined
  const { name } = entry as { name?: unknown }
  return typeof name === 'string' ? name : undefined
}

/**
 * 取仓库全部 tag 名，按 GitHub 返回顺序（从新到旧）。
 *
 * 翻页到返回条数不足一页为止：只有 `PER_PAGE` 恰好等于仓库 tag 总数时，
 * 那一页是满的而下一页为空，多取一次空页不会出错，只是多一次请求。
 */
export async function listTags(ref: RepoRef, proxyUrl: string): Promise<string[]> {
  const tags: string[] = []
  for (let page = 1; ; page += 1) {
    const body: unknown = await fetchJson(ref, apiUrl(ref, '/tags', { per_page: PER_PAGE, page }), proxyUrl)
    if (!Array.isArray(body)) break
    const names = body.map(entry => tagNameOf(entry)).filter(name => name !== undefined)
    tags.push(...names)
    if (body.length < PER_PAGE) break
  }
  return tags
}

/**
 * 取某个 tag 对应的 release 正文。
 *
 * **按 tag 定向取，不拉列表**：`/releases/tags/<tag>` 只返回这一个 release，几百字节；而拉
 * `?per_page=100` 会把全部 release 一起取回（实测本仓库 284 KB），再在客户端线性查找。请求次数相同
 * 而传输量差两个数量级，直连时那段延迟用户能明确感觉到。
 *
 * 该 tag 没有发布 release 时 GitHub 返回 404，这里翻成 undefined 而不是抛错：调用方要区分的是
 * 「没有说明」与「取不到」，前者由一句提示就地处理。
 */
export async function releaseBodyOf(ref: RepoRef, tag: string, proxyUrl: string): Promise<string | undefined> {
  const response = await proxiedFetch(proxyUrl, apiUrl(ref, `/releases/tags/${encodeURIComponent(tag)}`, {}).href, {
    headers: headersOf(ref),
  })
  if (response.status === 404) return undefined
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`GitHub API ${String(response.status)}：${failureReason(body)}`)
  }
  const parsed: unknown = await response.json()
  // 数组同样不是 release：不排除也不会出错（数组没有 `body` 属性），但与本文件 `listTags` 里
  // 「明确要求是数组」的判据放在一起时，两处的写法应当对称。
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
  const { body: text } = parsed as { body?: unknown }
  return typeof text === 'string' ? text : undefined
}
