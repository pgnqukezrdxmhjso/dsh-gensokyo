/**
 * 子进程日志去向：把命令跑起来并把输出送到某处，以及两种具体去向。
 *
 * 全是无状态工具——两个工厂每次调用都造一个新对象，自身不持有任何跨次运行的字段。
 * 真正的日志**界面**（按键翻页、视口、渲染）在 `logview.ts` 的 `LogViews`，它才是有状态的那一层。
 */
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'

/** 一条子进程命令与它的运行方式。 */
export interface RunRequest {
  /** 可执行文件名，不含参数；`shell` 为真时会被 shell 再解析一次。 */
  command: string
  /** 逐项原样传给命令的参数。 */
  args: string[]
  /** 工作目录；不给时继承当前进程的工作目录。 */
  cwd?: string
  /**
   * 是否经 shell 运行；默认否。
   *
   * **参数里只要有一项来自用户或文件，就不能设成真**：经 shell 时参数只做拼接、不做转义，`a&&b` 这样的
   * 值会被当成两条命令。`pnpm` 不必经 shell 也能在 Windows 上找到（Node 自己处理 `.cmd`）。
   */
  shell?: boolean
  /** 子进程的环境变量；不给时继承当前进程。 */
  env?: NodeJS.ProcessEnv
}

/** 一次子进程运行的结果。 */
export interface RunOutcome {
  /** `ok` 正常退出；`failed` 启动失败或退出码非 0；`aborted` 被用户按 Ctrl+C 中止。 */
  kind: 'ok' | 'failed' | 'aborted'
  /** 失败原因，用于在日志里说明为什么没成；其余情况下为空串。 */
  detail: string
}

/**
 * 日志的去向。`local.ts` 只依赖这一点，不必知道视图的按键、分页与渲染。
 */
export interface LogRunner {
  /**
   * 把管理器自己的一句话写进日志，与子进程的输出混在一起按时间排列。
   * @param text 该行内容，末尾带不带换行都可以。
   */
  note(text: string): void

  run(request: RunRequest): Promise<RunOutcome>
}

/**
 * 造一个「只认第一次结论」的 settle 函数。
 *
 * `error` 与 `close` 都会来（spawn 失败时先 `error` 再 `close`），两个都调 `resolve` 时后者本该是
 * 空操作，但写明之后读代码的人不必自己推断哪个结论生效。两个去向的 `run` 共用这一份。
 * @param resolve 那个 Promise 的 resolve。
 * @returns 一个只会生效一次的 settle。
 */
function onceSettler(resolve: (outcome: RunOutcome) => void): (outcome: RunOutcome) => void {
  let settled = false
  return (outcome: RunOutcome): void => {
    if (settled) return
    settled = true
    resolve(outcome)
  }
}

/**
 * 把子进程的退出事件接到 settle 上。
 *
 * 两个去向的这段完全相同，只有 `stdio` 与「要不要收输出」不同：`error` 与 `close` 的判定规则是
 * 子进程的通用语义，与输出去哪无关。抽出来之后，改退出码的文案只需要改一处。
 * @param launched 已启动的子进程。
 * @param settle {@link onceSettler} 造出的那个 settle。
 */
function attachExitEvents(launched: ChildProcess, settle: (outcome: RunOutcome) => void): void {
  launched.on('error', (error: Error) => {
    settle({ kind: 'failed', detail: error.message })
  })
  launched.on('close', (code: number | null) => {
    if (code === 0) settle({ kind: 'ok', detail: '' })
    else settle({ kind: 'failed', detail: `退出码 ${code === null ? '未知' : String(code)}` })
  })
}

/**
 * 一个把子进程输出收进内存、不接管屏幕的日志去向。
 *
 * 给「不需要看过程、只看结果」的动作使用（新建 profile）：成功时用户只该看到一行结论，失败时才把
 * 记下来的这段输出交给日志界面回放，让用户看到 dsh 自己说了什么。因此它既不接管屏幕、也不拦按键，
 * 只把两路输出按到达顺序记下来。
 *
 * 代价是运行期间没有日志界面可翻、也没有 `q` 可退出：stdin 不在 raw 模式，Ctrl+C 会作为真实信号
 * 发给整个进程组，子进程随之被杀——这仍是一条能停下来的路，只是没有进度可看。
 */
export function captureRunner(): LogRunner & { output(): string } {
  const chunks: string[] = []
  return {
    note(text: string): void {
      chunks.push(text.endsWith('\n') ? text : `${text}\n`)
    },
    run(request: RunRequest): Promise<RunOutcome> {
      return new Promise<RunOutcome>((resolve) => {
        const settle = onceSettler(resolve)
        const launched = spawn(request.command, request.args, {
          cwd: request.cwd,
          env: request.env,
          shell: request.shell ?? false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        launched.stdout.on('data', (chunk: Buffer) => {
          chunks.push(chunk.toString('utf8'))
        })
        launched.stderr.on('data', (chunk: Buffer) => {
          chunks.push(chunk.toString('utf8'))
        })
        attachExitEvents(launched, settle)
      })
    },
    output(): string {
      return chunks.join('')
    },
  }
}

/**
 * 一个把输出直接留给终端的日志去向，不缓冲、不接管屏幕。
 *
 * 专门给 `-r` 直启用：那条路径要让 dsh 自己占用终端，管理器不接管屏幕、也没有日志界面可供翻看，
 * 所以既不该把输出收进内存，也不该拦下按键。
 */
export function inheritRunner(): LogRunner {
  return {
    note(text: string): void {
      console.log(text.endsWith('\n') ? text.slice(0, -1) : text)
    },
    run(request: RunRequest): Promise<RunOutcome> {
      return new Promise<RunOutcome>((resolve) => {
        const settle = onceSettler(resolve)
        const launched = spawn(request.command, request.args, {
          cwd: request.cwd,
          env: request.env,
          shell: request.shell ?? false,
          windowsHide: true,
          // 终端直接交给子进程：dsh 要自己检测 TTY、自己渲染界面，管道会让它以为没人看着。
          stdio: 'inherit',
        })
        attachExitEvents(launched, settle)
      })
    },
  }
}
