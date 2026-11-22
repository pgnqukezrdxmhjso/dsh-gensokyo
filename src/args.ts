/**
 * 命令行参数解析。
 *
 * 用法形如 `dsh-gensokyo [-r] [-t 实例名] [--root 基础文件夹] [--cwd 工作目录] [-- 转发给 dsh 的参数...]`：
 * `--` 之前的是本管理器的参数，之后的部分原样转发给 dsh，本脚本不解释其中任何一个。
 */

/** 解析结果。 */
export interface Options {
  /** 是否跳过菜单直接启动。 */
  run: boolean
  /** 要启动的实例名；未给时为 undefined，由调用方取默认实例。 */
  target: string | undefined
  /** 基础文件夹，覆盖自动探测；未给时为 undefined。 */
  root: string | undefined
  /** 被启动的 dsh 的工作目录；未给时为 undefined，由它继承管理器的工作目录。 */
  cwd: string | undefined
  /** `--` 之后的参数，原样转发给 dsh。 */
  forwarded: string[]
}

/**
 * 解析命令行参数。
 *
 * `--` 之后不再解析，因此转发参数里出现 `-r`、`-t`、`--root`、`--cwd` 也不会被本脚本吃掉。
 */
export function parseArgs(argv: string[]): Options {
  const options: Options = { run: false, target: undefined, root: undefined, cwd: undefined, forwarded: [] }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === undefined) continue
    if (arg === '--') {
      options.forwarded = argv.slice(index + 1)
      break
    }
    if (arg === '-r') {
      options.run = true
      continue
    }
    if (arg === '-t' || arg === '--root' || arg === '--cwd') {
      const value = argv[index + 1]
      // 值不能以下一个开关的样子出现：`-t -r` 少写实例名时，若把 `-r` 当成名字收下，用户会看到
      // 「没有找到实例 -r」这种指向不着边的报错，而 `-r` 本该开启的那个选项也没生效。实例名与路径
      // 都不可能以 `-` 开头，因此这里按缺值处理。
      if (value === undefined || value === '' || value.startsWith('-')) {
        throw new Error(`${arg} 缺少值`)
      }
      if (arg === '-t') options.target = value
      else if (arg === '--root') options.root = value
      else options.cwd = value
      index += 1
      continue
    }
    throw new Error(`无法识别的参数：${arg}`)
  }
  // -t 是通用的「目标」而不是 -r 的附属参数，但当前只有 -r 会消费它：单独给出时没有动作会用到
  // 这个值，静默忽略会让用户以为参数已生效，因此报错。
  if (options.target !== undefined && !options.run) {
    throw new Error('-t 需要配合 -r 使用')
  }
  return options
}
