/**
 * 桌面版按版本的就绪状态，存于 `manager/desktop.json`。
 *
 * **按版本而不是按实例**：准备好的东西是版本目录里的构建产物、运行时与 Electron 二进制，同一版本
 * 被几个实例绑着也共用这一份；存在实例上会让第二个实例重复准备一遍，实例删了重建又得再来一次。
 *
 * **记录只是必要条件，还要看产物在不在**：`desktop.json` 记的是「那次全流程构建成功过」，而用户随时
 * 可能手动删掉 `apps/desktop/lib`、`.desktop-build` 或 Electron 缓存。只信记录的话，启动会因缺文件
 * 失败，而界面上它一直显示「已就绪」。因此 {@link isReady} 同时检查那两个目录——见
 * `DesktopOperations.artifactsPresent`。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { writeJsonAtomic } from 'dsh-pgnqukezrdxmhjso-base/common/AtomicWrite.ts'
import { join } from 'node:path'
import { DesktopOperations } from './desktop.ts'
import { Environment } from './environment.ts'

/** 状态文件名。 */
const STATE_FILE = 'desktop.json'

/** 一个版本的状态。 */
interface VersionState {
  /** 是否已跑完一次完整的桌面版准备。 */
  ready: boolean
}

/** 状态文件的内容：版本目录名到该版本状态的映射。 */
type State = Record<string, VersionState>

/** 桌面版准备状态的读写。与 `StateStore` 分开：那个存全局开关，这里存按版本的映射。 */
export class DesktopStateStore extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)
  private readonly desktop = this.beanHelper.instance(DesktopOperations)

  /** {@link readState} 的缓存；写盘成功后换成刚写出去的那份。 */
  private cache: State | undefined

  private statePath(): string {
    return join(this.env.managerRoot(), STATE_FILE)
  }

  /**
   * 读整份状态。
   *
   * 文件缺失、不是 JSON、条目格式不对都按「没有记录」处理：这个文件只用来少跑一次几十秒的准备，
   * 读不了最多是重跑一遍，不该让调用方因此失败。
   *
   * **结果缓存在实例字段里。** 版本列表每画一行就查一次就绪状态，而 `readState` 是「读整个文件 +
   * 解析 JSON」；不缓存的话二十个版本一帧就要读二十遍。{@link writeState} 在写盘成功后把缓存换成
   * 刚写出去的那份，因此下次读到的就是新内容；写盘失败时缓存保持原样。
   */
  private readState(): State {
    if (this.cache !== undefined) return this.cache
    const path = this.statePath()
    if (!existsSync(path)) {
      this.cache = {}
      return this.cache
    }
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.cache = {}
        return this.cache
      }
      const state: State = {}
      for (const [name, value] of Object.entries(parsed)) {
        if (value === null || typeof value !== 'object' || Array.isArray(value)) continue
        const entry = value as Record<string, unknown>
        state[name] = { ready: entry.ready === true }
      }
      this.cache = state
      return state
    } catch {
      this.cache = {}
      return this.cache
    }
  }

  private async writeState(state: State): Promise<void> {
    const root = this.env.managerRoot()
    if (!existsSync(root)) mkdirSync(root, { recursive: true })
    await writeJsonAtomic(this.statePath(), state)
    // 磁盘已经是新内容，缓存里那份就过期了。
    this.cache = state
  }

  /**
   * 某个版本是否已跑完一次完整准备，且产物仍在本机。
   *
   * 两个条件都要满足：记录为就绪，且 `apps/desktop/lib` 与 `apps/desktop/.desktop-build` 都还在。
   * 后者是对「用户手动清理过」的兜底——记录只说明过去成功过，不能说明现在还能跑。
   */
  isReady(versionName: string): boolean {
    if (this.readState()[versionName]?.ready !== true) return false
    return this.desktop.artifactsPresent(join(this.env.versionsRoot(), versionName))
  }

  /**
   * 记录某个版本已就绪。只由「全流程构建成功」调用——单步跑完各自不构成可启动的完整状态。
   */
  async markReady(versionName: string): Promise<void> {
    // 在副本上改：`readState` 返回的是缓存对象本身，直接改它会让「写盘失败」也留下内存里的新状态，
    // 下次 `isReady` 就会报一个磁盘上并不存在的就绪。
    await this.writeState({ ...this.readState(), [versionName]: { ready: true } })
  }

  /**
   * 清掉某个版本的记录。版本目录被删除时调用，免得留下一条永远对不上的记录。
   */
  async forget(versionName: string): Promise<void> {
    const state = this.readState()
    if (state[versionName] === undefined) return
    // 重建一份而不是 `delete`：动态键删除会让对象落入字典模式，那点开销在这里不值得。
    const remaining: State = {}
    for (const [name, value] of Object.entries(state)) {
      if (name !== versionName) remaining[name] = value
    }
    await this.writeState(remaining)
  }

  /**
   * 清掉所有已经不对应任何版本目录的记录。
   *
   * 版本目录可能在管理器之外被删掉（手动清理、换机器搬过来的一半目录），那时 `forget` 不会被调用，
   * 记录就一直留着。它们在功能上无害（{@link isReady} 还要看产物，判不出就绪），但文件会越攒越脏，
   * 也让「这份记录里有哪些版本」不再可信。
   *
   * 启动时调用一次即可：运行期间删版本走的是 `forget`，不会留下孤儿。
   *
   * 不返回清掉了几条：唯一的调用方是启动体检，它对这个数字没有去处——要报给用户就得进日志界面，
   * 而体检发生在任何界面打开之前，且清掉几条属于「文件变干净了」，不是用户需要知道的事。
   */
  async pruneStale(): Promise<void> {
    const state = this.readState()
    const root = this.env.versionsRoot()
    const remaining: State = {}
    let removed = 0
    for (const [name, value] of Object.entries(state)) {
      // 目录还在就留着；判定只看目录是否存在，不看产物——产物缺失由 `isReady` 处理，不该抹掉记录。
      if (existsSync(join(root, name))) remaining[name] = value
      else removed += 1
    }
    if (removed === 0) return
    // 写不进去只意味着这些孤儿记录再留一次；它由每条启动路径无条件调用，抛出去会让程序起不来。
    try {
      await this.writeState(remaining)
    } catch {
      // 保持原记录，下一次启动再清。
    }
  }
}
