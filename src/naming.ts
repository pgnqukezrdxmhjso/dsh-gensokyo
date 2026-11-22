/**
 * 命名规则与路径约定：名字合法性、版本目录布局的固定片段。
 *
 * 全是无状态工具——纯正则判断与字符串拼接，不读磁盘、不碰任何 Bean。
 * 真正做目录扫描的（`versions/` 枚举、实例根、状态目录）在 `environment.ts` 的 `Environment`。
 */
import { join } from 'node:path'
import { spawn } from 'node:child_process'

/**
 * 名字允许使用的字符：字母、数字、`_`、`-`。
 *
 * 用白名单而不是「拒绝 Windows 非法字符」的黑名单：黑名单永远列不全，漏一个就变成 dsh 在建 staging
 * 目录时崩在 `mkdtemp`，而报错里只有那条路径、看不出是名字写错了。
 */
const VALID_NAME = /^[A-Za-z0-9_-]+$/

/**
 * Windows 保留的设备名，不区分大小写。
 *
 * 白名单拦不住它们：全由字母数字组成，看着完全合法，但建不出同名目录（实测 `mkdir CON` 报「参数错误」）。
 *
 * **`CONIN$` 与 `CONOUT$` 不在此列。** 它们同样被 Windows 保留，但含 `$`，而 {@link VALID_NAME} 的
 * 白名单里没有 `$`——那种名字在进到这张表之前就被拒了，列进来会让读者以为 `$` 是允许的字符。
 * `COM¹` 这类上标形式同理：`¹` 不在白名单里，因此只需列 1-9。
 */
const RESERVED_DEVICE_NAMES: readonly string[] = [
  'CON', 'PRN', 'AUX', 'NUL',
  ...Array.from({ length: 9 }, (_unused, index) => `COM${String(index + 1)}`),
  ...Array.from({ length: 9 }, (_unused, index) => `LPT${String(index + 1)}`),
]

/**
 * 名字是否符合命名规则。
 *
 * `.`、`..`、空串、含路径分隔符与 Windows 非法字符的名字都因为不在白名单内而一并被拒，
 * 调用方不必再单独判断。Windows 保留设备名另行挡掉：它们在字符上完全合法，只是建不出目录。
 */
export function isValidName(name: string): boolean {
  if (!VALID_NAME.test(name)) return false
  return !RESERVED_DEVICE_NAMES.includes(name.toUpperCase())
}

/**
 * 旧布局里 `versions/` 下指向当前版本的目录联接名。
 *
 * 管理器不再创建或操作它——那是实例体系之前的事，现在由实例决定启动哪个版本。仍然保留这个常量，
 * 是因为枚举版本时**必须跳过它**：它是个指向某个版本目录的联接，不跳过会把那个版本重复列一遍。
 */
export const currentFolder = 'current'

/** 本地已有版本的一个目录。 */
export interface LocalVersion {
  /** 目录名。 */
  name: string
  /** 目录绝对路径。 */
  root: string
  /** 是否已构建（`apps/cli/lib/bin.js` 存在）。 */
  built: boolean
}

/**
 * 没有实例时直接回车用的名字。
 *
 * 用 `dsh` 而不是 `default`：这个实例就是「本机那套 dsh 数据」本身，`-r` 不带 `-t` 时启动的也是它。
 * `default` 只说明它是缺省值，`dsh` 直接说明它是哪个东西。
 */
export const DEFAULT_SPACE_NAME = 'dsh'

/** 新建实例时自动给的 profile 名。 */
export const DEFAULT_PROFILE_NAME = 'web'

/**
 * dsh 保留的 profile 名：`--from-default-profile` 拒绝这些名字做自定义 profile 的目标。
 *
 * 更隐蔽的是 `normalizeShippedProfile` 按目录名查内置模板表，命中就把该 profile 的
 * `dsh.profile.bundles` 改写成模板那一份——自定义 profile 改名叫 `headless` 后，bundles 会在下次
 * 启动时被静默改写。
 *
 * `desktop` 与前五个性质不同：它不是 dsh 的模板，而是桌面版固定占用的目录名
 * （`apps/desktop/src/paths.ts`）。放进来只为同样禁止用户占用它——同名 profile 会与它抢位置。
 */
export const BUILTIN_PROFILE_NAMES: readonly string[] = ['acp', 'web', 'headless', 'sdk', 'sdk-minimal', 'desktop']

/** 桌面版占用的 profile 目录名。它不出现在用户的 profile 列表里，由桌面版自己的入口管理。 */
export const DESKTOP_PROFILE_NAME = 'desktop'

/**
 * 构建版 CLI 入口，由 `pnpm run build` 产出；存在即认为该版本已构建。
 */
export function cliEntryOf(versionRoot: string): string {
  return join(versionRoot, 'apps', 'cli', 'lib', 'bin.js')
}

/**
 * 判断一个版本目录里的克隆是否完成。
 *
 * 判据只能是「HEAD 能不能解析成真实提交」：目录是否存在会被 Ctrl+C 留下的半个仓库骗过（`.git` 在、
 * `objects` 空、工作区无文件），工作区干不干净会被插件改过的 lock 文件骗过，关键文件齐不齐会被
 * 「恰好已经拿到 package.json 的半成品」骗过。完整克隆必然有写定的 HEAD，被打断的必然没有。
 *
 * 放在这里而不是某个 bean 里：`Environment` 与 `LocalOperations` 都要用，而两者有依赖方向。
 */
export function isCloneComplete(versionRoot: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    // 异步而不用 `spawnSync`：`listLocalVersions` 对每个版本目录调它一次，实测单次约 100 毫秒，
    // 十个版本就是近一秒，期间整个界面冻结。`stdout` 只用来判断是否为空白，因此一收到数据即可结束。
    //
    // `stderr` 显式忽略：git 在非检出目录上会往那里写一行报错，而没人读它的写端，缓冲写满就会
    // 卡住子进程、进而卡住这一次探测。
    const probe = spawn('git', ['-C', versionRoot, 'rev-parse', '--verify', 'HEAD'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
    let complete = false
    let settled = false
    const settle = (value: boolean): void => {
      if (settled) return
      settled = true
      resolve(value)
    }
    probe.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString('utf8').trim() !== '') complete = true
    })
    // `error` 与 `close` 都会来（spawn 失败时先 `error` 再 `close`），用 `settled` 保证只认第一次。
    probe.on('error', () => { settle(false) })
    probe.on('close', (code: number | null) => { settle(code === 0 && complete) })
  })
}
