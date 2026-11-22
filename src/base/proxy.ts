/**
 * 系统代理的探测与表达：Windows 的系统代理设置、环境变量里的代理，以及把它们变成子进程可用的环境变量。
 *
 * 全是无状态工具：只读注册表与环境变量，产出一个普通对象，自身不持有任何跨次运行的字段，也不决定
 * 「什么时候该开代理」——那属于调用方的业务。
 */
import { execFileSync } from 'node:child_process'

/** 一个可用的 HTTP 代理。 */
export interface ProxyAddress {
  /** 形如 `http://127.0.0.1:8889`，可直接作为 `http_proxy` 的值。 */
  url: string
  /** 代理地址的来源：Windows 系统代理设置，或环境变量。 */
  source: 'registry' | 'environment'
  /** 不走代理的主机列表，来自系统的代理例外；没有例外时为空串。 */
  bypass: string
}

/** Windows 保存系统代理的那个注册表键。 */
const INTERNET_SETTINGS = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'

/**
 * 给「有没有协议前缀」的代理地址补上 `http://`。
 */
function withScheme(value: string): string {
  const trimmed = value.trim()
  if (trimmed === '') return ''
  return /^[a-z][a-z0-9+.-]*:\/\//iu.test(trimmed) ? trimmed : `http://${trimmed}`
}

/**
 * 从 `ProxyServer` 的值里取出 HTTP 代理地址。
 *
 * 这个值有两种写法：单个地址（`127.0.0.1:8889`，对所有协议生效），或按协议分别给出
 * （`http=127.0.0.1:8889;https=127.0.0.1:8889`）。后者优先取 `http=`，没有再退回 `https=`。
 */
function proxyFromServerValue(value: string): string {
  if (!value.includes('=')) return withScheme(value)
  let https = ''
  for (const part of value.split(';')) {
    const separator = part.indexOf('=')
    if (separator <= 0) continue
    const scheme = part.slice(0, separator).trim().toLowerCase()
    const address = part.slice(separator + 1).trim()
    if (address === '') continue
    if (scheme === 'http') return withScheme(address)
    if (scheme === 'https') https = address
  }
  return withScheme(https)
}

/**
 * `reg query` 给出的 DWORD 是不是非零。
 *
 * 不能只比对 `'0x0'`：同一个键在不同写入方手下有 `0x0`、`0x00000000`、`00000000` 几种写法，而
 * Windows 自己的设置界面写的是补满八位的那种。只认最短的形式会把「代理关闭」读成「代理开启」，
 * 于是用户关掉系统代理之后，管理器仍去连一个已经不存在的代理端口。
 * @param value 注册表值的文本形式。
 * @returns 非零时为 true；解析不出数字时按关闭处理。
 */
function isNonZeroDword(value: string): boolean {
  const text = value.trim()
  const parsed = text.startsWith('0x') || text.startsWith('0X')
    ? Number.parseInt(text.slice(2), 16)
    : Number.parseInt(text, 10)
  return Number.isFinite(parsed) && parsed !== 0
}

/**
 * 读 Windows 系统代理设置。
 *
 * 非 Windows 平台直接返回 undefined：这里只覆盖本项目的实际运行平台，不做跨平台的代理发现。
 */
export function readRegistryProxy(): { url: string; bypass: string } | undefined {
  if (process.platform !== 'win32') return undefined
  let output: string
  try {
    output = execFileSync('reg', ['query', INTERNET_SETTINGS], { encoding: 'utf8', windowsHide: true })
  } catch {
    // 键不存在或 reg 不可用：两种情况都表示「这里没有可用的系统代理」。
    return undefined
  }
  let enabled = false
  let server = ''
  let bypass = ''
  for (const line of output.split(/\r?\n/u)) {
    const match = /^\s+(ProxyEnable|ProxyServer|ProxyOverride)\s+REG_\w+\s+(.*)$/u.exec(line)
    if (match === null) continue
    const [, name, raw] = match
    const value = (raw ?? '').trim()
    if (name === 'ProxyEnable') enabled = isNonZeroDword(value)
    else if (name === 'ProxyServer') server = value
    else bypass = value
  }
  if (!enabled) return undefined
  const url = proxyFromServerValue(server)
  if (url === '') return undefined
  return { url, bypass }
}

/**
 * 从一组大小写变体里取第一个非空的值。
 *
 * 环境变量的大小写在 Windows 上无所谓，在类 Unix 上却是两回事：`curl`、`wget`、`git` 都同时认
 * `HTTPS_PROXY` 与 `https_proxy`，且**大写优先**。用户手动 `export HTTPS_PROXY=…` 是常见做法，
 * 只认小写就等于读不到。
 * @param names 按优先级排列的变量名。
 * @returns 第一个非空、去空白后的值；都没有时为空串。
 */
function firstEnvironmentValue(names: readonly string[]): string {
  for (const name of names) {
    const value = process.env[name]
    if (value !== undefined && value.trim() !== '') return value.trim()
  }
  return ''
}

/**
 * 读环境变量里的代理。
 *
 * 大小写两种写法都认，与 `curl`、`git` 一致：大写优先，其次小写。`https_proxy` 排在 `http_proxy`
 * 之前，因为本管理器的请求全部走 HTTPS，用户分开设两个时应当听前者。
 *
 * **「大写优先」只在类 Unix 上有意义。** Windows 的 `process.env` 大小写不敏感，`HTTPS_PROXY` 与
 * `https_proxy` 根本是同一个键，Node 读出任一写法都返回同一个值。
 */
export function readEnvironmentProxy(): { url: string; bypass: string } | undefined {
  const url = withScheme(firstEnvironmentValue(['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy']))
  if (url === '') return undefined
  return { url, bypass: firstEnvironmentValue(['NO_PROXY', 'no_proxy']) }
}

/**
 * 当前可用的系统代理：Windows 系统代理设置优先，其次环境变量。
 *
 * 注册表优先是因为它才是用户口头说的「系统代理」；环境变量常被别的程序临时改写（例如某些工具会把
 * 自己监听的端口写进去），拿它当唯一来源容易把请求发给一个并非代理的服务。
 */
export function resolveSystemProxy(): ProxyAddress | undefined {
  const registry = readRegistryProxy()
  if (registry !== undefined) return { ...registry, source: 'registry' }
  const environment = readEnvironmentProxy()
  if (environment !== undefined) return { ...environment, source: 'environment' }
  return undefined
}

/**
 * 把一个代理表达成子进程用的环境变量。
 *
 * `NODE_USE_ENV_PROXY=1` 是开关：Node 的内置 `fetch` 默认不读代理环境变量，打开它才会读。
 * 其余三个是地址本身，缺了开关或地址任何一半都不生效。
 */
export function proxyEnvironment(proxy: ProxyAddress | undefined): NodeJS.ProcessEnv {
  if (proxy === undefined) return {}
  return {
    NODE_USE_ENV_PROXY: '1',
    http_proxy: proxy.url,
    https_proxy: proxy.url,
    // 系统代理例外里的内网与回环地址必须一并带过去：不带的话，访问本机服务也会被送进代理。
    ...(proxy.bypass.trim() === '' ? {} : { no_proxy: proxy.bypass.trim() }),
  }
}

/**
 * Electron 二进制下载的国内镜像地址。
 *
 * 这是 Electron 生态的公共镜像，与本项目无关，因此留在这个可整体搬走的文件里。
 */
export function electronMirrorDefault(): string {
  return 'https://npmmirror.com/mirrors/electron/'
}

/**
 * GitHub 下载代理的国内默认前缀。
 *
 * 同样是公共的第三方服务，与本项目无关，因此留在这个可整体搬走的文件里。
 */
export function githubProxyDefault(): string {
  return 'https://gh-proxy.org/'
}

/**
 * 让 git 与它派生的子进程（含 pnpm 内部的 git 解析）使用本管理器的独立配置，并且**任何情况下都不弹
 * 登录框**。
 *
 * 三件事：
 *
 * 1. `GIT_CONFIG_GLOBAL` 指向本管理器的配置文件，于是代理设置只作用于这些子进程，用户的 `~/.gitconfig`
 *    不被读写。
 * 2. `credential.helper` 在**命令行层**被覆盖成空串：这是切断登录框最直接的一刀——git 需要凭据时
 *    不再去找任何助手程序，那个会弹窗的 credential manager 因此根本不会启动。用命令行层覆盖而不是
 *    `GIT_CONFIG_NOSYSTEM`，是因为后者会把系统配置整体当不存在，连带丢掉 `core.autocrlf`（Windows
 *    行尾转换）、`filter.lfs`（LFS 大文件）与 `sslCAInfo`（证书路径）；实测前者对这几项零影响。
 * 3. `GIT_TERMINAL_PROMPT`、`GIT_ASKPASS`、`GCM_INTERACTIVE` 三道兜底：万一某条路径仍想询问，也
 *    只是立即拿到空答案并失败，绝不会停在等输入的状态。网络不稳时连接错误也会走到凭据询问这条路上，
 *    因此这三项与「用不用代理」无关，始终设置。
 */
export function gitProxyEnvironment(configPath: string): NodeJS.ProcessEnv {
  return {
    GIT_CONFIG_GLOBAL: configPath,
    // 命令行层覆盖只作用于这一项，系统配置里的其余内容照常生效。
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'credential.helper',
    GIT_CONFIG_VALUE_0: '',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: 'echo',
    GCM_INTERACTIVE: 'never',
  }
}

/**
 * 把代理前缀直接拼到一个 GitHub 地址前面。
 *
 * 前缀**直接前置**，因此它末尾必须带 `/`（前缀式代理）或 `=`（查询参数式代理）。这里不做归一化：
 * 补一个 `/` 会把参数式代理拼坏，而两种形态无法从字符串上可靠区分，猜错比不猜更糟。
 */
export function withGithubProxy(prefix: string, target: string): string {
  return prefix === '' ? target : `${prefix}${target}`
}
