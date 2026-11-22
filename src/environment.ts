/**
 * 目录布局与本地版本扫描：基础文件夹的确定，以及 `versions/` 下已有版本目录的枚举与已构建判定。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { existsSync, lstatSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import semver from 'semver'
import { cliEntryOf, currentFolder, isCloneComplete } from './naming.ts'
import type { LocalVersion } from './naming.ts'

/**
 * 路径是否存在且是目录。
 *
 * `existsSync` 只看存在性，同名的普通文件也算存在；把它当成目录用会在下一次 `readdir` 抛 ENOTDIR。
 * @param path 待检查的路径。
 * @returns 存在且为目录时为 true。
 */
function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * 目录布局：基础文件夹的确定、由它派生的几个根目录，以及本地版本扫描。
 *
 * `--root` 与 `--cwd` 是两个必须在任何路径被读之前定下来的覆盖项，作为实例字段由容器统一持有。
 */
export class Environment extends BeanHelper.BeanType {
  /** `--root` 指定的基础文件夹；未指定时由 {@link baseRoot} 探测。 */
  private baseRootOverride: string | undefined

  /** `--cwd` 指定的启动工作目录；未指定时由 {@link launchCwd} 返回 undefined。 */
  private launchCwdOverride: string | undefined

  /**
   * 显式指定基础文件夹，覆盖自动探测。
   *
   * 目录必须已存在：`--root` 的用途是纠正探测结果（例如祖先目录里恰好有个无关的 `versions/`），
   * 指向一个不存在的路径多半是拼错了，此时静默新建一棵版本树会让人找不着东西。
   * @param root 基础文件夹路径，相对路径按当前工作目录解析。
   */
  setBaseRoot(root: string): void {
    const resolved = resolve(root)
    if (!existsSync(resolved)) {
      throw new Error(`--root 指定的目录不存在：${resolved}`)
    }
    this.baseRootOverride = resolved
  }

  /**
   * 显式指定启动出来的 dsh 的工作目录。
   *
   * 与 {@link setBaseRoot} 是两件事：那个决定管理器自己在哪棵树里干活，这个决定被启动的 dsh 在哪个
   * 目录里干活（它的工作区根）。两者从前都取执行位置，因此分不开——要让它找到基础文件夹就得 cd 到
   * 版本树所在处，被启动的 dsh 的工作区也就跟着变成那里。这个参数就是拆开它们的线。
   *
   * 目录必须已存在，理由同 {@link setBaseRoot}：指向不存在的路径多半是拼错了，静默回退成继承会让
   * 用户以为它已经生效。
   * @param cwd 相对路径按当前工作目录解析。
   */
  setLaunchCwd(cwd: string): void {
    const resolved = resolve(cwd)
    if (!existsSync(resolved)) {
      throw new Error(`--cwd 指定的目录不存在：${resolved}`)
    }
    this.launchCwdOverride = resolved
  }

  /**
   * 启动出来的 dsh 的工作目录。
   */
  launchCwd(): string | undefined {
    return this.launchCwdOverride
  }

  /**
   * 从执行位置逐级上溯，取第一个含 `versions/` 的目录。
   *
   * 走到盘符根仍没找到时返回执行位置本身，让首次使用的人在当前目录下建出一棵新的版本树。
   */
  private detectBaseRoot(): string {
    const start = process.cwd()
    let dir = start
    for (;;) {
      // 必须是**目录**：`existsSync` 对同名的普通文件也返回真，认了它之后
      // `versionsRoot()` 会给出一个文件路径，`listLocalVersions` 的 `readdirSync` 直接抛 ENOTDIR。
      if (isDirectory(join(dir, 'versions'))) return dir
      const parent = dirname(dir)
      if (parent === dir) return start
      dir = parent
    }
  }

  /**
   * 基础文件夹：`versions/`、`data/`、`manager/` 三者共同的父目录。
   *
   * 按执行位置探测而不是按本文件的位置推算：打包发布后本文件在 `dist/`、开发时在 `src/`，
   * 两种布局的层级关系没有理由一致；而执行位置在两种场景下都是「管理器这次是在哪里被调起来的」。
   * 开发时从插件目录出发会一路找到 `deepseek-harness/`，发布后被放在任意目录时则就地新建。
   */
  baseRoot(): string {
    return this.baseRootOverride ?? this.detectBaseRoot()
  }

  /**
   * dsh 版本文件夹：`versions/`。
   */
  versionsRoot(): string {
    return join(this.baseRoot(), 'versions')
  }

  /**
   * 实例根目录：`instances/`，取代了原先扁平的 `data/`。
   *
   * 每个实例一个目录，里面是自己的配置与 `data/`（该实例的 DSH_HOME）；因此同一个版本可以被多个
   * 实例绑着跑，各自的数据互不干扰。
   */
  instancesRoot(): string {
    return join(this.baseRoot(), 'instances')
  }

  /**
   * 管理器自己的状态目录，与 `data/` 平级；存放每日更新检查等跨次运行的状态。
   */
  managerRoot(): string {
    return join(this.baseRoot(), 'manager')
  }

  /**
   * 本机全局那套 dsh 数据目录，也就是 `dsh` 不带 `DSH_HOME` 时自己用的那个。
   *
   * 取值顺序与 dsh 自己的 `resolveDshHome` 一致：`$DSH_HOME` 非空白时用它，否则用 `~/.dsh`。
   * 照着这条规则算而不是写死 `~/.dsh`，是为了与 dsh 认的是同一个目录——用户若设过 `DSH_HOME`，
   * 写死就会指向一个空目录，而「复制全局数据」这个用途也就落空了。
   */
  userDshHome(): string {
    const fromEnv = process.env.DSH_HOME
    if (fromEnv !== undefined && fromEnv.trim() !== '') return resolve(fromEnv.trim())
    return join(homedir(), '.dsh')
  }

  /**
   * 本机全局 dsh 数据目录是否存在。
   *
   * 只有存在时才把「复制全局数据」列为可选项：不存在时列出来只会让用户选中之后得到一个空实例，
   * 而空实例与「新建」没有区别，那个选项就变成了误导。
   */
  hasUserDshHome(): boolean {
    return existsSync(this.userDshHome())
  }

  /**
   * 比较两个本地版本目录名，新的排在前面。
   *
   * 按版本号比而不是按目录名字母序：字母序会把 `v0.10.0` 排在 `v0.2.0` **前面**，而它其实是更晚的
   * 版本。prelease 的先后（`rc.2 > rc.1`、`0.2.0-rc.2 < 0.2.0`）也交给 `semver`，手写容易出错。
   *
   * 解析不了的目录名排到最后并按字母序排列：它们不是版本号，没有前后可言，集中放在末尾既不打乱
   * 版本之间的顺序，也不会因为每次 `readdir` 返回次序不同而抖动。
   */
  private compareVersionsDescending(a: string, b: string): number {
    const left = semver.valid(a)
    const right = semver.valid(b)
    if (left === null && right === null) return a.localeCompare(b)
    if (left === null) return 1
    if (right === null) return -1
    return semver.rcompare(left, right)
  }

  /**
   * 枚举 `versions/` 下的版本目录，排除 `current`。
   *
   * `current` 被排除是因为切换版本后它是一个目录联接，指向其中某个版本目录；
   * 不排除会把它和它指向的版本重复列出。
   *
   * **克隆没完成的目录也排除。** 它们只在被打断的那一刻存在（`.git` 建好、`objects` 空、工作区没有
   * 文件），列出来会让用户以为这个版本可用：本地列表里能选、tag 列表标「本地已存在」、点克隆回
   * 「已存在」。排除之后它等同于「本地没有」，用户点克隆就会删掉残留重来。
   */
  async listLocalVersions(): Promise<LocalVersion[]> {
    const root = this.versionsRoot()
    if (!existsSync(root)) return []
    let names: string[]
    try {
      names = readdirSync(root)
    } catch {
      // 路径在判断与枚举之间被换成了文件、或被独占：当作「一个版本都没有」，不让它把整个程序带走。
      return []
    }
    // 枚举与判断之间目录可能被删掉（用户同时在资源管理器里清理、或同步工具正在动它），
    // `lstatSync` 那时会抛 ENOENT。这里的判据是「跳过它」，与 `space.ts`、`profiles.ts`
    // 的同名循环一致——不包起来的话异常会冒到顶层，把整个程序带走。
    const candidates: Array<{ name: string; path: string }> = []
    for (const name of names) {
      if (name === currentFolder) continue
      const path = join(root, name)
      try {
        if (lstatSync(path).isDirectory()) candidates.push({ name, path })
      } catch {
        // 目录已经不在：它本来也不该出现在列表里。
      }
    }
    // 并发探测而不是逐个 `await`：每个目录要起一次 git（实测约 100 毫秒），串行下十个版本就是
    // 近一秒的等待；这些探测彼此独立，同时发起时总耗时只取决于最慢的那个。
    const complete = await Promise.all(candidates.map(entry => isCloneComplete(entry.path)))
    const entries: LocalVersion[] = []
    for (const [index, entry] of candidates.entries()) {
      if (complete[index] !== true) continue
      entries.push({ name: entry.name, root: entry.path, built: existsSync(cliEntryOf(entry.path)) })
    }
    return entries.toSorted((a, b) => this.compareVersionsDescending(a.name, b.name))
  }
}
