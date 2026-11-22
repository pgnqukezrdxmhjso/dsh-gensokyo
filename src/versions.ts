/**
 * 需要读 `versions/` 目录的版本查询：当前版本号、本地最高版本、以及远端是否更新。
 *
 * 这些结果取决于 `--root` 定下的基础文件夹，因此作为 Bean 由容器管理、经字段持有
 * {@link Environment}。只做字符串与 semver 运算的纯函数在 `semver.ts`。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import semver from 'semver'
import { latestStableTag, versionOfTag } from './semver.ts'
import { currentFolder } from './naming.ts'
import { Environment } from './environment.ts'

/** 更新检查的结论。 */
export interface UpdateCheck {
  /** 远端最新非 alpha tag 是否高于当前版本。 */
  newer: boolean
  /** 最高的非 alpha tag；没有可用 tag 时为 undefined。 */
  latest: string | undefined
  /** 当前版本号；读不到时为 undefined。 */
  current: string | undefined
}

/**
 * 本地版本查询。
 *
 * 必须经容器取同一份 {@link Environment}：`--root` 只解析一次，各自按执行位置重新探测会得到不同的根。
 */
export class VersionQuery extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  /**
   * 用 `git describe --tags` 读当前检出的版本号。
   */
  private describedVersion(): string | undefined {
    try {
      const described = execFileSync('git', ['describe', '--tags'], {
        cwd: join(this.env.versionsRoot(), currentFolder),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
      // `git describe` 可能带上提交号与后续提交数（`v0.1.7-rc.2-3-g477b4f`），这种值比较无意义。
      const tag = described.split('-g')[0]
      if (tag === undefined) return undefined
      return semver.valid(versionOfTag(tag)) === null ? undefined : versionOfTag(tag)
    } catch {
      // 非 git 检出目录没有 tag 可描述，与「读不到版本号」是同一种结果。
      return undefined
    }
  }

  /**
   * 读当前版本的版本号。
   *
   * 先读 `package.json` 的 `version` 字段，那是被发布流程维护的权威值；
   * 读不到（目录非 git 检出、或已构建产物阶段缺源码）再退回 `git describe --tags`，
   * 它给出的是实际检出的 tag。
   */
  currentVersion(): string | undefined {
    const manifest = join(this.env.versionsRoot(), currentFolder, 'package.json')
    if (existsSync(manifest)) {
      // 读不出来就当没有：手改坏或写出半个文件的 `package.json` 不该让「获取 tag」那一步整个失败，
      // 那一步的 `catch` 会把错误报成网络问题（`获取 tag 失败：Unexpected token…`），把用户引向
      // 排查网络。这里吞掉之后退回 `git describe`，最坏也只是拿不到版本号。
      try {
        const parsed: unknown = JSON.parse(readFileSync(manifest, 'utf8'))
        const version: unknown = parsed !== null && typeof parsed === 'object'
          ? (parsed as { version?: unknown }).version
          : undefined
        if (typeof version === 'string' && semver.valid(version) !== null) return version
      } catch {
        // 坏 JSON：交给 `git describe` 兜底。
      }
    }
    return this.describedVersion()
  }

  /**
   * 本地已有的最高版本号。
   *
   * 判据取本地全部版本里的最高者，而不是 `versions/current`：用户手上已经构建好、随时能跑的
   * 版本不止 current 一个，只按 current 判断会把「其实已经有了」报成有更新。
   */
  async highestLocalVersion(): Promise<string | undefined> {
    const candidates: string[] = []
    for (const entry of await this.env.listLocalVersions()) {
      // 目录名即版本号（克隆时由 tag 去前缀得到）；不是合法版本号的目录不参与比较。
      if (semver.valid(entry.name) !== null) candidates.push(entry.name)
    }
    const current = this.currentVersion()
    if (current !== undefined) candidates.push(current)
    let highest: string | undefined
    for (const candidate of candidates) {
      if (highest === undefined || semver.gt(candidate, highest)) highest = candidate
    }
    return highest
  }

  /**
   * 远端最新非 alpha tag 是否高于本地已有的最高版本。
   */
  async checkUpdate(tags: string[]): Promise<UpdateCheck> {
    const latestTag = latestStableTag(tags)
    const current = await this.highestLocalVersion()
    if (latestTag === undefined || current === undefined) return { newer: false, latest: latestTag, current }
    return {
      newer: semver.gt(versionOfTag(latestTag), current),
      latest: latestTag,
      current,
    }
  }
}
