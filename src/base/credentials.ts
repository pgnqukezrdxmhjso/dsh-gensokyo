/**
 * GitHub 凭据的解析：从环境变量或本地 git 凭据管理器取一枚 token。
 *
 * **拿到就用，拿不到就匿名，全程不弹窗。** 匿名额度只有每小时 60 次，拉几个 tag 就可能耗尽；
 * 而用户机器上通常已经有 git 登录过的凭据，能够直接借用。
 *
 * **不能用 `git credential fill`。** 实测（本机，4 种 helper 各试一次）：对**没有**凭据的主机，
 * `fill` 会一直等待交互窗口，即使设了 `GCM_INTERACTIVE=never`、`GIT_TERMINAL_PROMPT=0` 也拦不住
 * （8 秒仍未返回）。而 `git credential-manager get` 在同样的开关下对无凭据的主机立即返回
 * `fatal: Cannot prompt because user interactivity has been disabled.`，退出码非 0，正好当作
 * 「没有凭据」处理。因此这里只用 `get`。
 *
 * **只问 `github.com`。** 管理器只和这一个主机打交道，不遍历、不猜测其他站点。
 */
import { execFile } from 'node:child_process'

/** 等待 git 凭据管理器的上限；超时就当没有凭据，不拖慢启动。 */
const CREDENTIAL_TIMEOUT_MS = 2000

/**
 * 从 `git credential-manager get` 的输出里取出 password 字段。
 */
function passwordOf(stdout: string): string {
  for (const line of stdout.split('\n')) {
    if (line.startsWith('password=')) return line.slice('password='.length).trim()
  }
  return ''
}

/**
 * 向本地 git 凭据管理器要一枚 GitHub token。
 *
 * 关闭交互（`GCM_INTERACTIVE=never`、`GIT_TERMINAL_PROMPT=0`）并设超时：没有凭据时命令会以非 0
 * 退出码立即返回，各种异常（git 未安装、helper 不存在、超时）一律当作「没有凭据」。
 */
function tokenFromGit(): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['credential-manager', 'get'],
      {
        env: { ...process.env, GCM_INTERACTIVE: 'never', GIT_TERMINAL_PROMPT: '0' },
        timeout: CREDENTIAL_TIMEOUT_MS,
        windowsHide: true,
      },
      (error, stdout) => {
        // 非 0 退出码、超时、命令不存在都走这里：没有凭据是正常情况，不是错误。
        if (error !== null) {
          resolve('')
          return
        }
        resolve(passwordOf(stdout))
      },
    ).stdin?.end('protocol=https\nhost=github.com\n\n')
  })
}

/**
 * 解析本次运行要用的 GitHub token。
 *
 * 顺序是环境变量 → git 凭据管理器 → 空串（匿名）。环境变量优先，因为它是用户显式设置的，
 * 而 git 里的凭据未必是用户想给这个工具用的。
 */
export async function resolveGithubToken(): Promise<string> {
  const fromEnv = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? ''
  if (fromEnv.trim() !== '') return fromEnv.trim()
  return await tokenFromGit()
}
