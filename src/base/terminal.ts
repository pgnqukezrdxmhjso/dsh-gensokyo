/**
 * 终端尺寸读取与文本显示宽度的纯计算。
 *
 * 全是无状态工具：只读 `process.stdout` 的行列数、按码点估算显示宽度、按折行算占用行数，
 * 不持有任何状态、不写任何序列。真正管屏幕独占与自有区域记账的是 `terminal.ts` 的 `Terminal`。
 */
/** 终端高度取不到时（输出被重定向、或平台不提供）假定的行数，取常见默认值。 */
export const FALLBACK_ROWS = 24

/** 终端宽度取不到时假定的列数，取常见默认值。 */
export const FALLBACK_COLUMNS = 80

/**
 * 终端高度。
 *
 * `@types/node` 把 `process.stdout.rows` 声明为必填的 `number`，但 stdout 不是 TTY 时
 * （输出被重定向或接进管道）该属性在运行时并不存在，实测取到 `undefined`。这里如实读出，
 * 让调用方能落到兜底值上，而不是相信一个与运行时不符的声明。
 *
 * **0 也当作取不到。** 与 {@link terminalColumns} 同一个判据：尺寸为 0 的终端画不出任何东西，
 * 而按 0 算出来的「一屏」会让 `writeLines` 把整块区域画成空白、`clipToRows` 直接返回空串。
 * 这两个后果都不是「终端真的只有 0 行」，而是没读到尺寸。
 */
export function terminalRows(): number | undefined {
  const rows: unknown = process.stdout.rows
  return typeof rows === 'number' && rows > 0 ? rows : undefined
}

/**
 * 终端宽度，用途与 {@link terminalRows} 相同。
 */
export function terminalColumns(): number | undefined {
  const columns: unknown = process.stdout.columns
  return typeof columns === 'number' && columns > 0 ? columns : undefined
}

/**
 * 一个字符在终端里占几格。
 *
 * 只能自己估算：Node 没有提供查询字符显示宽度的接口，而中日韩文字与全角标点占两格，
 * 按字符个数算会让含中文的正文比预期少显示近一半。用 `codePointAt` 而不是 `charCodeAt`，
 * 后者会把 BMP 之外的字符（表情符号等）拆成两个代理项各算一格。
 *
 * **控制字符占 0 格。** 它们不显示，不占列——`\r` 尤其要按 0 算：release 正文来自 GitHub，
 * 不少提交信息带 CRLF，行尾留着 `\r`。按 1 格算会让这一行宽度虚增 1，`{@link wrappedRows}`
 * 于是把「150 列 + 一个 `\r`」算成 151 列、占 2 行，而终端实际只占 1 行；每有一个这样的行就
 * 多算一行，一帧的账目高出真实值，底部因此空出等量的行（用户实测报的就是这个）。
 */
export function charWidth(char: string): number {
  const code = char.codePointAt(0) ?? 0
  // C0 控制符（含 `\r`、`\n`、`\t`）与 DEL 不显示，也不占列。
  if (code < 0x20 || code === 0x7f) return 0
  const wide = (code >= 0x1100 && code <= 0x115f)
    || (code >= 0x2e80 && code <= 0xa4cf)
    || (code >= 0xac00 && code <= 0xd7a3)
    || (code >= 0xf900 && code <= 0xfaff)
    || (code >= 0xfe30 && code <= 0xfe6f)
    || (code >= 0xff00 && code <= 0xff60)
    || (code >= 0xffe0 && code <= 0xffe6)
    // 扩展区（U+20000 起）也是两格：生僻汉字与部分表情落在这里，按下界判断的区间都盖不到它们，
    // 漏掉的后果是行宽估算偏小（实测 `𠮷` 算成 1 格、实际 2 格），同样会让帧高对不上。
    || (code >= 0x1f300 && code <= 0x1f9ff)
    || (code >= 0x20000 && code <= 0x3fffd)
  return wide ? 2 : 1
}

/**
 * 把标题做成一行横向标题栏：`── 标题 ──────`。
 *
 * 光秃秃一行文字与下面的正文混在一起，看不出它是标题；两侧拖出横线后，它自成一条分隔带，
 * 一眼能认出「这块内容是什么」。填满整行宽度而不是固定长度，是因为它本来就起分隔作用，
 * 半截的线反而像没画完。
 *
 * **整行宽度永远不超过 `columns`，这条是硬约束。** 超了就会折行：标题后面那个空格会被单独挤到
 * 下一行，标题栏下面多出一行空白，正文整体下移；而 `wrappedRows` 按实际宽度算出 2 行、帧高随之
 * 变化，屏幕还会滚一行把标题栏顶进回滚区。用户报的正是这个：「『── 标题 』+ 横线足够窄的情况下
 * 虽然没加横线，但是空格还在，然后宽度在「：」的位置，空格被换行了」。实测：标题宽 25 格、`used`
 * 为 29，列数 24~28 时横线数被压成 0 而末尾空格照发，整行 29 格超出列数，必定折行。
 *
 * 标题本身连「`── ` 前缀 + 空格」都放不下时，只能如实超宽（截断会让用户看不到完整标题），
 * 此时由调用方的折行计数处理。
 */
export function titleBar(title: string, columns: number): string {
  // 用 `for…of` 逐个码点累计而不是 `[...title]`：两者取到的都是码点，但 `for…of` 明确表达
  // 「按码点遍历」这个意图，而 {@link charWidth} 正需要码点（它用 `codePointAt`，能把代理对
  // 还原成一个字符，按 UTF-16 单元数就会把表情符号算成两格）。
  let used = 4
  for (const char of title) used += charWidth(char)
  // 标题后那个空格只在后面还有横线、或整行仍放得下时才发：横线数为 0 且已经放不下时发它，
  // 就是把一个孤立空格挤到下一行。
  const bars = Math.max(columns - used - 1, 0)
  if (bars === 0) {
    // 无横线：`── ${title}` 已经 `used - 1` 格，空格只在还有余量时补。
    return used - 1 < columns ? `── ${title} ` : `── ${title}`
  }
  return `── ${title} ${'─'.repeat(bars)}`
}

/**
 * 行内的 ANSI 转义序列。
 *
 * 计算显示宽度时必须先去掉它们：序列本身不占格子，但会被当成普通字符数进去，于是每一条彩色行都
 * 被算得比实际宽得多，折行行数随之偏大——区域账面比实际矮，末尾那个换行就会把光标推过最后一行、
 * 触发滚动，而一滚动区域顶行进入回滚区就再也擦不掉了。
 *
 * 覆盖 CSI（颜色、光标）、OSC（标题）与其余两字节转义三类，与 {@link writeLines} 要原样打印出去的
 * 那部分正好互补：这里剥掉的只是「用来算宽度」的副本，真正打印的字符串一字不动。
 */
const ANSI_PATTERN = new RegExp(
  [
    // CSI：`ESC [ 参数 中间字节 终止字节`，颜色（`38;5;3m`）与光标移动都在这一类里。
    //
    // 参数字符集里那个冒号不能省：真彩色的子参数写法是 `38:2::255:0:0`，现代终端与不少库都用
    // 这一种。少了冒号，整条序列匹配不上、原样留在「可见文本」里，光一条 17 个字符的序列就会
    // 把行宽估算翻倍（实测 15 格的内容算成 30 格）。
    String.raw`\u001B\[[0-9;:?]*[ -/]*[@-~]`,
    // OSC：`ESC ] … BEL` 或 `ESC ] … ESC \`，终端用它设置标题、进度。
    String.raw`\u001B\][^\u0007]*(?:\u0007|\u001B\\)`,
    // 其余两字节转义，例如 `ESC( B` 一类的字符集切换。
    String.raw`\u001B[@-Z\\-_]`,
  ].join('|'),
  'g',
)

/**
 * 一行文本在终端里占几行。
 *
 * 自有区域的行数必须按这个算，不能按文本行数：中文正文与长链接会折行，算少了区域就比记录的
 * 高，末尾那个换行会把光标推过最后一行，一旦产生滚动，区域顶行进入回滚区就再也擦不掉了。
 *
 * 宽度按**去掉 ANSI 序列之后**的可见字符算：序列要原样打印出去（日志里的颜色靠它），但它们不占
 * 格子。见 {@link ANSI_PATTERN}。
 *
 * **必须逐字累加、宽字符放不下时整块换行，不能用 `ceil(总宽 / 列数)`。** 终端不会把一个占 2 格的
 * 字符拆到两行：某行只剩 1 格而下一个字符宽 2 格时，它把整个字符挪到下一行，**留下 1 格空白**。
 * 于是真实占用行数可能比 `ceil(总宽 / 列数)` 多 1。实测（真实 release 正文、33 列）：含中文的 5 行
 * 全部被估少 1 行，例如「- 工作步骤收起后保留全部助手文字回复…」估算 2 行、实际 3 行。估少的后果是
 * 帧比真实矮，补空行多补，末行换行把屏幕滚一行、**顶部的标题栏被顶进回滚区**——用户看到的正是
 * 「正文里有单个字符被换行时标题就没了」。
 */
export function wrappedRows(line: string, columns: number): number {
  // 逐字折行：`used` 是当前行已占的格数，放不下就换行。
  let rows = 1
  let used = 0
  for (const char of line.replace(ANSI_PATTERN, '')) {
    const width = charWidth(char)
    // 控制字符宽度为 0，不影响折行。
    if (width === 0) continue
    if (used + width > columns) {
      rows += 1
      used = width
      continue
    }
    used += width
  }
  return rows
}
