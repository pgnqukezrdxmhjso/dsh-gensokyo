/**
 * 启动前的配置体检：把被手改坏的默认标记改回成立。
 *
 * 只在启动时做，运行期不必重查——每次修改都走各自的写入方法，它们自己保证那几条成立。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { join } from 'node:path'
import { DesktopOperations } from './desktop.ts'
import { DesktopStateStore } from './desktop-state.ts'
import { Environment } from './environment.ts'
import type { Space, SpaceConfig } from './space.ts'
import { SpaceStore } from './space.ts'

/**
 * 启动体检。
 */
export class HealthCheck extends BeanHelper.BeanType {
  private readonly spaceStore = this.beanHelper.instance(SpaceStore)
  private readonly desktopState = this.beanHelper.instance(DesktopStateStore)
  private readonly desktop = this.beanHelper.instance(DesktopOperations)
  private readonly env = this.beanHelper.instance(Environment)

  /**
   * 扫一遍全部实例，把不成立的组合改回成立。配置全部成立时一次盘都不写。
   *
   * 写盘失败不往外抛：体检的产物是「配置更正确」，而不是「能不能启动」。配置目录只读或磁盘满时
   * 让它抛出去，整个程序就起不来，而用户连去修配置的界面都进不去；不抛则最多少修几条，下一次启动
   * 还会再试一遍。
   */
  async run(): Promise<void> {
    await this.desktopState.pruneStale()
    const spaces = this.spaceStore.listSpaces()
    // 先修各实例内部，同时把修好的配置留在手里：`listSpaces` 拿到的是快照，后面那步若读快照里的
    // 旧值再写盘，会把这里刚修好的标记覆盖回去（`repairSpace` 的结果就此丢失，且每次启动都重演）。
    const repaired = new Map<string, SpaceConfig>()
    for (const space of spaces) {
      if (space.config === undefined) continue
      const fixed = this.repairSpace(space.config)
      if (fixed === undefined) {
        repaired.set(space.name, space.config)
        continue
      }
      repaired.set(space.name, fixed)
      try {
        await this.spaceStore.writeConfig(space.name, fixed)
      } catch {
        // 这一个实例没写进去，其余照常修；内存里那份已修好的仍然交给下一步用。
      }
    }
    await this.repairDefaultSpace(spaces, repaired)
  }

  /**
   * 修一个实例内部的默认标记。
   * @returns 原本就成立时返回 undefined，调用方据此跳过写盘。
   */
  private repairSpace(config: SpaceConfig): SpaceConfig | undefined {
    let next = config
    // 桌面版不可作目标有两种成因：被禁用，或绑定版本里没有 `apps/desktop`。后者只能是手改配置或
    // 删掉了版本里的 `apps/desktop` 造成的——切换版本的路径会直接拒绝换到那种版本上去。
    if (next.desktop.isDefault && !this.desktopTargetUsable(next)) {
      // `handDefaultBack` 在实例一个 profile 都没有时返回**原对象**——它没有可交回的目标。那种实例
      // 是能被造出来的：取消默认、删掉唯一那个 profile、再把桌面版设为默认。此时若原样交给它，
      // `desktop.isDefault` 仍是真，下面那句引用比较也判成「没改过」而跳过写盘，于是一个「已禁用
      // 却仍是默认目标」的实例永远留着，`-r` 每次都会去启动它然后失败。
      const handed = this.spaceStore.handDefaultBack({ ...next, desktop: { ...next.desktop, isDefault: false } })
      next = handed.desktop.isDefault
        ? { ...handed, desktop: { ...handed.desktop, isDefault: false } }
        : handed
    }
    const marked = Object.keys(next.profiles).filter(name => next.profiles[name]?.isDefault === true)
    if (marked.length > 1) {
      const keep = marked[0]
      const profiles = { ...next.profiles }
      for (const name of marked) {
        if (name === keep) continue
        const entry = profiles[name]
        if (entry !== undefined) profiles[name] = { ...entry, isDefault: false }
      }
      next = { ...next, profiles }
    }
    // 必须排在前面那一步之后：禁用桌面版时它的默认标记已被清掉，这一步不该再动 profile 侧。
    if (next.desktop.isDefault) {
      const profiles = Object.fromEntries(
        Object.entries(next.profiles).map(([name, entry]) => [name, { ...entry, isDefault: false }]),
      )
      next = { ...next, profiles }
    }
    return next === config ? undefined : next
  }

  /**
   * 桌面版此刻能否作为默认启动目标。
   */
  private desktopTargetUsable(config: SpaceConfig): boolean {
    if (!config.desktop.enabled) return false
    return this.desktop.hasDesktop(join(this.env.versionsRoot(), config.version))
  }

  /**
   * 保证整个工作根只有一个默认实例。
   */
  private async repairDefaultSpace(
    spaces: readonly Space[],
    repaired: ReadonlyMap<string, SpaceConfig>,
  ): Promise<void> {
    let seen = false
    for (const space of spaces) {
      // 用 `repaired` 里的那份而不是 `space.config`：后者可能是上一步刚被修掉的旧快照。
      const config = repaired.get(space.name)
      if (config === undefined || !config.isDefault) continue
      // 留先扫到的那个：`listSpaces` 按目录名排序，因此每次启动结果一致。
      if (!seen) {
        seen = true
        continue
      }
      try {
        await this.spaceStore.writeConfig(space.name, { ...config, isDefault: false })
      } catch {
        // 同上：写不进去只影响这一个实例，不让整个体检中断。
      }
    }
  }
}
