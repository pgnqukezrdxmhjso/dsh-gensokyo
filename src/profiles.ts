/**
 * profile：dsh 自己的概念，一个位于 `$DSH_HOME/profiles/<名>/` 的目录。
 *
 * **本文件不决定 profile 目录的内容。** 那是 dsh 的私有约定（`package.json` 里的
 * `dsh.profile.bundles`、`cordis.patch.yml`、`pnpm-workspace.yaml`），管理器照它的格式自己造一份
 * 就等于把一个会变的内部结构抄成自己的接口，dsh 改了这里就得跟着改。因此建与改一律交给 dsh：
 *
 * - 内置名（`web` 等）由 dsh 首次以该名字启动时按内置模板自建（`loadProfile` 里缺失即 `initProfile`）。
 * - 自定义名由 `--profile <名> --from-default-profile web` 建，dsh 会独占领取该目录。
 *
 * 管理器只做三件事：读 `dsh.profile.bundles` 判断能不能启动、改名时搬目录、以及搬完之后把 manifest
 * 里那个给人看的 `name` 改成新目录名（dsh 解析 profile 用的是目录名，这个字段不影响它）。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { writeJsonAtomic } from 'dsh-pgnqukezrdxmhjso-base/common/AtomicWrite.ts'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { BUILTIN_PROFILE_NAMES, cliEntryOf, DESKTOP_PROFILE_NAME, isValidName } from './naming.ts'
import type { LogRunner } from './base/runner.ts'
import { type SpaceConfig, SpaceStore } from './space.ts'

/**
 * 可启动的判据用的 bundle 名：含它的 profile 就是 web 型。
 *
 * 取 bundle 名而不是 profile 名，是因为用户可以在 profile 自己的 manifest 里改用哪套插件；
 * 那时按名字判断会与事实不符，而这里读到的就是事实。
 */
const WEB_BUNDLE = '@deepseek-ai/dsh-web-app'

/** 一个新 profile 的模板，管理器的「新建」固定用它。 */
const NEW_PROFILE_TEMPLATE = 'web'

/** 一个 profile 在管理器里的样子。 */
export interface SpaceProfile {
  /** profile 名，即它的目录名。 */
  name: string
  /** 参数文本，取自配置；配置里没有时为空串。 */
  args: string
  /** 是否为默认启动。 */
  isDefault: boolean
  /** 目录是否已经在磁盘上。 */
  onDisk: boolean
  /** 能否从管理器直接启动。 */
  launchable: boolean
}

/**
 * profile 目录的读写：能否启动的判定、新建、改名与删除。
 *
 * profile 目录都在某个实例的 `profiles/` 下，那个路径由 {@link SpaceStore} 给出，因此这里经容器
 * 取实例用，不各自持有副本。
 */
export class ProfileStore extends BeanHelper.BeanType {
  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  /**
   * 读一个 profile 目录的 `dsh.profile.bundles`，判断它能否启动。
   *
   * 目录不存在时**按名字判**：只有内置名 `web` 能在「目录还没建出来」这段时间被启动（它是 dsh 用
   * 内置模板自建的那一个），其余一律不可。这一支覆盖新建实例之后、首次启动之前的窗口。
   *
   * 目录存在但 manifest 读不出来或没有 bundles 时判为不可启动：宁可让用户在「profile 管理」里看到
   * 它、用 `-r --` 自己启动，也不要让管理器启动一个 bundles 不明的 profile。
   */
  private isLaunchable(dir: string, name: string): boolean {
    if (!existsSync(dir)) return name === 'web'
    try {
      const parsed: unknown = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
      // 数组与 null 一样不是 manifest：不排除数组也不会出错（下面那句取不到的字段全是 undefined），
      // 但与同文件的 `syncManifestName` 保持同一个判据。
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return false
      const bundles = (parsed as { dsh?: { profile?: { bundles?: unknown } } }).dsh?.profile?.bundles
      return Array.isArray(bundles) && bundles.includes(WEB_BUNDLE)
    } catch {
      // 目录在、manifest 坏：按「不可启动」处理，让用户从 profile 管理 里看到它并自行处理。
      return false
    }
  }

  /**
   * 一个 profile 是否可启动，只按名字判断。
   *
   * 给只拿到实例名与 profile 名的调用方用（`-r` 直启路径就是这样，它不必先把整个 profile 列表读出来）。
   */
  profileLaunchable(spaceName: string, name: string): boolean {
    return this.isLaunchable(join(this.spaceStore.spaceProfilesOf(spaceName), name), name)
  }

  /**
   * 列出某个实例的全部 profile：磁盘上的目录与配置里的名字取并集。
   *
   * 并集而不是只取其一：配置里有、目录还没建出来的（新建实例后的默认 `web`）要能显示与启动；
   * 磁盘上有、配置里没有的（用户手工建过、或从别处复制来的）也要显示，否则它就成了看不见的东西。
   *
   * **`desktop` 被排除在外**：那个目录归桌面版所有（dsh 固定用 `profiles/desktop`），它有自己的
   * 入口与启用状态，混进这个列表会让用户以为它是自己建的 profile，进而删掉桌面版的数据。
   */
  listSpaceProfiles(spaceName: string, config: SpaceConfig): SpaceProfile[] {
    const root = this.spaceStore.spaceProfilesOf(spaceName)
    const names = new Set<string>(Object.keys(config.profiles))
    for (const name of names) {
      // 配置里真有一条 desktop 时也剔掉：那是桌面版的目录名，不该被当成用户 profile。
      if (name === DESKTOP_PROFILE_NAME) names.delete(name)
    }
    if (existsSync(root)) {
      // 枚举同样要防它已经不在：`existsSync` 与 `readdirSync` 之间目录可能被删掉（用户同时在动、
      // 或另一个实例的删除流程正在跑）。不包起来的话异常会冒到顶层，把整个程序带走。
      let listed: string[] = []
      try {
        listed = readdirSync(root)
      } catch {
        // 当作「磁盘上一个都没有」，仍按配置里的名字列出。
      }
      for (const name of listed) {
        if (name === DESKTOP_PROFILE_NAME) continue
        let isDirectory = false
        try {
          isDirectory = statSync(join(root, name)).isDirectory()
        } catch {
          // 目录在枚举与判断之间消失了（用户同时在删），跳过它即可。
          continue
        }
        if (isDirectory) names.add(name)
      }
    }
    return [...names]
      .map((name): SpaceProfile => {
        const entry = config.profiles[name]
        return {
          name,
          args: entry?.args ?? '',
          isDefault: entry?.isDefault === true,
          onDisk: existsSync(join(root, name)),
          launchable: this.isLaunchable(join(root, name), name),
        }
      })
      .toSorted((a, b) => a.name.localeCompare(b.name))
  }

  /**
   * profile 名是否可用。
   *
   * 逐条都与 dsh 自己的 `resolveProfileDir` 对齐，另加三条本管理器的约束：
   *
   * - **只含字母、数字、`_`、`-`**：见 {@link isValidName}。空串、`.`、`..`、路径分隔符与 Windows
   *   非法字符都不在白名单内，因此不必再单独判断。
   * - **拒绝内置名**：见 {@link BUILTIN_PROFILE_NAMES}。
   * - **拒绝已存在的目录，也拒绝已被别的 profile 占用的配置键**：只查目录不够——配置里有、目录还没
   *   建出来的 profile 是存在的（新建实例的默认 `web` 就是这样），改名到那种名字会把它的配置静默
   *   覆盖掉。
   * @param takenNames 调用方在改名时应把自己排除在外。
   */
  profileNameAvailable(spaceName: string, name: string, takenNames: readonly string[]): boolean {
    if (!isValidName(name)) return false
    // dsh 为依赖查找保留了这个名字（`profile.ts` 的 `resolveProfileDir`）。
    if (name === 'node_modules') return false
    if (BUILTIN_PROFILE_NAMES.includes(name)) return false
    if (takenNames.includes(name)) return false
    return !existsSync(join(this.spaceStore.spaceProfilesOf(spaceName), name))
  }

  /**
   * 绑定的版本是否支持 `--from-default-profile`。
   *
   * **问那个版本自己的 `--help`**，看它有没有列出这个参数。不读它的 `lib/` 源码文本：那是拿一个
   * 版本的内部文件布局和写法当接口，将来它把选项定义挪个地方就会误判成「不支持」。
   *
   * **退出码不能当判据**（实测 `v0.2.0-rc.2` 与 `v0.1.0-rc.7` 的 `--help` 都是 0），只能看文本。
   * 这条命令没有副作用：它只打印帮助，不建任何目录、不碰 profile。
   */
  supportsFromDefaultProfile(versionRoot: string, home: string): boolean {
    const cliEntry = cliEntryOf(versionRoot)
    if (!existsSync(cliEntry)) return false
    let output = ''
    try {
      output = execFileSync(process.execPath, [cliEntry, '--help'], {
        env: { ...process.env, DSH_HOME: home },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      // 帮助文本可能打在 stdout 或 stderr 上，退出码也不保证为 0；两者都读，能读到参数名就算支持。
      const failed = error as { stdout?: string; stderr?: string }
      output = `${failed.stdout ?? ''}${failed.stderr ?? ''}`
    }
    return output.includes('--from-default-profile')
  }

  /**
   * 用 dsh 建一个 profile 目录。
   *
   * 走 `--profile <名> --from-default-profile <模板> --help`：`--help` 让 dsh 建完就退出、不启动服务
   * （dsh 自己的 e2e 用例就是这么测的）。管理器因此既不需要照它的格式写文件，也不需要为「建一个
   * profile」真的把服务跑起来。
   *
   * 命令的输出交给调用方给的 runner，由它决定显示到哪里；这里不解析它，成败只看退出码与目录是否真的
   * 出现。
   */
  async createProfile(runner: LogRunner, versionRoot: string, home: string, name: string): Promise<boolean> {
    const cliEntry = cliEntryOf(versionRoot)
    if (!existsSync(cliEntry)) return false
    const outcome = await runner.run({
      command: process.execPath,
      args: [cliEntry, '--profile', name, '--from-default-profile', NEW_PROFILE_TEMPLATE, '--help'],
      env: { ...process.env, DSH_HOME: home },
    })
    if (outcome.kind !== 'ok') return false
    return existsSync(join(home, 'profiles', name, 'package.json'))
  }

  /**
   * 改一个 profile 的目录名。
   *
   * 用复制加删除而不是 `renameSync`：改名可能跨卷，而 `rename` 跨卷会失败；目录里是用户的 profile，
   * 因此复制成功之后才删原目录（与 {@link SpaceStore.renameSpace} 同一取舍）。
   *
   * 同时把 `package.json` 的 `name` 改成新名字。那个字段严格说只由 dsh 的 `initProfile` 写着玩——
   * dsh 解析 profile 用的是**目录名**（`loadProfileDirectory` 取 `basename(dir)`），所以不改它 dsh
   * 也照跑；改它是为了让目录保持与 dsh 自己建出来的一致形态，免得用户打开它时被里面的旧名字误导。
   *
   * 不动 `dsh.profile.bundles`：那是这个 profile 的身份，改名不改变它用哪套插件。
   */
  async renameProfileDir(spaceName: string, from: string, to: string): Promise<boolean> {
    const source = join(this.spaceStore.spaceProfilesOf(spaceName), from)
    if (!existsSync(source)) return false
    const destination = join(this.spaceStore.spaceProfilesOf(spaceName), to)
    // 与 {@link SpaceStore.renameSpace} 同一处理：复制失败时撤掉目标并回报 false，不把异常抛给
    // 调用方；半途留下的目标目录也要清掉，否则再改到同名会被「已存在」拦住。
    try {
      cpSync(source, destination, { recursive: true, force: false })
    } catch {
      rmSync(destination, { recursive: true, force: true })
      return false
    }
    // 删除源目录同样吞掉异常：此时目标已经建好，抛出去会崩掉程序并留下两份数据。与
    // {@link SpaceStore.renameSpace} 同一取舍。
    try {
      rmSync(source, { recursive: true, force: true })
    } catch {
      // 删不掉就留着，改名结果仍然算成功。
    }
    await this.syncManifestName(destination, to)
    return true
  }

  /**
   * 把 profile manifest 里的 `name` 写成它目录名对应的值；读不出或写不进时什么都不做。
   *
   * 这个字段不影响 dsh 解析（它按目录名认 profile），因此这里失败不该让改名整体失败——目录已经搬好
   * 了，manifest 里的名字只是给人看的。
   */
  private async syncManifestName(dir: string, name: string): Promise<void> {
    const path = join(dir, 'package.json')
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return
      // 与 `plugins.ts` 的 `writeManifest` 写的是同一个文件，因此同样用原子替换：直接截断再写的话，
      // 中途失败会留下半个 JSON，而那是 dsh 启动时必读的 manifest。
      await writeJsonAtomic(path, { ...parsed, name: `dsh-profile-${name}` })
    } catch {
      // manifest 缺失或坏掉：目录本身已经改好了，这里不因此回报失败。
    }
  }

  /**
   * 删除一个 profile 的目录。
   *
   * 只删目录，不删配置里的那条：配置由 `space.ts` 负责，删配置是调用方紧接着要做的事，
   * 两者分开才不会让本文件去改 `space.json`。
   */
  removeProfileDir(spaceName: string, name: string): boolean {
    const dir = join(this.spaceStore.spaceProfilesOf(spaceName), name)
    if (!existsSync(dir)) return true
    // 删不掉（有文件被占用）时回报失败，不让异常崩掉调用方。
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      return false
    }
    return !existsSync(dir)
  }
}
