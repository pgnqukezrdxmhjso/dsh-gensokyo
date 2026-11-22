/**
 * 子进程日志视图：把子进程的输出收进内存，一边跑一边在自有区域里翻看。
 *
 * 子进程的运行也归这里管，不把视图与运行拆成两处：两者被同一条规则绑在一起——「运行中按 `q`
 * 无效，只能 Ctrl+C 杀子进程」。判断能不能退要知道子进程在不在跑，而终止又只能由按键触发。
 *
 * 输出交给 `@xterm/headless` 解释，不自己剥离控制序列：`pnpm` 的进度靠光标上移（`ESC[1A`）原地
 * 改写同一段，自己实现时把 CSI 序列一律删掉，等于把「回到上一行重写」这条信息也删了，于是每一帧
 * 都变成往下追加，几百次刷新串成一条越接越长的行。
 *
 * `convertEol` 必须开（实测：关闭时行首错位 99 处、同帧叠加 19 处、拼接残渣 2 处；开启后全为 0）。
 * 原因是输出来自管道而非 PTY：真实终端里 `\n` 由 PTY 翻译成 CRLF，而 pnpm 发 `ESC[1A` 之后不额外
 * 发 `\r`，光标停在行首是终端替它保证的。不开这个开关，上移之后光标仍停在上一次写到的列上。
 *
 * 渲染复用 `terminal.ts` 的 {@link writeLines}：它只擦自己画过的那几行，于是每一帧自然替换上一帧。
 * 这是本仓库第二处自己管 raw 模式的地方（第一处是 `pager.ts`），收尾必须同样干净——留下一个还在
 * raw 模式里的输入流，库的组件接手后方向键会变成字面字符。
 */
import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { emitKeypressEvents } from 'node:readline'
import type { Key } from 'node:readline'
import headless from '@xterm/headless'
import { TO_MAIN_KEY } from './prompt.ts'
import { FIRST_LAST, QUIT, TO_MAIN_HINT, pageHints } from './text.ts'
import {
  LOG_ABORT_HINT,
  LOG_ABORT_DONE,
  LOG_DONE_ABORTED,
  LOG_DONE_FAILED,
  LOG_DONE_OK,
  LOG_NO_OUTPUT,
  LOG_RUNNING_FOLLOW,
  LOG_RUNNING_PAUSED,
} from './text.ts'
import { inheritRunner } from './base/runner.ts'
import type { LogRunner, RunOutcome, RunRequest } from './base/runner.ts'
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { Terminal as ScreenTerminal } from './terminal.ts'
import {
  FALLBACK_COLUMNS,
  FALLBACK_ROWS,
  terminalColumns,
  terminalRows,
  titleBar,
  wrappedRows,
} from './base/terminal.ts'

/** xterm 的终端模拟器，只用来解释子进程输出并还原颜色；本文件叫它 `Terminal`，本项目自己的终端接管类在 `terminal.ts`，导入时已改名 `ScreenTerminal`。 */
const { Terminal } = headless

/** 日志最多保留的行数；超出后终端模拟器丢弃最早的，避免 `pnpm install` 的输出把内存吃满。 */
const MAX_LINES = 5000

/**
 * 把 24 位真彩色拆成 `r;g;b` 三段。
 *
 * 模拟器把 RGB 颜色给成一个整数（`0xRRGGBB`），而 SGR 序列要的是三个十进制分量，顺序为红、绿、蓝。
 */
function rgbParts(value: number): string {
  const red = (value >> 16) & 0xff
  const green = (value >> 8) & 0xff
  const blue = value & 0xff
  return `${String(red)};${String(green)};${String(blue)}`
}

/**
 * 交给终端模拟器的视口行数。
 *
 * 取小值，因为模拟器把「视口 + `scrollback`」一起算作可读内容：视口一旦开得比 `scrollback` 还大，
 * 内容会直接落在视口里、不进回滚区，超出部分就被丢掉（实测 `rows: 200` 时只剩 200 行）。
 * 这里的值只影响内部记账，不影响显示——显示的行数由 {@link viewParams} 按真实终端算。
 */
const EMULATOR_ROWS = 24

/** 每帧日志之外固定占用的行数：标题 1 行、底部状态行 1 行。 */
const CHROME_LINES = 2

/** 相邻两次重画的最小间隔；子进程的输出可能每毫秒来一批，不节流会把屏幕刷爆。 */
const REFRESH_MS = 100

/**
 * 子进程结束后，按它的结果给出的结论词。
 *
 * 结束之后不该继续显示「跟随中」——那是运行期间才有的状态，进程都停了还说着，等于没告诉用户
 * 这活到底成没成。这里直接换成结论，用户一眼就知道该不该往下走。
 */
const OUTCOME_LABEL: Record<RunOutcome['kind'], string> = {
  ok: LOG_DONE_OK,
  failed: LOG_DONE_FAILED,
  aborted: LOG_DONE_ABORTED,
}

/** 离开日志视图的原因。 */
export type LogCloseOutcome = 'quit' | 'interrupted' | 'toMain'

/**
 * 日志视图。子进程结束后仍留在屏幕上，直到用户按 `q`。
 */
export interface LogView extends LogRunner {
  /**
   * 等用户离开日志视图，并收尾。
   *
   * 子进程还在跑时 `q`、Esc 与回主菜单的快捷键都被忽略，所以这个方法只在「已结束」或「被 Ctrl+C
   * 中止」之后才会返回。
   * @returns 用户主动离开是 `quit`；按 Ctrl+C 是 `interrupted`；按回主菜单的快捷键是 `toMain`。
   */
  close(): Promise<LogCloseOutcome>
  /**
   * 不等按键，直接收尾并关掉日志视图。
   *
   * 用于「这一屏没有可看的东西、用户也不需要对它做决定」的场合：克隆成功且已建好实例时，接下来该做
   * 的是去主菜单启动它，而不是让用户为一个已经结束的过程按一次 `q`。**只在确定流程成功时调用**——
   * 失败或中止仍要走 {@link close}，那时日志本身就是要给用户看的东西。
   */
  finish(): Promise<LogCloseOutcome>
}

/**
 * 从末尾往回量，算出「一直显示到最后一行」所需的起始行号。
 *
 * 跟随状态下每一帧都要重算：子进程输出随时增长，之前算出的起点已经不再贴着末尾。
 */
function tailStart(lines: string[], limit: number, measure: (line: string) => number): number {
  let used = 0
  let index = lines.length
  while (index > 0) {
    const height = measure(lines[index - 1] ?? '')
    if (used + height > limit) break
    used += height
    index -= 1
  }
  return index
}

/**
 * 从某一行起取装得进给定屏幕行数的那些日志行，并回报**实际占用的屏幕行数**。
 *
 * 必须同时回报占用的行数，不能只回报取到了几条：一条长行会折成好几屏行数（日志里那些超长的
 * `[WARN] … cyclic workspace dependencies: D:\…` 就是两三行），而补空行、翻页步长都要按**屏幕
 * 行数**算。把「条目数」当成「行数」用，会让补出的空行偏多、把末尾的状态行挤出屏幕（用户实测
 * 报告过「有的页下面的导航直接不见了」）。
 */
function visibleFrom(
  lines: string[],
  start: number,
  limit: number,
  measure: (line: string) => number,
): { body: string[]; used: number } {
  const kept: string[] = []
  let used = 0
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const height = measure(line)
    if (used + height > limit) break
    kept.push(line)
    used += height
  }
  return { body: kept, used }
}

/**
 * 日志界面：把子进程的输出收进内存，一边跑一边在自有区域里翻看。
 *
 * 它持有终端实例，因此作为 Bean 由容器管理。
 */
export class LogViews extends BeanHelper.BeanType {
  private readonly terminal = this.beanHelper.instance(ScreenTerminal)

  /**
   * 打开一个日志视图。
   *
   * 打开后立即接管按键：Ctrl+C 在子进程运行期间是「中止子进程」，结束后才是「结束整个脚本」。
   */
  openLogView(title: string): LogView {
    // 输出被重定向时不接管屏幕也不接管按键：那时没有可翻的界面，也没有按键可读，子进程改为继承终端，
    // 输出照旧流进管道或文件。
    const interactive = process.stdin.isTTY && process.stdout.isTTY
    const screen = this.terminal

    /**
     * 解释子进程输出的终端模拟器。
     *
     * 视口这个值只影响它自己的记账，显示行数由 {@link viewParams} 另算，理由见 {@link EMULATOR_ROWS}。
     */
    const term = new Terminal({
      cols: terminalColumns() ?? FALLBACK_COLUMNS,
      rows: EMULATOR_ROWS,
      scrollback: MAX_LINES,
      allowProposedApi: true,
      convertEol: true,
    })
    let lines: string[] = []
    /** 模拟器收到的输出是否还没被读进 {@link lines}。 */
    let dirty = false
    /** 上一次同步时的行数，用来算出回滚区挤掉了多少行。 */
    let previousLength = 0
    let running = false
    let follow = true
    let topIndex = 0
    let child: ChildProcess | undefined
    let aborted = false
    /** 最近一次子进程的结果；还没跑过时为 undefined。 */
    let lastOutcome: RunOutcome | undefined
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    let torn = false
    /** 撤销尺寸变化监听；非交互模式下什么都没注册，因此默认是个空操作。 */
    let unwatchResize: () => void = () => undefined
    let settleClose: ((outcome: LogCloseOutcome) => void) | undefined
    const closed = new Promise<LogCloseOutcome>((resolve) => {
      settleClose = resolve
    })

    /**
     * 这一帧的屏幕参数。每次渲染都重新读，终端在翻看期间被改大小也能跟上。
     */
    function viewParams(): { columns: number; limit: number; measure: (line: string) => number } {
      const columns = terminalColumns() ?? FALLBACK_COLUMNS
      const rows = terminalRows() ?? FALLBACK_ROWS
      // 不再额外减 1：`writeLines` 只在区域吃满整屏时才省略末行换行，那一行的账已在它那里结清。
      // 标题栏按设计只占 1 行，已含在 {@link CHROME_LINES} 里。
      const limit = Math.max(rows - CHROME_LINES, 1)
      return {
        columns,
        limit,
        measure: (line: string): number => wrappedRows(line, columns),
      }
    }

    /**
     * 算出一帧的完整布局：标题栏、正文、补足的空行、状态行。
     *
     * 之所以要一次算完整帧而不是各处各算一份：正文额度取决于标题栏与状态行**各自折行后占几行**，
     * 而状态行的文字又取决于正文显示了哪一段——彼此套在一起。这里迭代几次让它收敛，宽度变化时每
     * 一轮只影响一两个字符，两三趟足够。
     *
     * 必须这样算的原因：窄终端里那串按键提示本身就会折行占两行，只按 1 行预留会让总行数超屏，
     * `writeLines` 从末尾截断时**先吃掉状态行**，用户看到的正是导航消失（实测报告过）。
     *
     * 标题栏与状态行的基线各 1 行已含在 {@link CHROME_LINES} 里，所以这里只扣**超出的部分**，
     * 否则就是把它们各算两次。
     */
    function layout(): {
      params: { columns: number; limit: number; measure: (line: string) => number }
      bar: string
      body: string[]
      pad: number
      start: number
      status: string
      shown: number
    } {
      const params = viewParams()
      const rows = terminalRows() ?? FALLBACK_ROWS
      const bar = titleBar(title, params.columns)
      const barExtra = wrappedRows(bar, params.columns) - 1
      // 标题栏与状态行合起来占掉半屏以上时整个不画，正文拿回整屏。
      //
      // 判据与 `pager.ts` 同一处：极矮终端里装饰行会把正文压到一两行（实测 4×40 时装饰占 75%、
      // 正文只剩 1 行），那种界面已经没法读输出，宁可放弃这两处装饰。代价是完全看不到运行状态与
      // 按键提示——运行中与否只能靠输出是否还在增长判断。
      let hideDecor = (CHROME_LINES + barExtra) * 2 >= rows
      let start = 0
      let body: string[] = []
      let used = 0
      let status = ''
      let limit = Math.max(rows - (hideDecor ? 0 : CHROME_LINES + barExtra), 1)
      for (let pass = 0; pass < 3; pass += 1) {
        start = startFor(limit)
        const view = visibleFrom(lines, start, limit, params.measure)
        body = view.body
        used = view.used
        status = statusLine(start, body.length)
        const statusExtra = wrappedRows(status, params.columns) - 1
        // 判据用整帧的装饰总行数：标题栏折行数、状态行折行数都要算进去，否则窄终端里低估占比。
        const decor = CHROME_LINES + barExtra + statusExtra
        const nextHide = decor * 2 >= rows
        const next = Math.max(rows - (nextHide ? 0 : decor), 1)
        if (next === limit && nextHide === hideDecor) break
        // **三趟还没收敛时不再采纳 `next`。** `body`/`used`/`status` 都是按这一趟的 `limit` 算的，
        // 若把 `limit` 改成 `next` 而 `body` 不变，下面 `pad = limit - used` 就与真正取到的正文脱节：
        // 补出的行数少一行时末行溢出、屏幕滚一行；多一行时状态行被挤到屏幕外。宁可让这一帧的
        // 装饰比理想值多占或少占一行，也不要账目与实际内容对不上。
        if (pass === 2) break
        hideDecor = nextHide
        limit = next
      }
      return {
        params: { ...params, limit },
        bar: hideDecor ? '' : bar,
        body,
        pad: Math.max(limit - used, 0),
        start,
        status: hideDecor ? '' : status,
        shown: body.length,
      }
    }

    /**
     * 当前这一帧从哪一行开始显示。
     */
    function startFor(limit: number): number {
      const params = viewParams()
      const tail = tailStart(lines, limit, params.measure)
      return follow ? tail : Math.min(topIndex, tail)
    }

    /**
     * 底部状态行：运行状态、本段位置、两端标记，以及**此刻真正可用的按键**。
     *
     * **运行状态排在页数之前**：用户先要知道它还在不在跑，再关心翻到哪了。位置、两端与按键三者按
     * 「上、下」的自然顺序排，到端时**由标记就地顶替**那个方向的文字——同一个位置永远表达同一件事
     * （这个方向还能不能翻），把标记集中放在前面则要读完整行才知道哪个方向失效。
     */
    function statusLine(start: number, shown: number): string {
      const total = lines.length
      const parts: string[] = []

      // 运行中说「运行中」，不说「跟随中」：用户先要知道它还在跑。跟随与否只在能翻看时才有意义，
      // 因此运行期间跟上跟随／暂停跟随的状态。结束后换成结论——继续显示「跟随中」等于没回答
      // 用户最关心的问题：这活到底成没成。
      if (running) parts.push(follow ? LOG_RUNNING_FOLLOW : LOG_RUNNING_PAUSED)
      else if (lastOutcome !== undefined) parts.push(OUTCOME_LABEL[lastOutcome.kind])

      // 一行都没有时写「0/0 行」很难看，改为直接说明没有输出。
      if (total === 0) parts.push(LOG_NO_OUTPUT)
      else parts.push(`第 ${String(start + 1)}-${String(start + shown)}/${String(total)} 行`)

      // 内容装得进一屏时两端同时成立，写出来就是「已到顶 · 已到底」并列，看起来自相矛盾（东西都
      // 看得见，却说两端都到头了）。此时两个方向都不写——没有「还能翻」这回事需要解释。
      //
      // Home/End 同样不写：它们的作用是跳到顶／底，装得进一屏时按下去毫无变化，与那两个方向键是
      // 同一个理由——按了没反应的键不该出现在提示里。
      const fits = start === 0 && start + shown >= total
      if (!running && !fits) {
        parts.push(...pageHints(start === 0, start + shown >= total), FIRST_LAST)
      }

      // 运行中只提示中止方式：此时翻页键有效，但「退出」这条路被刻意封住了。
      if (running) {
        parts.push(LOG_ABORT_HINT)
        return parts.join(' · ')
      }
      // 只补退出：`Home/End` 已在上面 `!fits` 那一支里连同翻页键一起给出，这里再写一次会让它
      // 在长日志里出现两遍；而装得进一屏时它本就不该出现（按下去毫无变化）。跑完之后也能一键
      // 回主菜单，与阅读器一致，因此两条一起写。
      parts.push(QUIT, TO_MAIN_HINT)
      return parts.join(' · ')
    }

    /**
     * 重画整帧。
     *
     * 正文从起始行取到装不下为止，末尾补上状态行；`writeLines` 会先擦掉上一帧，
     * 所以连续重画不会累积。
     */
    function render(): void {
      // 读取放在这里而不是 `write` 的回调里：两千多个 chunk 各读一次屏幕是白费力气，而重画已经被
      // 节流到每 {@link REFRESH_MS} 一帧。`render` 是所有重画的唯一出口，同步因此不会漏掉。
      if (dirty) {
        dirty = false
        syncLines()
      }
      const frame = layout()
      // 日志不足一屏时拿空行补足，状态行因此**固定落在最后一行**、不随输出多少上下浮动：位置固定
      // 的东西才找得到，每次刷新都换地方会让人重新找一次。
      //
      // 标题栏与状态行在极矮终端里为空串（见 `layout` 的 `hideDecor`），此时不能照样放进数组——
      // 空串会被当成一行写出去，那一行正是要省掉的。
      screen.writeLines([
        ...(frame.bar === '' ? [] : [frame.bar]),
        ...frame.body,
        ...Array.from({ length: frame.pad }, () => ''),
        ...(frame.status === '' ? [] : [frame.status]),
      ])
    }

    /** 安排一次重画；已经排了就不再排，于是密集输出被压成每 {@link REFRESH_MS} 一帧。 */
    function scheduleRender(): void {
      if (!interactive || torn) return
      if (refreshTimer !== undefined) return
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined
        render()
      }, REFRESH_MS)
    }

    /**
     * 每次都是全量重读：模拟器的内容是累积的，而一屏最多
     * `视口 + 回滚区`（{@link EMULATOR_ROWS} + {@link MAX_LINES}）行。回滚区灌满时实测一次约 11
     * 毫秒（行数少时按比例下降，百来行约 0.3 毫秒），重画被节流到每 {@link REFRESH_MS} 一帧，
     * 因此最坏情况下约一成的时间花在这上面，仍在可接受范围。按增量读能省掉这部分，但要额外处理
     * 「上一次读到的位置被回滚挤掉了」这类边界，复杂度换不来相应收益。
     *
     * **逐格读而不是用 `translateToString`**：后者只给文字，把每个格子的颜色与样式一起丢掉，
     * 而模拟器已经把这些属性解析好了（它本来就是靠它们渲染的）。逐格读能把颜色还原成 ANSI 序列，
     * 交给 {@link writeLines} 原样打印，于是日志里子进程自己带的颜色得以保留。
     *
     * 只还原子进程**本来就发的**颜色，不强制它产生颜色：子进程发现输出不是终端时通常自己就不发
     * 颜色序列了，那种情况下这里读到的全是默认样式，拼出来是纯文本，与不加这个功能时一致。
     *
     * 末尾的空行要裁掉：模拟器的视口总是满的，不裁的话每一帧都会被补足空行顶上去。
     */
    function syncLines(): void {
      const buffer = term.buffer.active
      const next: string[] = []
      for (let y = 0; y < buffer.length; y += 1) {
        const line = buffer.getLine(y)
        if (line === undefined) continue
        const chars: string[] = []
        const styles: string[] = []
        for (let x = 0; x < line.length; x += 1) {
          const cell = line.getCell(x)
          if (cell === undefined) continue
          const text = cell.getChars()
          // 宽字符占两格，第二格是空串；跳过它，免得把它当成一个字符数进宽度。
          if (text === '') continue
          chars.push(text)
          const fg = cell.isFgDefault()
            ? ''
            : cell.isFgRGB()
              ? `38;2;${rgbParts(cell.getFgColor())}`
              : `38;5;${String(cell.getFgColor())}`
          const bg = cell.isBgDefault()
            ? ''
            : cell.isBgRGB()
              ? `48;2;${rgbParts(cell.getBgColor())}`
              : `48;5;${String(cell.getBgColor())}`
          const attrs = [
            cell.isBold() > 0 ? '1' : '',
            cell.isDim() > 0 ? '2' : '',
            cell.isItalic() > 0 ? '3' : '',
            cell.isUnderline() > 0 ? '4' : '',
            cell.isBlink() > 0 ? '5' : '',
            cell.isInverse() > 0 ? '7' : '',
            cell.isInvisible() > 0 ? '8' : '',
            cell.isStrikethrough() > 0 ? '9' : '',
          ].filter(Boolean)
          const parts = [...attrs, fg, bg].filter(part => part !== '')
          styles.push(parts.length === 0 ? '' : `\u001B[${parts.join(';')}m`)
        }
        // 与 `translateToString(true)` 一致地裁掉右侧空白：先找到最后一个非空白格，再按它截断，
        // 这样末尾的样式重置序列不会落在被裁掉的空白之后。
        let end = chars.length
        while (end > 0 && (chars[end - 1] ?? '').trim() === '') end -= 1
        // 只在样式**变化时**发一次序列，而不是每个字符都重发：同一段连续同色的文字（例如整段黄色
        // 的 `WARN`）只需要开头一个序列，逐字符重发会把转义序列的数量放大到与字数同量级。
        //
        // **切换样式前必须先重置**：SGR 的属性是累加的，`\u001B[31m` 只改前景色，之前那个
        // `\u001B[1m`（粗体）仍然生效。实测 `\u001B[1mA\u001B[31mB` 读回来时 B 的 `isBold()` 仍非 0，
        // 输出到终端上就是「本该只是红色的字变成了红色加粗」。
        let text = ''
        let open = ''
        for (let index = 0; index < end; index += 1) {
          const style = styles[index] ?? ''
          if (style !== open) {
            // 上一样式非空时先归零，把它的属性彻底清掉。
            if (open !== '') text += '\u001B[0m'
            if (style !== '') text += style
            open = style
          }
          text += chars[index] ?? ''
        }
        // 行尾收掉还开着的样式：留着会让下一行的开头也带上这一行的颜色。
        next.push(open === '' ? text : `${text}\u001B[0m`)
      }
      while (next.length > 0 && next[next.length - 1] === '') next.pop()
      // 回滚区塞满之后最早的行会被丢掉，数组随之变短。非跟随时按行号定位，所以浏览位置要同量前移，
      // 否则用户正看着的那一段会往上跑。
      const shrink = previousLength - next.length
      if (shrink > 0) topIndex = Math.max(topIndex - shrink, 0)
      previousLength = next.length
      lines = next
    }

    /**
     * 把一段文本交给模拟器解释。
     *
     * 不在这里读结果：`write` 是异步的，回调触发时这次输出才真正被消化。两千多个 chunk 各读一次
     * 屏幕是白费力气，因此回调只标脏，真正的读取留到重画那一拍。
     */
    function append(text: string): void {
      term.write(text, () => {
        dirty = true
        scheduleRender()
      })
    }

    /**
     * 结束当前子进程。
     *
     * Windows 上没有进程组，Node 把任何信号都映射成 `TerminateProcess`，只结束直接子进程——而
     * `pnpm run build` 还会再起 tsc 与 tsdown，只杀直接子进程会把它们留成孤儿，所以要用
     * `taskkill` 的 `/T` 结束整棵树。dsh 自己的 `packages/subprocess/subprocess-local/src/spawn.ts`
     * 也是这么做的，并同样忽略返回值：树已经没了、进程恰好退出、`taskkill` 不存在，都不该让收尾出错。
     */
    function abortCurrent(): void {
      const launched = child
      if (launched === undefined || launched.pid === undefined) return
      aborted = true
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(launched.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        })
        return
      }
      launched.kill('SIGTERM')
    }

    function onKey(_input: string, key: Key | undefined): void {
      const name = key?.name ?? ''
      if (key?.ctrl === true && name === 'c') {
        // 运行中先杀子进程并留在日志里，让用户看清中止前发生了什么；结束后才是结束整个脚本。
        if (running) {
          abortCurrent()
          return
        }
        settleClose?.('interrupted')
        return
      }
      if (name === 'q' || name === 'escape') {
        // 运行中不允许离开：退出了日志界面，后台的子进程却还在跑，用户既看不到它、也不知道它在干什么。
        if (running) {
          render()
          return
        }
        settleClose?.('quit')
        return
      }
      // `Ctrl+H` 取 `H` 即 home 的意思。日志界面不编辑文本，因此这个字节与退格同码并不碍事。
      // **运行中一律不认**：那等于放弃正在跑的克隆或构建，与 `q` 是同一条理由——用户既看不到它、
      // 也不知道它在干什么。跑完之后才允许一键回主菜单，省掉按 q 再逐层返回。
      if (name === TO_MAIN_KEY) {
        if (running) {
          render()
          return
        }
        settleClose?.('toMain')
        return
      }
      // 先读出「当前这一帧从哪里开始、占了几屏行」，**必须在改动 follow/topIndex 之前读**：翻页的
      // 起点与步长都取自当前显示的内容，一旦先改了状态，读到的就是改完之后的陈旧值。往回翻尤其明显
      // ——先置 `follow = false` 再读，起点会去用很久以前留下的 `topIndex`，于是从几千行处按上页会
      // 直接跳回几百行处（用户实测报告过）。
      //
      // 用 {@link layout} 而不是自己拼一份：正文额度取决于标题栏与状态行各自折行占几行，翻页步长
      // 必须与真正显示出来的那一帧用同一个额度，否则步长会与实际所见差一行。
      const frame = layout()
      const tail = tailStart(lines, frame.params.limit, frame.params.measure)
      const shownStart = frame.start
      const shown = Math.max(visibleFrom(lines, shownStart, frame.params.limit, frame.params.measure).used, 1)
      const step = shown
      if (name === 'home') {
        follow = false
        topIndex = 0
      } else if (name === 'end') {
        // 回到末尾同时恢复跟随：用户想看的就是「现在跑到哪了」。
        follow = true
      } else if (name === 'space' || name === 'down' || name === 'pagedown' || name === 'j') {
        const next = shownStart + step
        if (next >= tail) follow = true
        else {
          follow = false
          topIndex = next
        }
      } else if (name === 'b' || name === 'up' || name === 'pageup' || name === 'k') {
        follow = false
        topIndex = Math.max(shownStart - step, 0)
      } else {
        // 其它按键不改变位置，但仍重画一次：按错键的反馈是「屏幕闪一下」而不是毫无反应。
        render()
        return
      }
      render()
    }

    /** 收尾。可重复调用。 */
    function teardown(): void {
      if (torn) return
      torn = true
      unwatchResize()
      if (refreshTimer !== undefined) {
        clearTimeout(refreshTimer)
        refreshTimer = undefined
      }
      // 模拟器持有几千行的字符与样式副本，打开一次日志就建一个；不 dispose 就得等 GC 回收整个闭包。
      // 位置在 `interactive` 判断之前：非交互路径同样建了它，只是不接管屏幕。
      term.dispose()
      if (!interactive) return
      process.stdin.removeListener('keypress', onKey)
      // 不判断 isRaw 再复位，而是直接复位：读到 false 而实际仍是 raw 时，那个判断会让我们跳过收尾。
      process.stdin.setRawMode(false)
      process.stdin.pause()
    }

    /**
     * 把管理器自己的一句话写进日志。
     * @param text 该行内容，末尾带不带换行都可以。
     */
    function note(text: string): void {
      // 非交互时没有可翻的界面，缓冲下来的行永远不会被画出来，直接写出去才不会把这句话吞掉。
      if (!interactive) {
        console.log(text.endsWith('\n') ? text.slice(0, -1) : text)
        return
      }
      append(text.endsWith('\n') ? text : `${text}\n`)
    }

    /**
     * 运行一个子进程并把输出收进日志。
     */
    function run(request: RunRequest): Promise<RunOutcome> {
      // 非交互时没有可翻的界面，缓冲下来的输出永远画不出来，改为直接交给终端。
      if (!interactive) return inheritRunner().run(request)
      running = true
      aborted = false
      render()
      return new Promise<RunOutcome>((resolve) => {
        let settled = false
        const settle = (outcome: RunOutcome): void => {
          // 幂等：启动失败与退出都可能有事件，只认第一次，否则同一个 Promise 会被解决两次。
          if (settled) return
          settled = true
          running = false
          // 记下来给状态行用：结束后要显示结论，而不是继续显示运行期间的「跟随中」。
          lastOutcome = outcome
          child = undefined
          scheduleRender()
          resolve(outcome)
        }
        const launched = spawn(request.command, request.args, {
          cwd: request.cwd,
          env: request.env,
          shell: request.shell ?? false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        child = launched
        launched.stdout.on('data', (chunk: Buffer) => {
          append(chunk.toString('utf8'))
        })
        launched.stderr.on('data', (chunk: Buffer) => {
          append(chunk.toString('utf8'))
        })
        launched.on('error', (error: Error) => {
          settle({ kind: 'failed', detail: error.message })
        })
        launched.on('close', (code: number | null) => {
          // 被 Ctrl+C 杀掉的进程退出码必然非 0，不能报成「失败」——那不是执行出错，是用户要求的。
          // 此时补一行结论：子进程已经收尾，日志最后一行不该停在命令输出中间，否则看起来像还在跑。
          if (aborted) {
            note(LOG_ABORT_DONE)
            settle({ kind: 'aborted', detail: '' })
          } else if (code === 0) settle({ kind: 'ok', detail: '' })
          else settle({ kind: 'failed', detail: `退出码 ${code === null ? '未知' : String(code)}` })
        })
      })
    }

    /**
     * 等用户离开日志视图并收尾。
     */
    async function close(): Promise<LogCloseOutcome> {
      if (!interactive) return 'quit'
      const outcome = await closed
      teardown()
      return outcome
    }

    /**
     * 不等按键，直接收尾。
     *
     * 把 `closed` 结算成 `quit` 之后仍走 `close()` 的同一条路径：先等 Promise（此时已结算，立即返回），
     * 再 `teardown()`。这样两种结束方式只在「谁来结算」上有区别，收尾逻辑只有一份。
     */
    async function finish(): Promise<LogCloseOutcome> {
      if (!interactive) return 'quit'
      settleClose?.('quit')
      return await close()
    }

    if (interactive) {
      emitKeypressEvents(process.stdin)
      process.stdin.setRawMode(true)
      process.stdin.resume()
      process.stdin.on('keypress', onKey)
      // 尺寸变化后重画一帧：`render` 里的 `layout()` 每次都按当时的行列数算，因此只要被叫醒就会
      // 按新尺寸重排。撤销函数登记在 `teardown` 里用的那个变量上。
      //
      // 同时把模拟器的列数也改过来：它在创建时定死了 `cols`，此后子进程输出一直按那个宽度折行。
      // 终端变宽之后不跟着改，旧折行就留在缓冲区里，读出来的行数比实际该有的多（实测 80→160 时
      // 十行长行读出 30 行，改完是 20 行），翻页时多出来的是被拆成两截的半行。
      unwatchResize = this.terminal.watchResize((): void => {
        term.resize(terminalColumns() ?? FALLBACK_COLUMNS, EMULATOR_ROWS)
        render()
      })
      render()
    }

    return { note, run, close, finish }
  }
}
