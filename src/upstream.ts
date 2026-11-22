/**
 * 本管理器绑定的上游仓库。这是本项目专属的知识，因此不属于 `base/`。
 */
import { resolveGithubToken } from './base/credentials.ts'
import type { RepoRef } from './base/github.ts'

/**
 * 上游仓库的 `owner/name`。
 *
 * 放这里而不是写死在 `base/github.ts`：那个文件是通用的 GitHub REST 封装，换一个工具复用时不该
 * 带着本项目的仓库名。
 *
 * 也只在这里定义一次：`local.ts` 用它拼克隆地址，否则改名时会出现「REST 查这个、git clone
 * 那个」的分叉。
 */
export const REPO = 'deepseek-ai/deepseek-harness'
/** User-Agent；GitHub 要求匿名请求也带上。 */
const USER_AGENT = 'dsh-gensokyo'

/** 解析过一次的 token；`undefined` 表示还没解析过。 */
let cached: string | undefined

/**
 * 取上游仓库的请求描述。
 *
 * token 只在第一次调用时解析，之后复用：`git credential-manager get` 要起一个子进程，
 * 每次拉 tag 都跑一遍没有意义。解析失败（没有凭据）时记住空串，不会反复重试。
 */
export async function upstream(): Promise<RepoRef> {
  cached ??= await resolveGithubToken()
  return { repo: REPO, userAgent: USER_AGENT, token: cached }
}
