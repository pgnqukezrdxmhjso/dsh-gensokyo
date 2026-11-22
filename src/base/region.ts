/**
 * 中国网络环境的判定。
 *
 * 只认时区标识，不看语言、也不看 UTC 偏移：`UTC+8` 同时覆盖台湾、香港、澳门、新加坡、马来西亚、
 * 菲律宾与澳洲西部，按偏移判会把它们一并算进中国区，而那些地区的网络访问本项目的镜像与代理并无
 * 收益。语言同理——说中文不代表在中国。
 */

/**
 * 中国大陆的时区标识。
 *
 * 只有 `Asia/Shanghai` 是 ICU 认得的 IANA 名字（`Intl.DateTimeFormat` 接受它）；`Asia/Chongqing`、
 * `Asia/Harbin`、`PRC` 是同一地区的别名，ICU 也接受，解析结果就是 `Asia/Shanghai`。
 *
 * **`China Standard Time` 是另一类：ICU 不认它（`new Intl.DateTimeFormat` 会抛 `RangeError`），
 * 它是 Windows 自己的时区名。** 列在这里只服务 {@link currentTimeZone} 读 `TZ` 的那条路——用户若
 * 照系统界面的名字设了 `TZ`，就该按中国区处理。运行时推断出来的值永远不会是它。
 *
 * `Asia/Urumqi` 是 UTC+6，与其余五个不同，但同属中国大陆，因此一并算进中国区。
 */
const CHINA_TIME_ZONES: readonly string[] = [
  'Asia/Shanghai',
  'China Standard Time',
  'Asia/Chongqing',
  'Asia/Harbin',
  'Asia/Urumqi',
  'PRC',
]

/**
 * 当前进程所在时区的标识。
 *
 * `TZ` 优先于运行时推断的值：显式设过就该听它的，那是调用方明确表达的意图。
 */
function currentTimeZone(): string {
  const fromEnvironment = process.env.TZ
  if (fromEnvironment !== undefined && fromEnvironment.trim() !== '') return fromEnvironment.trim()
  try {
    const zone: unknown = Intl.DateTimeFormat().resolvedOptions().timeZone
    return typeof zone === 'string' ? zone : ''
  } catch {
    return ''
  }
}

/**
 * 是否处于中国大陆的时区。
 *
 * 供「首次运行时给代理开关与镜像地址挑默认值」这类决定使用；它只回答时区问题，不推断用户国籍或
 * 网络质量。
 */
export function isChinaTimeZone(): boolean {
  return CHINA_TIME_ZONES.includes(currentTimeZone())
}
