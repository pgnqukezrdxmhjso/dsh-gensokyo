/**
 * 按键驱动的分屏阅读器：正文按屏显示，按键翻页，`q` 退出。
 *
 * 为什么不用 `@inquirer/prompts` 的组件：库的组件一律要用回车确认，而阅读长正文时每翻一屏都
 * 要回车太啰嗦。本文件因此自己读按键（`readline.emitKeypressEvents` + raw 模式），是本仓库
 * 唯一自己管输入的地方，也正因如此，它的收尾必须格外干净——用完要把 raw 模式关掉、把监听摘掉，
 * 否则库的组件接手时会拿到一个坏掉的输入流。
 *
 * 每一屏都通过 `terminal.ts` 的 {@link writeLines} 写进自有区域，于是后一屏自然替换前一屏：
 * 内容不会累积、不会滚动，也不会进入用户的终端历史。能往回翻（`b`／`↑`）也是因此才成立。
 */
import { emitKeypressEvents } from 'node:readline'
import type { Key } from 'node:readline'
import { TO_MAIN_KEY } from './prompt.ts'
import { FIRST_LAST, QUIT, TO_MAIN_HINT, pageHints } from './text.ts'
import {
  FALLBACK_COLUMNS,
  FALLBACK_ROWS,
  terminalColumns,
  terminalRows,
  titleBar,
  wrappedRows,
} from './base/terminal.ts'
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { Terminal } from './terminal.ts'

/**
 * 估算时的状态行行数初值：只有 1 行。
 *
 * 仅用作**第一次**分页的起点：那时页数还没算出，状态行的文字（含「第 N/M 屏」）也就不确定。算出页数
 * 之后由 `render` 里的 `chromeFor` 按真实文字重算一次，因此这个常量不参与最终账目。
 *
 * **不含标题**（由 `render` 里的 `titleRows` 按标题栏的实际折行数单独加，标题可以为空串），也**不含
 * 「留 1 行余量」**——余量已在 `writeLines` 里按「区域是否吃满整屏」处理，不再由这里预留。
 */
const CHROME_LINES = 1

/**
 * 底部状态行：本屏位置、两端状态，以及**此刻真正可用的按键**。
 *
 * 两个方向的按键**按上、下顺序**排，且到端时**由标记就地顶替**那个方向的文字。
 */
function statusLine(index: number, total: number): string {
  const parts: string[] = [`第 ${String(index + 1)}/${String(total)} 屏`]
  // 只有一屏时两个方向都不存在，此时两个标记会并列成「已到顶 · 已到底」，看起来自相矛盾；
  // 因此两个方向都不写——没有「还能翻」这回事需要解释。
  //
  // Home/End 同样不写：它们的作用是跳到首屏／末屏，只有一屏时按下去没有任何变化，与上面那两个
  // 方向键是同一个理由——按了没反应的键不该出现在提示里。
  if (total > 1) parts.push(...pageHints(index === 0, index === total - 1), FIRST_LAST)
  parts.push(QUIT, TO_MAIN_HINT)
  return parts.join(' · ')
}

/**
 * 把正文切成若干屏，每屏不超过给定的行数上限。
 *
 * 切分依据是折行后的占用行数而不是文本行数：正文里有大量长链接，一行 300 字符在 80 列的终端里占
 * 4 行，只数行数会让一屏实际打出的内容溢出屏幕。
 *
 * 判据必须是「这一行放得下才放」，不是「已经用满就换页」。后者会在当前页已用掉 `limit − 1` 行、
 * 而下一行占 2 行时，让 `used >= limit` 仍为假，那一行被塞进来使这页变成 `limit + 1` 行；渲染按
 * 上限截断，那一行被静默丢掉，用户看到的是「这一屏少了一句」，往回翻也补不回来。
 *
 * 单行本身就超过上限时仍然单独成页（不能让一个字都显示不出来），渲染那边会截断它。
 */
function paginate(lines: string[], limit: number, measure: (line: string) => number): string[][] {
  const pages: string[][] = []
  let current: string[] = []
  let used = 0
  for (const line of lines) {
    const height = measure(line)
    // 放不下且当前页非空才换页：这样每屏至少放一行，终端极矮时也不会出现空页。
    if (used + height > limit && current.length > 0) {
      pages.push(current)
      current = []
      used = 0
    }
    current.push(line)
    used += height
  }
  pages.push(current)
  return pages
}

/** 阅读器结束的原因。`toMain` 只是跳回主菜单，`interrupted` 要结束整个脚本。 */
export type PagerOutcome = 'done' | 'interrupted' | 'toMain'

/** 按键驱动的分屏阅读器：正文按屏显示，按键翻页，`q` 退出。 */
export class Pager extends BeanHelper.BeanType {
  private readonly terminal = this.beanHelper.instance(Terminal)

  /**
   * 一屏一屏地显示正文，直到用户翻完或退出。
   *
   * 按键：空格／`↓`／`PgDn`／`j` 下一页，`b`／`↑`／`PgUp`／`k` 上一页，`Home`／`End` 首页／末页，
   * `q`／Esc 退出阅读，Ctrl+C 结束整个脚本（不特殊对待——它就是「退出程序」）。
   *
   * 首／末页用 `Home`／`End` 而不是 `g`／`G`：实测 readline 把四种常见的 `Home`／`End` 编码
   * （`ESC[H`、`ESC[1~`、`ESC[7~`、`ESC[OH`）都解析成 `name='home'`／`'end'`，各终端一致；而字母大小写
   * 要靠 `key.shift` 区分（按 Shift+g 时 `name` 仍是 `'g'`），既容易判错又与日志界面不统一。
   *
   * 分页器自己管 raw 模式，所以 Ctrl+C 的 `\x03` 不会变成进程信号，只能在这里处理；这一点与
   * 组件里「连按两次才退出」不同，是用户明确接受的不一致。
   *
   * 退出后最后一屏仍留在屏幕上，由调用方下一次 {@link Terminal.writeLines} 负责替换掉它。
   */
  async pageThrough(title: string, body: string): Promise<PagerOutcome> {
    const lines = body.split('\n')

    // 不是终端就没法读按键（emitKeypressEvents 依赖 TTY 的按键解析，raw 模式也设不了）。
    // 此时一次性打完：没有交互可用，但内容不丢。
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      if (title !== '') console.log(title)
      console.log(body)
      return 'done'
    }

    let index = 0
    /**
     * 按当前终端尺寸重新分页，并把当前页画出来。
     *
     * 分页参数每次重画时都重算，而不是进本方法时算一次：终端高度与宽度可能在阅读期间被改，
     * 高度决定每屏放几行、宽度决定折行，两者都变了就必须重新切页，否则窗口一缩小，后面几页会
     * 溢出屏幕；一宽，长链接的折行数变了，页边界也跟着错位。
     */
    const render = (): void => {
      const columns = terminalColumns() ?? FALLBACK_COLUMNS
      const rows = terminalRows() ?? FALLBACK_ROWS
      // 标题栏要占几行，**按当前宽度实算**而不是恒按 1 行。
      //
      // 标题栏按设计铺满整行，标题本身较长时（「dsh-v0.2.2-rc.1-5 release：」这类）列数低于约 30
      // 就会折成 2 行。固定扣除 1 行时一窄就总行数超屏、写入时触发滚动，**顶行的标题栏被顶进
      // 回滚区**——表现是「很窄时有概率把标题挤不见」，而状态行在末尾所以还看得见。
      // 「有单个字被换行才会触发」正是折行发生的那一刻。
      const titleRows = title === '' ? 0 : wrappedRows(titleBar(title, columns), columns)
      // 状态行要占几行，**按当前宽度实算**而不是恒按 1 行。
      //
      // 那串按键提示宽 75 格，列数低于 80 就会折成 2 行、低于 40 折成 3 行。固定扣除 1 行时
      // 一窄就总行数超屏，`writeLines` 从末尾截断时**先吃掉状态行**——表现是「宽度低于提示
      // 长度后提示直接消失」。页数进了状态行文字，而状态行的宽度又取决于页数（位数），所以先按
      // 1 行算出页数，再用真实文字量一次、必要时重算一遍。
      const chromeFor = (total: number): number => wrappedRows(statusLine(index, total), columns)
      /**
       * 标题与状态行是否因为太占地方而整个不画。
       *
       * 矮终端里这两个加起来可能吃掉半屏以上，只剩一两行给正文——那不是「一屏」，只是标题和按键说明。
       * 判据是**两者行数之和 ≥ 终端高度的 50%**：到那个比例时正文已经少到没有阅读价值，宁可放弃这两处
       * 装饰。隐藏后 `chrome` 与 `titleRows` 都归零，正文因此拿回整屏。
       *
       * 两个一起隐藏而不是只隐藏标题：只剩状态行时它自己也要占 3~4 行，收益仍然不大，而屏幕上留一条
       * 孤零零的按键说明更不像正文。代价是完全看不到按键提示与页码，这一取舍由用户指定。
       */
      const decorRows = (total: number): number => titleRows + chromeFor(total)
      // 先用「按页数估算的 chrome」判一次，隐藏与否会改变页数，页数又改变 chrome，所以判完再复核一次。
      let hideDecor = decorRows(1) * 2 >= rows
      let limit = Math.max(rows - (hideDecor ? 0 : CHROME_LINES + titleRows), 1)
      let pages = paginate(lines, limit, (line: string) => wrappedRows(line, columns))
      if (hideDecor !== decorRows(pages.length) * 2 >= rows) {
        hideDecor = decorRows(pages.length) * 2 >= rows
        limit = Math.max(rows - (hideDecor ? 0 : CHROME_LINES + titleRows), 1)
        pages = paginate(lines, limit, (line: string) => wrappedRows(line, columns))
      }
      // 页数确定后，状态行的实际文字才确定；行数因此可能比按 1 行估算时多，需按真实值重排一次。
      const chrome = hideDecor ? 0 : chromeFor(pages.length)
      if (!hideDecor && chrome !== CHROME_LINES) {
        limit = Math.max(rows - chrome - titleRows, 1)
        pages = paginate(lines, limit, (line: string) => wrappedRows(line, columns))
      }
      // 页数变了，当前页可能越界：夹回最后一页，否则 `pages[index]` 是 undefined、屏幕会空一帧。
      index = Math.min(index, Math.max(pages.length - 1, 0))
      // 逐行累计并受上限约束。`paginate` 已经保证每页放得下，这里再判一次只是兜底：单行本身超过上限
      // （终端极矮或超长无断点链接）时无法避免截断，那时至少保住前面能显示的部分。
      //
      // 标题栏每次重画时按当时的终端宽度生成：窗口在阅读期间被改宽，横线跟着铺满，不会留半截。
      // 隐藏装饰行时标题也不画——`titleRows` 与 `chrome` 都已归零，整屏只剩正文。
      const buffered: string[] = hideDecor || title === ''
        ? []
        : [titleBar(title, columns)]
      let used = hideDecor ? 0 : titleRows
      const bodyCap = (hideDecor ? 0 : titleRows) + limit
      for (const line of pages[index] ?? []) {
        const height = wrappedRows(line, columns)
        if (used + height > bodyCap) break
        buffered.push(line)
        used += height
      }
      // 正文不够一屏时拿空行补足，状态行因此**固定落在最后一行**、不会随正文多少上下浮动：
      // 位置固定的东西才找得到，每翻一屏都换地方会让人重新找一次。
      while (used < bodyCap) {
        buffered.push('')
        used += 1
      }
      if (!hideDecor) buffered.push(statusLine(index, pages.length))
      this.terminal.writeLines(buffered)
      // 记下页数，供按键处理夹住 index。
      pageCount = pages.length
    }
    let pageCount = 0
    // 尺寸变化后按新高度重新分页并重画。先注册再定义 `finish`，这样撤销函数是常量、不会被
    // 当成「可能重新赋值」的变量。
    const unwatch = this.terminal.watchResize((): void => { render() })

    // 撤销必须走 `finally`：`finish` 只覆盖用户按键那几条路径，而首次 `render()` 与尺寸变化时的
    // 重画都可能抛（写 stdout 失败、`wrappedRows` 里的意外输入）。那样 Promise 会 reject，`unwatch`
    // 被跳过，`resize` 监听就留在 `process.stdout` 上——本层已退出但回调仍指着这一帧的闭包。
    // 与 `prompt.ts` 的 `selectFrom` 同一处理。
    try {
      return await new Promise<PagerOutcome>((resolve) => {
        let finished = false
        const finish = (outcome: PagerOutcome): void => {
          // 幂等：Ctrl+C 与 q 可能在同一拍里先后到达，收尾只能做一次。
          if (finished) return
          finished = true
          unwatch()
          process.stdin.removeListener('keypress', onKey)
          // 不判断 isRaw 再复位，而是直接复位：读到 false 而实际仍是 raw 时那个判断会让我们
          // 跳过收尾，把终端留在 raw 模式里。这里已经确认过是 TTY，重复复位是空操作。
          process.stdin.setRawMode(false)
          process.stdin.pause()
          resolve(outcome)
        }

        const onKey = (_input: string, key: Key | undefined): void => {
          const name = key?.name ?? ''
          if (key?.ctrl === true && name === 'c') {
            finish('interrupted')
            return
          }
          // `Ctrl+H` 取 `H` 即 home 的意思。阅读器不编辑文本，因此这个字节与退格同码并不碍事，
          // 可以直接借它当「回主菜单」——正文可能很长，退出去要按 q 再逐层返回，跳一次更省事。
          if (name === TO_MAIN_KEY) {
            finish('toMain')
            return
          }
          if (name === 'q' || name === 'escape') {
            finish('done')
            return
          }
          // 页数每次按键时按当时的终端尺寸重算：`pageCount` 是上一帧渲染时记下的，若窗口在这期间
          // 变高变矮它已经过期，按它夹边界会停在一个不存在的页上。
          const last = Math.max(pageCount - 1, 0)
          if (name === 'home') {
            index = 0
          } else if (name === 'end') {
            index = last
          } else if (name === 'space' || name === 'down' || name === 'pagedown' || name === 'j') {
            index = Math.min(index + 1, last)
          } else if (name === 'b' || name === 'up' || name === 'pageup' || name === 'k') {
            index = Math.max(index - 1, 0)
          } else {
            // 其它按键不改变页码，但仍重画一次：这样按错键的反馈是「屏幕闪一下」而不是毫无反应。
            render()
            return
          }
          render()
        }

        emitKeypressEvents(process.stdin)
        process.stdin.setRawMode(true)
        process.stdin.resume()
        process.stdin.on('keypress', onKey)
        render()
      })
    } finally {
      // 正常路径下 `finish` 已经撤销过一次，这里是空操作（`watchResize` 的撤销函数应当是幂等的，
      // 见 `terminal.ts`）；异常路径下才真正起作用。
      unwatch()
    }
  }
}
