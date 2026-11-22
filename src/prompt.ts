/**
 * 终端交互：下拉选择、是/否确认、回车继续、读取一行文本。
 *
 * 全部交互都走 `@inquirer/prompts`，本文件**不碰 `node:readline`、不自行实现任何交互**。
 * 唯一的例外是 {@link settle} 里的一个被动 keypress 监听：它只读「按的是不是 Ctrl+C」并写自己的
 * 一个布尔值，不调用库的任何方法、不改变终端状态，因此不构成第二套交互实现。
 *
 * 这些方法要读自有区域已占用的行数，因此作为 Bean 由容器管理、经字段持有 {@link Terminal}；
 * 文件里剩下的模块级常量与纯字符串判据才是无状态基础工具。
 */
import { Separator, input, select } from '@inquirer/prompts'
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import type { Key } from 'node:readline'

import {
  charWidth,
  FALLBACK_COLUMNS,
  FALLBACK_ROWS,
  terminalColumns,
  terminalRows,
  wrappedRows,
} from './base/terminal.ts'
import { Terminal } from './terminal.ts'
import { BACK_Q, CONFIRM_NO, CONFIRM_YES, ENTRY_DISABLED } from './text.ts'

/**
 * 列表渲染条目数的绝对下限。
 *
 * 取 1 而不是一个「看着够用」的固定值：下限一旦高于剩余空间，就会把「自有区域 + 组件」的总高度
 * 顶破终端而滚动，而滚动是不可逆的——区域顶行进入回滚区后擦不掉，用户的内容也被顶进历史。
 * 硬约束优先，极端高度下宁可一屏只显示一项。
 *
 * 实测（穷举 6 至 60 行）：6 行及以上都不会滚动；5 行及以下放不下组件自身的固定占用
 * （提示语、1 个条目、空行、帮助行共 4 行），那种高度本管理器不支持。
 */
const MIN_PAGE_SIZE = 1

/**
 * 一个条目在给定列数下占几行。
 *
 * 按库的渲染格式逐项复刻（见 `@inquirer/select` 的 `renderItem`）：
 * - 分割线、框线、分组标题：` ${separator}`，前面一个空格；
 * - 普通条目：`${cursor} ${indexLabel}${name}`，光标 1 格 + 空格 1 格 + 序号 + 名字，`index` 从 1 开始且
 *   已扣掉前面的分割线条数。
 *
 * 名字里不含颜色转义，长度可以直接按 `charWidth` 累计。
 * @param index 它在**可见条目**里的序号，从 1 开始（分割线不计）。
 */
function choiceRows(choice: unknown, index: number, columns: number): number {
  if (Separator.isSeparator(choice)) {
    return wrappedRows(` ${choice.separator}`, columns)
  }
  const label = (choice as Choice<unknown>).name
  const cursor = 1
  const spacer = 1
  const indexLabel = `${String(index)}. `
  const used = cursor + spacer + indexLabel.length
  return wrappedRows(label, Math.max(columns - used, 1))
}

/**
 * 列表里的横线长度，用作「返回」区的框线、条目之间的分段线，以及分组标题里的横线。
 *
 * 框住「返回」条目时，每条列表的末尾都是「业务条目 → 线 → 返回 → 线」：上面那条把返回项与业务条
 * 目隔开，下面那条标出列表到此结束。加下面那条是因为返回项是最后一个条目，没有它时列表底部与上方
 * 视觉重量不对等。它也顺带承担了循环列表的「接缝」标记：列表开启循环后从最后一项继续向下会绕回第
 * 一项，那条接缝正落在这两条线之间，「返回」区因此自成一个明显的区段。
 *
 * 同一字符也用作条目之间的分段线（{@link askChoice} 的 `dividerAfter`）：把两类不同性质的条目分开
 * 时，用与框线同一条线才不会让人觉得是两种东西。
 *
 * **长度必须固定且短于终端宽度，不能随终端拉长。** 铺满整行的 `titleBar` 与定长
 * 的分段线差出几十格、完全不对齐；而铺满整行时，窗口缩小的那一刻若列数读到的还是旧值，它就会折成
 * 两行。定长且留有余量的线不会出现这两种情况。
 *
 * 取值 26：足够与条目文字拉开距离，又能在绝大多数终端里放下（本管理器实测最小用到 20 列，那里会退到
 * 可用宽度，见 {@link lineWidth}）。
 */
const LINE_WIDTH = 26

/**
 * 当前可用的横线长度：{@link LINE_WIDTH} 与「终端宽度减 1」取小。
 *
 * 减去 1 是因为 `Separator` 渲染时库会在前面再补一个空格（` ${item.separator}`）；再宽就会折行。
 */
function lineWidth(): number {
  const columns = terminalColumns() ?? FALLBACK_COLUMNS
  return Math.max(Math.min(LINE_WIDTH, columns - 1), 1)
}

function lineOf(): string {
  return '─'.repeat(lineWidth())
}

/**
 * 带分组标题的横线：`── 标题 ──────`，横线补到与 {@link lineOf} 等长。
 *
 * 整行宽度与分段线一致（都受 {@link lineWidth} 约束），两行右端因此对齐，终端再窄也不折行。
 */
function headingOf(heading: string): string {
  const prefix = `── ${heading} `
  let used = 0
  for (const char of prefix) used += charWidth(char)
  return `${prefix}${'─'.repeat(Math.max(lineWidth() - used, 0))}`
}

/** 「返回」条目的取值。真实条目都是对象，用一个独有的符号与它们区分。 */
const BACK = Symbol('back')

/**
 * 列表提示语，分主要与次要两段。
 *
 * **主要段任何高度下都显示**，它说明这一屏是干什么的；**次要段只是补充信息**（路径、版本结论等），
 * 矮屏里让位给条目。分两段而不是在排版时截断，是因为截断要先算折行数，而算出的折行数与终端真实
 * 渲染未必一致——分段则只按「终端有多高」取舍，与宽度、内容都无关。
 */
export interface PromptMessage {
  /** 说明这一屏在做什么，任何高度下都显示。 */
  primary: string
  /** 补充信息，矮屏里省略；空串表示没有。 */
  secondary: string
}

/** 列表里的一项：给人看的文字，以及分发与记忆用的身份。 */
export interface ListEntry {
  /** 条目文字。 */
  label: string
  /**
   * 条目身份，同一列表内唯一。
   *
   * 调用方按它分发动作，光标记忆也按它找回上次选中的项。取「这一项代表什么」（版本目录名、
   * 实例名、动作代号），与它怎么显示无关——显示文字会随状态变（「构建」变「重新构建」、版本行
   * 多出「未构建」标记），拿文字当身份等于下一轮就找不回来。
   *
   * 被选项对应的对象可以直接挂在这一项上：{@link Prompt.askChoice} 把选中的那一项原样返回，
   * 调用方因此不必再按下标回到一份平行数组里取值。
   */
  key: string
  /**
   * 不可选：照常显示、方向键也停得上，回车时给出 `disabledReason`。
   *
   * 与「干脆不列出来」不同：不列出来时用户不知道有这么个版本，看到的是列表里凭空少了一项；显示出来
   * 再拒绝，他知道它存在、也知道为什么现在不能用。
   */
  disabled?: boolean
  /**
   * 选中这一项时给出的拒绝理由。
   *
   * 只在 `disabled` 为真时有意义。写成每项自己的文字而不是全列表共用一个：不同的禁用原因（缺桌面版、
   * 缺构建产物）应当说不同的话。
   */
  disabledReason?: string
  /**
   * 这一项是分组标题，不是可选项。
   *
   * 带着它就渲染成 `── label ──────` 那一行（与主菜单的「实例」标题同一种），不可选中、不计入序号、
   * 方向键跨不过它。`key` 在这种条目上不会被分发，但列表内仍要唯一——库按 `separatorCount` 扣序号时
   * 不关心它，我们自己的光标记忆也不该停在它上面。
   *
   * 放在条目里而不是 `askChoice` 的 `heading` 参数上，是因为一条列表可能有**多段**需要各自带标题，
   * 而那个参数只能加在最前面一处。
   */
  heading?: boolean
  /**
   * 标题不带横线，只显示文字。
   *
   * 只在 `heading` 为真时有意义。主菜单的「实例」标题带横线，因为它把启动项与下面的管理项分开；
   * 而一列实例名只是给下面的条目分组的标签，连排几个带横线的标题会把整屏切成碎片。
   */
  plainHeading?: boolean
}

/**
 * 一条列表在两次打开之间的记忆。只在同一层菜单的帧内成立。
 */
export interface Cursor {
  /** 上次选中项的身份；还没选过时为空。 */
  key: string | undefined
  /** 上次选中项在该列表里的下标，原项已消失时用它退回原位；还没选过时为空。 */
  index: number | undefined
}

/**
 * 开一条列表的记忆。
 *
 * 不传参数即「本层刚进入」：没有记忆，列表停在第一项。传了初始身份则首次进入就停在那一项上，
 * 用于「这一层并非由下级返回、但想指定起点」的场合。
 */
export function listCursor(initialKey?: string): Cursor {
  return { key: initialKey, index: undefined }
}

/**
 * 按记忆找回上次选中的项。
 *
 * 原项还在就按身份定位：哪怕它的标记变了、哪怕它前面的项被删了导致位置变了，按身份都能找回。
 * 只有原项真的消失（版本被删）才退回上次的位置，此时光标停在相邻一项，动一下方向键即可。
 * @returns 应当初始选中的项；没有记忆或位置也已越界时为 undefined，由库回落到第一项。
 */
function rememberedEntry<T extends ListEntry>(entries: readonly T[], cursor: Cursor | undefined): T | undefined {
  if (cursor === undefined) return undefined
  // 分组标题不是可选项，光标不能停在它上面：`find` 命中了也要跳过。
  if (cursor.key !== undefined) {
    const found = entries.find(entry => entry.key === cursor.key)
    if (found !== undefined && found.heading !== true) return found
  }
  const fallback = cursor.index === undefined ? undefined : entries[cursor.index]
  return fallback?.heading === true ? undefined : fallback
}

/**
 * 库在取消与中断时抛出的错误名，见 `@inquirer/core` 的 `lib/errors.js`。
 *
 * 用名字而不是 `instanceof`：这些类由 `@inquirer/core` 导出，而它是本包依赖的传递依赖、
 * 无法直接 `import`（实测 `ERR_MODULE_NOT_FOUND`），直接依赖传递依赖也不稳妥。
 */
const EXIT_PROMPT_ERROR = 'ExitPromptError'
const CANCEL_PROMPT_ERROR = 'CancelPromptError'
/**
 * 组件被 `AbortSignal` 中止时的错误名。
 *
 * 与 {@link CANCEL_PROMPT_ERROR} 分开：后者是用户按了取消，前者只有「回主菜单」快捷键一个来源。
 * 库在 `context.signal` 触发时抛 `AbortPromptError`，两者名字不同，因此不必再靠额外标记区分。
 */
const ABORT_PROMPT_ERROR = 'AbortPromptError'

/** 一次交互的结果。 */
export interface PromptResult<T> {
  /** 组件正常返回的值；选中「返回」或连按两次 Ctrl+C 时为 undefined。 */
  value: T | undefined
  /** 是否由连按两次 Ctrl+C 中断。 */
  interrupted: boolean
  /**
   * 是否由「回主菜单」的快捷键结束。
   *
   * 与 {@link interrupted} 分开：那个是「结束整个脚本」，这个是「跳回主菜单继续用」。控制器每层
   * 遇到它就原样向上转发，不作任何本层处理——那正是「直接回主菜单」与「逐层返回」的区别。
   */
  toMain: boolean
}

/**
 * 一次文本输入的结果。
 *
 * 比 {@link PromptResult} 多一个 {@link cleared}：「清空」与「留空回车」都交出空串，但前者是「就设成
 * 空」、后者是「恢复默认」。
 */
export interface TextResult {
  /** 提交的内容（已去首尾空白）；返回、清空、连按两次 Ctrl+C 时都为 undefined。 */
  value: string | undefined
  /** 是否由连按两次 Ctrl+C 中断。 */
  interrupted: boolean
  /** 是否由清空信号（{@link CLEAR_SENTINEL}）结束。 */
  cleared: boolean
}

/**
 * 「回主菜单」的按键。
 *
 * 选它是取 `H` 即 home 的意思：回到开头、回到主菜单，用户不必记一个任意分配的键。代价是它按字节
 * `0x08` 送来，与退格同码，readline 报成 `name: 'backspace'`、`ctrl: false`。
 *
 * **输入框因此不认它**：那里同一个字节就是退格，认了等于把「删一个字」变成「跳回主菜单」。列表、
 * 确认、等待回车这三类组件没有绑定退格，所以在它们上面可用——这是可行性检查，不是选它的理由。
 */
export const TO_MAIN_KEY = 'backspace'

/**
 * 翻页键在什么情况下才算「翻一屏」。
 *
 * 列表长度达到一屏可容纳条目数的这个倍数以上时才模拟按键；低于它就直接跳首／末项。取 1.5 是因为
 * 「只多一两项」时翻一屏等于只走一两项，左右键会退化成 ↑／↓，那不像翻页；而 1.5 倍时一次翻页能
 * 越过半屏以上，行为才是用户预期的那种跳。
 */
const PAGE_SCROLL_RATIO = 1.5

/**
 * 翻页键怎么接。
 *
 * 两种列表规模各用各的手段，但都**不需要知道当前停在第几项**：
 *
 * - **够长**（{@link Paging.step} 有值）：把翻页键改写成 `step` 次 `up`/`down` 再喂回输入流，库从
 *   它自己记着的位置相对移一屏。落点正确、循环自然成立。
 * - **不够长**（{@link Paging.ends} 有值）：合成按键在这里行不通——`step` 不小于条目数，连发那么多次
 *   会绕回原处甚至多绕，等于没动。改为中止组件、用首项或末项重建，一次画完。
 *
 * 两条都不维护下标镜像：那种镜像在数字直达与字母前缀搜索之后必然失准，而库不对外暴露位置。
 */
type Paging<S> =
  | {
    /** 一屏条目数，翻一页要合成这么多次方向键。 */
    step: number
    ends?: undefined
  }
  | {
    step?: undefined
    /** 装得下一屏时，翻到首／末项要给组件当起始项的那两个值。 */
    ends: readonly [S, S]
  }

/**
 * 把翻页键归到「跳到哪一头」。
 *
 * ← 与 PageUp 一组、→ 与 PageDown 一组。↑／↓ 不在其中：它们是逐条移动，由库原生处理。
 */
function pageTargetOf(name: string | undefined): 'first' | 'last' | undefined {
  if (name === 'left' || name === 'pageup') return 'first'
  if (name === 'right' || name === 'pagedown') return 'last'
  return undefined
}

/**
 * 列表里光标能停上去的条目数。
 *
 * 分割线与框线占屏幕行，但库的 `isNavigable` 把它们排除在光标之外（`@inquirer/select` 的
 * `select/dist/index.js:20-22`），因此「一屏的行数」不等于「一屏能被方向键跨过的条目数」。
 */
function selectableCount(choices: readonly unknown[]): number {
  return choices.filter(choice => !Separator.isSeparator(choice)).length
}

/**
 * 翻一页要跨过几个可选条目。
 *
 * `pageSize` 是「一屏画几行」，而方向键只落在可选条目上，因此要把**这一屏里实际出现的**行数算清楚。
 * 关键是「这一屏里」而不是「整个列表里」：翻页总是相对当前位置移动，离开这一屏的条目与装饰不占
 * 这一屏的行。
 *
 * 实测（36 个 tag + 末尾框线与「返回」，`pageSize=36`）：减掉末尾那两条框线会得到 34，而屏上明明
 * 显示到第 36 项——按 34 次方向键只走到第 34 项，正是用户报的「应该到 37，结果是 35」那一类偏差。
 * 只数前 `pageSize` 行里出现的选项，得到 36，落点正好是第 37 项。
 *
 * **按行累加，不按条目数切片。** 一个条目可能折成多行，`slice(0, pageSize)` 会把 `pageSize` 当条目
 * 数用，窄终端下取到远超一屏的条目。
 */
function pageStepOf(choices: readonly unknown[], pageSize: number, columns: number): number {
  let rows = 0
  let selectable = 0
  for (const choice of choices) {
    // 序号取**可见条目序号**（分隔线不计），与库算序号的口径一致：它渲染时用的是
    // `index + 1 - separatorCount`，即业务条目从 1 连续编号。用数组下标当序号会让插了分隔线的列表
    // 多吃一格宽度，条目名恰好卡在折行边界时被判成 2 行，于是这一屏少算一条、翻页少走一项。
    const cost = choiceRows(choice, selectable + 1, columns)
    if (rows + cost > pageSize && selectable > 0) break
    rows += cost
    if (!Separator.isSeparator(choice)) selectable += 1
  }
  return Math.max(selectable, 1)
}

/**
 * 「翻页」这个中止理由。
 *
 * 与「回主菜单」共用 `AbortPromptError`，因此必须靠理由区分：那个要结束整个询问并跳回主菜单，这个
 * 只是换个起始项重建同一个组件。库把 `signal.reason` 原样放进 `AbortPromptError.cause`。
 */
const PAGE_REASON = Symbol('page')

/**
 * 「终端尺寸变化」这个中止理由。
 *
 * 与翻页分开，是因为两者重建前的动作不同：翻页只是换个起始项，尺寸变化还必须**先清屏**——库按上一帧
 * 的行数擦除（`eraseLines(this.height)`），而那个行数是按**旧宽度**算的，宽度一变就对不上，旧内容
 * 残留、越积越多。清屏加重建才能归零：实测宽度 120→40→120→40→120、提示语宽 95 格时，只发方向键
 * 残留 10 行，只重建残留 3 行，**清屏 + 重建残留 0 行**。
 */
const RESIZE_REASON = Symbol('resize')

/**
 * 拿到中止理由。
 *
 * 库把 `signal.reason` 放进 `AbortPromptError.cause`，但类型上是 `unknown`，因此这里如实读出而不是
 * 断言成某个具体类型。
 */
function abortReasonOf(error: unknown): unknown {
  return error instanceof Error ? error.cause : undefined
}

/** 传给每个交互组件的上下文：结束时擦除自己渲染的内容，不在屏幕上留下摘要行。 */
const PROMPT_CONTEXT = { clearPromptOnDone: true }

/**
 * 输入框里回车提交它就等于「返回」。
 *
 * 库的 `input` 既不认 Esc（见文件头），也没有列表那种「返回」条目，除了连按两次 Ctrl+C 之外没有
 * 别的退出方式。长流程里（新建 profile 之后紧接着跑子进程）只能先退出、不能每次都按两次 Ctrl+C，
 * 因此用一个只有输入框才认得的字符组合当退出信号：名字只允许字母、数字、`_`、`-`
 * （`naming.ts` 的 `isValidName`），`:` 开头的串不可能是名字，撞不上。
 */
const EXIT_SENTINEL = ':q'

/**
 * 输入框里回车提交它表示「清空」。
 *
 * 只有明确允许清空的输入框（代理地址、Electron 镜像）才认它：那类字段的「空」本身就是一个有意义
 * 的值（不用代理、不用镜像），而用户已经习惯用 `:` 打头的信号控制输入框，不必再记一套按键。
 * 名字类输入框不认它——空名字在那里是非法值，`isValidName` 会拦住，认了反而制造一条走不通的路。
 */
const CLEAR_SENTINEL = ':e'

/**
 * 这段文本是不是退出信号。
 *
 * 大小写不敏感（`:q`、`:Q` 都算）：退出信号是给人按的，输入框里的 Shift 状态不受本管理器控制，
 * 要求恰好小写等于给退出加了一道用户猜不到的前提。
 */
function isExitSentinel(text: string): boolean {
  return text.toLowerCase() === EXIT_SENTINEL
}

/**
 * 这段文本是不是清空信号。
 *
 * 大小写不敏感，理由同 {@link isExitSentinel}。
 */
function isClearSentinel(text: string): boolean {
  return text.toLowerCase() === CLEAR_SENTINEL
}

/** 列表里的一个真实条目。 */
interface Choice<T> {
  /** 条目文字。 */
  name: string
  /** 选中后返回的值。 */
  value: T
  /**
   * 不可选。
   *
   * 库对它的处理正是这里要的：照常渲染、方向键也停得上，回车时不选中而是显示 `theme.i18n.disabledError`。
   */
  disabled?: boolean
}

/**
 * 全部交互询问：列表选择、是／否确认、单行输入、等待回车。
 *
 * 统一收在这里，是因为四者共享两条行为：Ctrl+C 要连按两次才退出整个脚本（中间按别的键即重新计数），
 * 以及组件的行要在提交时擦掉，免得一层层堆在菜单上方。各控制器只表达「问什么」，不碰按键。
 */
export class Prompt extends BeanHelper.BeanType {
  private readonly terminal = this.beanHelper.instance(Terminal)

  /**
   * 创建一个交互组件并读取它的结果。
   *
   * 「回主菜单」靠 `AbortSignal` 结束组件，不能只记一个标记：库的组件在收到退格（`Ctrl+H` 的字节）
   * 时只做 `rl.clearLine(0)`、并不结束，光置标记的话循环条件永远等不到。组件认 `context.signal`，
   * 取消时抛 `AbortPromptError`（与用户主动取消的 `CancelPromptError` 名字不同），据此区分。
   *
   * 翻页分两条路，都不重建已就绪的长列表、也不维护下标镜像：
   *
   * - 装不下一屏：把翻页键改写成 `paging.step` 次 `up`/`down` 喂回输入流，库从它自己记着的位置
   *   相对移一屏。落点正确、循环自然，且不需要知道当前停在哪个条目。
   * - 装得下一屏：合成按键会绕回原处（`step` 不小于条目数），改为中止组件、以 `paging.ends` 的首项
   *   或末项重建，一次画完、不闪。
   * @param pagingOf 不给表示该组件不接翻页键（等待回车、文本输入）。
   *
   *   传函数而不是现成值：列表规模随终端尺寸变，拖大之后原本装不下一屏的列表会变成装得下，
   *   那时翻页键必须从「相对移一屏」切成「跳到首／末项」。进本方法时算一次的话，切不过去——
   *   按一屏次数连发正好绕一圈，按钮看起来完全没反应。
   */
  private async settle<T, S = T>(
    create: (signal: AbortSignal, start: S | undefined) => Promise<T>,
    shortcut: boolean,
    pagingOf?: () => Paging<S>,
    onRoundStart?: (rebuild: () => void) => void,
  ): Promise<PromptResult<T>> {
    /** 本次询问是否已经按过一次 Ctrl+C；按其他任意键即清除。 */
    let armed = false
    /** 当前这一轮组件的中止控制器；按键落在组件活动期间时由它结束组件。 */
    let abortCurrent: AbortController | undefined
    /** 下一轮组件的起始项；翻页时由按键写入，否则一直是 undefined（交给 `default`）。 */
    let start: S | undefined
    // 被动监听：不碰库、不碰 readline 的内部状态，只在必要时中止当前这一轮的组件。
    const onKey = (_input: string, key: Key | undefined): void => {
      // Ctrl+C 由库抛出 ExitPromptError，这里不动计数；其余按键一律清除。
      if (key?.ctrl === true && key.name === 'c') return
      if (shortcut && key?.name === TO_MAIN_KEY) {
        // 结束当前组件，否则它会继续等下一次按键，标记永远得不到处理。
        abortCurrent?.abort()
        return
      }
      if (pagingOf !== undefined && key !== undefined) {
        const target = pageTargetOf(key.name)
        if (target !== undefined) {
          const up = target === 'first'
          // 每次按键都按当时的终端尺寸取一次：拖大之后列表可能已经装得下一屏，那时要换成「跳首／末项」。
          const paging = pagingOf()
          if (paging.step === undefined) {
            // 短列表：把起始项换成首／末项，重建一次画完，不闪。
            start = paging.ends[up ? 0 : 1]
            abortCurrent?.abort(PAGE_REASON)
            return
          }
          // 长列表：把**收到的这个** key 就地改成方向键，库的处理器随后拿同一个对象继续判断，于是它走
          // 的是方向键分支，不会再落进字母搜索（搜索词为空串、匹配首项，那正是按了没反应或跳回开头的
          // 原因）。原地改是必需的：另外新造对象 emit 回去只会再触发一轮字母搜索。
          key.name = up ? 'up' : 'down'
          // 剩下的一屏次数补发新对象，各占一拍，与真人连按一致。
          for (let index = 1; index < paging.step; index += 1) {
            process.stdin.emit('keypress', '', { name: up ? 'up' : 'down', ctrl: false })
          }
          return
        }
      }
      armed = false
    }
    process.stdin.on('keypress', onKey)
    try {
      for (;;) {
        const controller = new AbortController()
        abortCurrent = controller
        // 把「重建这一轮」交给调用方：尺寸变化时由它中止并清屏。
        onRoundStart?.((): void => { controller.abort(RESIZE_REASON) })
        try {
          const value = await create(controller.signal, start)
          // BACK 是列表专用的符号哨兵；其它组件（确认、回车、输入）只返回布尔或字符串，撞不上它。
          return { value: (value as unknown) === BACK ? undefined : value, interrupted: false, toMain: false }
        } catch (error) {
          const name = error instanceof Error ? error.name : ''
          if (name === ABORT_PROMPT_ERROR) {
            // 中止有三个来源，靠理由分开：翻页与尺寸变化都要继续问，快捷键要跳走。
            const reason = abortReasonOf(error)
            if (reason === PAGE_REASON) continue
            if (reason === RESIZE_REASON) {
              // 清屏后再重建：库内部记的上一帧行数按旧宽度算出，不清掉就会按错的量擦除、留下残影。
              //
              // 必须等组件的收尾输出全部落屏再清：组件抛错之后它自己还会写一次 `done()` 的擦除序列，
              // 紧接着清屏会被那批输出盖住，旧帧就留在了屏幕上（实测残留 5 行）。等两拍足以让它写完。
              await new Promise((resolve) => { setImmediate(resolve) })
              await new Promise((resolve) => { setImmediate(resolve) })
              this.terminal.clearScreen()
              continue
            }
            return { value: undefined, interrupted: false, toMain: true }
          }
          if (name === CANCEL_PROMPT_ERROR) {
            return { value: undefined, interrupted: false, toMain: false }
          }
          if (name !== EXIT_PROMPT_ERROR) throw error
          if (armed) return { value: undefined, interrupted: true, toMain: false }
          armed = true
        }
      }
    } finally {
      abortCurrent = undefined
      // 询问之外不保留监听：等待 HTTP 响应或子进程运行期间，按键不该被这里消费或影响。
      process.stdin.removeListener('keypress', onKey)
    }
  }

  /**
   * 用列表选一项，方向键可循环，「返回」条目由两条横线框住。
   *
   * `loop: true` 让方向键从最后一项继续向下时绕回第一项。绕回的位置正是「返回」区，那里有两条
   * 横线标着，因此循环不会让人失去头尾感。
   *
   * 框线在这里统一加，不交给调用方：每条列表都以「返回」结尾，由调用方各自传线会导致有的列表有、
   * 有的没有。
   *
   * 条目的 `value` 就是条目对象本身，库的 `default` 也传同一个对象：它按 `===` 比对 `item.value`，
   * 因此不必把「停在哪个条目」换算成下标，也就不存在两处用了不同基数的下标而差一项的可能。
   * @param entries 业务条目，不含「返回」与框线。
   * @param dividerAfter 在第几个条目之后插一条分段线（从 1 开始）；不给或超出范围时不插。
   * @returns 选中的条目；选中「返回」时为 undefined。
   */
  private async selectFrom<T extends ListEntry>(
    message: string | PromptMessage,
    entries: readonly T[],
    backLabel: string,
    numbered: boolean,
    framed: boolean,
    dividerAfter: readonly number[],
    initial?: T,
    heading?: string,
  ): Promise<PromptResult<T>> {
    const items: Array<Choice<T | symbol> | Separator> = []
    // 分组标题排在所有条目之前：它标出下面那一段是什么。用 `Separator` 承载而不是自己往屏幕上画一行，
    // 因为它同样「不可选中、不计入序号」（库按 `separatorCount` 扣序号），行为与分段线完全一致。
    //
    // 标题行里的横线与分段线取同一个长度（{@link lineWidth}），两者才对齐；都短于终端宽度，因此终端
    // 再窄也不会折行。
    if (heading !== undefined) items.push(new Separator(headingOf(heading)))
    for (const [index, entry] of entries.entries()) {
      // 分组标题：渲染成 `── 标题 ──────`，与分段线同宽，同样不可选中、不计入序号。
      // `plainHeading` 的标题只显示文字，用于给条目分组但不愿把屏幕切成一片片横线的场合。
      if (entry.heading === true) {
        items.push(new Separator(entry.plainHeading === true ? entry.label : headingOf(entry.label)))
      } else {
        items.push({
          name: entry.label,
          value: entry,
          // 库对 `disabled` 的处理正是这里要的：渲染照常、方向键也停得上，回车时不选中而是把
          // `theme.i18n.disabledError` 显示出来。
          disabled: entry.disabled === true,
        })
      }
      // 分段线插在条目之间，且不作为可选条目：库渲染时累加 `separatorCount` 并据此扣掉序号
      // （`@inquirer/select` 的 `index + 1 - separatorCount`），数字直达也忽略分割线，
      // 因此插线不改变任何条目的身份，调用方按 `key` 分发不受影响。
      if (dividerAfter.includes(index + 1)) items.push(new Separator(lineOf()))
    }
    const back: Array<Choice<T | symbol> | Separator> = [
      { name: backLabel, value: BACK },
    ]
    // 尾线标出列表到此结束，也让「返回」区在视觉上完整。
    const choices: Array<Choice<T | symbol> | Separator> = framed
      ? [...items, new Separator(lineOf()), ...back, new Separator(lineOf())]
      : [...items, ...back]
    // 一屏条目数按选项总数算（分界线各占一行），与传给组件的 `pageSize` 同源。
    /**
     * 提示语的组成：主要段任何高度都显示，次要段在矮屏里让位。
     *
     * 提示语会随宽度折行：主菜单那句「主菜单：选择实例或功能（<路径>；<版本结论>）」在窄终端里能折成
     * 3 行。固定按 1 行预留时，一折行总高度就超出终端，顶部的提示语被挤进回滚区、或列表底部被
     * 截断。实例：终端 8 行、提示语 3 行、菜单 7 行时实际要 10 行，超 2 行。
     *
     * **判据是「完整提示语行数 ≥ 可用高度的一半」。** 到那个比例时提示语已经吃掉太多空间，次要段
     * （路径、版本结论）只是补充信息，让位给条目更值。
     *
     * 判据必须看**完整提示语**而不是只看主要段：主要段本身往往只有一行，`1 × 2 < room` 在几乎所有
     * 高度下都成立，等于取消了这条规则（实测：终端 3 行时仍保留次要段，合计 3 行加菜单 1 行就超屏）。
     *
     * 取舍放在这里而不是去截断文本：截断要先算折行数，而算出的折行数与终端真实渲染未必一致（实测
     * 库会把行尾的省略号整体挤到下一行）；分段则只按「终端有多高」判断。
     */
    const normalizeMessage = (raw: string | PromptMessage): PromptMessage =>
      typeof raw === 'string' ? { primary: raw, secondary: '' } : raw
    const parts = normalizeMessage(message)
    /**
     * 当前该显示的提示语文本与占用行数。
     *
     * 次要段被省略后行数会变少，菜单因此拿回一行——所以每次都要重新量，不能在进入时定死。
     */
    const messageLayout = (): { text: string; rows: number } => {
      const columns = terminalColumns() ?? FALLBACK_COLUMNS
      const rows = terminalRows() ?? FALLBACK_ROWS
      const room = rows - this.terminal.ownedAreaRows()
      // 完整提示语占几行；达到可用高度的一半就省掉次要段。
      const full = `${parts.primary}${parts.secondary}`
      const fullRows = parts.secondary === '' ? 0 : wrappedRows(full, columns)
      const keepSecondary = fullRows > 0 && fullRows * 2 < room
      const text = keepSecondary ? full : parts.primary
      return { text, rows: wrappedRows(text, columns) }
    }
    /**
     * 一屏能画多少**行**。
     *
     * **库的 `pageSize` 是行数，不是条目数。** `usePagination` 里 `pageBuffer = Array.from({length:
     * pageSize})`，它把每个条目按宽度折成若干行再往这个定长数组里填，填不下的整条丢弃。因此传条目数
     * 等于少给了行数：10 个条目里有 1 个折成 2 行时共占 11 行，而 `pageSize = 10` 只留 10 行，最后
     * 一项（「Q 退出脚本」）就被挤掉了——用户报的「终端高度完全够，却少显示了对应换行数量的菜单项」
     * 正是这个。
     *
     * 预算就是「终端行数 − 提示语占的行数 − 自有区域占的行数」。不按条目数折算：折算必须知道这一屏
     * 从第几个条目开始（翻页后起点不同，占的行数也不同），而库自己会按当前光标把页填满。
     */
    const pageSizeOf = (): number => {
      const rows = (terminalRows() ?? FALLBACK_ROWS) - messageLayout().rows - this.terminal.ownedAreaRows()
      return Math.max(rows, MIN_PAGE_SIZE)
    }
    /** 光标能停上去的条目数。分割线与框线占行，但方向键跨不过它们。 */
    const selectable = selectableCount(choices)
    // 首项取第一个业务条目（没有业务条目时就是「返回」），末项固定是「返回」——它永远排在最后。
    const firstChoice = entries[0]
    /**
     * 当前的翻页参数，每次按键时现算。
     *
     * **只有列表长度达到一屏的 {@link PAGE_SCROLL_RATIO} 倍以上时才模拟按键翻一屏**，否则跳首／末项。
     *
     * 这里不能只看「装不装得下」：可选项只比一屏多 1～2 个时，相对翻一屏等于只走一两项，左右键退化成
     * ↑／↓——用户实测报的「翻页变成了选择上一项」正是这个。比值判据把这种临界情形归到跳首／末项，
     * 那里 ← 明确到第一项、→ 明确到末尾，语义清楚。
     *
     * 步长按「这一屏里实际出现的装饰行」扣，不按整个列表的装饰行扣：翻页是相对当前位置移动，落在屏外的
     * 框线、分割线不占这一屏的行（见 {@link pageStepOf} 里记的实测）。
     */
    const pagingOf = (): Paging<T | symbol> => {
      const perScreen = pageStepOf(choices, pageSizeOf(), terminalColumns() ?? FALLBACK_COLUMNS)
      return selectable >= perScreen * PAGE_SCROLL_RATIO
        ? { step: perScreen }
        : { ends: [firstChoice === undefined ? BACK : firstChoice, BACK] }
    }
    /**
     * 传给库的那份配置。
     *
     * **必须是同一个对象，且是库真正拿到的那一个。** 库每次渲染都从它拿 `pageSize`
     * （`select/dist/index.js:51`），而 `{...config}` 展开出的新对象只是渲染时的一次性快照——改原对象
     * 对它无效（实测：传展开副本时把 `pageSize` 从 19 改成 40，列表仍停在 19 条）。
     *
     * `indexMode` 单独标字面量联合：不标时它会被推断成 `string`，而库要的是 `'number' | 'hidden'`。
     */
    const config: {
      message: string
      choices: Array<Choice<T | symbol> | Separator>
      pageSize: number
      loop: boolean
      theme: {
        indexMode: 'number' | 'hidden'
        style: { keysHelpTip: () => string }
        i18n: { disabledError: string }
      }
      default?: T | symbol
    } = {
      message: messageLayout().text,
      choices,
      pageSize: pageSizeOf(),
      loop: true,
      // 把库自带的帮助行置空：库在条目与帮助行之间**无条件**插入一个空行，而末尾的 `trimEnd()`
      // 只在最后一项为空时才去掉它。两者只能一起取舍——留着帮助行就必然留着那个空行。本管理器
      // 不在提示语里列按键（只有日志界面与阅读器才需要），因此帮助行留着也更空，整个去掉。
      //
      // `disabledError` 换成中文：库的默认值是英文 'This option is disabled and cannot be selected.'，
      // 它会直接显示在屏幕上。具体理由（缺桌面版、缺构建产物）写在条目标签里，这里是通用的那句。
      theme: {
        indexMode: numbered ? 'number' : 'hidden',
        style: { keysHelpTip: () => '' },
        i18n: { disabledError: ENTRY_DISABLED },
      },
    }
    // 光标停在上次选中的那一项：子菜单返回上级时不必重新翻到原处。有值时才写这一项——`exact`
    // 的配置类型不允许显式 `undefined`。
    if (initial !== undefined) config.default = initial
    /**
     * 尺寸变化后的重绘入口。
     *
     * **靠「清屏 + 重建」而不是「发一对方向键」。** 库里没有对外的重绘接口，发一对相互抵消的
     * 方向键只在尺寸不变时成立：库按上一帧的行数擦除（`eraseLines(this.height)`），而那个行数是按
     * **旧宽度**算的，宽度一变就对不上，残影越积越多。实测（宽度 120→40→120→40→120、提示语 95 格宽）：
     * 只发方向键残留 10 行，只重建残留 3 行，**清屏 + 重建残留 0 行**。
     *
     * `rebuild` 由 `settle` 给出，它中止的是「当前这一轮」的中止器，因此重建后仍是同一个询问。
     */
    let rebuild: (() => void) | undefined
    const still = (): void => {
      // 宽度变化会改变提示语的折行数、高度变化会改变它可用的行数，两者都要跟着重算。
      config.message = messageLayout().text
      config.pageSize = pageSizeOf()
      rebuild?.()
    }
    const unwatch = this.terminal.watchResize(still)
    // 撤销必须走 `finally`：`settle` 遇到非预期错误时会原样重抛（见它那里的 `throw error`），
    // 裸写的撤销会被跳过，`resize` 监听就留在 `process.stdout` 上。留着它之后，本层已退出但
    // 回调仍指着这一帧的闭包，下一次尺寸变化会往已经废弃的 `config` 上写。
    let picked: PromptResult<T | symbol>
    try {
      picked = await this.settle<T | symbol>(async (signal, start) => {
        // 翻页时 `settle` 给的是新的起始项：改的是同一个 `config`，不是新造一个对象。
        if (start !== undefined) config.default = start
        return await select(config, { ...PROMPT_CONTEXT, signal })
      }, true, pagingOf, (next) => { rebuild = next })
    } finally {
      unwatch()
    }
    if (picked.value === undefined) {
      return { value: undefined, interrupted: picked.interrupted, toMain: picked.toMain }
    }
    // `BACK` 在 `settle` 里已按符号判定成 undefined，走到这里必然是真实条目。
    return { value: picked.value as T, interrupted: picked.interrupted, toMain: picked.toMain }
  }

  /**
   * 让用户在列表中选一项，末尾是「返回」。
   *
   * 提示语只说明「在选什么」，不列按键：方向键与回车是列表组件通用的操作，不必逐屏交代。
   * 按键提示只出现在日志界面与阅读器里，那里的键（翻页、Home/End、q）不是通用的。
   *
   * **光标记忆在方法内部完成，不由调用方各写一遍。** 「从下级返回时停在原处」是每条列表共同的需求，
   * 不是某一层的特殊需求；交给调用方维护时，12 个调用点各抄一段还原／记录，漏写的那几处就静默地
   * 没有记忆。传进来的 `cursor` 只承载「这一层上次选中了什么」，它由调用点的局部变量持有，因此
   * 天然随本层帧建立与消失：本层刚进入时为空，进过下级回来才有值。
   * @param backLabel 「返回」条目的文字，主菜单传入「q 退出脚本」。字母须在最前。
   * @param dividerAfter 在第几个条目之后插分段线（从 1 开始）；可给多处，不给时不插。
   * @param heading 排在所有条目之前的分组标题；不给时不画。它不可选中、不计入序号。
   * @returns 选中的条目；选「返回」时为 undefined。
   */
  async askChoice<T extends ListEntry>(
    message: string | PromptMessage,
    entries: readonly T[],
    backLabel = BACK_Q,
    framed = true,
    dividerAfter: readonly number[] = [],
    cursor?: Cursor,
    heading?: string,
  ): Promise<PromptResult<T>> {
    const picked = await this.selectFrom(
      message,
      entries,
      backLabel,
      true,
      framed,
      dividerAfter,
      rememberedEntry(entries, cursor),
      heading,
    )
    if (picked.value === undefined || cursor === undefined) return picked
    // 记下这一轮选了什么：下一轮重画（或进过下级再回来）时按它还原光标。
    cursor.key = picked.value.key
    cursor.index = entries.findIndex(entry => entry.key === picked.value?.key)
    return picked
  }

  /**
   * 询问是否继续。
   *
   * 用列表而不是库的 `confirm`，理由见文件头。这里不放「返回」条目：「否」本身就是
   * 「不做这件事」的完整回答，再给一个返回项只会让两种否定并存。
   * @returns 选「是」为 true，「否」为 false；按两次 Ctrl+C 时为 undefined。
   */
  async askConfirm(message: string): Promise<PromptResult<boolean>> {
    return await this.settle(async (signal, start) =>
      await select(
        {
          message,
          choices: [
            { name: CONFIRM_YES, value: true },
            { name: CONFIRM_NO, value: false },
          ],
          // 翻页时由 `settle` 给出起始项：两项都在一屏内，翻页就是选「是」或「否」。
          ...(start === undefined ? {} : { default: start }),
          loop: false,
          // 帮助行置空的理由同 {@link selectFrom}：库会无条件在它前面插一个空行。
          theme: { indexMode: 'hidden', style: { keysHelpTip: () => '' } },
        },
        { ...PROMPT_CONTEXT, signal },
      ), true, () => ({ ends: [true, false] }),
    )
  }

  /**
   * 等待回车，用于回到上一层。
   *
   * 用库的 `input` 并把回车视为空串提交。同样擦除自己渲染的内容：这个提示的作用只是
   * 「停一下让你看完上屏文字」，按完回车就该消失，留着会与后续输出混在一起。
   * @returns 按回车时 `value` 不为 undefined；按两次 Ctrl+C 时为 undefined 且 `interrupted` 为 true。
   */
  async waitEnter(message: string): Promise<PromptResult<string>> {
    return await this.settle(
      async signal => await input({ message }, { ...PROMPT_CONTEXT, signal }),
      true,
    )
  }

  /**
   * 读取一行文本，并在格子里就地校验。
   *
   * 提交时擦除本行：调用方拿到值后都会在后续回显（`已创建实例 ${name}`、`…已更新为「${text}」`、
   * `已把 ${old} 改名为 ${name}`），输入本身无需留在屏上。更关键的是，库渲染的这行落在 `terminal.ts`
   * 记账的「自有区域」之外，`clearLines` 擦不到它；若不擦，退回上级菜单时这些行便原样堆叠。
   *
   * **校验放在库的 `validate` 里，不在这里自己循环重问**：库对 `input` 的失败模式默认就是 `keep`
   * （`@inquirer/input` 的 `validationFailureMode`），回车后不结束组件，把错误显示在下一行、把已输入的
   * 内容写回行内，用户接着改即可。自己写循环的话得先销毁组件、再打一行字、再 `waitEnter`、再重开，
   * 中间那几行还落在自有区域之外擦不掉。
   *
   * 退出信号**大小写不敏感**（`:q`、`:Q` 都认）：它是给人按的，而输入框里的 Shift 状态不受本管理器
   * 控制，要求恰好小写等于给退出加了一道看不见的前提。小写化的代价是名字 `:Q` 也跟着不可用，
   * 但这类名字本来就不在 `naming.ts` 的 `isValidName` 白名单里。
   * @param validate 校验已输入内容；返回 undefined 表示可用，返回文字表示不可用的原因（该文字会显示在提示语下方）。
   * @param clearable 是否认 {@link CLEAR_SENTINEL}；只给「空本身有意义」的字段打开。
   * @returns 提交的内容（已去首尾空白）。输入 {@link EXIT_SENTINEL} 时 `value` 为 undefined 且
   *   `cleared` 为 false；输入 {@link CLEAR_SENTINEL}（且 `clearable`）时 `value` 为 undefined 且
   *   `cleared` 为 true；连按两次 Ctrl+C 时 `value` 为 undefined、`interrupted` 为 true。
   */
  async askText(
    message: string,
    validate: (text: string) => string | undefined,
    clearable = false,
  ): Promise<TextResult> {
    const result = await this.settle(async signal => await input(
      {
        message,
        validate: (text: string) => {
          const trimmed = text.trim()
          if (isExitSentinel(trimmed)) return true
          if (clearable && isClearSentinel(trimmed)) return true
          return validate(trimmed) ?? true
        },
      },
      { ...PROMPT_CONTEXT, signal },
    ), false)
    if (result.value === undefined) return { value: undefined, interrupted: result.interrupted, cleared: false }
    const answer = result.value.trim()
    // 清空与「留空回车」必须分开：前者要的是「设成空」，后者要的是「恢复默认」。单看返回值都是空串，
    // 因此用一个独立标志区分，调用方才不会把两件事做成一件事。
    if (clearable && isClearSentinel(answer)) return { value: undefined, interrupted: false, cleared: true }
    if (isExitSentinel(answer)) return { value: undefined, interrupted: false, cleared: false }
    return { value: answer, interrupted: false, cleared: false }
  }
}
