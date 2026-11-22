/**
 * 版本号与 tag 名的纯运算：去前缀、alpha 判定、从 tag 列表里挑最高的稳定版。
 *
 * 这里全是无状态工具：只做字符串与 `semver` 运算，不读磁盘、不碰任何 Bean。
 * 需要读 `versions/` 目录的（当前版本号、本地最高版本、更新检查）在 `versions.ts` 的
 * `VersionQuery` 里，因为那些取决于 `--root` 定下的基础文件夹。
 */
import semver from 'semver'

/** tag 的固定前缀，与仓库的发布命名一致。 */
const TAG_PREFIX = 'dsh-'

/**
 * 取 tag 名里的版本号部分：去掉 `dsh-` 前缀。
 *
 * 剥掉的前缀不是纯装饰：它让 `versions/` 下的目录名读起来是版本号而不是标签，
 * 而版本号正是本地版本之间互相比较时用的东西。
 */
export function versionOfTag(tag: string): string {
  return tag.startsWith(TAG_PREFIX) ? tag.slice(TAG_PREFIX.length) : tag
}

/**
 * tag 是否为 alpha 版本。
 *
 * 判据是 prerelease 段里出现 `alpha`：仓库的命名是 `v0.1.7-alpha.2` 这样的完整字符串，直接看
 * 字符串比先解析成 semver 再查 prerelease 省一步。
 *
 * **折成小写再比。** `semver` 的 prerelease 标识符区分大小写，`0.1.7-ALPHA.2` 是合法版本；而这条
 * 判据不区分大小写，`-ALPHA` 与 `-alpha` 一样要滤掉。仓库自己的 tag 全小写，但 `versions/` 下的
 * 目录名与用户在别处见到的写法未必如此。
 *
 * **它不等价于「有没有 prerelease」。** 仓库同时用 `rc`（`v0.1.7-rc.2` 这类），而这里只滤 alpha，
 * rc 会照常参与下面的比较。这不是遗漏：`rc` 比同版本号的正式版旧、比低版本号的正式版新，把它算进
 * 「可升级到的最新版」是既定行为，见 `latestStableTag` 的说明。
 */
export function isAlphaTag(tag: string): boolean {
  return versionOfTag(tag).toLowerCase().includes('-alpha')
}

/**
 * 从 tag 列表里挑出可以升级过去的最高版本。
 *
 * 「可以升级过去」= 不是 alpha。`rc` 留在候选里：它虽然比同版本号的正式版旧，却比更低的正式版新
 * （实测 `v0.1.7-rc.2` 胜过 `v0.1.6`），而主菜单那一行回答的是「有没有比现在新的版本」，把它藏起来
 * 就要说清「有一个更新的但不给你」，那反而要多一套解释。
 *
 * 跳过解析不了的 tag 而不是中断：仓库里出现的意外命名不该让整个脚本停摆，
 * 而这类 tag 本来也不参与版本比较。
 */
export function latestStableTag(tags: string[]): string | undefined {
  let best: { tag: string; parsed: semver.SemVer } | undefined
  for (const tag of tags) {
    if (isAlphaTag(tag)) continue
    const parsed = semver.parse(versionOfTag(tag))
    if (parsed === null) continue
    if (best === undefined || semver.gt(parsed, best.parsed)) best = { tag, parsed }
  }
  return best?.tag
}
