/** 管理器自己的状态：跨次运行要记住的事实，存于 `manager/state.json`。 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { writeJsonAtomic } from 'dsh-pgnqukezrdxmhjso-base/common/AtomicWrite.ts'
import { join } from 'node:path'
import { Environment } from './environment.ts'

/** 状态文件名。 */
const STATE_FILE = 'state.json'

/** 持久化的状态。 */
interface State {
  /** 最近一次做过更新检查的日期，形如 `2026-10-03`。 */
  lastCheckDate?: string
  /**
   * 是否让本管理器与它启动的子进程遵守系统代理。
   *
   * 首次运行时按所在时区写定默认值（中国大陆为开），之后只听用户自己的开关；缺字段表示还没定过。
   */
  followSystemProxy?: boolean
  /**
   * Electron 二进制下载使用的镜像地址。
   *
   * 空串表示用户显式要求「不用镜像」，与「还没定过」（缺字段）区分开：后者首次运行时会按地区给默认
   * 值，前者不会。
   */
  electronMirror?: string
  /**
   * GitHub 下载走的代理前缀。
   *
   * 拼法是**直接前置**：`<前缀>https://github.com/…`。因此前缀末尾必须带 `/`（前缀式代理）或
   * `=`（查询参数式代理），否则拼出来是畸形地址。
   *
   * 空串表示用户显式要求「不用代理」，与「还没定过」（缺字段）区分开：后者首次运行时会按地区给默认
   * 值，前者不会。
   */
  githubProxy?: string
}

/** 管理器自身的跨次运行状态。 */
export class StateStore extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  private statePath(): string {
    return join(this.env.managerRoot(), STATE_FILE)
  }

  /**
   * 读状态；文件不存在或内容不可用时当作空状态。
   *
   * 不用「读不出就报错」：这个文件只用于「每天少查一次上游」这类优化，读不了最多是多查一次，
   * 不该让启动因此失败。
   */
  private readState(): State {
    const path = this.statePath()
    if (!existsSync(path)) return {}
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
      // 数组同样是「不可用」：不排除它也不会出错（下面的字段校验会全部落空），但那样「这是不是一份
      // 状态」就得靠读完四行才知道。与 `desktop-state.ts` 的同一处保持同一个判据。
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
      const stored = parsed as { lastCheckDate?: unknown; followSystemProxy?: unknown; electronMirror?: unknown; githubProxy?: unknown }
      const state: State = {}
      if (typeof stored.lastCheckDate === 'string') state.lastCheckDate = stored.lastCheckDate
      if (typeof stored.followSystemProxy === 'boolean') state.followSystemProxy = stored.followSystemProxy
      // 空串是有效值（用户显式要求不用镜像／代理），因此只剔除类型不对的项，不剔除空串。
      if (typeof stored.electronMirror === 'string') state.electronMirror = stored.electronMirror
      if (typeof stored.githubProxy === 'string') state.githubProxy = stored.githubProxy
      return state
    } catch {
      return {}
    }
  }

  /**
   * 今天的日期，形如 `2026-10-03`。
   *
   * 取本地时区而不是 UTC：判据是「用户今天是否已见过检查结果」，按用户日历算才符合直觉。
   */
  private today(): string {
    const now = new Date()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${String(now.getFullYear())}-${month}-${day}`
  }

  /**
   * 今天是否还没做过更新检查。
   */
  needsDailyCheck(): boolean {
    return this.readState().lastCheckDate !== this.today()
  }

  /**
   * 记下今天已做过更新检查。
   *
   * 写不进去只意味着下次启动再查一遍上游，不该让启动失败，因此与 {@link rememberDefault} 同样吞掉
   * 写盘异常——它也在启动路径上。
   */
  async markChecked(): Promise<void> {
    await this.rememberDefault({ ...this.readState(), lastCheckDate: this.today() })
  }

  /**
   * 当前的代理开关。
   *
   * 还没定过（`state.json` 里没有这一项）时按所在时区写定一次默认值，之后就照存的来：用户关掉之后
   * 不会因为换了个时区又被自动打开。
   */
  async followSystemProxy(chinaDefault: boolean): Promise<boolean> {
    const state = this.readState()
    if (state.followSystemProxy !== undefined) return state.followSystemProxy
    await this.rememberDefault({ ...state, followSystemProxy: chinaDefault })
    return chinaDefault
  }

  /**
   * 切换代理开关。
   */
  async setFollowSystemProxy(value: boolean): Promise<void> {
    await this.write({ ...this.readState(), followSystemProxy: value })
  }

  /**
   * 当前的 Electron 镜像地址。
   *
   * 还没定过时按地区给默认值并写定；`''` 是用户显式选择的「不用镜像」，原样返回。
   */
  async electronMirror(chinaDefault: string): Promise<string> {
    const state = this.readState()
    if (state.electronMirror !== undefined) return state.electronMirror
    await this.rememberDefault({ ...state, electronMirror: chinaDefault })
    return chinaDefault
  }

  /**
   * 设置 Electron 镜像地址。
   */
  async setElectronMirror(value: string): Promise<void> {
    await this.write({ ...this.readState(), electronMirror: value })
  }

  /**
   * 当前的 GitHub 代理前缀。
   *
   * 还没定过时按地区给默认值并写定；`''` 是用户显式选择的「不用代理」，原样返回。
   */
  async githubProxy(chinaDefault: string): Promise<string> {
    const state = this.readState()
    if (state.githubProxy !== undefined) return state.githubProxy
    await this.rememberDefault({ ...state, githubProxy: chinaDefault })
    return chinaDefault
  }

  /**
   * 设置 GitHub 代理前缀。
   */
  async setGithubProxy(value: string): Promise<void> {
    await this.write({ ...this.readState(), githubProxy: value })
  }

  /**
   * 把算出来的默认值写定。
   *
   * 与 {@link write} 分开：这个文件只用于「每天少查一次上游」这类优化，而写定默认值发生在**读配置**
   * 的路径上（`applyProxy` 是每条启动路径的第一步）。`manager/` 不可写时若让异常抛出去，整个程序就
   * 起不来了——而这一项写不进去最多是下次再算一遍默认值。
   * @param state 要写入的完整状态。
   */
  private async rememberDefault(state: State): Promise<void> {
    try {
      await this.write(state)
    } catch {
      // 只读挂载、权限不足、磁盘满：沿用算出来的默认值，不落盘。
    }
  }

  private async write(state: State): Promise<void> {
    const root = this.env.managerRoot()
    if (!existsSync(root)) mkdirSync(root, { recursive: true })
    await writeJsonAtomic(this.statePath(), state)
  }
}
