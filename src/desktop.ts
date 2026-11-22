/**
 * 桌面版的准备与启动。
 *
 * 与其他 profile 不同，桌面版不是 dsh 的一个 profile 目标：它由 Electron 直接开窗口，构建、准备
 * 运行时的脚本都在 dsh 仓库的 `apps/desktop` 与仓库根部，启动入口是 `apps/desktop/scripts/dev.ts`。
 * 这些位置与脚本名都是 dsh 的内部约定，因此本文件留在顶层，不进 `src/base/`。
 */
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { LogRunner, RunOutcome } from './base/runner.ts'
import { Environment } from './environment.ts'
import { SpaceStore } from './space.ts'
import {
  BUILD_STEP_APP,
  BUILD_STEP_ELECTRON,
  BUILD_STEP_RUNTIME,
  buildStepHeading,
  ELECTRON_CHECKING,
  ELECTRON_NO_PATH,
  electronPath,
  runningCommand,
} from './text.ts'
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'

/** 让 pnpm 在输出不是终端时仍按「原地刷新」画进度，理由与 `local.ts` 的同名常量一致。 */
const REPORTER_FLAG = '--reporter=default'

/**
 * 生成的启动脚本文件名。
 *
 * 名字刻意取得足够特别，避免与 dsh 自己的文件撞名而被覆盖；它是临时产物，每次启动前重写、启动后
 * 删除，因此不需要进入版本控制。
 */
const START_SCRIPT_NAME = 'nyu2oa_desktop-start.ts'

/** 一条构建步骤。 */
interface BuildStep {
  /** 在日志里显示的名字。 */
  label: string
  /** 执行它。 */
  run: (runner: LogRunner) => Promise<RunOutcome>
}

/**
 * 从 `import { ... } from './prepare-primary-runtime.ts'` 的花括号里去掉 `preparePrimaryRuntime` 一项。
 *
 * **只去掉那一项，语句结构与花括号都留着**：将来那个模块多导出别的东西时，只需往花括号里补一项，
 * 而不必把语句再改回来。
 *
 * 一项都没有剩下时写成 `import { } from '…'`——ESM 允许空花括号，效果等同副作用导入，但结构仍在。
 */
function stripImportBinding(text: string): string | undefined {
  const statement = /import\s*\{([^}]*)\}\s*from\s*'\.\/prepare-primary-runtime\.ts'/u.exec(text)
  if (statement === null) return undefined
  const names = (statement[1] ?? '')
    .split(',')
    .map(name => name.trim())
    .filter(name => name !== '')
  if (!names.includes('preparePrimaryRuntime')) return undefined
  const remaining = names.filter(name => name !== 'preparePrimaryRuntime')
  const replacement = remaining.length === 0
    ? "import { } from './prepare-primary-runtime.ts'"
    : `import { ${remaining.join(', ')} } from './prepare-primary-runtime.ts'`
  return text.slice(0, statement.index) + replacement + text.slice(statement.index + statement[0].length)
}

/**
 * 追加到改写后文件末尾的那段代码。
 *
 * 用**函数声明**而不是 `const` 赋值：函数声明会被提升到模块顶部，因此文件里无论怎么调用它都能找到
 * ——`await preparePrimaryRuntime()`、`preparePrimaryRuntime()`、`void preparePrimaryRuntime()`、
 * 甚至 `preparePrimaryRuntime().then(...)` 全都照常成立。而 `const` 声明在顶层 `await main()` 的
 * 结构下会撞暂时性死区（实测报 `Cannot access 'preparePrimaryRuntime' before initialization`）。
 *
 * 正因为提升，改写**完全不需要碰调用点**：不管上游把那次调用写成什么样，补上这个名字就等于让它变成
 * 空操作。这也是不把调用点换成 `Promise.resolve()` 的原因——那种改法等于赌它一定是
 * `await preparePrimaryRuntime()` 这一种形式。
 */
const STUB = '\n/** 由 dsh-gensokyo 生成：跳过运行时准备。 */\n'
  + 'async function preparePrimaryRuntime(): Promise<void> {}\n'

/** 桌面版的目录布局与构建、启动。 */
export class DesktopOperations extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  desktopRootOf(versionRoot: string): string {
    return join(versionRoot, 'apps', 'desktop')
  }

  /**
   * 该版本是否带桌面版。
   *
   * 老版本（例如 `v0.1.0-rc.7`）没有 `apps/desktop`，那种版本的管理器界面里不该出现桌面版入口。
   */
  hasDesktop(versionRoot: string): boolean {
    return existsSync(join(this.desktopRootOf(versionRoot), 'package.json'))
  }

  /**
   * 生成启动脚本的位置，必须与 `dev.ts` 同目录——只有放在那里，`dev.ts` 里的相对导入才全部成立。
   */
  startScriptOf(versionRoot: string): string {
    return join(this.desktopRootOf(versionRoot), 'scripts', START_SCRIPT_NAME)
  }

  /**
   * 桌面版的产物是否还在。
   *
   * 只查两个目录，缺一个就算没有：`apps/desktop/lib` 是 `apps/desktop` 自己 `pnpm run build` 的产出，
   * `.desktop-build` 装着运行时与 Electron 二进制。用户手动清理 `node_modules`、`lib` 或 Electron 缓存
   * 之后，`desktop.json` 里那条「曾经构建成功」仍然为真，启动却会因缺文件失败——这两项就是用来发现
   * 那种过期的。
   *
   * **只查存在性，不查里面的具体文件**：目录名比目录内容稳定，查内容等于把上游的构建布局抄成本管理器
   * 自己的判据。
   */
  artifactsPresent(versionRoot: string): boolean {
    const root = this.desktopRootOf(versionRoot)
    return existsSync(join(root, 'lib')) && existsSync(join(root, '.desktop-build'))
  }

  /**
   * 某个实例的 Electron 用户数据目录。
   *
   * 放在实例目录下而不是沿用 dsh 的默认值（版本目录里的 `.desktop-build/development/electron-user-data`）：
   * 后者属于「这个版本」，多个实例共用同一份时窗口状态与缓存会互相污染，而且「删除数据」也就没有
   * 确定的目标了。
   */
  userDataOf(spaceName: string): string {
    return join(this.spaceStore.spaceRootOf(spaceName), 'electron-user-data')
  }

  removeUserData(spaceName: string): boolean {
    const path = this.userDataOf(spaceName)
    // 删不掉（文件被 Electron 占着）时回报失败，不让异常崩掉调用方——它按布尔值决定显示哪句提示。
    try {
      rmSync(path, { recursive: true, force: true })
    } catch {
      return false
    }
    return !existsSync(path)
  }

  /**
   * 在仓库根目录跑 `build:artifacts`，再在 `apps/desktop` 跑 `build`。
   *
   * 两步缺一不可：`build:artifacts` 产出 `apps/desktop-host/lib/index.js`，而 `apps/desktop` 自己的
   * `build` 只编它自己的 `src`，`dev.ts` 启动前会检查前者的存在。
   *
   * 不补 `pnpm install`：实例能绑上这个版本，前提就是它已经构建过（`changeSpaceVersion` 只让选已构建
   * 的版本），依赖必然已经装好。
   */
  async buildApp(runner: LogRunner, versionRoot: string): Promise<RunOutcome> {
    return await this.runPnpmSteps(runner, [
      { cwd: versionRoot, args: ['run', 'build:artifacts'], label: 'pnpm run build:artifacts' },
      { cwd: this.desktopRootOf(versionRoot), args: ['run', 'build'], label: 'pnpm run build' },
    ])
  }

  /**
   * 在 `apps/desktop` 跑 `prepare:primary-runtime`。
   *
   * 这一步产出 Python、Node、pnpm 与那批 Python 库，桌面版运行 python 工具时要用；它耗时最长，也
   * 是「已就绪」这个标记主要代表的东西。
   */
  async prepareRuntime(runner: LogRunner, versionRoot: string): Promise<RunOutcome> {
    return await this.runPnpmSteps(runner, [
      { cwd: this.desktopRootOf(versionRoot), args: ['run', 'prepare:primary-runtime'], label: 'pnpm run prepare:primary-runtime' },
    ])
  }

  /**
   * 确保 Electron 二进制已下载。
   *
   * 只做一次 `require('electron')`：那个包的 `index.js` 会检查 `dist/electron.exe` 是否存在，不存在
   * 就自己调 `install.js` 下载。因此这一步不需要额外的网络代码。
   */
  ensureElectron(runner: LogRunner, versionRoot: string): Promise<RunOutcome> {
    runner.note(ELECTRON_CHECKING)
    try {
      const resolveFrom = createRequire(join(this.desktopRootOf(versionRoot), 'package.json'))
      const executable = resolveFrom('electron') as unknown
      if (typeof executable !== 'string') {
        return Promise.resolve({ kind: 'failed', detail: ELECTRON_NO_PATH })
      }
      runner.note(electronPath(executable))
      return Promise.resolve({ kind: 'ok', detail: '' })
    } catch (error) {
      return Promise.resolve({ kind: 'failed', detail: error instanceof Error ? error.message : String(error) })
    }
  }

  /**
   * 按模式跑一次准备。
   */
  async runBuildStep(
    runner: LogRunner,
    versionRoot: string,
    mode: 'all' | 'app' | 'runtime' | 'electron',
  ): Promise<RunOutcome> {
    if (mode === 'all') return await this.prepareAll(runner, versionRoot)
    if (mode === 'app') return await this.buildApp(runner, versionRoot)
    if (mode === 'runtime') return await this.prepareRuntime(runner, versionRoot)
    return await this.ensureElectron(runner, versionRoot)
  }

  async prepareAll(runner: LogRunner, versionRoot: string): Promise<RunOutcome> {
    const steps: BuildStep[] = [
      { label: BUILD_STEP_APP, run: async inner => await this.buildApp(inner, versionRoot) },
      { label: BUILD_STEP_RUNTIME, run: async inner => await this.prepareRuntime(inner, versionRoot) },
      { label: BUILD_STEP_ELECTRON, run: async inner => await this.ensureElectron(inner, versionRoot) },
    ]
    for (const [index, step] of steps.entries()) {
      runner.note(buildStepHeading(index + 1, steps.length, step.label))
      const outcome = await step.run(runner)
      if (outcome.kind !== 'ok') return outcome
    }
    return { kind: 'ok', detail: '' }
  }

  /**
   * 按序执行若干 `pnpm` 步骤。
   */
  private async runPnpmSteps(
    runner: LogRunner,
    steps: ReadonlyArray<{ cwd: string; args: string[]; label: string }>,
  ): Promise<RunOutcome> {
    for (const step of steps) {
      runner.note(runningCommand(step.label))
      // shell 为真只为省事：参数都是写死的，不存在注入面。
      const outcome = await runner.run({ command: 'pnpm', args: [REPORTER_FLAG, ...step.args], cwd: step.cwd, shell: true })
      if (outcome.kind !== 'ok') return outcome
    }
    return { kind: 'ok', detail: '' }
  }

  /**
   * 把 `dev.ts` 改写成「跳过 primary-runtime 准备」的启动脚本。
   *
   * 改写只做两件事：
   *
   * - **`import` 的花括号里去掉 `preparePrimaryRuntime` 这一项**，`import { } from './…'` 这条语句
   *   本身与它的结构都保留。留着花括号是为了将来：那个模块若多导出别的东西，只需往里面填一项，而不必
   *   把语句再改回来。
   * - **文件末尾追加一个同名的空函数声明**。函数声明会被提升，因此**不需要碰调用点**——不管上游把
   *   那次调用写成 `await preparePrimaryRuntime()`、`preparePrimaryRuntime()` 还是别的形式，补上这个
   *   名字就让它变成空操作。这比「把调用点换成 `Promise.resolve()`」稳得多：那种改法等于赌它一定是
   *   某一种写法。
   *
   * 拿不到那条 `import` 语句（例如上游改了导入路径或不再导出它）就返回 undefined，让调用方直接用原始
   * `dev.ts`——多等几十秒好过改出一个行为不对的启动脚本。
   */
  writeStartScript(versionRoot: string): string | undefined {
    const source = join(this.desktopRootOf(versionRoot), 'scripts', 'dev.ts')
    if (!existsSync(source)) return undefined
    // 读与写都要保护：`dev.ts` 存在但读不出来（权限、被独占、或被误建成同名目录）时同样该退回原始
    // 入口，而不是把整个程序带走——下面那句「写不进去就退回」的理由对读一样成立。
    let original: string
    try {
      original = readFileSync(source, 'utf8')
    } catch {
      return undefined
    }
    const imported = stripImportBinding(original)
    if (imported === undefined) return undefined
    const rewritten = imported + STUB
    const destination = this.startScriptOf(versionRoot)
    // 写不进去就退回原始 `dev.ts`，与「拿不到那条 import」同一条降级路：改写只省下运行时准备那几十秒，
    // 而这条路径由 `-r` 直启与菜单启动共用，抛出去会把整个程序带走。版本目录只读、磁盘满、被杀软锁住
    // 都会走到这里。
    try {
      mkdirSync(join(this.desktopRootOf(versionRoot), 'scripts'), { recursive: true })
      writeFileSync(destination, rewritten, 'utf8')
    } catch {
      return undefined
    }
    return destination
  }

  /**
   * 启动桌面版。
   *
   * 优先用改写过的启动脚本（跳过 primary-runtime 准备，约 2 秒就能开窗口）；改写条件不满足时退回原始
   * `dev.ts`。
   *
   * 临时脚本在子进程**退出后**删除而不是启动后：`runner.run` 只在子进程 close 时返回，拿不到「已
   * 开始执行」那一刻。留着它到窗口关闭没有坏处——node 早已把它读进内存，之后再删不影响运行；下一次
   * 启动会覆盖同名文件，因此也不会越积越多。
   * @param environment 子进程环境变量，已含实例的 `DSH_HOME`、用户数据目录与代理设置。
   */
  async launch(runner: LogRunner, versionRoot: string, environment: NodeJS.ProcessEnv): Promise<RunOutcome> {
    const rewritten = this.writeStartScript(versionRoot)
    const script = rewritten ?? join(this.desktopRootOf(versionRoot), 'scripts', 'dev.ts')
    // 开发者工具是调试用的窗口，日常从管理器启动时关掉；要调试可以自行设成 1。
    const env: NodeJS.ProcessEnv = { ...environment, DSH_DESKTOP_OPEN_DEVTOOLS: environment.DSH_DESKTOP_OPEN_DEVTOOLS ?? '0' }
    const outcome = await this.runNode(runner, script, this.desktopRootOf(versionRoot), env)
    if (rewritten !== undefined) this.removeStartScript(versionRoot)
    return outcome
  }

  /**
   * 删掉生成的启动脚本。
   *
   * 失败也不报错：它只是个临时产物，下次启动会覆盖写入，删不掉不构成功能问题。
   */
  removeStartScript(versionRoot: string): void {
    const path = this.startScriptOf(versionRoot)
    try {
      if (existsSync(path)) unlinkSync(path)
    } catch {
      // 文件被占用时删不掉，下次启动会覆盖它。
    }
  }

  /**
   * 用 `node --import tsx/esm` 跑一个脚本。
   */
  private async runNode(
    runner: LogRunner,
    script: string,
    cwd: string,
    environment: NodeJS.ProcessEnv,
  ): Promise<RunOutcome> {
    return await runner.run({ command: process.execPath, args: ['--import', 'tsx/esm', script], cwd, env: environment })
  }
}
