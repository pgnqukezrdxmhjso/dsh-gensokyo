/**
 * 编译 `launcher.c` 成 `dsh-gensokyo.exe`。由 `pnpm run build:exe` 调用。
 *
 * 产物就留在 `c/` 里：生成启动脚本时直接从包里读它、原样写进用户目录。不做 gzip/base64
 * 内嵌——那会多出一份必须手动同步的副本，而 exe 本来就要随包发布。
 *
 * 这一步**不进 `pnpm run build`**：编译要 MSVC，而普通使用者和 CI 都没有装它，他们需要的
 * 只是那份已经编好的 exe。只有改了 `launcher.c` 才需要手动重跑。
 *
 * 找不到编译器时直接报错退出，不动现有产物：静默回退成「保持旧的 exe」会让人以为改动生效了。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** 本脚本所在目录：`<包>/c`，C 源码与 exe 都放在这里。 */
const here = import.meta.dirname

/** C 源码。 */
const source = join(here, 'launcher.c')

/** 编译产物，与源码同目录。 */
const artifact = join(here, 'dsh-gensokyo.exe')

/**
 * 编译参数与源码里那几处写法一一对应，改动前先读 `launcher.c` 的注释。
 * `/NODEFAULTLIB` 与 `/ENTRY` 是「不链接运行库」那一对，去掉它产物体积会翻三十倍。
 * `/Brepro` 让产物可复现：不带它时 PE 头会写入编译时间，同样的源码每次编出来的字节都
 * 不同，入库的 exe 每编一次脏一次，diff 里也看不出到底改了什么。
 *
 * 图标资源（`.res`）排在源码之后一起交给链接器：它是可选的一个文件，没有图标时这一项为空，
 * exe 仍能编出来，只是没有自定义图标。
 */
const COMPILE_ARGS = [
  '/nologo',
  '/O1',
  '/GS-',
  '/utf-8',
  '/Brepro',
  // 中间文件的位置要显式给出：不给时 `cl` 会落在工作目录（编译时是 `c/`）之外的调用位置，
  // 在包根留下一个 launcher.obj。
  `/Fo${join(here, 'launcher.obj')}`,
  `/Fe:${artifact}`,
  source,
  '/link',
  '/SUBSYSTEM:CONSOLE',
  '/NODEFAULTLIB',
  '/ENTRY:mainCRTStartup',
  'kernel32.lib',
]

/** 图标源文件；不存在时 exe 不带自定义图标。 */
const iconPath = join(here, 'ico.ico')

/** 资源脚本；它把 {@link iconPath} 声明成 exe 的图标。 */
const rcPath = join(here, 'launcher.rc')

/** 资源脚本的编译产物，编译完即删。 */
const resPath = join(here, 'launcher.res')

/**
 * 在 cmd 里引用一个路径。
 *
 * 一律加双引号：`Program Files (x86)` 这种路径含空格与括号，裸写会被拆开、括号还会被
 * 当成命令分组。路径本身不含引号，因此不必转义。
 * @param {string} value 路径或参数。
 * @returns {string} 可直接放进命令行的文本。
 */
function quoted(value) {
  return value.includes(' ') || value.includes('(') ? `"${value}"` : value
}

/**
 * 找到 `vcvars64.bat`，它负责把 `cl.exe` 及其依赖库的路径铺进环境。
 *
 * 经 `vswhere.exe` 查而不是猜版本目录：它的位置与装的是哪个 Visual Studio 版本无关。
 * @returns {string | undefined} 路径；没装 C++ 生成工具时为 undefined。
 */
function vcvarsPath() {
  const installer = join(
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
    'Microsoft Visual Studio',
    'Installer',
    'vswhere.exe',
  )
  if (!existsSync(installer)) return undefined
  const found = spawnSync(installer, [
    '-latest',
    '-products',
    '*',
    '-requires',
    'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
    '-property',
    'installationPath',
  ], { encoding: 'utf8' })
  const install = found.stdout.trim()
  if (install === '') return undefined
  const candidate = join(install, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat')
  return existsSync(candidate) ? candidate : undefined
}

const vcvars = vcvarsPath()
if (vcvars === undefined) {
  console.error('找不到 Visual Studio 的 C++ 生成工具（vcvars64.bat）。')
  console.error('装上 Visual Studio 或 Build Tools 并勾选「使用 C++ 的桌面开发」后重试。')
  console.error(`现有 ${artifact} 未改动。`)
  process.exit(1)
}

if (!existsSync(source)) {
  console.error(`找不到源码 ${source}`)
  process.exit(1)
}

// 图标是可选的：有 ico 就编资源并挂上，没有就编一个无图标 exe。缺 ico 时不报错，因为图标
// 只影响外观；而缺源码时 exe 根本不存在，那是两回事。
const withIcon = existsSync(iconPath) && existsSync(rcPath)

console.log(`编译 ${source}`)
rmSync(artifact, { force: true })
rmSync(resPath, { force: true })
// `call` 不能省：直接跑一个 .bat 会让 cmd 在它结束时中止后面的命令，cl 就永远轮不到执行。
// `shell: true` 也不能省：直接以参数形式把整行交给 cmd，双引号会被它按自己的规则剥掉一层，
// 含空格的 vcvars 路径随即被拆开，报「不是内部或外部命令」。
// 两步串在同一条命令里：`rc` 与 `cl` 都要用 vcvars 铺好的环境，分开跑就得重复铺两遍。
const steps = []
if (withIcon) steps.push(`rc /nologo /fo ${quoted(resPath)} ${quoted(rcPath)}`)
steps.push(`cl ${COMPILE_ARGS.map(quoted).join(' ')}${withIcon ? ` ${quoted(resPath)}` : ''}`)
const built = spawnSync(`call ${quoted(vcvars)} >nul 2>&1 && ${steps.join(' && ')}`, {
  cwd: here,
  shell: true,
  encoding: 'utf8',
})
rmSync(resPath, { force: true })
if (built.status !== 0 || !existsSync(artifact)) {
  console.error(`编译失败（退出码 ${String(built.status)}）：`)
  console.error(`${built.stdout}${built.stderr}`.trim())
  console.error(`现有 ${artifact} 未改动。`)
  process.exit(1)
}

console.log(`产物 ${artifact}`)
if (withIcon) console.log(`图标 ${iconPath}`)
