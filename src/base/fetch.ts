/**
 * 走系统代理的 HTTP 请求：整个管理器的所有对外请求都经这里发出。
 *
 * 三条实测结论决定了这里的写法，换任何一种都会失败：
 *
 * - 不靠环境变量：`NODE_USE_ENV_PROXY` 只在进程启动时读一次，而管理器是运行中才知道要不要走代理。
 * - 用 undici 自带的 `ProxyAgent`：手写 dispatcher 一律 `fetch failed`。
 * - 用 undici 的 `fetch`，不用全局的：全局那份是另一个 undici 实例，不认这个 agent。
 */
import { ProxyAgent, fetch as undiciFetch } from 'undici'
import type { RequestInit, Response } from 'undici'

/** 当前请求用的调度器；代理地址变化时重建。 */
let current: { agent: ProxyAgent; url: string } | undefined

/**
 * 按代理地址取一个可复用的 `ProxyAgent`。
 *
 * 复用而不是每请求新建：`ProxyAgent` 内部维护连接池，每次重建等于丢掉全部已建立的隧道。
 */
function agentFor(proxyUrl: string): ProxyAgent {
  if (current !== undefined && current.url === proxyUrl) return current.agent
  // **先清空再建档。** `new ProxyAgent` 对非法地址会抛 `TypeError: Invalid URL`，若那一步在清空
  // 之前，`current` 会留着刚被关掉的旧 agent、且 url 仍是旧值；调用方吞掉这个错误之后若换回旧地址，
  // `agentFor` 会认为「就是它」而返回那个已关闭的连接池，之后每次请求都抛
  // `TypeError: The client is destroyed`——而用户看到的只是「代理怎么都用不了」。
  const previous = current
  current = undefined
  void previous?.agent.close()
  // proxy-exempt: 本模块就是代理实现本身——它按系统代理地址构造 agent，而不是绕过某个已配置的策略。
  const agent = new ProxyAgent(proxyUrl)
  current = { agent, url: proxyUrl }
  return agent
}

/**
 * 发一个可能走代理的 HTTP 请求。
 */
export async function proxiedFetch(proxyUrl: string, url: string, init: RequestInit): Promise<Response> {
  if (proxyUrl === '') return await undiciFetch(url, init)
  // proxy-exempt: 这里的 dispatcher 就是上面按系统代理地址构造的那个 agent。
  return await undiciFetch(url, { ...init, dispatcher: agentFor(proxyUrl) })
}

/**
 * 取出一次网络错误的原文。
 *
 * 必须读 `cause`：undici 在连接层失败时一律抛 `TypeError: fetch failed`，真实原因（`ECONNREFUSED`、
 * `ENOTFOUND`、TLS 握手被断开等）都在 `error.cause` 里，只取 `message` 等于没说。
 *
 * `cause` 是聚合错误时要往里再走一层：一个主机名解析出多个地址时，undici 把每个地址的失败包成
 * `AggregateError`，而它的 `message` 是空串、细节全在 `errors` 里。只看 `message` 会跳回
 * `fetch failed`，正好丢掉这条注释要保住的信息。
 *
 * 返回原文，不加工也不追加说明：用户据此判断是代理、DNS 还是目标站点的问题。
 */
export function describeNetworkError(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined
  const detail = cause instanceof AggregateError
    ? firstMessageOf(cause.errors)
    : undefined
  if (detail !== undefined) return detail
  if (cause instanceof Error && cause.message !== '') return cause.message
  if (error instanceof Error && error.message !== '') return error.message
  return String(error)
}

/**
 * 聚合错误里第一条带说明的子错误。
 * @param errors 子错误列表。
 * @returns 找到时返回它的原文，否则 undefined。
 */
function firstMessageOf(errors: readonly unknown[]): string | undefined {
  for (const item of errors) {
    if (item instanceof Error && item.message !== '') return item.message
  }
  return undefined
}
