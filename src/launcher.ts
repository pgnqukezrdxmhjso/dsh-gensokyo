/**
 * 启动脚本的生成：由管理器入口与基础文件夹拼出一份可直接运行的脚本，以及配套 exe 的来源路径。
 *
 * 全是无状态纯函数——只做字符串拼接与路径换算，不读磁盘、不碰任何 Bean。放顶层而不放
 * `base/`：脚本内容里固化的 `-r` 与「默认实例」都是本项目的概念，搬到别的插件没有意义。
 */
import { dirname, join } from 'node:path'

/**
 * 脚本里要固化的管理器入口。
 *
 * 开发态用 `pnpm gensokyo` 跑的是 `src/main.ts`，而 node 执行不了 TypeScript——把它写进脚本会
 * 得到一个必然失败的文件。这里把 `src` 段换成 `dist`、后缀换成 `.mjs`，指向同一个包里构建产物的
 * 位置；安装之后 `argv[1]` 本来就是 `dist/main.mjs`，原样返回即可。
 */
export function managerEntryOf(argv1: string): string {
  if (!argv1.endsWith('.ts')) return argv1
  // `src/main.ts` 与 `dist/main.mjs` 在同包内平级，因此只替换最后两级：src 目录名与文件名后缀。
  // 不按字符串找 `src` 段：路径里更靠前的目录也可能叫 src（如 `D:\src\proj\...`）。
  return join(dirname(dirname(argv1)), 'dist', 'main.mjs')
}

/**
 * 生成脚本的文件名。
 *
 * Windows 上没有扩展名的文件双击不会被执行，因此必须带 `.cmd`；类 Unix 用 `.sh`。只生成当前平台
 * 的那一个：另一个平台的文件在这里既跑不了，也只会让人不知道该点哪个。
 *
 * 名字与包名一致而不是缩成 `dsh`：这个脚本跑的是管理器，叫 `dsh` 会让人以为它直接启动 dsh；而
 * 目录里另有一个真正被启动的 `dsh` 时，两个名字混起来更麻烦。
 */
export function launcherFileName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'dsh-gensokyo.cmd' : 'dsh-gensokyo.sh'
}

/**
 * 与脚本配套的 exe 文件名；非 Windows 上没有这个文件。
 *
 * 与脚本同名、只换扩展名：两者必须放在同一目录，exe 靠「自己所在目录 + 这个固定名字」找到脚本。
 */
export function launcherExeName(platform: NodeJS.Platform): string | undefined {
  return platform === 'win32' ? 'dsh-gensokyo.exe' : undefined
}

/**
 * 要写出的那个 exe 的来源文件，在包内的 `c/` 下。
 *
 * 取 `import.meta.dirname` 而不是执行位置：这个文件属于安装出来的包，与用户在哪棵树里干活无关。
 * `src/` 与 `dist/` 都在包根下同一级，因此上溯一级再进 `c/` 在开发态与发布态都成立。
 */
export function launcherExeSource(): string {
  return join(import.meta.dirname, '..', 'c', 'dsh-gensokyo.exe')
}

/**
 * 生成脚本的正文。
 *
 * 两处路径都按各平台的引用规则处理：Windows 的 `cmd` 用双引号包住含空格的路径；Unix 用单引号
 * 包住并对内部的单引号做转义。**不带 `--cwd`**：让被启动的 dsh 继承调用者所在目录，脚本放到哪里、
 * 工作区就是哪里。`--root` 必须固化——脚本在版本树之外时上溯找不到根，会就地新建一棵空树。
 */
export function launcherContent(platform: NodeJS.Platform, entry: string, baseRoot: string): string {
  if (platform === 'win32') {
    // `@echo off` 抑制每条命令的回显；`%*` 不是必需的——脚本定位固定为启动默认实例。
    return [
      '@echo off',
      `node "${entry}" -r --root "${baseRoot}"`,
      '',
    ].join('\r\n')
  }
  return [
    '#!/bin/sh',
    `exec node ${shellQuote(entry)} -r --root ${shellQuote(baseRoot)}`,
    '',
  ].join('\n')
}

/**
 * 把一个值包成 shell 单引号字符串。
 *
 * 单引号里一切字符都按字面算，因此只需处理值本身含单引号的情形：收尾引号、转义后的单引号、
 * 再开一个引号，即 `'` → `'\''`。
 */
function shellQuote(value: string): string {
  const escaped = value.replaceAll('\'', '\'\\\'\'')
  return `'${escaped}'`
}
