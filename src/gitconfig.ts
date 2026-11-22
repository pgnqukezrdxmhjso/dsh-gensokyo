/**
 * GitHub 下载代理：把代理前缀写成一份**独立的 git 配置**，供本管理器启动的 git 与 pnpm 子进程使用。
 *
 * 为什么用 git 配置而不是在代码里逐个改 URL：`git clone` 由 git 自己发请求、`dsh plugin add` 由 pnpm
 * 内部的 git 解析发请求，两者都不经过本管理器的代码。只有 git 配置能同时覆盖它们，且**不必改动用户
 * 自己的 `~/.gitconfig`**——`GIT_CONFIG_GLOBAL` 指向本文件即可，作用范围严格限定在本管理器的子进程内。
 *
 * 文件里只维护 `[url "…"]` 一节，其余内容原样保留：用户可能想自己往里加配置，覆盖整个文件等于把
 * 他的手改冲掉。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Environment } from './environment.ts'

/** 配置文件在 `manager/` 下的文件名。 */
const CONFIG_FILE = 'gitconfig'

/** 要改写的上游域名，末尾带斜杠以便直接拼接。 */
const GITHUB_ORIGIN = 'https://github.com/'

/**
 * 从配置文件正文里去掉 `[url "…"]` 这一节，其余原样保留。
 *
 * 逐行扫描而不是正则整体替换：节的内容靠缩进与后续的 `[` 行界定，正则跨行匹配容易把下一节一起吃掉。
 */
function withoutUrlSection(text: string): string {
  const kept: string[] = []
  /** 当前是否正处在一个要丢弃的节内。 */
  let dropping = false
  for (const line of text.split('\n')) {
    const header = /^\s*\[([^\]]*)\]\s*$/.exec(line)
    if (header !== null) {
      const name = (header[1] ?? '').trim().toLowerCase()
      dropping = name.startsWith('url ')
      if (dropping) continue
    }
    if (dropping) continue
    kept.push(line)
  }
  // 去掉尾部因删节留下的连续空行，避免每次改写都让文件越长越空。
  while (kept.length > 0 && (kept[kept.length - 1] ?? '').trim() === '') kept.pop()
  return kept.length === 0 ? '' : `${kept.join('\n')}\n`
}

/**
 * GitHub 代理的 git 配置：写在 `manager/gitconfig`，由环境变量指给子进程。
 */
export class GitProxyConfig extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  /**
   * 配置文件的绝对路径。
   *
   * 调用方要把它传给子进程的 `GIT_CONFIG_GLOBAL`，因此必须可读。
   */
  path(): string {
    return join(this.env.managerRoot(), CONFIG_FILE)
  }

  /**
   * 把代理前缀写进配置文件。
   *
   * `prefix` 为空时只删掉 `[url "…"]` 一节、**文件本身保留**：用户可能往里加过自己的配置，删文件会
   * 一并丢掉；而且保留一个空文件让「改过」这件事在磁盘上可见。
   * @param prefix 它会被直接前置到 `https://github.com/` 之前，因此末尾需带 `/` 或 `=`。
   */
  apply(prefix: string): void {
    const path = this.path()
    // **读与写都要保护。** 注释里那句「写不进去不让启动失败」对读同样成立：`gitconfig` 可以存在
    // 但读不出来（被独占、权限不足、或被别的东西误建成了同名目录，那时 `readFileSync` 抛 EISDIR）。
    // 读取不在 `try` 里的话，这几种情况会把整个程序带走，而这不过是一份「代理有没有生效」的配置。
    let existing = ''
    try {
      if (existsSync(path)) existing = readFileSync(path, 'utf8')
    } catch {
      // 读不出来就当它是空的：下面会整份重写，用户原有内容随这次写入一起丢掉，但程序能起来。
    }
    const body = withoutUrlSection(existing)
    const section = prefix === ''
      ? ''
      : `[url "${prefix}${GITHUB_ORIGIN}"]\n\tinsteadOf = ${GITHUB_ORIGIN}\n`
    const next = section === '' ? body : `${body}${body === '' ? '' : '\n'}${section}`

    // 写不进去不让启动失败：这份配置只是让 git 与 pnpm 走代理，缺了它是「代理没生效」而不是
    // 「程序不能用」。它由 `applyProxy` 在每条启动路径的第一步调用，抛出去会把整个程序带走。
    try {
      mkdirSync(this.env.managerRoot(), { recursive: true })
      // 没有代理、也没有用户自己的内容时仍留一个空文件，让「这里会被本管理器写」这件事可见。
      writeFileSync(path, next, 'utf8')
    } catch {
      // 只读挂载、权限不足、磁盘满：跳过，本次启动的 git 操作不走代理。
    }
  }
}
