/**
 * 本地版本操作：克隆指定 tag、构建与重新构建版本、删除本地版本、按实例启动某个版本。
 *
 * 跑子进程的地方一律把输出收进 {@link LogRunner}，不直接打印到终端：子进程的输出因此留在管理器
 * 自己的屏幕里，跑多久都能翻看，也随时能按 Ctrl+C 中止。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { existsSync, lstatSync, rmSync } from 'node:fs'
import { Environment } from './environment.ts'
import type { DesktopOperations } from './desktop.ts'
import type { LocalVersion } from './naming.ts'
import { cliEntryOf } from './naming.ts'
import type { LogRunner, RunOutcome } from './base/runner.ts'
import { findFreePort, portInArgs, stripPort } from './base/port.ts'
import { SpaceStore } from './space.ts'
import type { Space, SpaceConfig } from './space.ts'
import { NO_FREE_PORT, RUNNING_PNPM_CLEAN, userDataLine } from './text.ts'
import { REPO } from './upstream.ts'

/** 上游仓库地址，「克隆到本地」从这里克隆。仓库名取自 `upstream.ts`，与 REST 那侧同一处定义。 */
const UPSTREAM_REPO = `https://github.com/${REPO}.git`

/** 让 pnpm 在输出不是终端时仍按「原地刷新」画进度，理由见 {@link buildVersion}。 */
const REPORTER_FLAG = '--reporter=default'

/** 端口探测的起点，与 dsh web 的默认端口一致。参数文本里没写端口时从这里开始找。 */
const FIRST_PORT = 3080

/** 一次启动备好的东西：参数、最终端口、启动前要写进日志的说明。 */
export interface Launch {
  /** 要发给 dsh 的参数，不含 `--profile`（那个由启动方统一加在最前）。 */
  args: string[]
  /** 最终使用的端口；一个都探测不到时为 undefined，此时参数里也没有 `--port`。 */
  port: number | undefined
  /** 启动前要写进日志的说明，如「端口 4100 已被占用，改用 4101」。 */
  notes: string[]
}

/**
 * 一次启动的字段串，形如 `qwe (profile: web，版本: v0.2.1-rc.2，端口: 3082)`。
 *
 * 日志界面的标题与启动日志都要这一段，抽出来只有一份：两处各拼一次的话，将来改字段顺序或
 * 分隔符就会分叉。端口没探测到时整段省掉，而不是写「未指定」。
 * @param port undefined 时不写该字段。
 */
export function launchLabel(space: string, profile: string, version: string, port: number | undefined): string {
  const fields = [`profile: ${profile}`, `版本: ${version}`]
  if (port !== undefined) fields.push(`端口: ${String(port)}`)
  return `${space} (${fields.join('，')})`
}

/**
 * 本地版本操作。
 *
 * 这些动作都要读 `versions/`、`instances/` 与实例配置，因此经容器取 {@link Environment} 与
 * {@link SpaceStore}，与菜单层用的是同一份实例。
 */
export class LocalOperations extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  /**
   * 克隆指定 tag 到 `versions/<版本号>`，深度 1。
   *
   * 输出交给调用方给的日志去向，不直接打印：跑克隆要几分钟，用户得能翻看进度，也得能按 Ctrl+C 中止。
   */
  cloneTag(
    runner: LogRunner,
    tag: string,
    version: string,
    target: string,
  ): Promise<RunOutcome> {
    runner.note(`正在克隆 ${tag} 到 ${target}（深度 1）……`)
    return runner.run({
      command: 'git',
      // `--progress` 不能省：输出被接进管道时 git 默认**不报告进度**（它按「不是终端」处理），
      // 而这里的日志界面正是一根管道，于是克隆全程屏幕上什么都不动、最后直接蹦出结果。
      args: ['clone', '--progress', '--depth', '1', '--branch', tag, UPSTREAM_REPO, target],
    })
  }

  /**
   * 在版本目录内依次执行 `pnpm install` 与 `pnpm run build`。
   *
   * 顺序不能颠倒：仓库 README 的 Run from source 明确先 install 再 build，
   * 没有依赖时 `pnpm run build` 的 tsc 与 tsdown 都无法运行。
   *
   * **两条命令都显式指定 `--reporter=default`**：pnpm 在输出不是终端时会把 reporter 换成
   * `append-only`（`pnpm.mjs` 里 `if (config.ci || !process.stdout.isTTY) return 'append-only'`），
   * 而本管理器的日志界面正是用管道接子进程输出，于是原本原地刷新的进度行变成每行追加——
   * 装 900 多个包时刷出成百上千行，把真正的输出挤出 5000 行的窗口。显式指定的 reporter 优先于
   * 那条判定，因此进度恢复原地刷新；由此产生的光标移动序列由日志界面统一清掉，不会显示出来。
   *
   * 该参数要写在**子命令之前**，且不进 `steps`：位置必须如此，因为
   * `pnpm run <脚本> <参数>` 会把脚本名之后的参数原样传给脚本，写成
   * `pnpm run build --reporter=default` 会让 `tsc` 收到一个它不认识的参数并失败；而不进 `steps`
   * 是为了让日志里那行「正在执行 pnpm install……」保持成用户认得的命令。
   */
  async buildVersion(runner: LogRunner, versionRoot: string): Promise<RunOutcome> {
    const steps: string[][] = [['install'], ['run', 'build']]
    for (const args of steps) {
      runner.note(`正在执行 pnpm ${args.join(' ')}……`)
      // shell 为真只为省事：参数都是写死的（install、run build 等），不存在注入面。
      const outcome = await runner.run({
        command: 'pnpm',
        args: [REPORTER_FLAG, ...args],
        cwd: versionRoot,
        shell: true,
      })
      if (outcome.kind !== 'ok') return outcome
    }
    return { kind: 'ok', detail: '' }
  }

  /**
   * 在版本目录内执行 `pnpm run clean`，再按 {@link buildVersion} 走一遍构建。
   *
   * 与 {@link buildVersion} 的区别只有开头那一步 `clean`：版本管理里已构建过的版本再构建时给的是
   * 「重新构建」，先清掉旧产物才能保证编出来的东西不含上一次的残留。
   *
   * `clean` **不删 `node_modules`**（`scripts/clean.ts` 的注释写明 package-local 的 `node_modules`
   * 要保留），因此这里不必再补一次 `pnpm install`；真缺依赖时 `pnpm run` 自己会先补
   * （pnpm 的 `verify-deps-before-run` 默认值为 `install`）。
   */
  async rebuildVersion(runner: LogRunner, versionRoot: string): Promise<RunOutcome> {
    runner.note(RUNNING_PNPM_CLEAN)
    const cleaned = await runner.run({
      command: 'pnpm',
      args: [REPORTER_FLAG, 'run', 'clean'],
      cwd: versionRoot,
      shell: true,
    })
    if (cleaned.kind !== 'ok') return cleaned
    return await this.buildVersion(runner, versionRoot)
  }

  /**
   * 删除一个版本目录。
   *
   * 不跟随目录联接：`versions/current` 也是一个目录项，但它指向别的版本，跟着它递归删除会把被指向
   * 的那个版本一起删掉。调用方传进来的版本来自 `listLocalVersions`（那里已排除 `current`），这道
   * 检查是为了不依赖调用方的正确性。
   *
   * 入参收整个 `LocalVersion` 而不是「名字 + 路径」两个字符串：那两个值必须指向同一个版本，而分开
   * 传就允许了错配——名字说 A、路径说 B 时，绑定检查放行的依据是 A，被删掉的却是 B。实测传错一次
   * 就真的删掉了另一个版本，因此把两者绑成一个对象。
   */
  removeVersion(version: LocalVersion): boolean {
    if (!existsSync(version.root)) return false
    if (this.spaceStore.spacesUsingVersion(version.name).length > 0) return false
    // 联接指向别处，递归删除会波及目标，因此遇到联接直接拒绝。
    //
    // `lstatSync` 要包起来：上一句 `existsSync` 与这一句之间目录可能已被删掉（用户同时在清理）。那时
    // 判成「不删」而不是抛出去——它本来也正要消失。
    try {
      if (lstatSync(version.root).isSymbolicLink()) return false
    } catch {
      return false
    }
    // 删不掉（有文件被占用）时回报失败，不让异常崩掉调用方。
    try {
      rmSync(version.root, { recursive: true, force: true })
    } catch {
      return false
    }
    // 与 `SpaceStore.removeSpace`、`ProfileStore.removeProfileDir` 同一判据：`rmSync` 不抛不等于
    // 真删掉了，回报之前复查一次，否则调用方会显示「已删除」而列表里那一项还在。
    return !existsSync(version.root)
  }

  /**
   * 启动一个实例所绑定的版本，该实例的数据目录作为它的 Harness home。
   *
   * 跑的是编译产物 `apps/cli/lib/bin.js`，不是源码：仓库根的 `dsh` 脚本走 `tsx` 转译源码，那是
   * 开发用的路径。
   *
   * 显式发 `--profile <名>`，不依赖 dsh「首个位置参数即 profile 名」的隐式规则：那条规则只在参数
   * 恰好排在第一位时成立，而管理器要发的参数不止一个。
   *
   * home 指到实例自己的 `data/`，于是每个实例的登录态与配置互相独立；工作目录由 `--cwd` 决定，不给时
   * 继承管理器的工作目录（见 `environment.ts` 的 `launchCwd`）。
   *
   * 端口由 {@link applyPort} 在启动这一刻决定，不来自配置。
   * @param forwarded 给定时完全替换该 profile 的参数文本。
   */
  async runVersion(
    runner: LogRunner,
    space: string,
    config: SpaceConfig,
    versionRoot: string,
    profile: string,
    forwarded: string[] = [],
  ): Promise<RunOutcome> {
    const launch = await this.prepareLaunch(config, profile, forwarded)
    return await this.runPrepared(runner, space, config, versionRoot, profile, launch, true)
  }

  /**
   * 备好一次启动的参数与端口，但**不**启动。
   *
   * 与 {@link runVersion} 分开，是因为调用方要先知道端口才能写日志界面的标题（见
   * {@link Launch.port}），而标题在打开界面那一刻就固定了。
   * @param forwarded 给定时完全替换该 profile 的参数文本。
   */
  async prepareLaunch(
    config: SpaceConfig,
    profile: string,
    forwarded: string[] = [],
  ): Promise<Launch> {
    // 命令行给的转发参数整段替换该 profile 存的那条文本，与 `--` 的既有语义一致。
    const extra = forwarded.length > 0
      ? forwarded
      : this.spaceStore.splitArgsText(config.profiles[profile]?.args ?? '')
    return await this.applyPort(extra, forwarded.length > 0)
  }

  /**
   * 用备好的参数启动。
   * @param reportTarget 是否为「没有日志界面标题」的路径补写启动目标：`-r` 直启看不到标题，这一行
   *   是它唯一的交代；菜单启动有标题，不重复写。
   */
  async runPrepared(
    runner: LogRunner,
    space: string,
    config: SpaceConfig,
    versionRoot: string,
    profile: string,
    launch: Launch,
    reportTarget = false,
  ): Promise<RunOutcome> {
    const cliEntry = cliEntryOf(versionRoot)
    if (!existsSync(cliEntry)) {
      return {
        kind: 'failed',
        detail: `实例 ${space} 的 dsh ${config.version} 未构建，缺少 ${cliEntry}，请先在「版本管理」构建`,
      }
    }
    const home = this.spaceStore.spaceDataOf(space)
    for (const note of launch.notes) runner.note(note)
    const args = ['--profile', profile, ...launch.args]
    const cwd = this.env.launchCwd()
    // 「正在启动 …」只在 `-r` 里写：菜单启动那次，日志界面的标题已经是「启动 <同一个标签>」，
    // 正文再写一遍是同一句话出现两次。`-r` 不打开日志界面、也就没有标题，这几行是它唯一的交代。
    if (reportTarget) runner.note(`正在启动 ${launchLabel(space, profile, config.version, launch.port)}`)
    runner.note(`Harness home: ${home}`)
    // 工作目录两条路径都写：它是这次启动实际跑在哪个目录，直接决定 dsh 打开哪个项目，而标题与
    // 结果行都说明不了它。未指定 `--cwd` 时子进程继承管理器的工作目录，取 `process.cwd()` 才是实话。
    runner.note(`cwd: ${cwd ?? process.cwd()}`)
    return await runner.run({
      command: process.execPath,
      args: [cliEntry, ...args],
      ...(cwd === undefined ? {} : { cwd }),
      env: { ...process.env, DSH_HOME: home },
    })
  }

  /**
   * 启动一个实例的桌面版。
   *
   * 与原 profile 的启动分开：桌面版由 Electron 开窗口，不做端口探测、不拼 `--profile`，它读的是
   * `DSH_HOME` 与自己的用户数据目录。
   */
  async runDesktop(
    runner: LogRunner,
    space: Space,
    versionRoot: string,
    desktop: DesktopOperations,
  ): Promise<RunOutcome> {
    const config = space.config
    if (config === undefined) return { kind: 'failed', detail: '读取配置失败' }
    const home = this.spaceStore.spaceDataOf(space.name)
    const userData = desktop.userDataOf(space.name)
    runner.note(`Harness home: ${home}`)
    runner.note(userDataLine(userData))
    return await desktop.launch(runner, versionRoot, {
      ...process.env,
      DSH_HOME: home,
      DSH_DESKTOP_USER_DATA_DIR: userData,
    })
  }

  /**
   * 决定这次启动用哪个端口，并把 `--port` 落进参数里。
   *
   * 三档，按优先级：
   * 1. 命令行 `--` 之后写了端口——原样使用，不探测。
   * 2. profile 的参数文本里写了端口——以它为起点向上探测。
   * 3. 两处都没写——从 {@link FIRST_PORT} 起探测。
   *
   * 探测出的端口若与该 profile 文本里写的不相同，就写进参数；相同则不重复添加，免得 dsh 收到两个
   * `--port`。
   */
  private async applyPort(args: string[], fromCommandLine: boolean): Promise<Launch> {
    const written = portInArgs(args)
    // 命令行明确写了端口：不探测，原样交给 dsh。
    if (fromCommandLine && written !== undefined) return { args, port: written, notes: [] }
    const start = written ?? FIRST_PORT
    const free = await findFreePort(start)
    if (free === undefined) {
      // 探测不到就一个都不传，让 dsh 用自己的默认值报错，比管理器编一个端口号准确。
      return {
        args: stripPort(args),
        port: undefined,
        notes: [NO_FREE_PORT],
      }
    }
    const notes = written !== undefined && written !== free
      ? [`端口 ${String(written)} 已被占用，改用 ${String(free)}`]
      : []
    return { args: [...stripPort(args), '--port', String(free)], port: free, notes }
  }
}
