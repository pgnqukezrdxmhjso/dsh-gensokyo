/**
 * profile 里装的插件：读取、启用状态、版本与升级。
 *
 * **数据只有两处**：`package.json` 的 `dependencies` 是已装的插件（键即包名，值是 spec），
 * `dsh.profile.bundles` 是启用的那些。这与 dsh 自己的 `readProfilePlugins()` 用的是同一套判据，
 * 因此管理器看到的与 dsh 看到的一致。
 *
 * **安装与升级一律交给 `dsh plugin`**，不自己拼 pnpm 命令：那条路径处理了锁、兼容性检查、构建脚本
 * 审批与失败诊断。本文件只负责读出事实、算出版本，以及改那两个字段里与启用状态有关的部分。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import semver from 'semver'
import type { LogRunner, RunOutcome } from './base/runner.ts'
import { proxiedFetch } from './base/fetch.ts'
import { githubProxyDefault, resolveSystemProxy, withGithubProxy } from './base/proxy.ts'
import { isChinaTimeZone } from './base/region.ts'
import { cliEntryOf } from './naming.ts'
import { writeJsonAtomic } from 'dsh-pgnqukezrdxmhjso-base/common/AtomicWrite.ts'
import { pluginRunning } from './text.ts'
import { SpaceStore } from './space.ts'
import { StateStore } from './state.ts'

/** 插件从哪来。 */
export type PluginSource = 'npm' | 'github' | 'fileTgz' | 'other'

/** 一个已装插件在管理器里的样子。 */
export interface PluginEntry {
  /** 包名，也是 `dependencies` 的键。 */
  name: string
  /** `dependencies` 里的原始值，升级与改版本时要原样或按它推算。 */
  spec: string
  /**
   * 已装版本，取自 `node_modules` 里那份 `package.json`。
   *
   * 读不到时是该插件 spec 的原文，因此**不保证是合法版本号**——比较新旧之前要先过 `semver.valid`。
   */
  version: string
  /** 来源类型，决定菜单里给哪些操作。 */
  source: PluginSource
  /** 是否在 `dsh.profile.bundles` 里。 */
  enabled: boolean
}

/** profile 的 manifest 结构，只声明用到的字段。 */
interface ProfileManifest {
  dependencies?: Record<string, string>
  dsh?: { profile?: { bundles?: string[] } }
  [key: string]: unknown
}

/** 一个可选版本：版本号，以及选它时要写进 `dependencies` 的值。 */
export interface PluginVersion {
  /** 版本号。 */
  version: string
  /** 选它之后 `dependencies` 里的值。 */
  spec: string
}

/** 一次「查上游有没有新版」的结论。 */
export type UpgradeTarget =
  /** 有更新的稳定版，可以直接升。 */
  | { readonly kind: 'newer'; readonly version: string; readonly spec: string }
  /** 只有更新到预发布版的路，稳定版轨道已到顶。是否走由用户决定。 */
  | { readonly kind: 'prerelease'; readonly version: string; readonly spec: string }
  | { readonly kind: 'latest' }
  | { readonly kind: 'unknown' }

/**
 * 查上游版本时要用的代理配置。
 *
 * 由调用方算好一次、传给整批查询：`resolveSystemProxy` 在 Windows 上要起 `reg query` 子进程
 * （实测 57 毫秒），而这三个值在一轮升级里不会变。
 */
export interface ProxySettings {
  /** GitHub 下载代理前缀；空串表示不用。 */
  githubProxy: string
  /** 系统代理地址；空串表示不用。 */
  systemProxy: string
}

/** github 源的几种写法，与 dsh 的 `parseInstallSpec` 判据一致。 */
const GIT_SHORTHAND = /^(?:github|gitlab|bitbucket|gist):/i
const GIT_URL = /^git(?:\+[a-z]+)?:\/\/|^git@[^:]+:/i
const HOSTED_REPOSITORY_URL = /^https?:\/\/[^/]+\/[^/]+\/[^/#]+(?:\.git)?(?:#.*)?$/i

/**
 * 能扫同目录找其它版本的文件后缀。
 *
 * 只认 `.tgz`：`pnpm pack` 产出这个，而扫描、切版本号、拼 spec 三处都得认同一个后缀，放宽到
 * `.tar.gz` 要在三处各改一遍，而那种包实际上不出现。
 */
const TGZ_SUFFIX = '.tgz'

/** 查一次 GitHub 上 `package.json` 的上限：卡住的仓库不该让整轮升级悬在那里。 */
const GITHUB_LOOKUP_TIMEOUT_MS = 15_000

/**
 * 判断一个 spec 的来源类型。
 *
 * 顺序有意为之：先排除 `file:`/`link:`（它们的值里有路径，可能以 http 开头却仍是本地包），
 * 再排除指向 tarball 的 http(s) 地址——那是远端压缩包，不是 npm 包名，也不该拿去查 registry，
 * 然后判 git 的三种写法，最后剩下的当 npm 包名。
 *
 * `#` 后缀（pnpm 用于 git ref）在判 tarball 时要先剥掉：`file:x-1.0.0.tgz#abc` 仍是那个包，
 * 用 `endsWith` 直接比会把 `#abc` 算进后缀、于是漏判。
 */
export function pluginSource(spec: string): PluginSource {
  const trimmed = spec.trim()
  const isTarball = tarballPathOf(trimmed) !== undefined
  if (/^(?:file|link):/i.test(trimmed)) return isTarball ? 'fileTgz' : 'other'
  // 不带 `file:` 前缀的绝对路径：dsh 的 `parseInstallSpec` 要求本地路径必须是绝对路径，
  // 因此 `.tgz` 仍能扫同目录的其它版本，而不是落到 `other` 后静默拿不到版本列表。
  if (isAbsolute(trimmed)) return isTarball ? 'fileTgz' : 'other'
  // 相对路径（`./x.tgz`）：那种 spec 装不进去，`tgzVersions` 也扫不了 `dirname` 为 `.` 的目录，
  // 判成 `other` 比给出一个空版本列表更诚实。**必须显式拦下**：不拦就会落到最后的 `npm`，
  // 于是 `./x-1.0.0.tgz` 被当成包名拿去 registry 查，用户看到的是「查不到版本」而不是「spec 不对」。
  if (trimmed.startsWith('.')) return isTarball ? 'fileTgz' : 'other'
  if (/^https?:\/\//i.test(trimmed)) {
    // 远端的 tarball 地址与别处都不归一类：装得到，但既没有版本列表也没有可比的上游版本号。
    if (isTarball) return 'other'
    return GIT_SHORTHAND.test(trimmed) || GIT_URL.test(trimmed) || HOSTED_REPOSITORY_URL.test(trimmed)
      ? 'github'
      : 'other'
  }
  if (GIT_SHORTHAND.test(trimmed) || GIT_URL.test(trimmed) || HOSTED_REPOSITORY_URL.test(trimmed)) return 'github'
  return 'npm'
}

/**
 * 从一个 spec 里取出 tarball 的路径部分（已剥掉 `file:`/`link:` 前缀与 `#` 后缀）。
 *
 * `#` 那段对本地 tarball 是无效的——pnpm 装 `file:x.tgz#abc` 会报
 * `ERR_PNPM_LINKED_PKG_DIR_NOT_FOUND`（它把 `#abc` 也算进文件名去找）。因此在**判断来源**时要剥掉
 * 它（那样才认得出「这是个 tgz」，与 dsh 的 `parseInstallSpec` 一致），而**拼新 spec** 时一律不带它。
 */
export function tarballPathOf(spec: string): string | undefined {
  const path = spec.trim().replace(/^(?:file|link):/i, '').replace(/#.*$/s, '')
  return path.toLowerCase().endsWith(TGZ_SUFFIX) ? path : undefined
}

/**
 * 从 tgz 文件名里反推出包名与版本。
 *
 * 只在「`dependencies` 的键与 tgz 里的包名不一致」时用：pnpm 允许 `"my-custom-name": "file:…/dsh-real-1.0.0.tgz"`，
 * 那时用键去切文件名切不出东西，而候选列表要靠文件名里的那一段前缀才找得到同族的其它版本。
 *
 * 从右往左找第一个能让剩余部分成为合法版本号的 `-`，这样 `pkg-2-1.0.0` 会切成 `pkg-2` + `1.0.0`。
 */
export function splitTgzName(file: string): { name: string; version: string } | undefined {
  const base = basename(file)
  if (!base.toLowerCase().endsWith(TGZ_SUFFIX)) return undefined
  const stem = base.slice(0, base.length - TGZ_SUFFIX.length)
  const parts = stem.split('-')
  for (let index = parts.length - 1; index >= 1; index -= 1) {
    const version = parts.slice(index).join('-')
    if (semver.valid(version) === null) continue
    const name = parts.slice(0, index).join('-')
    return name === '' ? undefined : { name, version }
  }
  return undefined
}

/**
 * 一个 npm 依赖实际指向哪个包名。
 *
 * `dependencies` 的键不一定是 registry 里的包名：别名写法是 `"my-alias": "npm:real-pkg@1.0.0"`，
 * 那里只有 `real-pkg` 能在 registry 里查到。不是别名时就是键本身。
 */
export function registryNameOf(key: string, spec: string): string {
  const aliased = /^npm:(@?[^@]+(?:@[^@]*)?)$/i.exec(spec.trim())
  if (aliased === null) return key
  const target = aliased[1] as string
  // `npm:real-pkg@1.0.0` 要切掉 `@1.0.0`；scope 包的首字符是 `@`，因此从第 2 个字符起找 `@`。
  const at = target.indexOf('@', 1)
  return at === -1 ? target : target.slice(0, at)
}

/**
 * 把「装哪个包的哪个版本」拼成一条 `pnpm add` 参数。
 *
 * **npm 与 tgz 都要带上 `dependencies` 的键**，因为这两种来源的键可以与包名不同：
 * - npm 别名不能写成 `别名@版本`——registry 里没有那个别名（实测报 `my-alias is not in the npm
 *   registry`），要写完整的 `别名@npm:真实名@版本`。
 * - tgz 若只给 `file:...`，pnpm 会用 tgz 里的包名当键（实测 `file:x/dsh-real-1.0.0.tgz` 被写成了
 *   `"dsh-real"`），原来那条 `"my-custom-name"` 就留在原地指向旧版本，等于凭空多出一条依赖。
 * github 不带键：它的 spec 里没有别名机制，键与包名由 pnpm 从仓库里读，带键反而要赌 pnpm 对
 * `<键>@github:...` 的解析——那一步没有离线可验证的依据。
 */
export function installSpecOf(entry: PluginEntry, target: string): string {
  if (entry.source === 'github') return target
  if (entry.source !== 'npm') return `${entry.name}@${target}`
  const realName = registryNameOf(entry.name, entry.spec)
  return realName === entry.name ? `${entry.name}@${target}` : `${entry.name}@npm:${realName}@${target}`
}

/**
 * 从 tgz 路径里切出版本：文件名形如 `<包名>-<版本>.tgz`。
 *
 * 包名由调用方给出而不是从文件名反推——包名可能以数字或连字符结尾（`pkg-2`），反推会切错。
 * 剩下那段用 `semver.valid` 判合法，否则 `<包名>-extra-1.0.0.tgz` 会被当成版本 `extra-1.0.0`。
 * **判定用 `semver` 而不是自写正则**：正则与 semver 的接受范围并不一致（`01.0.0`、`1.0.0-beta..1`
 * 正则放行但 semver 拒绝，`1.0.0+build` 反过来），放进去的非法串会让后面的 `rcompare` 抛异常。
 */
export function tgzVersion(file: string, name: string): string | undefined {
  const base = basename(file)
  if (!base.toLowerCase().endsWith(TGZ_SUFFIX)) return undefined
  // npm 打包时把 scope 的斜杠换成加号：`@scope/pkg` → `@scope+pkg-1.0.0.tgz`。
  const prefix = `${name.replace('/', '+')}-`
  if (!base.startsWith(prefix)) return undefined
  const version = base.slice(prefix.length, base.length - TGZ_SUFFIX.length)
  return semver.valid(version) === null ? undefined : version
}

/** profile 里插件的读写与升级。 */
export class PluginStore extends BeanHelper.BeanType {
  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  private readonly stateStore = this.beanHelper.instance(StateStore)

  profileDirOf(spaceName: string, profileName: string): string {
    return join(this.spaceStore.spaceProfilesOf(spaceName), profileName)
  }

  /**
   * 读 profile 的 manifest。
   *
   * 只把用到的两个字段**归一化成正确类型**，其余原样保留（写回时不能丢用户的其它字段）：
   * `dependencies` 必须是「键与值都是字符串」的对象，`dsh.profile.bundles` 必须是字符串数组。
   * 手改坏的 manifest（比如 `bundles: 42`）会让 `bundles.includes` 直接抛异常，把整个管理器打掉；
   * 归一化成空之后最坏是「列表里看不到插件」，不会崩。
   */
  readManifest(spaceName: string, profileName: string): ProfileManifest | undefined {
    const path = join(this.profileDirOf(spaceName, profileName), 'package.json')
    if (!existsSync(path)) return undefined
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      return undefined
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    const manifest = parsed as Record<string, unknown>
    // `dsh` 必须是普通对象：手改成字符串时 `{ ...'abc' }` 会展开成 `{"0":"a","1":"b","2":"c"}`，
    // 写回 manifest 就凭空多出三个垃圾键。数字、布尔与 null 展开成空对象，但一并归一仍然更省事。
    const rawDsh = manifest.dsh
    const dsh = typeof rawDsh === 'object' && rawDsh !== null && !Array.isArray(rawDsh)
      ? rawDsh as { profile?: unknown }
      : undefined
    // `dsh.profile` 同样得是普通对象：它是字符串或数组时，下面那句 `{ ...dsh.profile }` 会展开成
    // `{"0":"a"}` 之类的索引键并写回 manifest。
    const rawProfile = dsh?.profile
    const profile = typeof rawProfile === 'object' && rawProfile !== null && !Array.isArray(rawProfile)
      ? rawProfile as { bundles?: unknown }
      : undefined
    // 只保留键值都是字符串的那些依赖：数组或字符串会被 `Object.entries` 拆成索引/单字符，全是垃圾。
    const raw = manifest.dependencies
    const dependencies: Record<string, string> = {}
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      for (const [key, value] of Object.entries(raw)) {
        if (typeof value === 'string') dependencies[key] = value
      }
    }
    const rawBundles = profile?.bundles
    const bundles = Array.isArray(rawBundles) ? rawBundles.filter((one): one is string => typeof one === 'string') : []
    return {
      ...manifest,
      dependencies,
      dsh: { ...dsh, profile: { ...profile, bundles } },
    }
  }

  /**
   * 写回 manifest，格式与 dsh 一致（2 空格缩进、末尾换行）。
   *
   * **先写临时文件再改名**：直接 `writeFileSync` 会先截断再写，中途断电或进程被杀就留下半个 JSON，
   * 而那个文件是 dsh 启动时必读的 manifest——坏一次就打不开这个 profile。改名的替换是原子的，
   * 因此要么是旧的完整内容，要么是新的完整内容。
   */
  private async writeManifest(spaceName: string, profileName: string, manifest: ProfileManifest): Promise<void> {
    await writeJsonAtomic(join(this.profileDirOf(spaceName, profileName), 'package.json'), manifest)
  }

  /**
   * 列出 profile 里的全部插件。
   *
   * 顺序取 `dependencies` 的键序：那是用户安装的先后，比按字母排更有意义。
   */
  listPlugins(spaceName: string, profileName: string): PluginEntry[] {
    const manifest = this.readManifest(spaceName, profileName)
    if (manifest === undefined) return []
    const bundles = manifest.dsh?.profile?.bundles ?? []
    const entries: PluginEntry[] = []
    for (const [name, spec] of Object.entries(manifest.dependencies ?? {})) {
      entries.push({
        name,
        spec,
        version: this.currentVersion(spaceName, profileName, name, spec),
        source: pluginSource(spec),
        enabled: bundles.includes(name),
      })
    }
    return entries
  }

  /**
   * 一个插件现在装的是哪个版本。
   *
   * 优先读装好的 `package.json` 的 `version`——npm、github、tgz 装完之后都会在 `node_modules` 下留一份，
   * 这是唯一反映「实际装了什么」的来源。读不到时退回 spec 原文（与 dsh 的 `readProfilePlugins()` 同一
   * 取舍）：显示 `file:.../dsh-foo-0.1.0.tgz` 或 `github:owner/repo` 比显示一个 `?` 有用，用户能看出它
   * 指向哪里、为什么没有版本号。
   */
  private currentVersion(spaceName: string, profileName: string, name: string, spec: string): string {
    const installed = join(this.profileDirOf(spaceName, profileName), 'node_modules', name, 'package.json')
    try {
      const parsed: unknown = JSON.parse(readFileSync(installed, 'utf8'))
      const version = (parsed as { version?: unknown } | null)?.version
      if (typeof version === 'string' && version !== '') return version
    } catch {
      // 还没装过（目录不存在）或装好的 manifest 读不出来：退回 spec，由界面显示它指向什么。
    }
    // tgz 源只显示文件名，不显示整条路径：`file:D:/a/b/c/dsh-foo-0.1.0.tgz` 有一百多个字符，会把
    // 菜单行撑到换行错乱，而路径从版本号上得不到任何信息。
    const tarball = tarballPathOf(spec)
    if (tarball === undefined) return spec
    // 键可能与该 tgz 里的包名不同，因此切不出版本时再从文件名反推一次。
    return tgzVersion(tarball, name) ?? splitTgzName(tarball)?.version ?? basename(tarball)
  }

  /**
   * 改一个插件的启用状态，即增删 `dsh.profile.bundles` 里的一项。
   *
   * **这是本文件唯一直接写 dsh 私有字段的地方。** 装、升级、删除都发 `dsh plugin` 由它自己改，只有
   * 这一处绕不开：`dsh plugin` 是 pnpm 的透传（只额外认 `allow-version` / `revoke-version` /
   * `version-exemptions` 三个自有命令），没有「启用/禁用」这种指令，而 pnpm 不认识 `bundles`。
   * 因此 dsh 若改了 `dsh.profile.bundles` 的位置或语义，要改的就是这里。
   */
  async setEnabled(spaceName: string, profileName: string, name: string, enabled: boolean): Promise<boolean> {
    // 一次读就写：`readManifest` 与 `writeManifest` 之间没有别的读写，manifest 在这两步之间被外部
    // 改动的窗口极小（dsh 自己是用文件锁做的，那套实现不在本插件的依赖里，因此不跟进）。
    const manifest = this.readManifest(spaceName, profileName)
    if (manifest === undefined) return false
    const current = manifest.dsh?.profile?.bundles ?? []
    const bundles = enabled
      ? (current.includes(name) ? current : [...current, name])
      : current.filter(entry => entry !== name)
    await this.writeManifest(spaceName, profileName, {
      ...manifest,
      dsh: { ...manifest.dsh, profile: { ...manifest.dsh?.profile, bundles } },
    })
    return true
  }

  /**
   * 列出可选的版本，从新到旧。
   *
   * npm 源问 registry，file 源扫同目录——两者的「有哪些版本」是不同的事实来源，但都能落成
   * 「版本号 + 用它时要写的 spec」这一对，界面因此不必区分。
   */
  availableVersions(spaceName: string, profileName: string, entry: PluginEntry): PluginVersion[] {
    // 查 registry 要用真实包名：别名写法下 `dependencies` 的键在 registry 里查不到。
    if (entry.source === 'npm') return this.npmVersions(spaceName, profileName, registryNameOf(entry.name, entry.spec))
    if (entry.source === 'fileTgz') return this.tgzVersions(entry)
    return []
  }

  /**
   * 问 registry 要一个包的全部版本。
   */
  private npmVersions(spaceName: string, profileName: string, name: string): PluginVersion[] {
    let output: string
    try {
      // 在 profile 目录里问：那里的 .npmrc / pnpm-workspace.yaml 决定了它自己的 registry。
      //
      // **不经过 shell**：`name` 是从 `dependencies` 的键读出来的，那是用户可编辑的文件，而经 shell 时
      // 参数只做拼接、不做转义（Node 对此有 DEP0190 警告）——`"semver&&echo HACKED"` 这样的键会被当成
      // 两条命令执行。`shell: false` 时参数原样传给 `pnpm`，不存在注入面。Windows 上 Node 自己会处理
      // `pnpm.cmd` 的查找，无需经 shell 也不需要显式写 `.cmd`。
      output = execFileSync('pnpm', ['view', name, 'versions', '--json'], {
        cwd: this.profileDirOf(spaceName, profileName),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
      })
    } catch {
      return []
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(output)
    } catch {
      return []
    }
    const list = Array.isArray(parsed) ? parsed : [parsed]
    return list
      .filter((one): one is string => typeof one === 'string' && semver.valid(one) !== null)
      .sort((left, right) => semver.rcompare(left, right))
      .map(version => ({ version, spec: version }))
  }

  /**
   * 扫 tgz 同目录，找出同一个包的其它版本。
   */
  private tgzVersions(entry: PluginEntry): PluginVersion[] {
    // 剥掉 `file:` 前缀与 `#` 后缀：`#` 那段不是路径的一部分，带着它 `dirname` 就会切在错的地方。
    const path = tarballPathOf(entry.spec)
    if (path === undefined) return []
    // 必须是绝对路径：dsh 安装时就要求绝对（`parseInstallSpec` 拒绝相对路径）。相对路径下 `dirname`
    // 会退化成 `.`，那样扫的是管理器进程的工作目录，可能把无关的同名 tgz 当成候选。
    if (!isAbsolute(path)) return []
    // 用哪个名字去切文件名：`dependencies` 的键优先，但它可能与 tgz 里的包名不同（pnpm 允许
    // `"my-custom-name": "file:…/dsh-real-1.0.0.tgz"`）。那时键切不出东西，改成从当前文件名反推，
    // 否则同目录的同族版本一个都列不出来。
    const family = tgzVersion(basename(path), entry.name) === undefined
      ? splitTgzName(path)?.name
      : entry.name
    if (family === undefined) return []
    const dir = dirname(path)
    let files: string[]
    try {
      files = readdirSync(dir)
    } catch {
      return []
    }
    const found: PluginVersion[] = []
    for (const file of files) {
      const version = tgzVersion(file, family)
      if (version === undefined) continue
      // 分隔符交给 pnpm：它接受两种写法，并由它自己决定 manifest 里留什么。
      // 不带原 spec 上的 `#` 后缀：那对本地 tarball 无效（pnpm 会把它算进文件名去找，然后报找不到）。
      found.push({ version, spec: `file:${join(dir, file)}` })
    }
    return found.sort((left, right) => semver.rcompare(left.version, right.version))
  }

  /**
   * 读出本次查上游要用的代理配置。
   *
   * 与 `controllers.ts` 的 `applyProxy`、`activeProxyUrl` 同一判据，只是把结果一次算齐供整批查询
   * 复用。调用方在循环**之外**调一次，循环里传同一份。
   */
  async readProxySettings(): Promise<ProxySettings> {
    const china = isChinaTimeZone()
    const githubProxy = await this.stateStore.githubProxy(china ? githubProxyDefault() : '')
    const follow = await this.stateStore.followSystemProxy(china)
    return { githubProxy, systemProxy: follow ? (resolveSystemProxy()?.url ?? '') : '' }
  }

  /**
   * 查上游有没有更新的版本，供「升级」判断要不要装。
   *
   * npm 源与 file 源直接用 {@link availableVersions} 的最高项；github 源要读仓库里的 `package.json`，
   * 那是唯一能知道上游版本的方式。**「查不到」与「已是最新」是两件事**，必须分开报告：前者是查询失败
   * （网络、registry 不通、目录读不出来），告诉用户「已是最新」会让他以为不需要升级，而实际是什么都
   * 没查到。
   * @param settings 本次批量查询共用的代理配置，见 {@link readProxySettings}。
   * @returns 有更新的稳定版时 `kind` 为 `newer`；只有预发布版可升时 `kind` 为 `prerelease`；
   *   已是最新时 `kind` 为 `latest`；查不到时 `kind` 为 `unknown`。
   */
  async latestVersion(
    spaceName: string,
    profileName: string,
    entry: PluginEntry,
    settings: ProxySettings,
  ): Promise<UpgradeTarget> {
    const candidates = await this.versionCandidates(spaceName, profileName, entry, settings)
    if (candidates === undefined) return { kind: 'unknown' }
    return pickUpgradeTarget(candidates, semver.valid(entry.version)) ?? { kind: 'unknown' }
  }

  /**
   * 一个插件在它自己那个来源下的全部候选版本。
   */
  private async versionCandidates(
    spaceName: string,
    profileName: string,
    entry: PluginEntry,
    settings: ProxySettings,
  ): Promise<PluginVersion[] | undefined> {
    if (entry.source === 'npm' || entry.source === 'fileTgz') {
      const versions = this.availableVersions(spaceName, profileName, entry)
      return versions.length === 0 ? undefined : versions
    }
    if (entry.source !== 'github') return undefined
    const version = await this.githubVersion(entry.spec, settings)
    return version === undefined ? undefined : [{ version, spec: entry.spec }]
  }

  /**
   * 读 GitHub 仓库默认分支上的 `package.json` 里的版本号。
   *
   * 走 `raw.githubusercontent.com` 而不是 REST API：不需要 token、不会被限流，而这里只需要一个文件。
   *
   * **这个地址同时受两层代理影响**：`githubProxy` 是 URL 前缀（改写地址，用于直连不通时的中转），
   * 系统代理是 `dispatcher`（整条链路经代理服务器）。两者是不同机制，可以同时生效，也可以各自
   * 单独使用——用户只开其中一个就够了。
   *
   * **带 15 秒上限**：这个请求在「升级所有插件」的逐个循环里，没有上限时一个卡住的仓库会把整轮升级
   * 悬在那里，用户只能按 Ctrl+C 才能脱身；超时就当查不到，跳过这个插件继续下一个。
   *
   * **代理配置由调用方传入，不在这里现读。** 这个函数在「升级所有插件」的循环里逐个调用，而
   * `resolveSystemProxy` 在 Windows 上要起一次 `reg query` 子进程（实测 57 毫秒）；每轮重读一遍，
   * 二十个插件就是白等一秒多，而这三个值在一轮升级里不会变。见 {@link readProxySettings}。
   * @param settings 本次升级流程共用的一份代理配置。
   */
  private async githubVersion(spec: string, settings: ProxySettings): Promise<string | undefined> {
    const slug = githubSlug(spec)
    if (slug === undefined) return undefined
    const target = withGithubProxy(settings.githubProxy, `https://raw.githubusercontent.com/${slug}/HEAD/package.json`)
    try {
      const response = await proxiedFetch(settings.systemProxy, target, {
        signal: AbortSignal.timeout(GITHUB_LOOKUP_TIMEOUT_MS),
      })
      if (!response.ok) return undefined
      const parsed: unknown = await response.json()
      const version = (parsed as { version?: unknown } | null)?.version
      return typeof version === 'string' && semver.valid(version) !== null ? version : undefined
    } catch {
      // 网络不通、仓库 404、超时中止：都当作「查不到」，由调用方跳过这个插件。
      return undefined
    }
  }

  /**
   * 在 profile 里跑一次 `dsh plugin`。
   *
   * 只用两个子命令：`add <spec>` 覆盖安装、升级、降级（pnpm 看来都是「装成这个 spec」），
   * `remove <名>` 卸载。删除后的 `dsh.profile.bundles` 由 dsh 自己对账，调用方不必再改。
   *
   * **不指望 PATH 上有 `dsh`**：本管理器管的是一棵树里的多个版本，其中哪个被全局安装过并不确定。用的
   * 是实例所绑定版本自己的入口（`apps/cli/lib/bin.js`），与启动它时用的是同一个可执行体。
   *
   * **必须传 `DSH_HOME`**：`dsh plugin --profile <名>` 拿到的只是名字，它自己用
   * `join(resolveDshHome(), 'profiles', 名)` 去定位目录。不给 `DSH_HOME` 就会落到本机的 `~/.dsh`
   * ——那会把插件装到用户自己的全局 profile 里，而这里要改的是某个实例的数据目录。
   */
  async runPlugin(
    runner: LogRunner,
    versionRoot: string,
    spaceName: string,
    profileName: string,
    args: readonly string[],
  ): Promise<RunOutcome> {
    // 与其他操作一致：跑之前先把「正在做什么」写进日志，否则装依赖那几十秒里界面没有任何动静。
    runner.note(pluginRunning(args[0] ?? ''))
    return await runner.run({
      command: process.execPath,
      args: [cliEntryOf(versionRoot), 'plugin', '--profile', profileName, ...args],
      cwd: this.profileDirOf(spaceName, profileName),
      // 该实例的数据目录就是它的 DSH_HOME，`profiles/` 就在它下面。
      env: { ...process.env, DSH_HOME: this.spaceStore.spaceDataOf(spaceName) },
    })
  }
}

/**
 * 从一个 github spec 里取出 `owner/repo`。
 *
 * 支持 dsh 认的那几种写法：`github:owner/repo`、`git+https://github.com/owner/repo`、
 * `git@github.com:owner/repo`、`https://github.com/owner/repo`。
 *
 * 匹配出来的两段还要过一遍字符白名单：正则的 `[^/]+` 允许任何非斜杠字符，而这里的结果会被拼成
 * `https://raw.githubusercontent.com/<owner>/<repo>/HEAD/package.json` 交给 URL 解析。`..` 会把
 * 路径吃成不带仓库名的地址（实测 `owner/..` 解析成 `raw.githubusercontent.com/HEAD/package.json`），
 * `?` 会把后面整段变成 query（实测 `owner/repo?x=1` 解析出的路径只到 `/owner/repo`）。两种都是安静地
 * 查了别的地址，不如直接判成「取不出」。
 */
export function githubSlug(spec: string): string | undefined {
  const trimmed = spec.trim().replace(/#.*$/s, '')
  const shorthand = /^github:([^/]+)\/([^/]+?)(?:\.git)?$/i.exec(trimmed)
  if (shorthand !== null) return slugOf(shorthand[1], shorthand[2])
  const scp = /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/i.exec(trimmed)
  if (scp !== null) return slugOf(scp[1], scp[2])
  const url = /^git\+?(?:https?|git):\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(trimmed)
  if (url !== null) return slugOf(url[1], url[2])
  const web = /^https?:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(trimmed)
  if (web !== null) return slugOf(web[1], web[2])
  return undefined
}

/**
 * 两段名字都合规时拼成 `owner/repo`。
 *
 * GitHub 的账号名与仓库名只允许这些字符，出现在这之外的字符一定是 spec 写错了而不是仓库名特殊。
 * @param owner 账号名片段。
 * @param repo 仓库名片段。
 * @returns 合规时返回拼接结果，否则 undefined。
 */
function slugOf(owner: string | undefined, repo: string | undefined): string | undefined {
  if (owner === undefined || repo === undefined) return undefined
  const allowed = /^[A-Za-z0-9._-]+$/
  if (!allowed.test(owner) || !allowed.test(repo)) return undefined
  // `.` 与 `..` 不是仓库名，但它们符合上面那条白名单，因此单独挡掉——它们会改变 URL 的路径层级。
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return undefined
  return `${owner}/${repo}`
}

/**
 * 从候选版本里挑出「升级」该往哪走。
 *
 * 候选按从新到旧排好，且包含预发布版（`npm view` 会把 `2.0.0-rc.1` 一起列出来，且按 semver 排在
 * 稳定版前面）。结果分三态，**不把「只能升到预发布版」混进「有新版本」**：稳定版用户不该被一次
 * 升级悄悄带到 rc 上，那要他明确同意。
 *
 * - 当前是预发布版：取最高版本（含预发布）。已经在 rc 轨道上的用户要继续跟得上 `rc.2`。
 * - 当前是稳定版或版本未知：有更高的稳定版就给 `newer`；没有更高的稳定版、但存在更高的预发布版
 *   时给 `prerelease`，由调用方决定要不要问用户。
 * @param current 拿不到合法版本号时为 null。
 */
export function pickUpgradeTarget(
  candidates: readonly PluginVersion[],
  current: string | null,
): UpgradeTarget | undefined {
  const highest = candidates[0]
  if (highest === undefined) return undefined
  const isNewer = (version: string): boolean => current === null || semver.gt(version, current)
  // 已经在预发布轨道上：继续跟随最高版本，包括比当前更高的预发布。
  if (current !== null && semver.prerelease(current) !== null) {
    return isNewer(highest.version)
      ? { kind: 'newer', version: highest.version, spec: highest.spec }
      : { kind: 'latest' }
  }
  const stable = candidates.find(one => semver.prerelease(one.version) === null)
  if (stable !== undefined && isNewer(stable.version)) {
    return { kind: 'newer', version: stable.version, spec: stable.spec }
  }
  // 稳定版轨道没有更高的了：若存在更高的预发布版，单独报出来，由调用方决定是否询问。
  if (semver.prerelease(highest.version) !== null && isNewer(highest.version)) {
    return { kind: 'prerelease', version: highest.version, spec: highest.spec }
  }
  return { kind: 'latest' }
}
