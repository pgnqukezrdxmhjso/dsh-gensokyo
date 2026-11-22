/**
 * 屏幕独占：进入／退出备用屏幕，以及自有区域的记账与擦除。
 *
 * 管理器是个全屏程序，{@link Terminal.takeOverScreen} 进入备用屏幕，于是管理器的一切从第 1 行
 * 开始，而用户主缓冲区上的内容被完整留在原处；退出时回到主缓冲区，那里原样还原。
 *
 * **不用 `?1049`，用 `?47`。** `?1049` 在用户终端上会让**窗口直接关闭**。该结论最早由用户 8 组
 * 组合实验测出；中途我曾拿一个「比真实产品更安全」的探针错误地推翻过它，随后真实管理器再次关了
 * 窗口。两次独立实测一致，此后不再动这个结论。
 *
 * 终端尺寸与文本宽度的纯计算在 `base/terminal.ts`——那些是无状态工具，不在这里。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { FALLBACK_COLUMNS, FALLBACK_ROWS, charWidth, terminalColumns, terminalRows, wrappedRows } from './base/terminal.ts'

/**
 * 进入备用屏幕的序列：存光标、切缓冲区、清屏、光标归位。
 *
 * **不用 `?1049`**：用户实测它会让终端窗口直接关闭——最早由 8 组组合实验测出，中途我曾拿一个
 * 「比真实产品更安全」的探针错误地推翻过它，随后真实管理器再次关了窗口。两次独立实测一致，
 * 此后不再动这个结论。改用 `?47` 后窗口不再关闭。
 *
 * 存光标（`ESC 7`）与还原（`ESC 8`）不能省：`?47` 只做「切缓冲区」，不加它时退出后光标留在
 * 备用屏幕的某一行上，shell 把新提示符打在**终端历史中间**（用户实测过）。
 *
 * 清屏（`2J`）与光标归位（`H`）放在这里，是为了让管理器从干净的第 1 行开始画——`?47` 不像
 * `?1049` 那样自带清屏。这一版组合即用户实测「菜单路径正常」的那一版。
 */
const ENTER_FULLSCREEN = '7[?47h[2J[H'

/** 退出备用屏幕：切回主缓冲区并还原光标，与 {@link ENTER_FULLSCREEN} 成对。 */
const LEAVE_FULLSCREEN = '[?47l8'

/**
 * 尺寸变化后等多久再重画。
 *
 * 实测拖动一次窗口 `resize` 连发 95 次，逐次重画会让画面在拖动期间反复闪；150 毫秒足以等到手停下，
 * 又不至于让人等得出来。
 */
const RESIZE_DEBOUNCE_MS = 150

/**
 * 整屏独占与「自有区域」的行数记账。
 *
 * 管理器画的东西分两类：一类归它自己管（菜单上方的启动信息、功能正文）记成自有区域，重画时按行数
 * 擦干净；另一类是交互组件自己渲染的行，落在区域之外，动不得。这一层只负责前者，并保证交出屏幕后
 * 用户的终端历史一行不剩。
 */
export class Terminal extends BeanHelper.BeanType {
  /** 当前自有区域占用的行数；0 表示管理器此刻在屏幕上没有留下任何自己的行。 */
  private ownedRows = 0

  /**
   * 管理器是否正占有整屏（等价于「正处在备用屏幕里」）。
   *
   * 一个标志管两件事，因为两者永远同真同假：进入／退出备用屏幕只发一次序列；以及决定回到菜单时要不要
   * 重新进入——连续重画都还在自己的屏里，只有交出过屏幕（跑过子进程）才需要重新进入。
   */
  private owning = false

  /** 是否已经接管过 raw 模式；接管只需一次。 */
  private rawTakenOver = false

  /** 接管前的 `setRawMode`（已绑定到 `stdin`），退出时换回去。 */
  private rawOriginal: ((mode: boolean) => typeof process.stdin) | undefined

  /**
   * 登记「尺寸变化后重画一帧」的回调，并返回撤销函数。
   *
   * **必须防抖。** 实测拖动一次窗口，`process.stdout` 的 `resize` 连发 95 次；每次都重画会让画面在拖动
   * 期间反复闪。防抖之后拖动过程中不动，手停下来才按新尺寸重排一帧。
   *
   * 用 `unref()` 让这个定时器不拖住进程退出：它只是画面刷新，不该影响生命周期。
   * @returns 退出该界面时必须调用它撤销登记。
   */
  watchResize(redraw: () => void): () => void {
    // 回调与计时器都放在**闭包里**，不进实例字段。
    //
    // 用实例字段存会让两层互相串：旧层先登记（`onResize = A`）、新层后登记（`onResize = B`），旧层退出
    // 时执行 `onResize = undefined`，把新层刚登记的回调一起清掉。实测：登记 A、登记 B，撤销 A 之后再发
    // `resize`，B 收不到任何调用——而「拖动终端后进入子菜单」正是这个顺序，子菜单从此不再跟随尺寸变化。
    let timer: NodeJS.Timeout | undefined
    const handler = (): void => {
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = undefined
        redraw()
      }, RESIZE_DEBOUNCE_MS)
      // `unref()` 让这个定时器不拖住进程退出：它只是画面刷新，不该影响生命周期。
      timer.unref()
    }
    process.stdout.on('resize', handler)
    return () => {
      process.stdout.removeListener('resize', handler)
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
    }
  }

  /**
   * 接管整屏：进入备用屏幕，于是管理器从第 1 行开始画。
   *
   * 备用屏幕是**另一块缓冲区**，管理器在这里画得再多、擦得再狠都碰不到用户主缓冲区上的内容；退出时
   * {@link cedeScreen} 回到主缓冲区，那里原样还原——一行不丢、位置不变、不留空行。
   *
   * 重复调用是空操作：已经占有着时直接返回。
   */
  takeOverScreen(): void {
    if (this.owning) return
    this.owning = true
    this.ownedRows = 0
    if (!process.stdout.isTTY) return
    process.stdout.write(ENTER_FULLSCREEN)
  }

  /**
   * 把屏幕交还出去：退出备用屏幕，此后输出照常流向用户的主缓冲区与回滚区。
 *
   * 只有 {@link restoreTerminal} 调用它。
   *
   * 这里不擦任何东西：退出备用屏幕本身就恢复了用户主缓冲区的画面。加 `eraseOwned()` 会实测出
   * 「直接进管理器再退出，终端多了一堆空行」——擦除落在了不该擦的地方。
   */
  cedeScreen(): void {
    if (!this.owning) return
    this.owning = false
    this.ownedRows = 0
    if (!process.stdout.isTTY) return
    process.stdout.write(LEAVE_FULLSCREEN)
  }

  /**
   * 自有区域当前占用的行数。
   *
   * 库的组件渲染在自有区域下方，因此必须知道上方已占掉多少行才能把一屏行数压到两者加起来不超屏：
   * 一旦超屏就会滚动，自有区域顶行进入回滚区、再也擦不掉。
   */
  ownedAreaRows(): number {
    return this.ownedRows
  }

  /**
   * 擦掉自有区域，把光标留在区域首行的第 1 列。
 *
 * **用绝对定位归位，不按行数相对上移。** 自有区域永远从屏幕第 1 行开始画（见 `ENTER_FULLSCREEN`），
 * 回到那里用 `ESC[H` 就够了。相对上移必须先假定「此刻光标在哪一行」，而那个假定取决于上一次组件
 * 擦除留下的位置：组件擦除与自有区域写入交替执行，只要有一次偏差一行，上移量就少一行、旧帧留下
 * 一条，下一轮又从更低的位置起画——误差逐轮累积。用户实测按住回车不放时报告行一轮多一组，就是
 * 这么来的。绝对定位不依赖任何历史位置，偏差无从累积。
 *
 * 区域**比整屏还高**时仍然按当前屏擦。这种情形出现在终端被调矮之后：上一帧按旧高度画了 45 行，
 * 现在只有 20 行可见。这种情况下放弃擦除会让旧内容整片留着、新帧叠在它下面，表现是
 * 「阅读器重绘后留下半条分割线，翻页后才恢复」。
 *
 * 放弃擦除的初衷是「别碰用户的东西」，但这里擦的是**可见屏幕**：终端变矮时可见的只有当前这些行，
 * 从第 1 行擦到末尾正是全部可见区域，既擦得干净也不会越过屏幕去动回滚区里的内容（`ESC[J` 只作用
 * 于可见区，回滚区里的历史由终端自己保管）。
 */
  private eraseOwned(): void {
    if (this.ownedRows === 0) return
    // 账面行数可能大于当前屏高（终端变矮过），擦除范围由 `ESC[J` 自己裁到可见区，因此不必再判。
    this.ownedRows = 0
    // 光标归到第 1 行第 1 列，再从那里擦到屏幕末尾：范围恰好是可见的自有区域，与光标此前停在何处无关。
    // 不用相对上移复位，理由见上。
    process.stdout.write('\u001B[H\u001B[J')
  }

  /**
   * 把整屏擦干净，光标归到第 1 行第 1 列。
   *
   * 给 `@inquirer/prompts` 的组件用：它们内部记着上一帧的行数，并按那个数向上擦除；终端宽度一变，
   * 那个数就与真实行数不符，擦不干净、残影越积越多。清掉整屏之后重建组件，新组件从零开始记账，屏幕
   * 才真正干净。实测（宽度 120→40→120→40→120、提示语 95 格宽）：只发方向键残留 10 行，只重建残留
   * 3 行，**清屏 + 重建残留 0 行**。
   *
   * 与 {@link clearLines} 不同：那个只擦自有区域，这里连组件画过的内容一起擦——组件的内容不归
   * 自有区域的账管。
   */
  clearScreen(): void {
    this.ownedRows = 0
    if (!process.stdout.isTTY) return
    process.stdout.write('\u001B[H\u001B[J')
  }

  /**
   * 接管 raw 模式：把 `setRawMode(false)` 的调用吞掉，只保留「置真」。
   *
   * 库在每个组件结束时都会调 `setRawMode(false)`（`screen.done()` → `rl.close()`），而它在下一个组件
   * 建好之前不会开回来。这段空隙里终端处于行模式，此刻按下的方向键会被控制台回显成 `^[[B` 一串字面
   * 字符留在屏幕上——用户实测的那串 `^[[B^[[B^[[A^[[D` 就挂在这个窗口里。
   *
   * 与其在每个可能的空隙里补一次「置真」（补不全，且补之前那一瞬已经回显了），不如让那个「置假」根本
   * 不生效：管理器整个运行期间都应当是 raw，退出时由 {@link restoreTerminal} 统一复位。
   */
  takeOverRawMode(): void {
    if (!process.stdin.isTTY || this.rawTakenOver) return
    this.rawTakenOver = true
    const original = process.stdin.setRawMode.bind(process.stdin)
    this.rawOriginal = original
    // 忽略 `false`：任何「置假」都改成「置真」，于是库关不掉 raw 模式。
    process.stdin.setRawMode = (mode: boolean): typeof process.stdin =>
      original(mode ? mode : true)
  }

  /**
   * 用给定的行替换自有区域：先擦掉上一次的内容，再从区域首行开始写。
   *
   * 区域行数按**折行后**的占用行数计（{@link wrappedRows}），不是文本行数：中文与长链接会折行，
   * 按行数记会让账面比实际矮，末尾那个换行把光标推过最后一行，一旦滚动区域顶行就再也擦不掉了。
   *
   * **末行的换行按需省略。** 区域正好吃满整屏时，末行已经落在终端最后一行上，再写一个换行就会
   * 触发滚动（把区域顶进回滚区）；省掉它则光标停在末行，屏幕不多出空行。区域没吃满时照常写换行，
   * 光标落到区域下方的空行行首，随后接手渲染的库组件正是从这里开始画。
   *
   * 超出屏幕时截断到装得下的部分：多写的行会让屏幕滚动、把用户的内容顶进回滚区，而区域顶行随之
   * 进入回滚区、再也不可能被擦干净。截断只是少画几行，不会碰到用户的东西。
 */
  writeLines(lines: string[]): void {
    if (!process.stdout.isTTY) {
      // 输出被重定向：没有可擦的屏幕，把内容原样写出去，让重定向的文件里仍然完整。
      for (const line of lines) console.log(line)
      return
    }
    this.eraseOwned()
    if (lines.length === 0) return
    const columns = terminalColumns() ?? FALLBACK_COLUMNS
    const limit = terminalRows() ?? FALLBACK_ROWS
    const kept: string[] = []
    let used = 0
    for (const line of lines) {
      const rows = wrappedRows(line, columns)
      if (used + rows > limit) {
        // 首行就放不下时仍要画它的一部分：直接 break 会让 `kept` 为空、区域整片空白，而
        // 「大于一屏的单行」在真实输出里存在（git 的进度条用 `\r` 覆盖、被压成一行的长路径）。
        // 截到这一屏能容纳的字符数，与其余行一样由终端按宽度自然折行。
        if (kept.length === 0) {
          kept.push(clipToRows(line, columns, limit))
          used = limit
        }
        break
      }
      kept.push(line)
      used += rows
    }
    this.ownedRows = used
    // 区域吃满整屏 ⇔ 它的末行就是终端最后一行（区域总是从第 1 行开始画，见 ENTER_FULLSCREEN）。
    const fillsScreen = used === limit
    for (const [index, line] of kept.entries()) {
      const last = index === kept.length - 1
      // 末行且已吃满：不写换行，否则那一步就会滚动。
      if (last && fillsScreen) process.stdout.write(line)
      // **换行必须是 `\r\n`。** 裸 `\n` 在「待换行」状态下只下移一行、不回到行首，贴边那一行的下一行
      // 会从最右列续写、立刻又折行——实测 40 列下贴边行 + 裸 `\n` 时下一行被拆成两截，`\r\n` 则正常。
      //
      // **不要给贴边行补空格。** 补的那个空格会自己折到下一行（实测 40 列下贴边行补空格后占 2 行、
      // 且带软换行标记），每有一个贴边行就多出一行空白，底部状态条因此被顶上来。贴边本身在 `\r\n`
      // 下是安全的。
      else process.stdout.write(`${line}\r\n`)
    }
  }

  /**
   * 擦掉自有区域，不再写入新内容。
   *
   * 用于让库的组件独占屏幕的场合：组件渲染在自有区域**下方**，上方留着管理器的字会与它挤在一起；
   * 先擦掉，列表就从整洁的位置开始。擦除同时把区域计数归零，于是组件之后的下一次 {@link writeLines}
   * 会以它的下方为新起点，不会把上移算进组件已渲染的行里。
   */
  clearLines(): void {
    if (!process.stdout.isTTY) return
    this.eraseOwned()
  }

  /**
   * 复位终端：退出备用屏幕、关掉 raw 模式、显示光标。
   *
   * 先退出备用屏幕，用户主缓冲区上的画面因此原样还原——这正是「管理器不往终端里留下任何东西」的最后
   * 一步，也是退出后不会留一大片空行的原因。
   *
   * 库在组件结束时自己会关 raw 模式并显示光标，但它依赖收尾代码跑到；进程被信号打断、或在两个
   * 组件之间的等待期间被中断时，收尾可能来不及执行，终端就留在 raw 模式里——表现为方向键变成
   * `^[[A` 这样的字面字符、输入不回显或插在已打印文字的中间，只能重开终端恢复。这里做一层兜底。
   * 调用点见 `main.ts` 的顶层，那条路径在任何退出方式下都会执行。
   */
  restoreTerminal(): void {
    // 退出备用屏幕并复位「占有中」。用户主缓冲区的内容由终端自己还原，这里不需要再擦什么；而备用
    // 屏幕里那些管理器画的字随缓冲区一起被丢弃，本来就进不了用户的历史。
    this.cedeScreen()
    // 先把接管的 `setRawMode` 放回去，否则下面这次「置假」会被 {@link takeOverRawMode} 吞掉，终端就留
    // 在 raw 模式里。
    this.releaseRawMode()
    // 不判断 isRaw 再复位，而是直接复位：读到 false 而实际仍是 raw 时那个判断会让我们跳过
    // 收尾，把终端留在 raw 模式里，正是这个兜底要防的情况。重复复位是空操作。
    if (process.stdin.isTTY) process.stdin.setRawMode(false)
    // 显示光标：库渲染列表时会隐藏它（cursorHide），隐藏状态下终端用起来像卡住。
    process.stdout.write('\u001B[?25h')
  }

  /** 把 {@link takeOverRawMode} 接管的 `setRawMode` 换回原实现。 */
  private releaseRawMode(): void {
    if (!this.rawTakenOver) return
    this.rawTakenOver = false
    if (this.rawOriginal !== undefined) process.stdin.setRawMode = this.rawOriginal
  }

  /**
   * 销毁时复位终端。
   *
   * 收尾必须挂在 `destroy()` 上，不能由调用方在销毁**之后**再做：`BeanHelper.destroy()` 末尾会清空
   * classPool，那之后 `instance(Terminal)` 拿到的是一个新建的实例，它的 `owning` 为 false，于是
   * {@link cedeScreen} 直接返回，备用屏幕永远退不出来、终端留在全屏状态。挂在这里则时机天然正确
   * ——先收尾，再由容器清池。
   */
  override destroy(): void {
    this.restoreTerminal()
  }
}

/**
 * 把一行截到「折行后恰好占满 rows 行」的长度。
 *
 * 按码点累加显示宽度，累计到下一个字符会超出 `rows × columns` 时停手。ANSI 序列在这里不特殊处理：
 * 调用方传进来的行要么已经由终端模拟器析出（不含序列），要么是需要原样打印的正文；截断点落在序列
 * 中间会留下半个转义序列，那比少显示几个字更糟，因此宁可提前停。
 * @param line 原始行。
 * @param columns 终端列数。
 * @param rows 允许占用的行数。
 * @returns 截断后的行，长度不超过 rows 行能容纳的宽度。
 */
function clipToRows(line: string, columns: number, rows: number): string {
  const budget = columns * rows
  let used = 0
  let index = 0
  for (const char of line) {
    const width = charWidth(char)
    if (used + width > budget) break
    used += width
    index += char.length
  }
  return index === line.length ? line : line.slice(0, index)
}
