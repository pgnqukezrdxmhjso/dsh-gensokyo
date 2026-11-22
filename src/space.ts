/**
 * 实例：一个绑定到某个本地版本、拥有独立数据目录与独立启动参数的运行环境。
 *
 * 每个实例是 `instances/` 下的一个目录，里面有 `space.json`（本文件负责的配置）与 `data/`
 * （该实例的 DSH_HOME，交给 dsh 自己读写）。实例之间完全隔离：各自的登录态、配置、会话都在自己的
 * `data/` 里，换一个实例跑就等于换了一套 dsh 的状态。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { writeJsonAtomic } from 'dsh-pgnqukezrdxmhjso-base/common/AtomicWrite.ts'
import { join, resolve } from 'node:path'
import { DEFAULT_PROFILE_NAME, isValidName } from './naming.ts'
import { Environment } from './environment.ts'

/** 实例配置文件名。 */
const CONFIG_FILE = 'space.json'

/** 一个 profile 的配置。名字由它在 {@link SpaceConfig.profiles} 里的键给出。 */
export interface ProfileConfig {
  /** 启动该 profile 时附在 `--profile` 之后的参数文本，不含 `--profile` 本身。 */
  args: string
  /** 是否为默认启动，`-r` 不带 `--` 时启动的就是它。 */
  isDefault: boolean
}

/** 桌面版的配置。 */
export interface DesktopConfig {
  /** 是否允许从管理器启动；为假时它的启动入口不出现在实例菜单与主菜单。 */
  enabled: boolean
  /** 是否为默认启动目标；与 {@link ProfileConfig.isDefault} 互斥，同一实例至多一个为真。 */
  isDefault: boolean
}

/** 一个实例的配置。 */
export interface SpaceConfig {
  /** 绑定的版本目录名，取自 `versions/`。 */
  version: string
  /** 该实例的 profile，键是 profile 名。 */
  profiles: Record<string, ProfileConfig>
  /** 桌面版的启用与默认状态；旧配置里没有这一项，按两者皆假补齐。 */
  desktop: DesktopConfig
  /** 是否展示在主菜单上。 */
  pinned: boolean
  /** 是否为默认实例，`-r` 不带 `-t` 时启动的就是它。 */
  isDefault: boolean
}

/** 一个实例：配置与它的目录。 */
export interface Space {
  /** 实例名，即目录名。 */
  name: string
  /** 实例目录绝对路径。 */
  root: string
  /** 配置；读不出来时为 undefined。 */
  config: SpaceConfig | undefined
}

/** 实例配置的读写：目录布局的推演、`space.json` 的解析与落盘，以及 profile 参数的编辑。 */
export class SpaceStore extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  spaceRootOf(name: string): string {
    return join(this.env.instancesRoot(), name)
  }

  spaceDataOf(name: string): string {
    return join(this.spaceRootOf(name), 'data')
  }

  spaceProfilesOf(name: string): string {
    return join(this.spaceDataOf(name), 'profiles')
  }

  private readConfig(name: string): SpaceConfig | undefined {
    const path = join(this.spaceRootOf(name), CONFIG_FILE)
    if (!existsSync(path)) return undefined
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
      // 数组与 null 一样不是配置：不排除数组也不会出错（下一句取 `version` 时数组没有这个属性），
      // 但与同文件的 `readProfiles`、`readDesktop` 以及其余状态文件保持同一个判据。
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
      const raw = parsed as Record<string, unknown>
      if (typeof raw.version !== 'string' || raw.version === '') return undefined
      return {
        version: raw.version,
        profiles: this.readProfiles(raw.profiles),
        desktop: this.readDesktop(raw.desktop),
        pinned: raw.pinned === true,
        isDefault: raw.isDefault === true,
      }
    } catch {
      return undefined
    }
  }

  private readProfiles(value: unknown): Record<string, ProfileConfig> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
    const profiles: Record<string, ProfileConfig> = {}
    for (const [name, entry] of Object.entries(value)) {
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue
      const raw = entry as Record<string, unknown>
      profiles[name] = {
        args: typeof raw.args === 'string' ? raw.args : '',
        isDefault: raw.isDefault === true,
      }
    }
    return profiles
  }

  private readDesktop(value: unknown): DesktopConfig {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return { enabled: false, isDefault: false }
    }
    const raw = value as Record<string, unknown>
    return { enabled: raw.enabled === true, isDefault: raw.isDefault === true }
  }

  async writeConfig(name: string, config: SpaceConfig): Promise<void> {
    const root = this.spaceRootOf(name)
    if (!existsSync(root)) mkdirSync(root, { recursive: true })
    await writeJsonAtomic(join(root, CONFIG_FILE), config)
  }

  /**
   * 按名字排序，于是列表顺序稳定，不随文件系统的返回次序抖动。
   */
  listSpaces(): Space[] {
    const root = this.env.instancesRoot()
    if (!existsSync(root)) return []
    // 枚举要防它已经不在：`existsSync` 与 `readdirSync` 之间目录可能被删掉（用户同时在动、或另一个
    // 实例的删除流程正在跑）。不包起来的话异常会冒到顶层，把整个程序带走。
    let listed: string[] = []
    try {
      listed = readdirSync(root)
    } catch {
      // 当作「一个实例都没有」。
    }
    const spaces: Space[] = []
    for (const name of listed) {
      const path = join(root, name)
      let isDirectory = false
      try {
        isDirectory = statSync(path).isDirectory()
      } catch {
        // 目录在枚举与判断之间消失了（用户同时在删），跳过它即可。
        continue
      }
      if (!isDirectory) continue
      spaces.push({ name, root: path, config: this.readConfig(name) })
    }
    return spaces.toSorted((a, b) => a.name.localeCompare(b.name))
  }

  /**
   * 不退回第一个：退回会让「取消默认」在名字排序靠前的实例上看不出效果。
   */
  defaultSpace(): Space | undefined {
    return this.listSpaces().find(space => space.config?.isDefault === true)
  }

  /**
   * 按名字取一个实例。
   */
  spaceByName(name: string): Space | undefined {
    if (name === '') return undefined
    const root = this.spaceRootOf(name)
    if (!existsSync(root)) return undefined
    return { name, root, config: this.readConfig(name) }
  }

  /**
   * 实例名直接用作目录名：`/`、`\`、`.`、`..` 与 Windows 非法字符都不在白名单内，放过去的话它要么
   * 写到 `instances/` 之外，要么让 dsh 建目录时崩在 `mkdtemp`。
   */
  spaceNameAvailable(name: string): boolean {
    if (!isValidName(name)) return false
    return !existsSync(this.spaceRootOf(name))
  }

  /**
   * 必须识别引号：Windows 路径常含空格，`--patch "D:\my projects\x.yml"` 若不识别会被拆成两项。
   *
   * 不支持转义：转义规则多一层就多一种用户猜不到的行为。
   *
   * 引号没闭合时按「直到文本末尾都是这个内容」处理，不报错：少敲一个引号是常见手误。
   */
  splitArgsText(text: string): string[] {
    const items: string[] = []
    let current = ''
    /** 当前所处的引号类型；不在引号里时为 undefined。 */
    let quote: '"' | "'" | undefined
    let started = false
    for (const char of text) {
      if (quote === undefined && (char === '"' || char === "'")) {
        quote = char
        // 空引号 `""` 是一个要保留的空项，因此引号本身也算「这一项已经开始」。
        started = true
        continue
      }
      if (quote !== undefined && char === quote) {
        quote = undefined
        continue
      }
      if (quote === undefined && /\s/.test(char)) {
        if (started) items.push(current)
        current = ''
        started = false
        continue
      }
      current += char
      started = true
    }
    if (started) items.push(current)
    return items
  }

  /**
   * 管理器启动时一定会自己发一个 `--profile <名>`，用户再写一个会变成两个，dsh 会以
   * `select a profile only once` 拒绝。
   */
  argsTextHasProfileFlag(text: string): boolean {
    return this.splitArgsText(text).some(item => item === '--profile' || item.startsWith('--profile='))
  }

  /**
   * 创建一个实例。
   *
   * 默认 profile 的目录不在这里建：那是 dsh 的事，首次以该名字启动时它自己用内置模板初始化
   * （见 `profiles.ts`）。
   * @param copyFrom 复制数据的来源目录绝对路径；不给时建一个空的。
   * @param desktopEnabled 是否同时启用桌面版并设为默认启动；不给时关闭，默认启动仍是 `web`。
   */
  async createSpace(name: string, version: string, copyFrom?: string, desktopEnabled = false): Promise<boolean> {
    if (!this.spaceNameAvailable(name)) return false
    // 先数一遍再建目录：`listSpaces` 认的是目录，建完再数会把自己数进去，于是「是否第一个」永远为假。
    const first = this.listSpaces().length === 0
    const data = this.spaceDataOf(name)
    mkdirSync(data, { recursive: true })
    if (copyFrom !== undefined && existsSync(copyFrom) && resolve(copyFrom) !== resolve(data)) {
      // 复制失败就整个撤掉：`listSpaces` 只认目录，留下一个没配置的目录会让它出现在列表里、
      // 点进去显示「配置读不出来」，而用户以为实例建好了。
      try {
        cpSync(copyFrom, data, { recursive: true, force: false })
      } catch {
        rmSync(this.spaceRootOf(name), { recursive: true, force: true })
        return false
      }
    }
    // 写配置失败与复制失败同样要整个撤掉：只留下目录的话 `listSpaces` 会把它列出来，点进去是
    // 「配置读不出来」，而调用方拿到的是异常而不是 false，与它「按布尔值决定提示哪一句」的约定不符。
    try {
      await this.writeConfig(name, {
        version,
        // 桌面版启用时把默认交给它，`web` 让位：用户选了「构建本体和桌面版」，要用的就是桌面版，再让
        // `-r` 默认起 web 等于把刚构建好的东西放在一边。两者只能有一个默认，见 {@link setDefaultDesktop}。
        profiles: {
          [DEFAULT_PROFILE_NAME]: { args: '', isDefault: !desktopEnabled },
        },
        desktop: { enabled: desktopEnabled, isDefault: desktopEnabled },
        pinned: first,
        isDefault: first,
      })
    } catch {
      rmSync(this.spaceRootOf(name), { recursive: true, force: true })
      return false
    }
    return true
  }

  /**
   * 该 profile 还不在配置里时按「补一条」处理，因此调用方不必先确保它存在。
   */
  async setProfileArgs(
    name: string,
    config: SpaceConfig,
    profile: string,
    args: string,
  ): Promise<SpaceConfig> {
    const previous = config.profiles[profile]
    const next: SpaceConfig = {
      ...config,
      profiles: {
        ...config.profiles,
        [profile]: { args, isDefault: previous?.isDefault === true },
      },
    }
    await this.writeConfig(name, next)
    return next
  }

  /**
   * 把某个 profile 设为默认启动，同时取消其它 profile 与桌面版的默认标记。
   *
   * 分散的布尔只能靠「一次扫全部」来保证唯一，写法与 {@link setDefaultSpace} 同构。
   */
  async setDefaultProfile(name: string, config: SpaceConfig, profile: string): Promise<SpaceConfig> {
    const profiles: Record<string, ProfileConfig> = {}
    for (const [key, value] of Object.entries(config.profiles)) {
      profiles[key] = { ...value, isDefault: key === profile }
    }
    const next: SpaceConfig = { ...config, profiles, desktop: { ...config.desktop, isDefault: false } }
    await this.writeConfig(name, next)
    return next
  }

  /**
   * 把桌面版设为默认启动，同时取消全部 profile 的默认标记。理由与 {@link setDefaultProfile} 同。
   */
  async setDefaultDesktop(name: string, config: SpaceConfig): Promise<SpaceConfig> {
    const profiles: Record<string, ProfileConfig> = {}
    for (const [key, value] of Object.entries(config.profiles)) {
      profiles[key] = { ...value, isDefault: false }
    }
    const next: SpaceConfig = { ...config, profiles, desktop: { ...config.desktop, isDefault: true } }
    await this.writeConfig(name, next)
    return next
  }

  /**
   * 改桌面版的启用状态。禁用时若它正是默认启动目标，把默认交回给某个 profile。
   * @param fallbackProfile 禁用且需要改默认时接手的目标；不给时取第一个可用的 profile。
   */
  async setDesktopEnabled(
    name: string,
    config: SpaceConfig,
    enabled: boolean,
    fallbackProfile?: string,
  ): Promise<SpaceConfig> {
    let next: SpaceConfig = { ...config, desktop: { ...config.desktop, enabled } }
    // 传 `next` 而不是 `config`：`handDefaultBack` 会以传入的那份为底重建配置，传原配置等于把刚写好的
    // `enabled` 又改回去，于是「禁用」只改掉了默认、启用状态还是 true，用户得再点一次才真的禁用。
    if (!enabled && config.desktop.isDefault) next = this.handDefaultBack(next, fallbackProfile)
    await this.writeConfig(name, next)
    return next
  }

  /**
   * 把默认启动目标从桌面版交回给某个 profile。
   *
   * 桌面版不再可作目标时（被禁用、或换绑的版本没有 `apps/desktop`）必须调用它。
   * @param preferred 优先接手的 profile 名；不给时取 {@link defaultProfileName} 的结论。
   */
  handDefaultBack(config: SpaceConfig, preferred?: string): SpaceConfig {
    const target = preferred ?? this.defaultProfileName(config)
    if (target === undefined) return config
    const profiles: Record<string, ProfileConfig> = {}
    for (const [key, value] of Object.entries(config.profiles)) {
      profiles[key] = { ...value, isDefault: key === target }
    }
    return { ...config, profiles, desktop: { ...config.desktop, isDefault: false } }
  }

  /**
   * 默认启动的 profile 名。
   *
   * 一个都没有时退回第一个：这条兜底是给用户手改坏配置准备的。
   */
  defaultProfileName(config: SpaceConfig): string | undefined {
    const entries = Object.entries(config.profiles)
    return (entries.find(([, value]) => value.isDefault) ?? entries[0])?.[0]
  }

  async removeProfile(name: string, config: SpaceConfig, profile: string): Promise<SpaceConfig> {
    const profiles: Record<string, ProfileConfig> = {}
    for (const [key, value] of Object.entries(config.profiles)) {
      if (key !== profile) profiles[key] = value
    }
    const next: SpaceConfig = { ...config, profiles }
    await this.writeConfig(name, next)
    return next
  }

  /**
   * 配置里换一个 profile 的键名，值原样保留。
   *
   * `isDefault` 随对象一起走，因此改名不会改变谁是默认启动的那个。
   */
  async renameProfileKey(
    name: string,
    config: SpaceConfig,
    from: string,
    to: string,
  ): Promise<SpaceConfig> {
    const profiles: Record<string, ProfileConfig> = {}
    for (const [key, value] of Object.entries(config.profiles)) {
      profiles[key === from ? to : key] = value
    }
    const next: SpaceConfig = { ...config, profiles }
    await this.writeConfig(name, next)
    return next
  }

  /**
   * 改名：把整个实例目录移到新名字下。
   *
   * 用复制加删除而不是 `renameSync`：改名可能跨盘（用户把 `instances/` 放在别处），而 `rename` 跨
   * 卷会失败。实例目录里是用户的数据，中途失败时宁可不完整也不要留下半个状态，因此复制成功之后才
   * 删原目录。
   */
  renameSpace(from: string, to: string): boolean {
    if (!this.spaceNameAvailable(to)) return false
    const source = this.spaceRootOf(from)
    if (!existsSync(source)) return false
    const destination = this.spaceRootOf(to)
    // 复制失败就撤掉目标并回报失败，不让异常冒到调用方：它期待一个布尔值来决定显示「修改成功」
    // 还是「修改失败」，而异常会直接崩掉整个程序。半途留下的目标目录也要清掉，否则下次改名到
    // 同名会被「已存在」拦住，用户看不出是上次失败留下的。
    try {
      cpSync(source, destination, { recursive: true, force: false })
    } catch {
      rmSync(destination, { recursive: true, force: true })
      return false
    }
    // 删原目录同样吞掉异常：此时目标已经建好，抛出去会崩掉程序并留下两份数据。宁可按「改名完成」
    // 收尾——用户在列表里看到的是新名字，旧名那份残留顶多占点空间，不会让他丢掉正在用的那一份。
    try {
      rmSync(source, { recursive: true, force: true })
    } catch {
      // 删不掉就留着，改名结果仍然算成功。
    }
    return true
  }

  removeSpace(name: string): boolean {
    const root = this.spaceRootOf(name)
    if (!existsSync(root)) return false
    // 删不掉（有文件被占用）时回报失败，不让异常崩掉调用方——它按布尔值决定显示哪句提示。
    try {
      rmSync(root, { recursive: true, force: true })
    } catch {
      return false
    }
    // 与 `profiles.ts` 的 `removeProfileDir` 同一判据：`rmSync` 不抛不等于真删掉了，回报之前复查一次。
    // 不一致时调用方会显示「已删除」，而列表里那个实例还在。
    return !existsSync(root)
  }

  /**
   * 把某个实例设为默认，同时取消其它实例的默认标记。
   *
   * 默认只能有一个，否则 `-r` 在多个候选之间无从选择。
   */
  async setDefaultSpace(name: string): Promise<void> {
    for (const space of this.listSpaces()) {
      if (space.config === undefined) continue
      const wanted = space.name === name
      if (space.config.isDefault === wanted) continue
      await this.writeConfig(space.name, { ...space.config, isDefault: wanted })
    }
  }

  /**
   * 取消某个实例的默认标记。
   *
   * 取消之后可能一个默认实例都不剩，那时 `-r` 不带 `-t` 会明确报错（见 {@link defaultSpace}）。
   */
  async unsetDefaultSpace(name: string): Promise<void> {
    const config = this.readConfig(name)
    if (config === undefined || !config.isDefault) return
    await this.writeConfig(name, { ...config, isDefault: false })
  }

  /**
   * 绑定了指定版本的全部实例。
   *
   * 用途是拦住「删除一个还有实例在用的版本」：删掉之后那些实例绑定的版本就没了，启动时会以
   * 「找不到入口文件」失败，而那时用户早已忘了这里的因果关系。
   */
  spacesUsingVersion(version: string): string[] {
    return this.listSpaces()
      .filter(space => space.config?.version === version)
      .map(space => space.name)
  }
}
