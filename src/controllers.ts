/**
 * 菜单与业务动作的全部控制器：版本管理、profile 管理、实例管理、主菜单。
 *
 * 它们是这个工具的业务层，入口 `main.ts` 只负责把容器组装起来并交给这里。四者各是一个 Bean，
 * 依赖一律声明成类字段（`this.env`、`this.terminal` 等），退出统一走容器里的退出代理
 * （`this.exit.quit()`），因此没有任何一处直接结束进程。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Options } from './args.ts'
import { parseArgs } from './args.ts'
import { Environment } from './environment.ts'
import { GitProxyConfig } from './gitconfig.ts'
import { listTags, releaseBodyOf } from './base/github.ts'
import { describeNetworkError } from './base/fetch.ts'
import { electronMirrorDefault, githubProxyDefault, gitProxyEnvironment, proxyEnvironment, resolveSystemProxy } from './base/proxy.ts'
import { isChinaTimeZone } from './base/region.ts'
import { upstream } from './upstream.ts'
import { BUILTIN_PROFILE_NAMES, cliEntryOf, DEFAULT_PROFILE_NAME, DEFAULT_SPACE_NAME, DESKTOP_PROFILE_NAME, type LocalVersion, isCloneComplete } from './naming.ts'
import { DesktopOperations } from './desktop.ts'
import { DesktopStateStore } from './desktop-state.ts'
import { LocalOperations, launchLabel } from './local.ts'
import { launcherContent, launcherExeName, launcherExeSource, launcherFileName, managerEntryOf } from './launcher.ts'
import { captureRunner, inheritRunner } from './base/runner.ts'
import type { LogRunner, RunOutcome } from './base/runner.ts'
import {
  BACK_ENTER,
  BACK_Q,
  BUILD_ALL,
  BUILD_APP,
  BUILD_ELECTRON,
  BUILD_NO_PROXY_HINT,
  BUILD_RUNTIME,
  bulletLine,
  CLONE_BUILD_ALL,
  CLONE_BUILD_NONE,
  CLONE_BUILD_RUNTIME,
  cloneAborted,
  cloneAutoSpace,
  cloneBuildConfirm,
  cloneBuiltStart,
  cloneCopyGlobalConfirm,
  cloneDoneNoBuild,
  cloneFailed,
  cloneLogTitle,
  PICK_ALL_VERSIONS,
  switchCloneLogTitle,
  switchedToVersion,
  switchNoDesktopAborted,
  VERSION_MARK_NO_DESKTOP,
  cloneNoDesktop,
  cloneTargetExists,
  copyGlobalData,
  copySpaceData,
  DELETE_IN_PROGRESS,
  DESKTOP_ALREADY_DEFAULT,
  DESKTOP_DELETE_CONFIRM,
  DESKTOP_DELETED_DONE,
  DESKTOP_DELETE_DATA,
  DESKTOP_DELETE_FAILED,
  DESKTOP_DISABLE,
  DESKTOP_ENABLE,
  DESKTOP_ENABLED_DONE,
  DESKTOP_LAUNCH_FAILED,
  DESKTOP_MARK_DEFAULT,
  DESKTOP_MARK_DISABLED,
  DESKTOP_MARK_NOT_READY,
  DESKTOP_TITLE,
  DESKTOP_PREPARE_FIRST,
  DESKTOP_PREPARE_FIRST_NOTE,
  DESKTOP_SET_DEFAULT,
  desktopBuildLogTitle,
  desktopDefaultMoved,
  desktopLine,
  desktopLogTitle,
  desktopMenuTitle,
  desktopMissing,
  desktopNotReadyForRun,
  fetchTagsFailed,
  fetchingRelease,
  FETCHING_TAGS,
  FETCH_TAGS_FAILED,
  FETCH_FAILED_ENTER,
  LAUNCHER_DONE_HINT,
  LAUNCHER_NO_ENTRY,
  LAUNCHER_NO_EXE,
  LAUNCHER_NO_EXE_HINT,
  LAUNCHER_NO_PERMISSION,
  launcherGenerated,
  launcherLocation,
  launcherOverwriteConfirm,
  launchAborted,
  launchExited,
  launchFailed,
  MAIN_MENU_INSTANCES_HEADING,
  MAIN_MENU_LAUNCHER,
  mainMenuTitle,
  MAIN_MENU_SPACES,
  MAIN_MENU_VERSIONS,
  mirrorPrompt,
  mirrorPromptNote,
  mirrorSet,
  githubProxyPrompt,
  githubProxyPromptNote,
  githubProxySet,
  NO_BUILT_VERSION,
  NO_BUILT_VERSION_HINT,
  NO_TAGS,
  PICK_DSH_VERSION,
  PICK_TAG,
  PROFILE_ALREADY_DEFAULT,
  PROFILE_ARGS_FORBIDDEN,
  PROFILE_CREATE,
  PROFILE_DELETE,
  PROFILE_DELETE_DEFAULT_BLOCKED,
  PROFILE_CREATE_IN_PROGRESS,
  PROFILE_DELETE_FAILED,
  LAUNCH,
  PROFILE_EDIT_ARGS,
  PROFILE_MARK_DEFAULT,
  PROFILE_MARK_NOT_LAUNCHABLE,
  PROFILE_NAME_EMPTY,
  PROFILE_PLUGINS,
  PROFILE_RENAME,
  PROFILE_RENAME_FAILED,
  PROFILE_RENAME_ROLLED_BACK,
  PROFILE_SET_DEFAULT,
  PLUGIN_ALREADY_LATEST,
  PLUGIN_CHANGE_VERSION,
  PLUGIN_CHECKING_UPSTREAM,
  PLUGIN_DELETE,
  PLUGIN_DELETE_CONFIRM,
  PLUGIN_DELETED_DONE,
  PLUGIN_DISABLE,
  PLUGIN_DISABLED_DONE,
  PLUGIN_EMPTY,
  PLUGIN_ENABLE,
  PLUGIN_ENABLED_DONE,
  PLUGIN_MANIFEST_UNREADABLE,
  PLUGIN_NO_VERSIONS,
  PLUGIN_UPGRADE,
  PLUGIN_UPGRADE_ALL,
  PLUGIN_UPGRADE_HINT,
  PLUGIN_UPGRADED_DONE,
  PLUGIN_SAME_VERSION,
  PLUGIN_UPGRADE_UNSUPPORTED,
  pluginCurrentVersion,
  pluginOperationFailed,
  pluginOperationLogTitle,
  pluginLine,
  pluginManagementTitle,
  pluginMenuTitle,
  pluginUpgradeAborted,
  pluginUpgradeAllLogTitle,
  pluginUpgradeLine,
  pluginUpgradeSummary,
  pluginUnknownReason,
  PLUGIN_ASK_PRERELEASE,
  PLUGIN_PRERELEASE_ALL_CHANGED,
  PLUGIN_PRERELEASE_ROUND_CHANGED,
  PLUGIN_VERSION_CHANGED_DONE,
  pluginOnlyPrerelease,
  pluginPrereleaseDone,
  pluginPrereleaseOnlyCount,
  pluginVersionChange,
  pluginVersionTitle,
  profileArgsPrompt,
  profileArgsPromptNote,
  PROFILE_ARGS_CLEARED,
  profileArgsUpdated,
  profileDeleteConfirm,
  profileCreateFailed,
  profileCreateLogTitle,
  profileCreateUnsupported,
  profileMenuTitle,
  profileNameInvalid,
  profileNamePrompt,
  profileRenamePrompt,
  profileUnsupportedType,
  proxyOn,
  PROXY_OFF,
  QUIT,
  releaseFetchFailed,
  releaseMissing,
  releasePageTitle,
  RUN_ABORTED,
  runFailed,
  RUN_NO_PROFILE,
  RUN_NO_PROFILE_HINT,
  RUN_NO_SPACE,
  RUN_NO_SPACE_HINT,
  runProfileUnsupported,
  runSpaceNotFound,
  SPACE_CHANGE_VERSION,
  SPACE_CREATE,
  SPACE_DATA_SOURCE,
  SPACE_DATA_SOURCE_EMPTY,
  SPACE_DELETE,
  SPACE_DELETE_DEFAULT_BLOCKED,
  SPACE_DELETE_FAILED,
  SPACE_MARK_DEFAULT,
  SPACE_MARK_PINNED,
  SPACE_MENU_TITLE,
  SPACE_NAME_EMPTY,
  SPACE_NAME_INVALID,
  SPACE_PIN,
  SPACE_HEADING_PROFILE,
  SPACE_HEADING_SPACE,
  SPACE_RENAME,
  SPACE_RENAME_FAILED,
  SPACE_SET_DEFAULT,
  SPACE_UNSET_DEFAULT,
  SPACE_UNPIN,
  spaceConfigUnreadable,
  spaceConfigUnreadableCannotLaunch,
  spaceConfigUnreadableShort,
  spaceCreateFailed,
  spaceCreated,
  spaceDeleteConfirm,
  spaceMenuTitle,
  spaceNamePrompt,
  spaceNotBuilt,
  spaceRenamePrompt,
  TAG_CLONE,
  TAG_MARK_LOCAL,
  TAG_RELEASE,
  tagMenuTitle,
  UPDATE_NO_COMPARABLE,
  updateLatest,
  updateLatestShort,
  updateNewer,
  updateNewerShort,
  updateNoLocalVersion,
  VERSION_BUILD,
  VERSION_DELETE,
  VERSION_DELETE_BLOCKED,
  VERSION_DELETED,
  VERSION_DESKTOP_BUILD,
  VERSION_DESKTOP_NOT_READY,
  VERSION_MARK_NOT_BUILT,
  VERSION_MENU_TAGS,
  VERSION_MENU_TITLE,
  VERSION_REBUILD,
  versionBuildAborted,
  versionBuildFailed,
  versionBuildLogTitle,
  versionBuildMenuTitle,
  versionBuilt,
  versionDeleteConfirm,
  versionGone,
  versionMenuTitle,
} from './text.ts'
import { LogViews } from './logview.ts'
import { Pager } from './pager.ts'
import { Prompt, listCursor } from './prompt.ts'
import type { Cursor, ListEntry } from './prompt.ts'
import { HealthCheck } from './health.ts'
import { ProfileStore } from './profiles.ts'
import type { SpaceProfile } from './profiles.ts'
import { installSpecOf, PluginStore } from './plugins.ts'
import type { PluginEntry, PluginVersion } from './plugins.ts'
import { SpaceStore } from './space.ts'
import type { Space, SpaceConfig } from './space.ts'
import { StateStore } from './state.ts'
import { Terminal } from './terminal.ts'
import { versionOfTag } from './semver.ts'
import { VersionQuery } from './versions.ts'

/**
 * 「版本管理」里固定出现的那一项及其身份；本地版本接在它后面。
 *
 * 这一项原先在主菜单上，且曾拆成「看说明」与「拉下来」两项——两者都以同一个 tag 为对象，先选哪个
 * tag 都一样，分成两项只是让人先选一遍 tag、再回上一层重选一次。合成一项之后进入 tag 列表，选中
 * 某个 tag 才决定对它做什么。
 */
const VERSION_MENU: readonly ListEntry[] = [
  { label: VERSION_MENU_TAGS, key: 'menu:tags' },
]

/**
 * 某个 tag 上的两件事及其身份；顺序固定为克隆在前。
 *
 * 克隆是把 tag 变成可用版本的主用途，查阅说明是辅助，因此排在前面。
 */
const TAG_MENU: readonly ListEntry[] = [
  { label: TAG_CLONE, key: 'tag:clone' },
  { label: TAG_RELEASE, key: 'tag:release' },
]

/** 版本已在本地时的 tag 操作层：克隆那一项去掉，只剩查阅说明。 */
const TAG_MENU_CLONED: readonly ListEntry[] = [
  { label: TAG_RELEASE, key: 'tag:release' },
]

/**
 * 某版本桌面版构建的四项及其身份；顺序就是执行顺序。
 *
 * 各项的 `key` 直接就是传给 `runVersionDesktopBuild` 的模式，因此选中之后不必再把字符串转回联合。
 */
const BUILD_MENU: ReadonlyArray<ListEntry & { key: 'all' | 'app' | 'runtime' | 'electron' }> = [
  { label: BUILD_ALL, key: 'all' },
  { label: BUILD_APP, key: 'app' },
  { label: BUILD_RUNTIME, key: 'runtime' },
  { label: BUILD_ELECTRON, key: 'electron' },
]

/**
 * 克隆之后构建哪一部分。
 *
 * `key` 用 `build` 而不是桌面版那套里的 `runtime`：后者的 `runtime` 指
 * `prepare:primary-runtime`（下载 Python、Node、pnpm 等运行时），与这里的「构建本体」
 * （`pnpm install` + `pnpm run build`）不是一回事，同名会让人以为降级能直接复用那个分支。
 */
const CLONE_AFTER_MENU: ReadonlyArray<ListEntry & { key: 'build' | 'all' | 'none' }> = [
  { label: CLONE_BUILD_RUNTIME, key: 'build' },
  { label: CLONE_BUILD_ALL, key: 'all' },
  { label: CLONE_BUILD_NONE, key: 'none' },
]

/**
 * 一层菜单的生命周期结论。
 *
 * 三态而不是布尔：`false` 表示「连按两次 Ctrl+C，结束整个脚本」，`'toMain'` 表示「用户按了回主菜单
 * 的快捷键」，用途完全不同——前者要退出，后者要继续用。若挤进布尔，每层都得靠额外变量区分，
 * 而漏掉一层的代价是快捷键在那一层静默失效。
 */
type Flow = boolean | 'toMain'

/** 一次 tag 拉取的结果。 */
interface TagLoad {  /** tag 名列表；拉取失败时为空数组。 */
  tags: string[]
  /**
   * `-r` 路径要打印的版本检查结论。
   *
   * 主菜单不再有自己的区域，那两行并进了提示语（见 {@link mainMenuTitle}），因此这里只剩 `-r`
   * 这一条路径还在用完整句子打印。
   */
  directReport: string[]
  /**
   * 主菜单提示语括号里那一段版本结论；没有可说的内容时为 undefined。
   *
   * 与 {@link directReport} 分开：那句是给人慢慢读的完整句子，并进提示语的括号里放不下。
   */
  banner: string | undefined
  /**
   * 拉取失败的完整原因；成功时为 undefined。
   *
   * 菜单里只写「获取 tag 失败」，完整原因由调用方用 `console.log` 写进终端历史，用户往上翻即可
   * 看到全部内容。
   */
  failure?: string
}

/**
 * 版本管理：上游 tag 的阅读与克隆，以及本地版本的构建与删除。
 */
export class VersionController extends BeanHelper.BeanType {
  /**
   * 克隆并建好默认实例之后，主菜单应当把光标停在哪一项上。
   *
   * 是一次性信号：主菜单取走即清空。放在这里而不是返回值里，是因为克隆发生在 tag 子菜单那一层，
   * 而光标属于主菜单那一层——中间隔着两层菜单的返回值结构，为这一个用途把它们都改一遍不划算。
   */
  pendingLaunchKey: string | undefined

  /**
   * 取走 {@link pendingLaunchKey} 并清空。
   */
  markPendingLaunchKeyConsumed(): string | undefined {
    const key = this.pendingLaunchKey
    this.pendingLaunchKey = undefined
    return key
  }

  private readonly env = this.beanHelper.instance(Environment)

  private readonly local = this.beanHelper.instance(LocalOperations)

  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  private readonly desktop = this.beanHelper.instance(DesktopOperations)

  private readonly desktopState = this.beanHelper.instance(DesktopStateStore)

  private readonly stateStore = this.beanHelper.instance(StateStore)

  private readonly terminal = this.beanHelper.instance(Terminal)

  private readonly logViews = this.beanHelper.instance(LogViews)

  private readonly pager = this.beanHelper.instance(Pager)

  private readonly prompt = this.beanHelper.instance(Prompt)

  private readonly versionQuery = this.beanHelper.instance(VersionQuery)

  /**
   * 当前应当使用的代理地址；不用代理时为空串。
   *
   * 与 {@link applyProxy} 同一判据：跟随系统代理开关决定，地址取自 {@link resolveSystemProxy}。
   * 这里不读环境变量——那条路对已经启动的进程无效，详见 `base/fetch.ts` 的说明。
   */
  private async activeProxyUrl(): Promise<string> {
    if (!(await this.stateStore.followSystemProxy(isChinaTimeZone()))) return ''
    return resolveSystemProxy()?.url ?? ''
  }

  /**
   * 拉取上游 tag 并汇总启动时要报告的信息。
   *
   * 拉取失败不中断：只有「tag 列表」那一项需要它，其余功能全是本地操作，因网络问题把它们一起
   * 锁死没有意义。
   * @returns tag 名列表与待报告的行；拉取失败时列表为空数组，失败原因在报告里。
   */
  async loadTags(): Promise<TagLoad> {
    // 两条路径共用的结论只拼一次，避免同一句文案在两处各写一遍后走散。
    const verdict: string[] = []
    /** 主菜单提示语括号里的那一段；与 `verdict` 同一判据、只是措辞更短。 */
    let banner: string | undefined
    try {
      const tags = await listTags(await upstream(), await this.activeProxyUrl())
      const update = await this.versionQuery.checkUpdate(tags)
      // 版本号一律剥掉 `dsh-` 前缀再显示，与 tag 列表、本地版本目录名保持一致。
      if (update.latest === undefined) {
        verdict.push(UPDATE_NO_COMPARABLE)
      } else if (update.current === undefined) {
        verdict.push(updateNoLocalVersion(versionOfTag(update.latest)))
      } else if (update.newer) {
        verdict.push(updateNewer(update.current, versionOfTag(update.latest)))
        banner = updateNewerShort(update.current, versionOfTag(update.latest))
      } else {
        verdict.push(updateLatest(update.current, versionOfTag(update.latest)))
        banner = updateLatestShort(update.current)
      }
      return { tags, directReport: verdict, banner }
    } catch (error) {
      const failure = fetchTagsFailed(describeNetworkError(error))
      return { tags: [], directReport: [failure], banner: FETCH_TAGS_FAILED, failure }
    }
  }

  /**
   * 按屏显示某个 tag 的 release 正文，并处理它的三种结果。
   *
   * 「正在获取」先占住自有区域，让等待期间屏幕不是空的；正文到达后由分页器整体替换掉它。
   */
  private async showReleaseOf(tag: string): Promise<Flow> {
    this.terminal.writeLines([fetchingRelease(tag)])
    let body: string | undefined
    try {
      body = await releaseBodyOf(await upstream(), tag, await this.activeProxyUrl())
    } catch (error) {
      this.terminal.writeLines([releaseFetchFailed(error instanceof Error ? error.message : String(error))])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    if (body === undefined) {
      this.terminal.writeLines([releaseMissing(tag)])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    const outcome = await this.pager.pageThrough(releasePageTitle(tag), body)
    if (outcome === 'toMain') return 'toMain'
    return outcome === 'done'
  }

  /**
   * 把某个 tag 克隆到 `versions/`，并按预先的答复决定克隆后是否构建。
   */
  private async cloneTag(tag: string): Promise<Flow> {
    const version = versionOfTag(tag)
    const target = join(this.env.versionsRoot(), version)
    const stale = existsSync(target) && !await isCloneComplete(target)
    // 删残留失败时后面 `git clone` 会因目标已存在而失败，用户会看到一条明确的克隆错误——比在这里
    // 崩掉好。`force: true` 已经吞掉「不存在」，能抛出来的只有权限与占用。
    if (stale) {
      try {
        rmSync(target, { recursive: true, force: true })
      } catch {
        // 留着它，让克隆自己报错。
      }
    }
    if (!stale && existsSync(target)) {
      this.terminal.writeLines([cloneTargetExists(target)])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    const willCreateSpace = this.spaceStore.listSpaces().length === 0
    const mustBuild = willCreateSpace && (await this.env.listLocalVersions()).length === 0
    const cloneOptions = mustBuild
      ? CLONE_AFTER_MENU.filter(option => option.key !== 'none')
      : CLONE_AFTER_MENU
    const action = await this.prompt.askChoice(
      cloneBuildConfirm(version),
      cloneOptions,
      BACK_Q,
      true,
    )
    if (action.value === undefined) return action.toMain ? 'toMain' : !action.interrupted
    let mode = action.value.key
    const desktopWanted = mode === 'all'
    // `stale` 为真时目录已经被上面删掉了，此刻探 `apps/desktop` 必然不存在——那会把用户选的
    // 「构建本体和桌面版」静默降级成「构建本体」，还会补一句「这个版本不含桌面版」，而它其实只是
    // 还没克隆下来。`stale` 只可能出现在克隆被中断过的目录上，那种目录里的内容本来就不可信，
    // 因此这一步跳过检查、按用户的选择走；真没有 `apps/desktop` 时构建那一步会自己失败并说明。
    const desktopAvailable = stale || this.desktop.hasDesktop(target)
    if (desktopWanted && !desktopAvailable) mode = 'build'
    const globalHome = willCreateSpace && this.env.hasUserDshHome() ? this.env.userDshHome() : undefined
    let copyGlobal = false
    if (globalHome !== undefined) {
      const answer = await this.prompt.askConfirm(cloneCopyGlobalConfirm(globalHome))
      if (answer.value === undefined) return answer.toMain ? 'toMain' : !answer.interrupted
      copyGlobal = answer.value
    }
    const view = this.logViews.openLogView(cloneLogTitle(version))
    const cloned = await this.local.cloneTag(view, tag, version, target)
    if (cloned.kind !== 'ok') {
      // 清残留失败不改变结论：这一轮已经失败了，留个目录顶多让下次克隆自己报「已存在」。
      try {
        rmSync(target, { recursive: true, force: true })
      } catch {
        // 同上。
      }
      view.note(cloned.kind === 'aborted'
        ? cloneAborted(version)
        : cloneFailed(version, cloned.detail))
    } else if (desktopWanted && !desktopAvailable) {
      view.note(cloneNoDesktop(version))
    } else if (mode === 'none') {
      view.note(cloneDoneNoBuild(version))
    } else {
      view.note(cloneBuiltStart(version))
      const built = await this.local.buildVersion(view, target)
      view.note(built.kind === 'ok'
        ? versionBuilt(version)
        : built.kind === 'aborted'
          ? versionBuildAborted(version)
          : versionBuildFailed(version, built.detail))
      if (built.kind !== 'ok') {
        const failed = await view.close()
        if (failed === 'interrupted') return false
        return failed === 'toMain' ? 'toMain' : true
      }
    }
    if (cloned.kind === 'ok' && mode === 'all') {
      const closedClone = await view.close()
      if (closedClone === 'interrupted') return false
      const built = await this.runVersionDesktopBuild({ name: version, root: target, built: true }, 'all')
      if (built !== true) return built
    }
    const desktopReady = mode === 'all' && this.desktopState.isReady(version)
    const autoSpace = cloned.kind === 'ok' && willCreateSpace
      ? await this.spaceStore.createSpace(
        DEFAULT_SPACE_NAME,
        version,
        copyGlobal && globalHome !== undefined ? globalHome : undefined,
        desktopReady,
      )
      : false
    if (autoSpace) {
      await view.finish()
      this.terminal.writeLines([cloneAutoSpace(DEFAULT_SPACE_NAME, version)])
      this.pendingLaunchKey = desktopReady
        ? `desktop:${DEFAULT_SPACE_NAME}`
        : `launch:${DEFAULT_SPACE_NAME}:${DEFAULT_PROFILE_NAME}`
      return 'toMain'
    }
    const outcome = await view.close()
    return outcome === 'toMain' ? 'toMain' : true
  }

  /**
   * 某个 tag 的子菜单：克隆它，或读它的 release 说明。
   *
   * 判据与 tag 列表上的「本地已存在」标记同源（目录名比对 `versionOfTag`），两处不会出现
   * 「列表标了、进来还能克隆」。
   */
  private async manageTag(tag: string): Promise<Flow> {
    const cursor = listCursor()
    for (;;) {
      this.terminal.clearLines()
      // 每轮重取：刚在本层克隆完就退回来的话，这一项必须立刻消失。
      const local = (await this.env.listLocalVersions()).some(version => version.name === versionOfTag(tag))
      const entries = local ? TAG_MENU_CLONED : TAG_MENU
      const picked = await this.prompt.askChoice(tagMenuTitle(versionOfTag(tag)), entries, BACK_Q, true, undefined, cursor)
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const key = picked.value.key
      if (key === 'tag:clone') {
        const flow = await this.cloneTag(tag)
        if (flow !== true) return flow
        continue
      }
      if (key !== 'tag:release') continue
      const flow = await this.showReleaseOf(tag)
      if (flow !== true) return flow
    }
  }

  /**
   * 「版本管理」第一项：列出 tag，选中后进入该 tag 的子菜单。
   *
   * 一次列出全部 tag 而不是先问「是否列出更早的」：那个询问要在菜单刚结束时就敲一个字符，
   * 而用户手指还停在键盘上、先敲的字符会落在下一个组件首次渲染之前被库当作 stale data
   * 丢弃（`create-prompt.js` 注释写明 "silently discarded"），表现为「输入一次没反应」。
   */
  async tagList(tags: string[]): Promise<Flow> {
    if (tags.length === 0) {
      this.terminal.writeLines([NO_TAGS])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    // 从子菜单退回时把光标放回刚才那个 tag：看完一个 tag 的说明再回来接着看下一个是常态。
    const cursor = listCursor()
    for (;;) {
      this.terminal.clearLines()
      // 每轮重取一次本地版本名：刚在这一层克隆完退回列表时，那个 tag 必须立刻带上标记。批量取一次再比对，
      // 不按 tag 个数逐个探目录——tag 有几十个，逐个 `existsSync` 是几十次系统调用换一个布尔值。
      const local = new Set((await this.env.listLocalVersions()).map(version => version.name))
      const entries = tags.map((tag) => {
        // 显示用剥掉前缀的版本号，身份仍用完整 tag——克隆时 `git clone --branch` 要的就是它。
        const label = versionOfTag(tag)
        return { label: local.has(label) ? `${label}（${TAG_MARK_LOCAL}）` : label, key: tag }
      })
      const picked = await this.prompt.askChoice(PICK_TAG, entries, BACK_Q, true, undefined, cursor)
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const flow = await this.manageTag(picked.value.key)
      if (flow !== true) return flow
    }
  }

  /**
   * 本地版本的一行描述，只在需要时标注「未构建」与「桌面版未构建」。
   *
   * 不再标注「当前 current」：实例体系下每个版本被哪些实例绑着才是用户关心的，而那件事显示在「实例
   * 管理」那边，版本这边只说明它自己能不能跑。
   */
  describeLocalVersion(version: LocalVersion): string {
    const marks: string[] = []
    if (!version.built) marks.push(VERSION_MARK_NOT_BUILT)
    // 只对带桌面版的版本标注：没有 apps/desktop 的版本与桌面版无关，标「桌面版未构建」会让人以为它本该有。
    // 就绪时不加标记，理由见 `VERSION_DESKTOP_NOT_READY` 的说明。
    if (this.desktop.hasDesktop(version.root) && !this.desktopState.isReady(version.name)) {
      marks.push(VERSION_DESKTOP_NOT_READY)
    }
    return marks.length === 0 ? version.name : `${version.name}（${marks.join(' · ')}）`
  }

  /**
   * 某个本地版本的子菜单：构建或重新构建、桌面版构建、删除。
   *
   * 构建项按该版本是否构建过换名字与动作：没构建过的是「构建」，只装依赖再构建；构建过的是
   * 「重新构建」，先 `clean` 再构建，免得旧产物留在这次的输出里。菜单文字与实际动作必须一致——
   * 显示「构建」却偷偷清了一次，或显示「重新构建」却不清，用户从日志里会对不上。
   *
   * 桌面版构建只在带 `apps/desktop` 的版本上出现：老版本里根本没有那套东西，给一个点进去只能看报错
   * 的入口，等于让用户自己发现这台机器上不行。
   *
   * 删除放在这里而不是主菜单：删的是一个具体版本，得先选中它才谈得上删。
   */
  private async manageVersion(chosen: LocalVersion): Promise<Flow> {
    // 构建失败后按 q 会回到本层，那时光标留在原处。
    const cursor = listCursor()
    for (;;) {
      this.terminal.clearLines()
      const hasDesktop = this.desktop.hasDesktop(chosen.root)
      // 身份用动作而不是显示文字：「构建」与「重新构建」是同一个动作的两个名字，版本被构建过之后
      // 那个名字会变，但用户选中的仍是「构建这个版本」这件事。
      const entries: ListEntry[] = [
        { label: chosen.built ? VERSION_REBUILD : VERSION_BUILD, key: 'build' },
        ...(hasDesktop ? [{ label: VERSION_DESKTOP_BUILD, key: 'desktopBuild' }] : []),
        { label: VERSION_DELETE, key: 'delete' },
      ]
      const picked = await this.prompt.askChoice(versionMenuTitle(chosen.name), entries, BACK_Q, true, undefined, cursor)
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const action = picked.value.key
      if (action === 'build') {
        const label = chosen.built ? VERSION_REBUILD : VERSION_BUILD
        const view = this.logViews.openLogView(versionBuildLogTitle(label, chosen.name))
        const outcome = chosen.built
          ? await this.local.rebuildVersion(view, chosen.root)
          : await this.local.buildVersion(view, chosen.root)
        view.note(outcome.kind === 'ok'
          ? versionBuilt(chosen.name)
          : outcome.kind === 'aborted'
            ? versionBuildAborted(chosen.name)
            : versionBuildFailed(chosen.name, outcome.detail))
        // 结果不论成败都留在日志界面：失败原因就在刚跑完的那几行里，按 q 才回菜单。
        const closed = await view.close()
        return closed === 'toMain' ? 'toMain' : closed !== 'interrupted'
      }
      if (action === 'desktopBuild') {
        const flow = await this.desktopBuildMenu(chosen)
        if (flow !== true) return flow
        continue
      }
      if (action !== 'delete') continue
      // 走到这里就是「删除」。
      const bound = this.spaceStore.spacesUsingVersion(chosen.name)
      if (bound.length > 0) {
        this.terminal.clearLines()
        this.terminal.writeLines([VERSION_DELETE_BLOCKED, ...bound])
        const blocked = await this.prompt.waitEnter(BACK_ENTER)
        return blocked.toMain ? 'toMain' : !blocked.interrupted
      }
      const confirmed = await this.prompt.askConfirm(versionDeleteConfirm(chosen.name))
      if (confirmed.value === undefined) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
      if (!confirmed.value) continue
      // 先把「删除中」画上去再删：整棵版本目录含依赖与产物，同步删除期间事件循环被占住、屏幕上一个字
      // 都不会动，不写这一行就是一片空白。（`writeLines` 自己会擦掉上一帧，不必先 `clearLines`。）
      this.terminal.writeLines([DELETE_IN_PROGRESS])
      if (this.local.removeVersion(chosen)) {
        // 版本目录没了，它那条桌面版就绪记录也失去了指代对象，留着只会成为永远对不上的一条。
        await this.desktopState.forget(chosen.name)
        this.terminal.writeLines([VERSION_DELETED])
      } else {
        this.terminal.writeLines([versionGone(chosen.name)])
      }
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
  }

  /**
   * 某版本的桌面版构建入口。未就绪时直接跑全流程，不进菜单。
   */
  private async desktopBuildMenu(version: LocalVersion): Promise<Flow> {
    /** 要跑哪一步；未就绪时无需询问。 */
    let mode: 'all' | 'app' | 'runtime' | 'electron' = 'all'
    if (this.desktopState.isReady(version.name)) {
      this.terminal.clearLines()
      const picked = await this.prompt.askChoice(
        versionBuildMenuTitle(version.name),
        BUILD_MENU,
        BACK_Q,
        true,
      )
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      mode = picked.value.key
    }
    return await this.runVersionDesktopBuild(version, mode)
  }

  /**
   * 跑一次某版本的桌面版准备，全流程成功时把该版本记为已就绪。
   *
   * 代理提醒在这里判而不是在菜单里：它是「这次构建」的属性，与用户从哪个入口点进来无关。
   */
  async runVersionDesktopBuild(
    version: LocalVersion,
    mode: 'all' | 'app' | 'runtime' | 'electron',
  ): Promise<Flow> {
    const runner = this.logViews.openLogView(desktopBuildLogTitle(version.name))
    if (mode === 'all' && !(await this.stateStore.followSystemProxy(isChinaTimeZone()))) {
      runner.note(BUILD_NO_PROXY_HINT)
    }
    const started = await this.desktop.runBuildStep(runner, version.root, mode)
    const closed = await runner.close()
    if (closed === 'interrupted') return false
    // 只有全流程成功才算就绪：单步跑完各自都不构成可启动的完整状态。
    if (started.kind === 'ok' && mode === 'all') await this.desktopState.markReady(version.name)
    return closed === 'toMain' ? 'toMain' : true
  }

  /**
   * 「版本管理」：上游 tag 的入口在前，本地已有版本直接接在后面。
   *
   * 这一层不打印自己的标题，靠提示语表明位置；列表渲染在自有区域下方，多画一行标题会把列表挤下去。
   */
  async versionManagement(tags: string[]): Promise<Flow> {
    // 从下层返回时把光标放回原处：按身份找，找不到时退回上次的位置。
    const cursor = listCursor()
    for (;;) {
      const versions = await this.env.listLocalVersions()
      // 本地版本接在固定那一项之后。身份：固定项用功能号，本地版本用目录名（它的显示文字会带
      // 「未构建」「未就绪」标记，不能拿文字当身份）。版本对象随条目一起带上，选中后直接用。
      const entries: Array<ListEntry & { version?: LocalVersion }> = [
        ...VERSION_MENU,
        ...versions.map(entry => ({
          label: this.describeLocalVersion(entry),
          key: `version:${entry.name}`,
          version: entry,
        })),
      ]
      this.terminal.clearLines()
      // 在 tag 入口与本地版本之间画一条线：它们性质不同（一条的对象是上游 tag，一条是已在本地的
      // 目录），不给个分隔，本地版本看上去就像接着编号的第二个功能。线只在真有本地版本时画，否则它
      // 会与下面「返回」区的框线连成一片。
      const divider = versions.length > 0 ? [VERSION_MENU.length] : []
      const picked = await this.prompt.askChoice(VERSION_MENU_TITLE, entries, BACK_Q, true, divider, cursor)
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const chosen = picked.value.version
      if (chosen === undefined) {
        const flow = await this.tagList(tags)
        if (flow !== true) return flow
        continue
      }
      const flow = await this.manageVersion(chosen)
      if (flow !== true) return flow
    }
  }
}

/**
 * profile 操作：在某个实例里新建、改名、改参数、删除 profile。
 */
export class ProfileController extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  private readonly profileStore = this.beanHelper.instance(ProfileStore)

  private readonly pluginStore = this.beanHelper.instance(PluginStore)

  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  private readonly terminal = this.beanHelper.instance(Terminal)

  private readonly logViews = this.beanHelper.instance(LogViews)

  private readonly prompt = this.beanHelper.instance(Prompt)

  private readonly spaceController = this.beanHelper.instance(SpaceController)

  private readonly stateStore = this.beanHelper.instance(StateStore)

  private readonly desktop = this.beanHelper.instance(DesktopOperations)

  private readonly desktopState = this.beanHelper.instance(DesktopStateStore)

  /**
   * 修改一个 profile 的启动参数文本。
   *
   * 文本里自己写了 `--profile` 就拒绝：管理器启动时一定会自己发一个，两个会让 dsh 直接报错退出。
   */
  async changeProfileArgs(space: Space, profile: SpaceProfile): Promise<Flow> {
    const config = space.config
    if (config === undefined) return true
    // 这一项只对可启动的 profile 出现（见 manageProfile），因此这里不必再判一次。
    const suggested = profile.args
    // 说明另起两行画在输入框上方：并进提示语会让它超过终端宽度折行，续行没有缩进、看不出属于
    // 这条提示。
    this.terminal.clearLines()
    this.terminal.writeLines(profileArgsPromptNote(suggested))
    // 打开 `clearable`：启动参数没有「默认值」，清空就是清空，是一个有意义的终态。
    const typed = await this.prompt.askText(profileArgsPrompt(), () => undefined, true)
    // `:e` 与空输入同义，都是清空；`:q` 与 Ctrl+C 才是「不改动」。
    if (typed.value === undefined && !typed.cleared) return !typed.interrupted
    const text = typed.value ?? ''
    if (text === '') {
      // 本来就是空串时清空等于没改，不必再写一次配置。
      if (suggested === '') return true
      await this.spaceStore.setProfileArgs(space.name, config, profile.name, '')
      this.terminal.clearLines()
      this.terminal.writeLines([PROFILE_ARGS_CLEARED])
      const cleared = await this.prompt.waitEnter(BACK_ENTER)
      return cleared.toMain ? 'toMain' : !cleared.interrupted
    }
    if (this.spaceStore.argsTextHasProfileFlag(text)) {
      this.terminal.clearLines()
      this.terminal.writeLines([PROFILE_ARGS_FORBIDDEN])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    await this.spaceStore.setProfileArgs(space.name, config, profile.name, text)
    this.terminal.clearLines()
    this.terminal.writeLines([profileArgsUpdated(text)])
    const back = await this.prompt.waitEnter(BACK_ENTER)
    return back.toMain ? 'toMain' : !back.interrupted
  }

  /**
   * 给一个 profile 改名：搬目录、改配置里的键、同步 manifest 里的名字。
   *
   * 三件事一起做，缺一样就留下不一致：目录名是 dsh 认的 profile 身份、配置的键是管理器认的名字、
   * manifest 里的 `name` 是给人看的。搬目录用复制加删除（理由见 `profiles.ts`），因此这一步可能
   * 耗时；失败时配置一个字都不改。
   * @returns `flow` 为用户是否应当继续留在菜单里；`name` 为改成功后的新名字，未改动时为 undefined。
   */
  async renameExistingProfile(space: Space, profile: SpaceProfile): Promise<{ flow: Flow; name: string | undefined }> {
    const config = space.config
    if (config === undefined) return { flow: true, name: undefined }
    this.terminal.clearLines()
    const typed = await this.prompt.askText(profileRenamePrompt(profile.name), (text) => {
      if (text === profile.name) return undefined
      // 自己不算占用：改名的目标名正是它自己时要当成「没改」而不是「撞名」，下面按原值返回。
      const taken = Object.keys(config.profiles).filter(key => key !== profile.name)
      if (text === '') return PROFILE_NAME_EMPTY
      if (!this.profileStore.profileNameAvailable(space.name, text, taken)) {
        return profileNameInvalid(BUILTIN_PROFILE_NAMES)
      }
      return undefined
    })
    // 取消（Esc／两次 Ctrl+C）：留在 profile 管理，与「什么都没做」一致。
    if (typed.value === undefined) return { flow: !typed.interrupted, name: undefined }
    const name = typed.value
    if (name === profile.name) return { flow: true, name: undefined }
    // 目录可能还没被 dsh 建出来（默认的那个 web 在首次启动前就是如此），此时没有目录要搬。
    const moved = profile.onDisk ? await this.profileStore.renameProfileDir(space.name, profile.name, name) : true
    if (!moved) {
      // 改名失败是用户必须知道的：目录没动，名字还是旧的，不说明的话下一轮列表里仍是旧名，像按了没反应。
      this.terminal.clearLines()
      this.terminal.writeLines([PROFILE_RENAME_FAILED])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return { flow: back.toMain ? 'toMain' : !back.interrupted, name: undefined }
    }
    // 目录已经搬好，再改配置里的键。写盘失败时把目录改回去：此时磁盘的读写、权限、空间刚刚都验证过
    // （`renameProfileDir` 走通了同样的复制与删除），回滚大概率成功；即使回滚也失败，留下的仍是
    // 「目录新名 + 配置旧名」——与不回滚时完全一样，因此这一步只可能改善结果、不会更糟。
    //
    // 回滚失败时不告诉用户「哪个目录没改回去、要手动修哪一处」：目录名与配置键是两份内部数据，
    // 这层关系不该让用户知道，说出去他也没法处置。统一按「没改成」报告，下一轮列表照常重画。
    try {
      await this.spaceStore.renameProfileKey(space.name, config, profile.name, name)
    } catch {
      if (profile.onDisk) await this.profileStore.renameProfileDir(space.name, name, profile.name)
      this.terminal.clearLines()
      this.terminal.writeLines([PROFILE_RENAME_ROLLED_BACK])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return { flow: back.toMain ? 'toMain' : !back.interrupted, name: undefined }
    }
    // 直接回 profile 管理，不写结论也不等回车：下一轮的列表里就是新名字。
    return { flow: true, name }
  }

  /**
   * 删除一个 profile：目录与配置一起删掉。目录本来就不存在时（还没被 dsh 建出来）只删配置。
   */
  async deleteProfile(space: Space, profile: SpaceProfile): Promise<Flow> {
    const config = space.config
    if (config === undefined) return true
    if (profile.isDefault) {
      this.terminal.clearLines()
      this.terminal.writeLines([PROFILE_DELETE_DEFAULT_BLOCKED])
      const blocked = await this.prompt.waitEnter(BACK_ENTER)
      return blocked.toMain ? 'toMain' : !blocked.interrupted
    }
    const confirmed = await this.prompt.askConfirm(profileDeleteConfirm(space.name, profile.name))
    if (confirmed.value === undefined) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
    if (!confirmed.value) return true
    // 先画「删除中」：profile 目录里有它装的插件与依赖，同步删除期间屏幕不会有任何动静。
    // `writeLines` 自己会擦掉上一帧，不必先 `clearLines`。
    this.terminal.writeLines([DELETE_IN_PROGRESS])
    const removed = this.profileStore.removeProfileDir(space.name, profile.name)
    if (!removed) {
      this.terminal.writeLines([PROFILE_DELETE_FAILED])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    await this.spaceStore.removeProfile(space.name, config, profile.name)
    // 直接回 profile 管理，不等回车：那个 profile 已经不在列表里了，这就是确认。
    return true
  }

  /**
   * 在一个实例里新建一个 profile。
   *
   * 名字必须是自定义名（内置名被 dsh 保留），目录由 **dsh 自己**建：管理器发
   * `--profile <名> --from-default-profile web --help`，`--help` 让它建完就退出、不起服务。
   * 管理器因此一个字节都不写 dsh 的目录格式。
   *
   * 绑定版本没有这个参数时**不给输名字的机会**：输完再失败是白输一次。这一项仍然显示在列表里、
   * 选中才报错——把它藏起来会让用户以为管理器坏了，说明原因才能让人知道换个版本绑就好了。
   */
  async createNewProfile(space: Space): Promise<Flow> {
    const config = space.config
    if (config === undefined) return true
    const versionRoot = join(this.env.versionsRoot(), config.version)
    const home = this.spaceStore.spaceDataOf(space.name)
    if (!this.profileStore.supportsFromDefaultProfile(versionRoot, home)) {
      this.terminal.clearLines()
      this.terminal.writeLines([profileCreateUnsupported(space.name, config.version)])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    this.terminal.clearLines()
    const typed = await this.prompt.askText(profileNamePrompt(), (text) => {
      if (text === '') return PROFILE_NAME_EMPTY
      if (!this.profileStore.profileNameAvailable(space.name, text, Object.keys(config.profiles))) {
        return profileNameInvalid(BUILTIN_PROFILE_NAMES)
      }
      return undefined
    })
    if (typed.value === undefined) return !typed.interrupted
    const name = typed.value
    // 先画「创建中」：要起一个 dsh 子进程，它装依赖、写目录，期间屏幕本来是空的。
    this.terminal.clearLines()
    this.terminal.writeLines([PROFILE_CREATE_IN_PROGRESS])
    // 成功时只有一行结论，不必把 dsh 的输出摊在屏幕上：用 captureRunner 收着，失败时才回放。
    const runner = captureRunner()
    const created = await this.profileStore.createProfile(runner, versionRoot, home, name)
    if (!created) {
      // 入口文件不存在时根本没跑子进程、没有输出可回放，此时弹一个空界面只会让人以为界面坏了。
      const captured = runner.output().trimEnd()
      if (captured !== '') {
        const view = this.logViews.openLogView(profileCreateLogTitle(space.name, name))
        view.note(captured)
        const closed = await view.close()
        if (closed === 'toMain') return 'toMain'
        if (closed === 'interrupted') return false
      }
      this.terminal.clearLines()
      this.terminal.writeLines([profileCreateFailed(name)])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    // 建完落进配置：不落盘的话它只存在于磁盘，删掉目录后配置与磁盘又对不上。
    // 参数留空：端口在启动时按实际占用挑选（见 `local.ts` 的 `prepareLaunch`）。
    await this.spaceStore.setProfileArgs(space.name, config, name, '')
    // 直接回 profile 管理，不等回车：下一轮的列表里就有这个新 profile。
    return true
  }

  /**
   * 一个 profile 在列表里的一行描述。
   *
   * 只标注用户从名字上看不出来的那两件事：它能不能从这里启动、是不是默认启动的。
   * @param showDefault 只有默认实例的默认目标才有意义——`-r` 不带 `-t` 时取的就是默认实例的那一个；
   *   非默认实例上的这个标记既不影响任何事，也无法通过 `-r` 生效。
   */
  describeProfile(profile: SpaceProfile, showDefault: boolean): string {
    const marks: string[] = []
    if (showDefault && profile.isDefault) marks.push(PROFILE_MARK_DEFAULT)
    if (!profile.launchable) marks.push(PROFILE_MARK_NOT_LAUNCHABLE)
    return marks.length === 0 ? profile.name : `${profile.name}（${marks.join(' · ')}）`
  }

  /**
   * 某个 profile 的操作层。
   *
   * 给什么项目由「能不能启动」与「是不是内置名」共同决定：
   *
   * - **内置名不给改名、不给删除**：它们的名字被 dsh 保留（`--from-default-profile` 会拒绝内置名当
   *   目标），而且 dsh 的 `normalizeShippedProfile` 按目录名匹配内置模板，把别的 profile 改成内置名
   *   会被静默改写 bundles。`web` 也不可删——它是每个实例的起点。
   * - **不能启动的不给「修改启动参数」与「设为默认启动」**：管理器从不启动它们，那条参数永远不生效，
   *   给出来只会让用户以为改了有用。这类 profile 在界面上只留一行说明，不给 `-r` 示例——那会把一个不受支持的用法写成推荐路径。
   */
  async manageProfile(space: Space, initialName: string): Promise<Flow> {
    // 改参数或设为默认之后重画时，光标留在原处。
    const cursor = listCursor()
    // 当前 profile 名单独记：本层能把它改名，改完之后的下一轮必须按新名字查找，否则 `find` 返回
    // undefined，整层直接退出去。
    let profileName = initialName
    for (;;) {
      // 每一轮都按名字重新读一遍实例与 profile：这一层所做的每件事（改参数、改名、设为默认）都会写
      // 配置，手里那份对象在第一次写之后就已经过期了。拿过期对象去算列表，会出现「改名后新旧两个名字
      // 同时列出」这种自相矛盾的状态。
      const current = this.spaceStore.spaceByName(space.name)
      const config = current?.config
      if (current === undefined || config === undefined) return true
      const profiles = this.profileStore.listSpaceProfiles(current.name, config)
      const profile = profiles.find(entry => entry.name === profileName)
      if (profile === undefined) return true
      const builtin = BUILTIN_PROFILE_NAMES.includes(profile.name)
      // 每一项同时带文案与动作号：分支按动作号判断，不按文案判断。按文案判断等于让显示文字承担
      // 控制流，改一个字就会改行为，而这种改动从类型上完全看不出来。
      const choices: ListEntry[] = []
      if (profile.launchable) {
        // 启动排在第一位：进这一层最常做的事就是把它跑起来，而它现在也是唯一的启动入口——
        // 实例菜单里选中 profile 进的是这一层，不再是「选中即启动」。
        choices.push({ label: LAUNCH, key: 'launch' })
        // 「设为默认启动」只给默认实例：那个标记是给 `-r` 用的，非默认实例上它不影响任何事。
        if (config.isDefault) {
          choices.push({
            label: profile.isDefault ? PROFILE_ALREADY_DEFAULT : PROFILE_SET_DEFAULT,
            key: profile.isDefault ? 'none' : 'setDefault',
          })
        }
        // 插件管理对每个 profile 都给：插件就装在这个 profile 的目录里，与它能不能启动、是不是内置名无关。
        choices.push({ label: PROFILE_PLUGINS, key: 'plugins' })
        choices.push({ label: PROFILE_EDIT_ARGS, key: 'editArgs' })
        if (!builtin) choices.push({ label: PROFILE_RENAME, key: 'rename' })
        if (!builtin) choices.push({ label: PROFILE_DELETE, key: 'delete' })
      } else {
        choices.push({ label: PROFILE_PLUGINS, key: 'plugins' })
        if (!builtin) choices.push({ label: PROFILE_RENAME, key: 'rename' })
        if (!builtin) choices.push({ label: PROFILE_DELETE, key: 'delete' })
      }
      this.terminal.clearLines()
      // 内置且不可启动的类型（headless / acp / sdk / sdk-minimal）说明一句：它们只留一个「插件管理」，
      // 不进这个说明就等于让用户自己猜为什么这里少了那么多项。
      // 只标负面状态：可启动是常态，标出来等于每一项都挂一个「正常」标签；不可启动才是需要说明的。
      const marks = profile.launchable ? [] : [PROFILE_MARK_NOT_LAUNCHABLE]
      if (!profile.launchable && builtin) this.terminal.writeLines([profileUnsupportedType(profile.name)])
      const picked = await this.prompt.askChoice(
        profileMenuTitle(current.name, profile.name, marks),
        choices,
        BACK_Q,
        true,
        undefined,
        cursor,
      )
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const action = picked.value.key
      if (action === 'launch') {
        // 启动是「离开这一层去跑东西」，与启动参数、改名那些「改完就地重画」不同：跑完子进程回到这里
        // 已是新的一轮，`cursor` 会记着刚才选的是哪一项。
        const flow = await this.spaceController.launchProfile(current, profile.name)
        if (flow !== true) return flow
        continue
      }
      if (action === 'editArgs') {
        const flow = await this.changeProfileArgs(current, profile)
        if (flow !== true) return flow
        continue
      }
      if (action === 'rename') {
        const renamed = await this.renameExistingProfile(current, profile)
        if (renamed.flow !== true) return renamed.flow
        // 改成功时按新名字继续留在这一层：下一轮的标题与列表里就是新名字。
        if (renamed.name !== undefined) profileName = renamed.name
        continue
      }
      if (action === 'setDefault') {
        await this.spaceStore.setDefaultProfile(current.name, config, profile.name)
        continue
      }
      if (action === 'delete') {
        const flow = await this.deleteProfile(current, profile)
        if (flow !== true) return flow
        return true
      }
      if (action === 'plugins') {
        // 插件属于这个 profile 自己的目录，因此这里把 profile 名一路带下去，不必再问要管哪个。
        const flow = await this.pluginManagement(current, profile.name)
        if (flow !== true) return flow
        continue
      }
      // 剩下的是「已是默认启动」：选它没有动作，重画一轮即可。
    }
  }

  /**
   * 某个 profile 的插件列表：一次升级全部 → 分割线 → 每个插件一行。
   *
   * 插件按来源分三类能力：启用状态永远可改；改版本要有「有哪些版本」可列（npm 问 registry、tgz 扫
   * 同目录）；升级要能知道上游有没有更新的版本。不给做不到的项，比点进去再报错更省事。
   */
  async pluginManagement(space: Space, profileName: string): Promise<Flow> {
    // 插件操作要用绑定版本自己的 dsh：PATH 上不一定有 `dsh`，而这棵树里每个版本都有自己的入口。
    const config = space.config
    if (config === undefined) return true
    const versionRoot = join(this.env.versionsRoot(), config.version)
    const cursor = listCursor()
    for (;;) {
      // 只读一次 `package.json`：`listPlugins` 自己会读，读不出来时它就是空数组，那时再判一次是
      // 「manifest 坏了」还是「真没插件」——不坏时不必多读一遍。
      const plugins = this.pluginStore.listPlugins(space.name, profileName)
      if (plugins.length === 0 && this.pluginStore.readManifest(space.name, profileName) === undefined) {
        this.terminal.clearLines()
        this.terminal.writeLines([PLUGIN_MANIFEST_UNREADABLE])
        const back = await this.prompt.waitEnter(BACK_ENTER)
        return back.toMain ? 'toMain' : !back.interrupted
      }
      if (plugins.length === 0) {
        this.terminal.clearLines()
        this.terminal.writeLines([PLUGIN_EMPTY])
        const back = await this.prompt.waitEnter(BACK_ENTER)
        return back.toMain ? 'toMain' : !back.interrupted
      }
      // 身份：固定项用功能号，插件用包名——插件行的文字带着版本与启用状态，会变。
      // 插件对象随条目一起带上，选中后直接用。
      const entries: Array<ListEntry & { plugin?: PluginEntry }> = [
        { label: PLUGIN_UPGRADE_ALL, key: 'upgradeAll' },
        ...plugins.map(entry => ({ label: pluginLine(entry), key: `plugin:${entry.name}`, plugin: entry })),
      ]
      this.terminal.clearLines()
      const picked = await this.prompt.askChoice(
        pluginManagementTitle(profileName),
        entries,
        BACK_Q,
        true,
        [1],
        cursor,
      )
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      if (picked.value.key === 'upgradeAll') {
        const flow = await this.upgradeAllPlugins(space.name, profileName, versionRoot, plugins)
        if (flow !== true) return flow
        continue
      }
      const chosen = picked.value.plugin
      if (chosen === undefined) continue
      const flow = await this.managePlugin(space.name, profileName, versionRoot, chosen)
      if (flow !== true) return flow
    }
  }

  /**
   * 单个插件的操作层。
   *
   * 用传进来的 `entry` 只定「管哪个包」，每一轮的状态都重新读一遍：改版本与升级都会写 manifest。
   */
  private async managePlugin(
    spaceName: string,
    profileName: string,
    versionRoot: string,
    entry: PluginEntry,
  ): Promise<Flow> {
    const cursor = listCursor()
    for (;;) {
      // 每轮重读这一个插件：改版本与升级都会改 manifest 里的 spec 与已装版本，手里那份在第一次写之后
      // 就过期了。用过期的 `version` 去比「有没有新版」，会把已经升上去的版本再升一次。
      const current = this.pluginStore.listPlugins(spaceName, profileName).find(one => one.name === entry.name)
      // 插件已经不在了（在别处被删掉）：直接回上一层，不画一个指向空对象的菜单。
      if (current === undefined) return true
      const canChangeVersion = current.source === 'npm' || current.source === 'fileTgz'
      // 只有 github 源有「升级插件」：它的上游永远是最新提交，没有版本列表可选，只能问「有没有新的」。
      // npm 与 tgz 源的版本可以从列表里挑，用「修改版本」就够了，再给一个升级入口是重复的。
      const canUpgrade = current.source === 'github'
      const entries: ListEntry[] = [
        { label: current.enabled ? PLUGIN_DISABLE : PLUGIN_ENABLE, key: 'toggle' },
        ...(canChangeVersion ? [{ label: PLUGIN_CHANGE_VERSION, key: 'changeVersion' }] : []),
        ...(canUpgrade ? [{ label: PLUGIN_UPGRADE, key: 'upgrade' }] : []),
        { label: PLUGIN_DELETE, key: 'delete' },
      ]
      this.terminal.clearLines()
      const picked = await this.prompt.askChoice(
        pluginMenuTitle(profileName, current.name),
        entries,
        BACK_Q,
        true,
        undefined,
        cursor,
      )
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const action = picked.value.key
      if (action === 'toggle') {
        const enabled = !current.enabled
        // 写入失败只有一个原因：manifest 读不出来。这时要说明一句——静默退回上一级会让用户以为
        // 自己按错了，而实际是什么都没发生。
        const wrote = await this.pluginStore.setEnabled(spaceName, profileName, current.name, enabled)
        const done = enabled ? PLUGIN_ENABLED_DONE : PLUGIN_DISABLED_DONE
        this.terminal.clearLines()
        this.terminal.writeLines([wrote ? done : PLUGIN_MANIFEST_UNREADABLE])
        const back = await this.prompt.waitEnter(BACK_ENTER)
        return back.toMain ? 'toMain' : !back.interrupted
      }
      if (action === 'changeVersion') {
        const flow = await this.changePluginVersion(spaceName, profileName, versionRoot, current)
        if (flow !== true) return flow
        continue
      }
      if (action === 'upgrade') {
        const flow = await this.upgradeOnePlugin(spaceName, profileName, versionRoot, current)
        if (flow !== true) return flow
        continue
      }
      // 剩下是删除。
      const confirmed = await this.prompt.askConfirm(PLUGIN_DELETE_CONFIRM)
      if (confirmed.value === undefined) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
      if (!confirmed.value) continue
      // 只管发一条 `remove`：`dependencies` 与 `node_modules` 由 pnpm 清，`dsh.profile.bundles` 由 dsh
      // 自己在 pnpm 成功后对账——它会把「已不在 dependencies 里」的项过滤掉，模板自带的项则保留
      // （`plugin-manager` 的 `reconcile()`）。这里再改一次是重复的，而且会与它的规则打架。
      const view = this.logViews.openLogView(pluginOperationLogTitle(current.name))
      const outcome = await this.pluginStore.runPlugin(view, versionRoot, spaceName, profileName, ['remove', current.name])
      view.note(outcome.kind === 'ok' ? PLUGIN_DELETED_DONE : pluginOperationFailed(outcome.detail))
      const closed = await view.close()
      return closed === 'toMain' ? 'toMain' : closed !== 'interrupted'
    }
  }

  /**
   * 让用户从一个插件的可选版本里挑一个。
   *
   * 装与改分开：这里只改 `dependencies` 里的值，接着跑一次安装让它生效，两者共用一次日志界面。
   */
  private async changePluginVersion(
    spaceName: string,
    profileName: string,
    versionRoot: string,
    entry: PluginEntry,
  ): Promise<Flow> {
    const versions = this.pluginStore.availableVersions(spaceName, profileName, entry)
    if (versions.length === 0) {
      this.terminal.clearLines()
      this.terminal.writeLines([PLUGIN_NO_VERSIONS])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    // 版本号的文字带「当前」标记，让人知道现在装的是哪一个；身份仍是版本号本身。
    // 版本对象随条目一起带上，选中后直接用。
    const entries: Array<ListEntry & { one?: PluginVersion }> = versions.map(one => ({
      label: one.version === entry.version ? pluginCurrentVersion(one.version) : one.version,
      key: one.version,
      one,
    }))
    this.terminal.clearLines()
    // 首次进入停在已装的版本上：改版本的人几乎总是从「现在装的是哪个」出发。
    const picked = await this.prompt.askChoice(
      pluginVersionTitle(profileName, entry.name),
      entries,
      BACK_Q,
      true,
      undefined,
      listCursor(entry.version),
    )
    if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
    const chosen = picked.value.one
    if (chosen === undefined) return true
    if (chosen.version === entry.version) {
      this.terminal.clearLines()
      this.terminal.writeLines([PLUGIN_SAME_VERSION])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    const view = this.logViews.openLogView(pluginOperationLogTitle(entry.name))
    view.note(PLUGIN_UPGRADE_HINT)
    view.note(pluginVersionChange(entry.version, chosen.version))
    const outcome = await this.pluginStore.runPlugin(view, versionRoot, spaceName, profileName, ['add', installSpecOf(entry, chosen.spec)])
    view.note(outcome.kind === 'ok' ? PLUGIN_VERSION_CHANGED_DONE : pluginOperationFailed(outcome.detail))
    const closed = await view.close()
    return closed === 'toMain' ? 'toMain' : closed !== 'interrupted'
  }

  private async upgradeOnePlugin(
    spaceName: string,
    profileName: string,
    versionRoot: string,
    entry: PluginEntry,
  ): Promise<Flow> {
    // 查版本要跑一次 pnpm 或一次网络请求，耗时一两秒；不先给提示，屏幕看起来像卡死。
    this.terminal.clearLines()
    this.terminal.writeLines([PLUGIN_CHECKING_UPSTREAM])
    const target = await this.pluginStore.latestVersion(spaceName, profileName, entry, await this.pluginStore.readProxySettings())
    if (target.kind === 'unknown') {
      this.terminal.clearLines()
      this.terminal.writeLines([pluginUnknownReason(entry.source)])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    if (target.kind === 'latest') {
      this.terminal.clearLines()
      this.terminal.writeLines([PLUGIN_ALREADY_LATEST])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    // 只能升到预发布版：稳定版用户不该被一次升级悄悄带到 rc 上，问一句。
    if (target.kind === 'prerelease') {
      this.terminal.clearLines()
      this.terminal.writeLines([pluginOnlyPrerelease(target.version)])
      const confirmed = await this.prompt.askConfirm(PLUGIN_ASK_PRERELEASE)
      if (confirmed.value !== true) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
    }
    const view = this.logViews.openLogView(pluginOperationLogTitle(entry.name))
    view.note(PLUGIN_UPGRADE_HINT)
    view.note(pluginVersionChange(entry.version, target.version))
    const outcome = await this.pluginStore.runPlugin(view, versionRoot, spaceName, profileName, ['add', installSpecOf(entry, target.spec)])
    view.note(outcome.kind === 'ok' ? PLUGIN_UPGRADED_DONE : pluginOperationFailed(outcome.detail))
    const closed = await view.close()
    return closed === 'toMain' ? 'toMain' : closed !== 'interrupted'
  }

  /**
   * 一次升级全部插件。
   *
   * 逐个装而不合并成一条 `add a b c`：合并之后失败无法归因到具体某个包，而用户需要知道是哪一个。
   */
  private async upgradeAllPlugins(
    spaceName: string,
    profileName: string,
    versionRoot: string,
    plugins: readonly PluginEntry[],
  ): Promise<Flow> {
    const view = this.logViews.openLogView(pluginUpgradeAllLogTitle(profileName))
    view.note(PLUGIN_UPGRADE_HINT)
    let upgraded = 0
    let failed = 0
    let latest = 0
    let skipped = 0
    // 只能升到预发布版的插件先跳过，等这一轮全部走完再一起问：混在循环里问，会把用户从「等结果」
    // 拽进逐个决策，而这时还不知道其它插件升得怎么样。
    const prereleaseOnly: PluginEntry[] = []
    // 代理配置在循环外算一次：`resolveSystemProxy` 在 Windows 上要起一次 `reg query`（实测 57 毫秒），
    // 而这三个值在一轮升级里不会变。逐个插件重读的话，二十个 github 源插件就是白等一秒多。
    const settings = await this.pluginStore.readProxySettings()
    for (const entry of plugins) {
      if (entry.source !== 'npm' && entry.source !== 'github' && entry.source !== 'fileTgz') {
        skipped += 1
        view.note(pluginUpgradeLine(entry.name, PLUGIN_UPGRADE_UNSUPPORTED))
        continue
      }
      // 查上游版本要跑 pnpm 或一次网络请求，日志里先写一行，否则这段空档看不出在做什么。
      view.note(pluginUpgradeLine(entry.name, PLUGIN_CHECKING_UPSTREAM))
      const target = await this.pluginStore.latestVersion(spaceName, profileName, entry, settings)
      if (target.kind === 'unknown') {
        skipped += 1
        view.note(pluginUpgradeLine(entry.name, pluginUnknownReason(entry.source)))
        continue
      }
      if (target.kind === 'latest') {
        latest += 1
        view.note(pluginUpgradeLine(entry.name, PLUGIN_ALREADY_LATEST))
        continue
      }
      if (target.kind === 'prerelease') {
        prereleaseOnly.push(entry)
        view.note(pluginUpgradeLine(entry.name, target.version))
        continue
      }
      view.note(pluginUpgradeLine(entry.name, pluginVersionChange(entry.version, target.version)))
      const outcome = await this.pluginStore.runPlugin(view, versionRoot, spaceName, profileName, ['add', installSpecOf(entry, target.spec)])
      if (outcome.kind === 'aborted') {
        view.note(pluginUpgradeAborted())
        const closed = await view.close()
        return closed === 'toMain' ? 'toMain' : closed !== 'interrupted'
      }
      if (outcome.kind === 'ok') upgraded += 1
      else {
        failed += 1
        view.note(pluginOperationFailed(outcome.detail))
      }
    }
    view.note(pluginUpgradeSummary(upgraded, failed, latest, prereleaseOnly.length, skipped))
    const closed = await view.close()
    if (closed === 'toMain') return 'toMain'
    if (closed === 'interrupted') return false
    // 剩下的都只有带标记的版本可升：单独一轮，先问清楚再动。列出版本号即可，`rc`/`alpha` 本来就写在
    // 版本号里，不必再用一个类别词分类。
    if (prereleaseOnly.length === 0) return true
    const pending: string[] = []
    for (const entry of prereleaseOnly) {
      const target = await this.pluginStore.latestVersion(spaceName, profileName, entry, settings)
      if (target.kind === 'prerelease') pending.push(pluginUpgradeLine(entry.name, target.version))
    }
    // 复核后一个都不剩（上游在这期间发了正式版）：说明一句再回菜单，别让用户对着刚看过的那段
    // 「N 个插件没有更新的稳定版」自行猜测后来怎么了。
    if (pending.length === 0) {
      this.terminal.clearLines()
      this.terminal.writeLines([PLUGIN_PRERELEASE_ALL_CHANGED])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    this.terminal.clearLines()
    this.terminal.writeLines([pluginPrereleaseOnlyCount(pending.length), ...pending])
    const confirmed = await this.prompt.askConfirm(PLUGIN_ASK_PRERELEASE)
    if (confirmed.value !== true) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
    return await this.upgradePrereleaseOnly(versionRoot, spaceName, profileName, prereleaseOnly)
  }

  private async upgradePrereleaseOnly(
    versionRoot: string,
    spaceName: string,
    profileName: string,
    entries: readonly PluginEntry[],
  ): Promise<Flow> {
    const view = this.logViews.openLogView(pluginUpgradeAllLogTitle(profileName))
    view.note(PLUGIN_UPGRADE_HINT)
    let upgraded = 0
    let failed = 0
    // 这一轮与上一轮之间隔着一次用户询问，用户可能在期间改过代理设置，因此重读一次，不复用上一轮那份。
    const settings = await this.pluginStore.readProxySettings()
    for (const entry of entries) {
      // 重新查一次：上面那次询问可能等了一会儿，上游在这期间可能发了正式版。那时这个插件已经不该
      // 走这一轮了——写一行说明，别让它在日志里无声消失。
      const target = await this.pluginStore.latestVersion(spaceName, profileName, entry, settings)
      if (target.kind !== 'prerelease') {
        view.note(pluginUpgradeLine(entry.name, PLUGIN_PRERELEASE_ROUND_CHANGED))
        continue
      }
      view.note(pluginUpgradeLine(entry.name, pluginVersionChange(entry.version, target.version)))
      const outcome = await this.pluginStore.runPlugin(view, versionRoot, spaceName, profileName, ['add', installSpecOf(entry, target.spec)])
      if (outcome.kind === 'aborted') {
        view.note(pluginUpgradeAborted())
        const aborted = await view.close()
        return aborted === 'toMain' ? 'toMain' : aborted !== 'interrupted'
      }
      if (outcome.kind === 'ok') upgraded += 1
      else {
        failed += 1
        view.note(pluginOperationFailed(outcome.detail))
      }
    }
    view.note(pluginPrereleaseDone(upgraded, failed))
    const closed = await view.close()
    return closed === 'toMain' ? 'toMain' : closed !== 'interrupted'
  }

  /**
   * 桌面版这一行的描述。
   *
   * 与 profile 一样只标注看不出来的状态：是否默认启动、是否被禁用。没有 `profiles/desktop` 目录
   * 时不额外说明——那表示桌面版还没被启动过，不是错误状态。
   */
  describeDesktop(config: SpaceConfig, showDefault: boolean): string {
    const marks: string[] = []
    if (showDefault && config.desktop.isDefault) marks.push(DESKTOP_MARK_DEFAULT)
    if (!config.desktop.enabled) marks.push(DESKTOP_MARK_DISABLED)
    // 就绪是版本的事实，不是实例的：同一个版本被几个实例绑着，只需要准备一次。
    if (!this.desktopState.isReady(config.version)) marks.push(DESKTOP_MARK_NOT_READY)
    return desktopLine(marks)
  }

  /**
   * 桌面版的操作层。
   *
   * 四项：启用/禁用决定它是否出现在启动菜单里，设为默认与 profile 争同一个名额，构建跑准备步骤，
   * 删除数据清掉它留下的两个目录。**没有「改名」**——`profiles/desktop` 这个名字由 dsh 写死。
   */
  async manageDesktop(space: Space): Promise<Flow> {
    // 启用或设为默认之后重画时，光标留在原处。
    const cursor = listCursor()
    for (;;) {
      const current = this.spaceStore.spaceByName(space.name)
      const config = current?.config
      if (current === undefined || config === undefined) return true
      // 身份用动作而不是显示文字：启用与禁用是同一项在两种状态下的两种写法。
      //
      // 顺序：启动、设为默认启动、插件管理、启用/禁用、删除数据。
      //
      // 前两项各有自己的前提：启动只在已启用时列出（禁用时它不在启动菜单里，列出等于自相矛盾）；
      // 设为默认启动还要再加一条——实例本身得是默认实例，那个标记才是 `-r` 会用的东西。
      const enabled = config.desktop.enabled
      const entries: ListEntry[] = [
        ...(enabled ? [{ label: LAUNCH, key: 'launch' }] : []),
        ...(enabled && config.isDefault
          ? [{ label: config.desktop.isDefault ? DESKTOP_ALREADY_DEFAULT : DESKTOP_SET_DEFAULT, key: 'default' }]
          : []),
        // 桌面版也是一个 profile 目录（dsh 固定在 `profiles/desktop`），插件同样装在它里面。
        { label: PROFILE_PLUGINS, key: 'plugins' },
        { label: enabled ? DESKTOP_DISABLE : DESKTOP_ENABLE, key: 'toggle' },
        { label: DESKTOP_DELETE_DATA, key: 'deleteData' },
      ]
      this.terminal.clearLines()
      const picked = await this.prompt.askChoice(
        desktopMenuTitle(current.name),
        entries,
        BACK_Q,
        true,
        undefined,
        cursor,
      )
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const action = picked.value.key
      if (action === 'launch') {
        const flow = await this.spaceController.launchDesktop(current)
        if (flow !== true) return flow
        continue
      }
      if (action === 'toggle') {
        const wasDefault = config.desktop.isDefault
        // **禁用直接写，启用要先构建成功再写。** 启用意味着「它现在能用了」，而准备好的东西是版本
        // 级的构建产物；先写配置再构建，一旦构建被取消或失败，配置里就留下一个说得比事实好的状态——
        // 菜单显示它启用着、主菜单也列出它的启动项，点下去才发现跑不起来。
        if (config.desktop.enabled) {
          const next = await this.spaceStore.setDesktopEnabled(current.name, config, false)
          // 不等回车也不写结论：下一轮菜单里那一项就是「启用」、启动项也不再列出，本身就是确认。
          // 只有一种情况必须说一句——它原本正是默认目标，默认已被交回给某个 profile；不说用户下次
          // `-r` 会毫无预期地启动别的目标。
          if (wasDefault) {
            const fallback = this.spaceStore.defaultProfileName(next)
            if (fallback !== undefined) {
              this.terminal.clearLines()
              this.terminal.writeLines([desktopDefaultMoved(fallback)])
              const back = await this.prompt.waitEnter(BACK_ENTER)
              if (back.toMain) return 'toMain'
              if (back.interrupted) return false
            }
          }
          continue
        }
        // 启用：未准备过就先跑一遍完整准备。用户启用它就是想用它，回头再让他自己找版本管理里的构建
        // 入口是把一件事拆成两步。
        if (!this.desktopState.isReady(config.version)) {
          const flow = await this.spaceController.runDesktopBuild(current, 'all', async (runner, ok) => {
            // 只有成功才写。失败不在这里补结论：构建的输出就是没启用的原因，用户按 `q` 主动退出时
            // 早看见了，再补一句是把同一件事说两遍。
            if (!ok) return
            await this.spaceStore.setDesktopEnabled(current.name, config, true)
            runner.note(DESKTOP_ENABLED_DONE)
          })
          // 'toMain' 必须上抛：`!'toMain'` 为假，会把跳转请求当成成功继续往下跑。
          if (flow !== true) return flow
          continue
        }
        await this.spaceStore.setDesktopEnabled(current.name, config, true)
        this.terminal.clearLines()
        this.terminal.writeLines([DESKTOP_ENABLED_DONE])
        const back = await this.prompt.waitEnter(BACK_ENTER)
        if (back.toMain) return 'toMain'
        if (back.interrupted) return false
        continue
      }
      if (action === 'default') {
        await this.spaceStore.setDefaultDesktop(current.name, config)
        // 直接刷新这一层，不等回车：下一轮的菜单项与列表标记就是新状态。
        continue
      }
      if (action === 'plugins') {
        // 桌面版的插件装在 `profiles/desktop` 里，与普通 profile 是同一套读写。
        const flow = await this.pluginManagement(current, DESKTOP_PROFILE_NAME)
        if (flow !== true) return flow
        continue
      }
      const confirmed = await this.prompt.askConfirm(DESKTOP_DELETE_CONFIRM)
      if (confirmed.value === undefined) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
      if (!confirmed.value) continue
      // 两个目录都要清：`profiles/desktop` 是 dsh 那边的 profile 目录（patch、设置），
      // `electron-user-data` 是 Electron 自己的（窗口状态、localStorage、缓存）。只删前者，
      // 重开后窗口位置与登录态还在；只删后者，dsh 的 profile 设置还在。
      //
      // 先画「删除中」：两处都是同步删除，`electron-user-data` 里可能有上百兆缓存。
      // `writeLines` 自己会擦掉上一帧，不必先 `clearLines`。
      this.terminal.writeLines([DELETE_IN_PROGRESS])
      const profileRemoved = this.profileStore.removeProfileDir(current.name, DESKTOP_PROFILE_NAME)
      const userDataRemoved = this.desktop.removeUserData(current.name)
      if (!profileRemoved || !userDataRemoved) {
        this.terminal.writeLines([
          DESKTOP_DELETE_FAILED,
          ...(profileRemoved ? [] : [bulletLine(join(this.spaceStore.spaceProfilesOf(current.name), DESKTOP_PROFILE_NAME))]),
          ...(userDataRemoved ? [] : [bulletLine(this.desktop.userDataOf(current.name))]),
        ])
        const back = await this.prompt.waitEnter(BACK_ENTER)
        if (back.toMain) return 'toMain'
        if (back.interrupted) return false
        continue
      }
      this.terminal.writeLines([DESKTOP_DELETED_DONE])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      if (back.toMain) return 'toMain'
      if (back.interrupted) return false
    }
  }
}

/**
 * 实例管理：创建、修改名称、修改绑定版本、固定、设为默认、删除实例，以及进入其 profile 管理。
 */
export class SpaceController extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  private readonly local = this.beanHelper.instance(LocalOperations)

  private readonly profileController = this.beanHelper.instance(ProfileController)

  private readonly profileStore = this.beanHelper.instance(ProfileStore)

  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  private readonly terminal = this.beanHelper.instance(Terminal)

  private readonly logViews = this.beanHelper.instance(LogViews)

  private readonly prompt = this.beanHelper.instance(Prompt)

  private readonly desktop = this.beanHelper.instance(DesktopOperations)

  private readonly desktopState = this.beanHelper.instance(DesktopStateStore)

  private readonly stateStore = this.beanHelper.instance(StateStore)

  private readonly versionController = this.beanHelper.instance(VersionController)

  /**
   * 启动一个实例的桌面版。
   *
   * 桌面版不是 profile：它由 Electron 直接开窗口，不走 dsh 的 `--profile`。未准备就绪时先跑一遍完整
   * 准备——第一次会慢（要构建、要下运行时、要下 Electron），之后就走「改写脚本跳过运行时准备」那条
   * 快路径。
   */
  async launchDesktop(space: Space): Promise<Flow> {
    const config = space.config
    if (config === undefined) {
      this.terminal.clearLines()
      this.terminal.writeLines([spaceConfigUnreadable(space.name, space.root)])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    const versionRoot = join(this.env.versionsRoot(), config.version)
    if (!this.desktop.hasDesktop(versionRoot)) {
      this.terminal.clearLines()
      this.terminal.writeLines(desktopMissing(space.name, config.version))
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    if (!this.desktopState.isReady(config.version)) {
      this.terminal.clearLines()
      this.terminal.writeLines([DESKTOP_PREPARE_FIRST, DESKTOP_PREPARE_FIRST_NOTE])
      const ready = await this.runDesktopBuild(space, 'all')
      // 构建那一步自己可能被「回主菜单」或两次 Ctrl+C 结束，两者都要原样上抛：只判真假会把
      // 'toMain' 当成成功继续往下启动桌面版，用户的跳转请求就丢了。
      if (ready !== true) return ready
      // 准备失败时不能接着启动：日志界面已经说明了失败，这里靠就绪状态判，不另弹一屏。
      if (!this.desktopState.isReady(config.version)) return true
    }
    const current = this.spaceStore.spaceByName(space.name)
    if (current?.config === undefined) return true
    const runner = this.logViews.openLogView(desktopLogTitle(space.name, current.config.version))
    const started = await this.local.runDesktop(runner, current, versionRoot, this.desktop)
    // 结论写进日志界面本身，与 {@link launchProfile} 一致：那个界面已经是一次暂停，按 q 看完就走，
    // 不必再擦屏重说一遍、也不必多要一次回车。
    if (started.kind === 'failed') runner.note(`${DESKTOP_LAUNCH_FAILED}${bulletLine(started.detail)}`)
    const closed = await runner.close()
    if (closed === 'interrupted') return false
    if (started.kind === 'aborted') return false
    return closed === 'toMain' ? 'toMain' : true
  }

  /**
   * `-r` 直启桌面版：不接管屏幕，输出直接交给终端。
   *
   * 与 {@link launchDesktop} 分开是因为两者的日志去向不同：菜单里要开日志界面供翻看，而 `-r` 之后整个
   * 终端交给桌面版自己，管理器不该占着屏幕。
   */
  async launchDesktopForRun(space: Space): Promise<RunOutcome> {
    const config = space.config
    if (config === undefined) return { kind: 'failed', detail: '读取配置失败' }
    const versionRoot = join(this.env.versionsRoot(), config.version)
    return await this.local.runDesktop(inheritRunner(), space, versionRoot, this.desktop)
  }

  /**
   * 准备某个实例所绑定版本的桌面版。
   *
   * 准备的对象是**版本**而不是实例：产物落在版本目录里，同一版本被几个实例绑着也共用这一份。这里
   * 从实例拿到它绑定的版本名再转交，就绪状态记在版本名下。
   * @param beforeClose 在日志界面关掉之前执行，用来把「这次构建之后还要做的事及其结论」写进同一个
   *   界面。不给时直接关。回调的参数是 `runner` 与本次是否成功——成功与否只有这里知道。
   */
  async runDesktopBuild(
    space: Space,
    mode: 'all' | 'app' | 'runtime' | 'electron',
    beforeClose?: (runner: LogRunner, ok: boolean) => void | Promise<void>,
  ): Promise<Flow> {
    // 按名字重读而不是沿用传入对象：调用方可能握着上一轮的实例对象，而这期间绑定版本被改过。
    const fresh = this.spaceStore.spaceByName(space.name)
    const config = fresh?.config
    if (config === undefined) return false
    const versionRoot = join(this.env.versionsRoot(), config.version)
    const runner = this.logViews.openLogView(desktopBuildLogTitle(config.version))
    const started = await this.desktop.runBuildStep(runner, versionRoot, mode)
    const ok = started.kind === 'ok' && mode === 'all'
    // 结论留在日志界面里，理由同 {@link runVersionDesktopBuild}。
    if (ok) await this.desktopState.markReady(config.version)
    // 调用方要补的结论必须写在关闭之前：关掉之后那个界面就没了，只能另开一屏或退回菜单，两种都会
    // 让「刚才那次构建结果如何」与「接下来发生了什么」分开在两处。
    if (beforeClose !== undefined) await beforeClose(runner, this.desktopState.isReady(config.version))
    const closed = await runner.close()
    if (closed === 'interrupted') return false
    return closed === 'toMain' ? 'toMain' : true
  }

  /**
   * 启动一个实例的某个 profile，输出走日志界面。
   *
   * 被启动的是 web 服务，它不会自己结束，因此在这个界面里 `q` 一直无效，要停服务就按 Ctrl+C。
   */
  async launchProfile(space: Space, profile: string, forwarded: string[] = []): Promise<Flow> {
    const config = space.config
    if (config === undefined) {
      this.terminal.clearLines()
      this.terminal.writeLines([spaceConfigUnreadableCannotLaunch(space.name, space.root)])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    const versionRoot = join(this.env.versionsRoot(), config.version)
    // 版本没构建就先说清楚，不进日志界面、也不探测端口：探测要真的 bind 一次，而这条路径注定失败，
    // 探测只是在启动前白等一次网络往返；开界面则更糟——用户会看到一个只有一行错误的空界面。
    if (!existsSync(cliEntryOf(versionRoot))) {
      this.terminal.clearLines()
      this.terminal.writeLines(spaceNotBuilt(space.name, config.version))
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    // 先备好端口再开界面：标题里要写端口，而标题在界面打开那一刻就固定了。
    const launch = await this.local.prepareLaunch(config, profile, forwarded)
    // 标题与结果三行指同一个对象，用同一种写法：`dsh-web` 那种连字符形式留给列表条目，那里越短越好。
    // 标题带版本与端口；结果三行只带实例与 profile，两者用同一种「实例 (profile: 名)」写法。
    const who = `${space.name} (profile: ${profile})`
    const view = this.logViews.openLogView(launchLabel(space.name, profile, config.version, launch.port))
    const started = await this.local
      .runPrepared(view, space.name, config, versionRoot, profile, launch)
    view.note(started.kind === 'aborted'
      ? launchAborted(who)
      : started.kind === 'ok'
        ? launchExited(who)
        : launchFailed(who, started.detail))
    // 日志界面已经是一次暂停，按 q 看完就直接回菜单。
    const outcome = await view.close()
    return outcome === 'toMain' ? 'toMain' : outcome !== 'interrupted'
  }

  /**
   * 是否至少有一个已构建的版本。
   *
   * 单独抽出来，是因为「创建实例」要在问名字**之前**就用它拦住：版本一个都没有时那条流程必定
   * 走不通，先问名字只是白让用户输入一次。
   */
  private async hasBuiltVersion(): Promise<boolean> {
    return (await this.env.listLocalVersions()).some(version => version.built)
  }

  /**
   * 说明「一个已构建的版本都没有」，并等用户按回车。
   *
   * 抽出来是因为创建实例与选择绑定版本两条路径都要这一段：文案只有一份，改一处即两处一致。
   */
  private async reportNoBuiltVersion(): Promise<Flow> {
    this.terminal.clearLines()
    this.terminal.writeLines([NO_BUILT_VERSION, NO_BUILT_VERSION_HINT])
    const back = await this.prompt.waitEnter(BACK_ENTER)
    return back.toMain ? 'toMain' : !back.interrupted
  }

  /**
   * 选一个已构建的版本，作为实例要绑定的版本。
   *
   * 只列已构建的：绑一个跑不起来的版本，实例建出来就是坏的。未构建的版本要先去「版本管理」里构建，
   * 而在这里顺手提供构建会把这个纯选择动作变成一段多步交互。
   * @returns `toMain` 表示用户按了回主菜单的快捷键，调用方须原样向上转发。
   */
  private async pickBuiltVersion(
    message: string,
  ): Promise<{ version: LocalVersion | undefined; interrupted: boolean; toMain: boolean }> {
    const built = (await this.env.listLocalVersions()).filter(version => version.built)
    if (built.length === 0) {
      const flow = await this.reportNoBuiltVersion()
      return {
        version: undefined,
        interrupted: flow === false,
        toMain: flow === 'toMain',
      }
    }
    this.terminal.clearLines()
    // 版本对象随条目一起带上：选中即得，不再按下标回数组里取。
    const picked = await this.prompt.askChoice(
      message,
      built.map(entry => ({ label: entry.name, key: entry.name, version: entry })),
    )
    if (picked.value === undefined) {
      return { version: undefined, interrupted: picked.interrupted, toMain: picked.toMain }
    }
    return { version: picked.value.version, interrupted: false, toMain: false }
  }

  /**
   * 创建一个实例：输入名称、绑定版本、选择要复制的数据。
   *
   * 名字在**创建过任何一个实例之后**就必须输入：`dsh` 这个名字只留给第一个实例，否则第二个
   * 也会叫 `dsh` 而撞上——那时用户看到的是「名字已被占用」，却不知道自己什么时候用过它。
   * 一个实例都没有时允许直接回车，省掉「第一个实例该叫什么」这道没有意义的选择。
   *
   * 名字为空或撞名时由 {@link askText} 就地校验、留在输入框里接着输，不退回这一层：退出要重走
   * 「实例管理 → 创建」，而用户只是把名字打错了。
   */
  async createNewSpace(): Promise<Flow> {
    // 没有已构建的版本就建不出实例，因此在问名字之前就拦住：让用户先输完名字、再选版本、最后才
    // 得知这一步根本走不通，前面那次输入就白费了。
    if (!await this.hasBuiltVersion()) return await this.reportNoBuiltVersion()
    const existing = this.spaceStore.listSpaces()
    const first = existing.length === 0
    this.terminal.clearLines()
    const typed = await this.prompt.askText(
      spaceNamePrompt(first, DEFAULT_SPACE_NAME),
      (text) => {
        const name = text === '' ? (first ? DEFAULT_SPACE_NAME : '') : text
        if (name === '') return SPACE_NAME_EMPTY
        if (!this.spaceStore.spaceNameAvailable(name)) return SPACE_NAME_INVALID
        return undefined
      },
    )
    if (typed.value === undefined) return !typed.interrupted
    // 只有第一个实例允许留空，校验时已把空串按默认名判定过可用；校验不改写返回值，因此这里要自己补。
    const name = typed.value === '' ? DEFAULT_SPACE_NAME : typed.value
    const picked = await this.pickBuiltVersion(PICK_DSH_VERSION)
    if (picked.version === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
    // 复制数据让新实例有个起点（比如沿用某个实例的登录态）；第一项是「新建」，不复制任何东西。
    // 本机全局那套数据（`~/.dsh`）只在它确实存在时列出来：不存在时选了它只会得到一个与「新建」
    // 一样的空实例，那个选项就成了误导。
    this.terminal.clearLines()
    const globalHome = this.env.hasUserDshHome() ? this.env.userDshHome() : undefined
    // 数据源与它的目标路径成对写在同一项上，选中即得——分成两份平行数组时靠下标对齐，
    // 漏写一项就让后面每一项都错一格，而那种错不报错。
    const copyEntries: Array<ListEntry & { source?: string }> = [
      { label: SPACE_DATA_SOURCE_EMPTY, key: 'empty' },
      ...existing.map(space => ({
        label: copySpaceData(space.name),
        key: `space:${space.name}`,
        source: this.spaceStore.spaceDataOf(space.name),
      })),
      ...(globalHome === undefined
        ? []
        : [{ label: copyGlobalData(globalHome), key: 'global', source: globalHome }]),
    ]
    const copyPick = await this.prompt.askChoice(SPACE_DATA_SOURCE, copyEntries)
    if (copyPick.value === undefined) return copyPick.toMain ? 'toMain' : !copyPick.interrupted
    const copyFrom = copyPick.value.source
    const created = await this.spaceStore.createSpace(name, picked.version.name, copyFrom)
    this.terminal.clearLines()
    this.terminal.writeLines(created
      ? spaceCreated(name, picked.version.name, this.spaceStore.spaceDataOf(name))
      : [spaceCreateFailed(name)])
    const back = await this.prompt.waitEnter(BACK_ENTER)
    return back.toMain ? 'toMain' : !back.interrupted
  }

  /**
   * 修改一个实例绑定的版本。
   */
  async changeSpaceVersion(space: Space): Promise<Flow> {
    const config = space.config
    if (config === undefined) return true
    // 启用了桌面版的实例只在有桌面版的版本里选：换过去它的桌面版启动项就成了死路。这类版本照常显示、
    // 只是不可选——列出来才知道它存在，直接删掉会让列表凭空少几项。
    //
    // 光标在这一层记忆而不是交给 `pickSpaceVersion`：那一层每次调用都是新的一次询问，记不住上一次；
    // 而「没切换成功后退回来」应当停在原来那一项上。
    const cursor = listCursor()
    for (;;) {
      const listed = await this.pickSpaceVersion(config, cursor)
      // 取消：`toTags` 为假且没选中任何版本。
      if (!listed.toTags && listed.versionName === undefined) {
        return listed.toMain ? 'toMain' : !listed.interrupted
      }
      if (listed.toTags) {
        const flow = await this.switchThroughTagList(space)
        if (flow !== true) return flow
        continue
      }
      const flow = await this.switchSpaceVersionTo(space, listed.versionName as string)
      // `'again'` 表示这次没切换但用户应留在选择处重挑——回到本循环开头，重新列出本地版本。
      if (flow === 'again') continue
      if (flow !== true) return flow
      return true
    }
  }

  /**
   * 让用户为实例挑一个版本，可以是本地已有的，也可以是「去 tag 列表挑」。
   *
   * 第一项固定是「tag 列表」：本地列表只列已经克隆过的版本，而用户想切到的版本往往还没克隆。
   * @param config 该实例的配置，用来判断它是否启用了桌面版。
   */
  private async pickSpaceVersion(
    config: SpaceConfig,
    cursor: Cursor,
  ): Promise<{ versionName: string | undefined; toTags: boolean; interrupted: boolean; toMain: boolean }> {
    const versionsRoot = this.env.versionsRoot()
    const entries: Array<ListEntry & { version?: LocalVersion }> = [
      { label: PICK_ALL_VERSIONS, key: 'tags' },
      ...(await this.env.listLocalVersions()).map((version) => {
        // 实例启用了桌面版而该版本没有 `apps/desktop` 时不可选：换过去之后它的桌面版启动项指向一个
        // 不存在的目录。这里不隐藏，只标出来——用户需要知道这个版本存在、也知道现在为什么用不了。
        const noDesktop = config.desktop.enabled && !this.desktop.hasDesktop(join(versionsRoot, version.name))
        return {
          label: noDesktop
            ? `${this.versionController.describeLocalVersion(version)}（${VERSION_MARK_NO_DESKTOP}）`
            : this.versionController.describeLocalVersion(version),
          key: `version:${version.name}`,
          disabled: noDesktop,
          version,
        }
      }),
    ]
    this.terminal.clearLines()
    const picked = await this.prompt.askChoice(
      PICK_DSH_VERSION,
      entries,
      BACK_Q,
      true,
      [1],
      cursor,
    )
    if (picked.value === undefined) {
      return { versionName: undefined, toTags: false, interrupted: picked.interrupted, toMain: picked.toMain }
    }
    if (picked.value.key === 'tags') {
      return { versionName: undefined, toTags: true, interrupted: false, toMain: false }
    }
    return { versionName: picked.value.version?.name, toTags: false, interrupted: false, toMain: false }
  }

  /**
   * 进 tag 列表挑一个上游版本，克隆并按需构建，成功后切过去。
   *
   * 与 {@link tagList} 分开：那一条是「版本管理」里的入口，选中 tag 之后进的是 tag 自己的操作层；
   * 这一条的目的从一开始就是「把它变成这个实例的版本」，因此选中即开始克隆，中途没有第二层菜单。
   */
  private async switchThroughTagList(space: Space): Promise<Flow> {
    const config = space.config
    if (config === undefined) return true
    const loaded = await this.versionController.loadTags()
    const tags = loaded.tags
    if (tags.length === 0) {
      this.terminal.writeLines([NO_TAGS])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    const cursor = listCursor()
    for (;;) {
      const versionsRoot = this.env.versionsRoot()
      // 批量取一次本地版本，不按 tag 个数逐个探目录——tag 有几十个，逐个 `existsSync` 是几十次系统调用。
      const localByName = new Map((await this.env.listLocalVersions()).map(version => [version.name, version]))
      const entries: Array<ListEntry & { tag?: string }> = tags.map((tag) => {
        const versionName = versionOfTag(tag)
        const local = localByName.get(versionName)
        // 本地已存在且没有桌面版 → 不可选，与本地列表那边同一判据。
        const noDesktop = local !== undefined
          && config.desktop.enabled
          && !this.desktop.hasDesktop(join(versionsRoot, versionName))
        const marks: string[] = []
        if (local !== undefined) marks.push(TAG_MARK_LOCAL)
        if (local !== undefined && !local.built) marks.push(VERSION_MARK_NOT_BUILT)
        if (noDesktop) marks.push(VERSION_MARK_NO_DESKTOP)
        return {
          label: marks.length === 0 ? versionName : `${versionName}（${marks.join(' · ')}）`,
          key: tag,
          disabled: noDesktop,
          tag,
        }
      })
      this.terminal.clearLines()
      const picked = await this.prompt.askChoice(PICK_TAG, entries, BACK_Q, true, undefined, cursor)
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const tag = picked.value.tag
      if (tag === undefined) return true
      const flow = await this.switchSpaceVersionTo(space, versionOfTag(tag), tag)
      // `'again'` 表示这次没成但用户应留在 tag 列表重挑。
      if (flow === 'again') continue
      if (flow !== true) return flow
      return true
    }
  }

  /**
   * 把实例切到指定版本；版本不在本地时先克隆，未构建时先构建。
   * @param tag 完整 tag 名；给了就表示可以按它克隆（来自 tag 列表）。
   * @returns `'again'` 表示这次没有切换、调用方应回自己的列表让用户重挑；其余同 {@link Flow}。
   */
  private async switchSpaceVersionTo(
    space: Space,
    versionName: string,
    tag?: string,
  ): Promise<Flow | 'again'> {
    const config = space.config
    if (config === undefined) return true
    const target = join(this.env.versionsRoot(), versionName)
    const wanted = (await this.env.listLocalVersions()).find(version => version.name === versionName)

    // 本次是否进过日志界面（只有克隆会进）。中途中止时的提示形式按它分：已经进过日志的那条路，
    // 原因接着写在日志里读得通；没进过的那条路突然弹一屏日志反而突兀，一句提示就够。
    let clonedHere = false
    // 版本不在本地：先克隆。步骤本身没有分支——两个列表选中的版本走的都是这一条流程，唯一的变量
    // 就是它在不在本地。
    if (wanted === undefined) {
      if (tag === undefined) {
        // 走到这里说明调用方给了一个本地不存在的版本名，却没有给 tag 可用于克隆。理论上不该发生
        // （本地列表只会列出存在的版本），真到了这里只能报出来并让用户重挑——不能返回 `true`，
        // 那会让调用方以为切换成功了。
        this.terminal.writeLines([versionGone(versionName)])
        const back = await this.prompt.waitEnter(BACK_ENTER)
        if (back.toMain) return 'toMain'
        if (back.interrupted) return false
        return 'again'
      }
      const view = this.logViews.openLogView(switchCloneLogTitle(versionName))
      const cloned = await this.local.cloneTag(view, tag, versionName, target)
      if (cloned.kind !== 'ok') {
        // 与 `cloneTag` 同一取舍：克隆没成功就把残留目录删掉，否则这个版本会被永久判成「已存在」。
        // 删不掉同样不改变结论，留给下次克隆自己报错。
        try {
          rmSync(target, { recursive: true, force: true })
        } catch {
          // 同上。
        }
        view.note(cloned.kind === 'aborted' ? cloneAborted(versionName) : cloneFailed(versionName, cloned.detail))
        const closed = await view.close()
        if (closed === 'interrupted') return false
        // 没克隆成功就没有切换，返回 `'again'` 让用户留在选择处重挑——返回 `true` 会让调用方以为
        // 切换成功了，实例子菜单的标题却还是旧版本号，两处说的是不同的事。
        return closed === 'toMain' ? 'toMain' : 'again'
      }
      clonedHere = true
    }

    // 实例启用了桌面版，目标版本却没有 `apps/desktop`：不能换过去，那会让它的桌面版启动项指向一个
    // 不存在的目录。判据只能放在克隆之后——本地没有的版本，克隆下来才知道有没有 `apps/desktop`。
    // 也不能等构建完再判：构建一个用不上的桌面版是白等几分钟。
    if (config.desktop.enabled && !this.desktop.hasDesktop(target)) {
      const reason = switchNoDesktopAborted(versionName)
      if (!clonedHere) {
        // 本次没进过日志界面（版本本来就在本地）：一句提示就够，不必为两行字开一屏日志。
        // 按回车由调用方那一层重新列出列表——`'again'` 让两个入口各自的循环回到自己的列表。
        this.terminal.clearLines()
        this.terminal.writeLines(reason)
        const back = await this.prompt.waitEnter(BACK_ENTER)
        if (back.toMain) return 'toMain'
        if (back.interrupted) return false
        return 'again'
      }
      // 本次进过日志界面（刚克隆完）：原因接着写在日志里，用户翻上去就是克隆输出，因果连在一起。
      // `q` 退出后回列表重挑，而不是退出整个切换流程。
      const view = this.logViews.openLogView(switchCloneLogTitle(versionName))
      for (const line of reason) view.note(line)
      const closed = await view.close()
      if (closed === 'interrupted') return false
      return closed === 'toMain' ? 'toMain' : 'again'
    }

    // 本地已有但未构建（或刚克隆完）：先构建本体；实例启用了桌面版时再跑一遍桌面版全流程。
    const built = (await this.env.listLocalVersions()).find(version => version.name === versionName)
    if (built === undefined || !built.built) {
      const view = this.logViews.openLogView(
        versionBuildLogTitle(built === undefined ? VERSION_BUILD : VERSION_REBUILD, versionName),
      )
      view.note(cloneBuiltStart(versionName))
      const outcome = await this.local.buildVersion(view, target)
      view.note(outcome.kind === 'ok'
        ? versionBuilt(versionName)
        : outcome.kind === 'aborted'
          ? versionBuildAborted(versionName)
          : versionBuildFailed(versionName, outcome.detail))
      const closed = await view.close()
      if (closed === 'interrupted') return false
      // 构建失败就没有切换。返回 `'again'` 而不是 `true`：后者会让调用方以为切过去了。
      if (outcome.kind !== 'ok') return closed === 'toMain' ? 'toMain' : 'again'
    }

    // 桌面版全流程：只有实例启用了桌面版才跑，`isReady` 已经就绪时跳过。
    if (config.desktop.enabled && !this.desktopState.isReady(versionName)) {
      const builtDesktop = await this.versionController.runVersionDesktopBuild(
        { name: versionName, root: target, built: true },
        'all',
      )
      if (builtDesktop !== true) return builtDesktop
      // 构建流程走完却没变成就绪（例如只跑成了某一步），同样不能切：换过去它的桌面版启动不了。
      if (!this.desktopState.isReady(versionName)) return 'again'
    }

    await this.spaceStore.writeConfig(space.name, { ...config, version: versionName })
    this.terminal.clearLines()
    this.terminal.writeLines([switchedToVersion(versionName)])
    return true
  }

  /**
   * 给一个实例改名。
   *
   * 改完直接回实例子菜单，不写结论也不等回车：下一轮的标题里立刻显示新名字，那就是最直接的确认。
   * @returns `name` 为改成功后的新名字，未改动时为 undefined。
   */
  async renameExistingSpace(space: Space): Promise<{ flow: Flow; name: string | undefined }> {
    this.terminal.clearLines()
    const typed = await this.prompt.askText(spaceRenamePrompt(space.name), (text) => {
      if (text === space.name) return undefined
      if (text === '') return SPACE_NAME_EMPTY
      if (!this.spaceStore.spaceNameAvailable(text)) return SPACE_NAME_INVALID
      return undefined
    })
    // 取消（Esc／两次 Ctrl+C）：留在实例子菜单，与「什么都没做」一致。
    if (typed.value === undefined) return { flow: !typed.interrupted, name: undefined }
    const name = typed.value
    if (name === space.name) return { flow: true, name: undefined }
    const renamed = this.spaceStore.renameSpace(space.name, name)
    if (!renamed) {
      // 改名失败是用户必须知道的：目录没动，名字还是旧的，不说明的话下一轮标题里仍是旧名，像按了没反应。
      this.terminal.clearLines()
      this.terminal.writeLines([SPACE_RENAME_FAILED])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return { flow: back.toMain ? 'toMain' : !back.interrupted, name: undefined }
    }
    return { flow: true, name }
  }

  /**
   * 某个实例的子菜单：可启动的 profile 列表（选中即启动）→ 分割线 → 其余操作。
   *
   * 启动项就是 profile 自己，不再单列一项「启动」：一个实例可以有好几个 profile，问「启动哪个」是
   * 必然的，而那个答案本来就写在列表上，再套一层「先选启动、再选 profile」只是多一次回车。不可启动
   * 的 profile 不进这个列表，它们只在「profile 管理」里出现。
   *
   * 删除前先问一次：整目录删除不可恢复，而里面装的是用户自己的登录态与配置。
   */
  async manageSpace(space: Space): Promise<Flow> {
    // 从「profile 管理」「修改 dsh 版本」等回来时，光标留在原处。
    const cursor = listCursor()
    // 当前实例名单独记：本层能把实例改名，改完之后的下一轮必须按新名字重读，否则 `spaceByName(旧名)`
    // 返回 undefined，整层直接退出去。
    let currentName = space.name
    for (;;) {
      // 每轮重读实例：「profile 管理」那一层会改配置（新建、修改名称、删除 profile、设为默认），
      // 手里那份对象在回来后就已经过期，拿它算 profile 列表会显示上一轮的状态。
      const current = this.spaceStore.spaceByName(currentName)
      if (current === undefined) return true
      const config = current.config
      if (config === undefined) {
        this.terminal.clearLines()
        this.terminal.writeLines([spaceConfigUnreadable(current.name, current.root)])
        const back = await this.prompt.waitEnter(BACK_ENTER)
        return back.toMain ? 'toMain' : !back.interrupted
      }
      const pinned = config.pinned ? SPACE_UNPIN : SPACE_PIN
      const defaultLabel = config.isDefault ? SPACE_UNSET_DEFAULT : SPACE_SET_DEFAULT
      const profiles = this.profileStore.listSpaceProfiles(current.name, config)
      // 桌面版排在 profile 列表之后：它的目录不在 profile 列表里，但入口与它们并列。
      //
      // **判据只看版本有没有 `apps/desktop`，不看它是否已启用**——这一项是进桌面版操作层的入口，
      // 而「启用」正是那一层要做的事；要求已启用才能看见它，等于没启用就永远进不去。版本本身没有
      // `apps/desktop` 时才不列：那种版本里根本没有桌面版，给一个只能看报错的入口没有意义。
      const desktopEntry = this.desktop.hasDesktop(join(this.env.versionsRoot(), config.version))
      /**
       * 两段：上面是 profile（创建、桌面版、各 profile），下面是实例自身的操作。
       *
       * `profile 管理` 那一层不再单独存在——它的三项正好是这一段，多一层菜单只是让用户多点一次。
       * 分组标题走条目上的 `heading` 标记，因此两段各自的标题都在它该在的位置上。
       *
       * profile 的次序固定为：桌面版、`web`、其余按名字。桌面版与 `web` 是每个实例都有的两个目标，
       * 位置固定才能凭记忆直接按到；其余按名字排，同一批 profile 每轮出现的顺序一致。
       */
      const ordered = this.orderProfiles(profiles)
      const entries: Array<ListEntry & { profile?: SpaceProfile }> = [
        { label: SPACE_HEADING_PROFILE, key: 'heading:profile', heading: true },
        { label: PROFILE_CREATE, key: 'createProfile' },
        ...(desktopEntry ? [{ label: this.profileController.describeDesktop(config, config.isDefault), key: 'desktop' }] : []),
        ...ordered.map(entry => ({
          label: this.profileController.describeProfile(entry, config.isDefault),
          key: `profile:${entry.name}`,
          profile: entry,
        })),
        { label: SPACE_HEADING_SPACE, key: 'heading:space', heading: true },
        { label: pinned, key: 'pin' },
        { label: defaultLabel, key: 'default' },
        { label: SPACE_CHANGE_VERSION, key: 'changeVersion' },
        { label: SPACE_RENAME, key: 'rename' },
        { label: SPACE_DELETE, key: 'delete' },
      ]
      this.terminal.clearLines()
      const picked = await this.prompt.askChoice(
        spaceMenuTitle(current.name, config.version),
        entries,
        BACK_Q,
        true,
        [],
        cursor,
      )
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const action = picked.value.key
      const chosenProfile = picked.value.profile
      if (chosenProfile !== undefined) {
        // 选中进它自己的操作层，不直接启动——启动是那一层里的第一项。合并了原来的「profile 管理」
        // 之后，如果这里仍然是「选中即启动」，那个操作层就再也进不去了。
        const flow = await this.profileController.manageProfile(current, chosenProfile.name)
        if (flow !== true) return flow
        continue
      }
      if (action === 'createProfile') {
        const flow = await this.profileController.createNewProfile(current)
        if (flow !== true) return flow
        continue
      }
      if (action === 'desktop') {
        // 进桌面版操作层（启用、设为默认启动、构建、删数据），不是直接启动——启动是主菜单上那一条。
        const flow = await this.profileController.manageDesktop(current)
        if (flow !== true) return flow
        continue
      }
      if (action === 'changeVersion') {
        const flow = await this.changeSpaceVersion(current)
        if (flow !== true) return flow
        continue
      }
      if (action === 'rename') {
        const renamed = await this.renameExistingSpace(current)
        if (renamed.flow !== true) return renamed.flow
        // 改成功时按新名字继续留在这一层：用户刚改完名，要接着做的事还在这层（改版本、设默认、启动）。
        // 下一轮的标题里就是新名字，不需要额外一行结论，也不需要再按一次键。
        if (renamed.name !== undefined) currentName = renamed.name
        continue
      }
      if (action === 'pin') {
        await this.spaceStore.writeConfig(current.name, { ...config, pinned: !config.pinned })
        continue
      }
      if (action === 'default') {
        // 同一项在两个方向上切换，与「固定／取消固定」一致：菜单标签本身就说明了这一次按下去会怎样。
        // 取消之后可能一个默认实例都不剩，那时 `-r` 不带 `-t` 会明确报错，而不是随便挑一个启动。
        if (config.isDefault) await this.spaceStore.unsetDefaultSpace(current.name)
        else await this.spaceStore.setDefaultSpace(current.name)
        continue
      }
      if (action !== 'delete') continue
      // 默认实例不许删除：`-r` 不给 `-t` 时取的就是它，删掉之后那条路径没有目标了。
      // 与「默认 profile 不能删」同一取舍——不让用户在「删了才发现 -r 用不了」时才知道因果。
      if (config.isDefault) {
        this.terminal.clearLines()
        this.terminal.writeLines([SPACE_DELETE_DEFAULT_BLOCKED])
        const blocked = await this.prompt.waitEnter(BACK_ENTER)
        // 被拦下不是终结动作：实例还在，用户多半是想先取消默认再删，或者只是点错了。
        // 因此留在实例子菜单，而不是像删除成功那样退到实例管理。
        if (blocked.toMain) return 'toMain'
        if (blocked.interrupted) return false
        continue
      }
      const confirmed = await this.prompt.askConfirm(spaceDeleteConfirm(current.name))
      if (confirmed.value === undefined) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
      if (!confirmed.value) continue
      // 先画「删除中」：实例目录里装着它自己的数据与文档，同步删除期间屏幕不会有任何动静。
      // `writeLines` 自己会擦掉上一帧，不必先 `clearLines`。
      this.terminal.writeLines([DELETE_IN_PROGRESS])
      // 删成功就退到实例管理，不等回车：那一层里该实例已经不在列表上，本身就是确认。删失败必须说
      // 明——实例还在，下一轮列表看不出任何变化，像按了没反应。
      if (this.spaceStore.removeSpace(current.name)) return true
      this.terminal.writeLines([SPACE_DELETE_FAILED])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
  }

  /**
   * 「实例管理」：创建在前，全部实例接在后面。
   *
   * 与「版本管理」同一形状：固定的操作在上、可操作的条目在下，中间一条分段线。这里列的是**全部**
   * 实例而不是只有固定的——主菜单那份名单是给「启动」用的，而这一层是给「管理」用的，没固定到主菜单
   * 的实例也必须能在这里找到并修改。
   */
  async spaceManagement(): Promise<Flow> {
    // 从某实例返回时把光标放回原处：按实例名找，找不到时退回上次的位置。
    const cursor = listCursor()
    for (;;) {
      const list = this.spaceStore.listSpaces()
      // 身份：创建项固定，其余用实例名（显示文字带绑定版本与「默认」「已固定」标记）。
      // 实例对象随条目一起带上，选中即得。
      const entries: Array<ListEntry & { space?: Space }> = [
        { label: SPACE_CREATE, key: 'create' },
        ...list.map(space => ({ label: this.describeSpace(space), key: `space:${space.name}`, space })),
      ]
      this.terminal.clearLines()
      const picked = await this.prompt.askChoice(
        SPACE_MENU_TITLE,
        entries,
        BACK_Q,
        true,
        list.length > 0 ? [1] : [],
        cursor,
      )
      if (picked.value === undefined) return picked.toMain ? 'toMain' : !picked.interrupted
      const chosen = picked.value.space
      if (chosen === undefined) {
        // 只剩「创建」那一项走到这里。
        const flow = await this.createNewSpace()
        if (flow !== true) return flow
        continue
      }
      const flow = await this.manageSpace(chosen)
      if (flow !== true) return flow
    }
  }

  private pinnedSpaces(): Space[] {
    return this.spaceStore.listSpaces().filter(space => space.config?.pinned === true)
  }

  describeSpace(space: Space): string {
    const config = space.config
    if (config === undefined) return spaceConfigUnreadableShort(space.name)
    const marks: string[] = [config.version]
    if (config.isDefault) marks.push(SPACE_MARK_DEFAULT)
    if (config.pinned) marks.push(SPACE_MARK_PINNED)
    return `${space.name}（${marks.join(' · ')}）`
  }

  /**
   * 一批 profile 的固定显示次序：`web` 在前，其余按名字。
   *
   * 实例子菜单与主菜单都用它——两处都是「这个实例能启动什么」的列表，次序必须一致，各自写一份
   * 迟早会走散。`web` 是每个实例都有的默认 profile，位置固定才能凭记忆直接按到。
   */
  private orderProfiles(profiles: readonly SpaceProfile[]): SpaceProfile[] {
    const rest = profiles
      .filter(entry => entry.name !== DEFAULT_PROFILE_NAME)
      .sort((left, right) => left.name.localeCompare(right.name))
    const web = profiles.find(entry => entry.name === DEFAULT_PROFILE_NAME)
    return web === undefined ? rest : [web, ...rest]
  }

  /**
   * 主菜单上「选中即启动」的那些条目。
   *
   * 列的是**固定实例的全部可启动目标**，而不是固定实例本身：一个实例可以有好几个能跑的
   * profile，只列实例名的话用户还得进去再选一次，而「启动」是这个工具最常用的动作。
   *
   * 本列表只出启动目标本身；哪个实例的，由主菜单在每个实例前插的一行标题说明。
   *
   * `desktop` 为真的条目代表桌面版，此时 `profile` 无意义（它是 dsh 固定的 `profiles/desktop`）。
   * 条目次序与实例子菜单一致：桌面版、`web`、其余按名字。两处都是「这个实例能启动什么」的列表，
   * 次序不同会让人以为它们是两套东西。
   * @returns 每个可启动的条目；固定实例一个可启动目标都没有时为空数组。
   */
  pinnedLaunches(): Launch[] {
    const launches: Launch[] = []
    for (const space of this.pinnedSpaces()) {
      const config = space.config
      if (config === undefined) continue
      // 同理，绑定版本里没有 apps/desktop 时不列出：那个条目点下去只能得到一句报错。
      //
      // 显示用「桌面版」，`profile` 仍留 `desktop`：前者是给人看的，后者是 dsh 写死的目录名，
      // 启动时按它拼 `--profile`。
      if (config.desktop.enabled && this.desktop.hasDesktop(join(this.env.versionsRoot(), config.version))) {
        launches.push({ label: DESKTOP_TITLE, space, profile: DESKTOP_PROFILE_NAME, desktop: true })
      }
      const profiles = this.profileStore.listSpaceProfiles(space.name, config).filter(profile => profile.launchable)
      for (const profile of this.orderProfiles(profiles)) {
        launches.push({ label: profile.name, space, profile: profile.name, desktop: false })
      }
    }
    return launches
  }
}

/** 主菜单里一个「选中即启动」的条目。 */
export interface Launch {
  /** 列表上显示的一行。 */
  label: string
  /** 所属实例。 */
  space: Space
  /** 要启动的 profile 名；桌面版条目里是 {@link DESKTOP_PROFILE_NAME}。 */
  profile: string
  /** 是否为桌面版；为真时启动的是 Electron 而不是某个 profile。 */
  desktop: boolean
}

/**
 * 主菜单与整体流程：把两层管理接在一个循环里，并负责启动与收尾。
 */
export class MenuController extends BeanHelper.BeanType {
  private readonly env = this.beanHelper.instance(Environment)

  private readonly exit = this.beanHelper.getByName<Exiter>('exit')

  private readonly local = this.beanHelper.instance(LocalOperations)

  private readonly profileStore = this.beanHelper.instance(ProfileStore)

  private readonly desktopState = this.beanHelper.instance(DesktopStateStore)

  private readonly health = this.beanHelper.instance(HealthCheck)

  private readonly spaceController = this.beanHelper.instance(SpaceController)

  private readonly spaceStore = this.beanHelper.instance(SpaceStore)

  private readonly stateStore = this.beanHelper.instance(StateStore)

  private readonly gitConfig = this.beanHelper.instance(GitProxyConfig)

  private readonly terminal = this.beanHelper.instance(Terminal)

  private readonly prompt = this.beanHelper.instance(Prompt)

  private readonly versionController = this.beanHelper.instance(VersionController)

  /**
   * 在当前工作目录生成一个可直接启动默认实例的脚本，以及一个双击就能用的 exe。
   *
   * 脚本里固化两样东西：管理器入口与基础文件夹。后者必须写绝对路径——脚本落在版本树之外时，
   * `detectBaseRoot()` 上溯找不到 `versions/`，会把脚本所在目录当成基础文件夹、就地新建一棵空树，
   * 于是「双击跑起来」变成「双击得到一个新树、报没有实例」。
   *
   * 不写 `--cwd`：让被启动的 dsh 继承调用者所在目录，脚本放到哪里、工作区就是哪里。若固化该参数，
   * 脚本挪到别处之后工作区仍指向生成时那一处。
   *
   * exe 只在 Windows 上生成，且只是脚本的外壳——它不含任何路径，靠自身位置找同目录的 `.cmd`。
   * 它的字节直接取自包里 `c/` 下那份编译产物，不另存副本。
   */
  async generateLauncher(): Promise<Flow> {
    const platform = process.platform
    const entry = managerEntryOf(process.argv[1] ?? '')
    this.terminal.clearLines()
    // 入口不存在就不要写出一个必然失败的文件：开发态未构建、或被安装到缺 dist 的目录时会这样。
    if (!existsSync(entry)) {
      this.terminal.writeLines([
        LAUNCHER_NO_ENTRY,
        entry,
      ])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    const name = launcherFileName(platform)
    const exeName = launcherExeName(platform)
    const path = join(process.cwd(), name)
    const exePath = exeName === undefined ? undefined : join(process.cwd(), exeName)
    // exe 的来源在写任何文件之前就要确认：缺它时连脚本也不该写出去——两个文件必须成对，
    // 只留一个 cmd 的目录看起来能用，双击 exe 却不存在，用户会以为工具坏了。
    const exeSource = exeName === undefined ? undefined : launcherExeSource()
    if (exeSource !== undefined && !existsSync(exeSource)) {
      this.terminal.writeLines([
        LAUNCHER_NO_EXE,
        exeSource,
        LAUNCHER_NO_EXE_HINT,
      ])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    // 覆盖确认把两个文件名都写全：只写其中一个，用户在另一个已被占用时看不到自己将要替换掉什么。
    const existing = [name, exeName].filter((one): one is string => one !== undefined && existsSync(join(process.cwd(), one)))
    if (existing.length > 0) {
      const confirmed = await this.prompt.askConfirm(launcherOverwriteConfirm(existing))
      if (confirmed.value === undefined) return confirmed.toMain ? 'toMain' : !confirmed.interrupted
      if (!confirmed.value) return true
    }
    try {
      writeFileSync(path, launcherContent(platform, entry, this.env.baseRoot()), 'utf8')
      // 类 Unix 上要可执行位才跑得起来；Windows 不认这个位，跳过即可。
      if (platform !== 'win32') chmodSync(path, 0o755)
      if (exePath !== undefined && exeSource !== undefined) writeFileSync(exePath, readFileSync(exeSource))
    } catch {
      this.terminal.clearLines()
      this.terminal.writeLines([LAUNCHER_NO_PERMISSION, path])
      const back = await this.prompt.waitEnter(BACK_ENTER)
      return back.toMain ? 'toMain' : !back.interrupted
    }
    this.terminal.clearLines()
    this.terminal.writeLines([
      launcherGenerated(name),
      launcherLocation(path),
      ...(exePath === undefined || exeName === undefined
        ? []
        : [launcherGenerated(exeName), launcherLocation(exePath)]),
      LAUNCHER_DONE_HINT,
    ])
    const back = await this.prompt.waitEnter(BACK_ENTER)
    return back.toMain ? 'toMain' : !back.interrupted
  }

  /**
   * 反复显示主菜单直到用户退出。
   *
   * 那一行 `实例名-profile名` 是显示时才拼出来的：实例名允许含 `-`，靠回头拆字符串无法判断断在哪里，
   * 因此每个条目里同时带着实例对象与 profile 名（见 {@link SpaceController.pinnedLaunches}）。
   *
   * 这一层不画自有区域：基础文件夹与版本检查结论并进了提示语（{@link mainMenuTitle}）。列表渲染在
   * 自有区域下方，两者之和一旦超过终端就会滚动，而滚动会把自有区域顶行推进回滚区、再也擦不掉。
   *
   * 每一轮都用 {@link Terminal.clearLines} 擦掉上一轮留下的东西：组件结束时只擦除它自己渲染的那几行，
   * 若不在自己的区域里擦一次，功能正文与上一次的结论就会一轮轮往下堆。
   *
   * 失败时的完整原因不在这里，它由 {@link runMenu} 单独写进终端历史。
   */
  async menuLoop(tags: string[], banner: string | undefined): Promise<void> {
    // 从「实例管理」「版本管理」返回时把光标放回原处。
    const cursor = listCursor()
    for (;;) {
      // 每轮都重新进入备用屏幕：已经占着时是空操作，只有退出过屏幕时才真正执行。
      this.terminal.takeOverScreen()
      // 整个管理器运行期间都不允许库把 raw 模式关掉：它只在组件结束时关、到下一个组件建好才开，
      // 中间那段空隙里按下的方向键会被控制台回显成 `^[[B` 一串字面字符挂在屏幕上。
      this.terminal.takeOverRawMode()
      // 擦掉上一轮的功能正文与结论行。这一层自己不画新内容，但上一轮可能留下过（各功能都会写自己的
      // 结果行），不擦的话它们会一直挂在列表上方。
      this.terminal.clearLines()
      const launches = this.spaceController.pinnedLaunches()
      // 刚从「克隆并建了默认实例」回来时，光标直接停到那个实例的启动项上：用户下一步就是要启动它。
      // 取值只用一次，取完即清，之后仍按正常的光标记忆走。
      if (cursor.key === undefined && this.versionController.pendingLaunchKey !== undefined) {
        cursor.key = this.versionController.markPendingLaunchKeyConsumed()
      }
      // 身份：启动项按「实例 + 目标」定，不用它显示的文字——那一行带着版本与端口，会随启动配置变；
      // 管理项与设置项本身就是固定的功能号。可启动项的目标随条目带上，选中即得。
      //
      // 启动项按实例分组：最前是分组标题 `── 实例 ──`，接着每个实例一行不带横线的标题
      // `实例名(版本)`，其下的条目只写 profile 名。两种标题都不可选中（见 `heading`、`plainHeading`），
      // 因此它们不影响按键与序号。
      const launchEntries: Array<ListEntry & { launch?: (typeof launches)[number] }> =
        launches.length === 0 ? [] : [{ label: MAIN_MENU_INSTANCES_HEADING, key: 'heading:instances', heading: true }]
      let currentSpace = ''
      for (const entry of launches) {
        if (entry.space.name !== currentSpace) {
          currentSpace = entry.space.name
          const version = entry.space.config?.version ?? ''
          launchEntries.push({
            label: `${currentSpace}(${version})`,
            key: `group:${currentSpace}`,
            heading: true,
            plainHeading: true,
          })
        }
        launchEntries.push({
          label: entry.label,
          key: entry.desktop ? `desktop:${entry.space.name}` : `launch:${entry.space.name}:${entry.profile}`,
          launch: entry,
        })
      }
      const entries: Array<ListEntry & { launch?: (typeof launches)[number] }> = [
        ...launchEntries,
        { label: MAIN_MENU_SPACES, key: 'feature:spaces' },
        { label: MAIN_MENU_VERSIONS, key: 'feature:versions' },
        { label: MAIN_MENU_LAUNCHER, key: 'feature:launcher' },
        ...(await this.settingEntries()),
      ]
      // 主菜单分两段：实例启动项、其余功能。两段之间一条线，性质不同——「选中就启动」与「进去还要
      // 再选或改配置」。
      //
      // 没有可启动项时那条线不画：它会紧贴列表顶端、下面什么都没有，看起来像画错了。
      const dividers = launches.length > 0 ? [launchEntries.length] : []
      const picked = await this.prompt.askChoice(
        mainMenuTitle(this.env.baseRoot(), banner),
        entries,
        QUIT,
        false,
        dividers,
        cursor,
      )
      // 主菜单上按了「回主菜单」的快捷键：已经在这里，重画一遍即可。
      if (picked.value === undefined) {
        if (picked.toMain) continue
        return
      }
      const launch = picked.value.launch
      if (launch !== undefined) {
        const flow = launch.desktop
          ? await this.spaceController.launchDesktop(launch.space)
          : await this.spaceController.launchProfile(launch.space, launch.profile)
        // 'toMain' 在主菜单这一层就是「重画」；只有 false（两次 Ctrl+C）才结束脚本。
        if (flow === false) return
        continue
      }
      const handler = picked.value.key === 'feature:spaces'
        ? () => this.spaceController.spaceManagement()
        : picked.value.key === 'feature:versions'
          ? () => this.versionController.versionManagement(tags)
          : picked.value.key === 'feature:launcher'
            ? () => this.generateLauncher()
            : picked.value.key === 'setting:proxy'
              ? () => this.toggleProxy()
              : picked.value.key === 'setting:mirror'
                ? () => this.editElectronMirror()
                : picked.value.key === 'setting:githubProxy'
                  ? () => this.editGithubProxy()
                  : undefined
      // 回到主菜单之后照常重画；只有两次 Ctrl+C 才结束脚本。`toggleProxy` 返回布尔（它不经过询问
      // 组件，没有快捷键可言），因此这里把两者都收敛成「是否结束」。
      if (handler === undefined) return
      const flow = await handler()
      if (flow === false) return
    }
  }

  /**
   * 三个设置项在当前状态下的文案与身份。
   *
   * 它们带状态显示，因此不能写进静态列表：用户看一眼就知道代理开没开、镜像与 GitHub 代理用的是哪个。
   * 身份是固定的功能号，与显示文字无关——代理那些项的文字里带着当前地址。
   */
  private async settingEntries(): Promise<ListEntry[]> {
    const enabled = await this.stateStore.followSystemProxy(isChinaTimeZone())
    const proxy = resolveSystemProxy()
    const proxyLabel = enabled ? proxyOn(proxy?.url) : PROXY_OFF
    const mirror = await this.stateStore.electronMirror(this.mirrorDefault())
    const githubProxy = await this.stateStore.githubProxy(this.proxyDefault())
    return [
      { label: proxyLabel, key: 'setting:proxy' },
      { label: githubProxySet(githubProxy), key: 'setting:githubProxy' },
      { label: mirrorSet(mirror), key: 'setting:mirror' },
    ]
  }

  /**
   * 首次运行时要写进状态文件的镜像默认值。
   * @returns 中国大陆时区返回 npmmirror 地址，其余情况返回空串（不用镜像）。
   */
  private mirrorDefault(): string {
    return isChinaTimeZone() ? electronMirrorDefault() : ''
  }

  /**
   * 首次运行时要写进状态文件的 GitHub 代理默认值。
   * @returns 中国大陆时区返回公共代理前缀，其余情况返回空串（不用代理）。
   */
  private proxyDefault(): string {
    return isChinaTimeZone() ? githubProxyDefault() : ''
  }

  /**
   * 开关代理并把结果应用到当前进程与后续子进程。
   *
   * 只影响本进程与它启动的子进程，不改用户级环境变量：管理器退出之后系统里不留痕迹，也不会影响
   * 用户其他程序。
   */
  async toggleProxy(): Promise<boolean> {
    const next = !(await this.stateStore.followSystemProxy(isChinaTimeZone()))
    await this.stateStore.setFollowSystemProxy(next)
    await this.applyProxy()
    return true
  }

  /**
   * 编辑 Electron 镜像地址。
   */
  async editElectronMirror(): Promise<Flow> {
    const current = await this.stateStore.electronMirror(this.mirrorDefault())
    // 说明另起一行画在输入框上方：并进提示语会让它超过终端宽度折行，续行没有缩进、看不出属于
    // 这条提示。
    this.terminal.clearLines()
    this.terminal.writeLines(mirrorPromptNote(current))
    const typed = await this.prompt.askText(mirrorPrompt(), () => undefined, true)
    if (typed.value === undefined && !typed.cleared) return !typed.interrupted
    // `:e` 要的是「设成空」，留空回车要的是「恢复默认」：两者交出的 `value` 都是空串，靠 `cleared` 分开。
    const value = typed.cleared ? '' : typed.value === '' ? this.mirrorDefault() : (typed.value ?? '')
    await this.stateStore.setElectronMirror(value)
    await this.applyProxy()
    // 直接回设置层，不等回车：那一层的菜单项文字本身带着当前地址，下一帧就是新值。
    return true
  }

  /**
   * 编辑 GitHub 下载代理前缀。
   *
   * 前缀直接拼在 `https://github.com/` 之前，因此末尾必须带 `/`（前缀式代理）或 `=`（查询参数式
   * 代理）。这一点写在输入框上方的说明里——拼错了不会有任何报错，只会得到一个连不上的地址。
   */
  async editGithubProxy(): Promise<Flow> {
    const current = await this.stateStore.githubProxy(this.proxyDefault())
    this.terminal.clearLines()
    this.terminal.writeLines(githubProxyPromptNote(current))
    const typed = await this.prompt.askText(githubProxyPrompt(), () => undefined, true)
    if (typed.value === undefined && !typed.cleared) return !typed.interrupted
    // 同镜像那处：`:e` 设成空，留空回车回默认。
    const value = typed.cleared ? '' : typed.value === '' ? this.proxyDefault() : (typed.value ?? '')
    await this.stateStore.setGithubProxy(value)
    await this.applyProxy()
    // 直接回设置层，不等回车：菜单项文字本身带着当前前缀。
    return true
  }

  /**
   * 把当前的代理、镜像与 GitHub 代理设置落到本进程与后续子进程。
   *
   * 子进程的环境由调用方用 `{ ...process.env }` 拼出来，因此写在这里就等于同时作用于管理器自己与
   * 它启动的一切。
   *
   * **关闭系统代理时必须把三个变量删掉**，不能只是不设置：`process.env` 里可能已经有上一轮（或用户
   * 自己终端）留下的值，留着它们等于关不掉。镜像同理，空串表示让 Electron 走官方源。
   *
   * **GitHub 代理走独立配置文件**：`git clone` 由 git 自己发请求、`dsh plugin add` 由 pnpm 内部的
   * git 解析发请求，两者都不经过这里的代码，只有 git 配置能同时覆盖它们。那份配置只对本管理器的
   * 子进程生效（`GIT_CONFIG_GLOBAL`），用户的 `~/.gitconfig` 不被读写。
   *
   * `gitProxyEnvironment` 里那三个「不弹登录」的变量与代理是否设置无关，因此**始终**设置：网络不稳时
   * 连接错误也会走到凭据询问那条路上，不设就可能停在等待用户输入的窗口上。
   */
  async applyProxy(): Promise<void> {
    const proxy = (await this.stateStore.followSystemProxy(isChinaTimeZone())) ? resolveSystemProxy() : undefined
    if (proxy === undefined) {
      // 静态键逐个删：动态键删除既过不了 lint，也让 `process.env` 落入字典模式。
      delete process.env.NODE_USE_ENV_PROXY
      delete process.env.http_proxy
      delete process.env.https_proxy
      delete process.env.no_proxy
    } else {
      const variables = proxyEnvironment(proxy)
      for (const [name, value] of Object.entries(variables)) {
        if (value !== undefined) process.env[name] = value
      }
    }
    const mirror = await this.stateStore.electronMirror(this.mirrorDefault())
    if (mirror === '') delete process.env.ELECTRON_MIRROR
    else process.env.ELECTRON_MIRROR = mirror

    this.gitConfig.apply(await this.stateStore.githubProxy(this.proxyDefault()))
    const gitVariables = gitProxyEnvironment(this.gitConfig.path())
    for (const [name, value] of Object.entries(gitVariables)) {
      if (value !== undefined) process.env[name] = value
    }
  }

  /**
   * 拉取 tag，失败时先把完整错误打出来并等用户看清，然后进入菜单循环。
   *
   * 失败时必须在进备用屏幕之前打印并等一次回车：进入备用屏幕的序列里含 `2J`（清屏），它会把主缓冲区
   * 上刚打出的内容整屏盖掉，那几行错误等于没显示过。
   *
   * 名字不能叫 `start`：那是 {@link BeanHelper.BeanType} 的生命周期钩子，容器启动时会被无参调用。
   */
  async runMenu(): Promise<void> {
    // 先把代理与镜像写进环境：下面拉 tag 就要联网，晚于它设置等于第一次请求没走代理。
    await this.applyProxy()
    // 启动体检：清掉指向已不存在版本的桌面版记录，并把被手改坏的默认标记改回成立。
    await this.health.run()
    const loaded = await this.versionController.loadTags()
    if (loaded.failure !== undefined) {
      // 此时还在主缓冲区，这行会留在终端历史里。
      console.log(loaded.failure)
      // 等一次回车再切屏：`takeOverScreen` 的 `2J` 会把这屏盖掉。
      const seen = await this.prompt.waitEnter(FETCH_FAILED_ENTER)
      if (seen.interrupted) return
    }
    this.terminal.takeOverScreen()
    await this.menuLoop(loaded.tags, loaded.banner)
  }

  /**
   * `-r` 的直启路径：可选地做当日更新检查，然后启动实例。
   *
   * 这条路径不清屏：终端马上要交给 dsh，清掉的是用户自己的命令行上下文。
   *
   * 检查每天只做一次：这个路径用于「把 dsh 跑起来」，每次启动都拉一次上游会拖慢它；而用户仍需要
   * 知道有新版本，所以留成每日一次而不是彻底不做。
   */
  async startDirect(options: Options): Promise<void> {
    // 同 {@link runMenu}：拉 tag 与被启动的 dsh 都要走代理，设置必须早于任何一次网络请求。
    await this.applyProxy()
    // 同 {@link runMenu}：这条路径也会读实例配置与桌面版就绪状态，同样要先做启动体检。
    await this.health.run()
    if (this.stateStore.needsDailyCheck()) {
      // 这条路径不进备用屏幕（终端马上要交给 dsh），进度提示因此照常用 console.log 留在历史上。
      // 只打版本检查结论：基础文件夹与 tag 个数是菜单要的信息，每次启动都刷一遍没有价值。
      console.log(FETCHING_TAGS)
      const loaded = await this.versionController.loadTags()
      for (const line of loaded.directReport) console.log(line)
      await this.stateStore.markChecked()
    }
    // 给了 -t 就按名字找那个实例；没给就用默认实例。不用 `-t` 时报「没有默认实例」是唯一合理的
    // 说法：一个实例都没有时无从选择，而配置被改坏时也已退回第一个实例（见 `defaultSpace`）。
    const space = options.target === undefined
      ? this.spaceStore.defaultSpace()
      : this.spaceStore.spaceByName(options.target)
    if (space === undefined) {
      if (options.target === undefined) {
        console.error(RUN_NO_SPACE)
        console.error(RUN_NO_SPACE_HINT)
      } else {
        for (const line of runSpaceNotFound(options.target)) console.error(line)
      }
      return await this.exit.quit(1)
    }
    const config = space.config
    if (config === undefined) {
      console.error(spaceConfigUnreadable(space.name, space.root))
      return await this.exit.quit(1)
    }
    // 桌面版与 profile 共用「默认」这一个名额：桌面版标了默认时 `-r` 启动它，否则按 profile 走。
    // 不判桌面版是否可作目标：切换版本时会拒绝换到没有 `apps/desktop` 的版本上，禁用时交回默认，
    // 手改配置造成的组合由启动体检修正（见 `HealthCheck.repairSpace`）。
    if (config.desktop.isDefault) {
      // 未就绪不在这里构建：`-r` 是直启路径，等一次完整准备（几十秒到几分钟）与它的语义不符；
      // 让用户自己决定什么时候去版本管理里构建。
      if (!this.desktopState.isReady(config.version)) {
        for (const line of desktopNotReadyForRun(space.name, config.version)) console.error(line)
        return await this.exit.quit(1)
      }
      // 与 profile 的 `-r` 一样把终端整个交出去：桌面版自己开窗口，管理器不接管屏幕。
      const startedDesktop = await this.spaceController.launchDesktopForRun(space)
      if (startedDesktop.kind !== 'ok') {
        console.error(startedDesktop.kind === 'aborted' ? RUN_ABORTED : runFailed(startedDesktop.detail))
        return await this.exit.quit(1)
      }
      return
    }
    // 「给不出」只有配置被手改坏一种情况，报错时把出路说清楚。
    const profile = this.spaceStore.defaultProfileName(config)
    if (profile === undefined) {
      console.error(RUN_NO_PROFILE)
      console.error(RUN_NO_PROFILE_HINT)
      return await this.exit.quit(1)
    }
    // 管理器只认 web 型 profile；headless / acp / sdk / sdk-minimal 的参数复杂到不该由管理器拼。
    if (!this.profileStore.profileLaunchable(space.name, profile)) {
      for (const line of runProfileUnsupported(profile, space.name)) console.error(line)
      return await this.exit.quit(1)
    }
    // 这条路径不接管屏幕、也不收集输出：终端马上整个交给 dsh，它要自己检测 TTY 并渲染界面。
    // 命令行给的转发参数会整段替换该 profile 存的那份，与 `--` 的既有语义一致。
    const started = await this.local.runVersion(
      inheritRunner(),
      space.name,
      config,
      join(this.env.versionsRoot(), config.version),
      profile,
      options.forwarded,
    )
    if (started.kind !== 'ok') {
      console.error(started.kind === 'aborted' ? RUN_ABORTED : runFailed(started.detail))
      return await this.exit.quit(1)
    }
  }

  /**
   * 解析参数并设定根目录。
   *
   * 这两步的失败都是「给的东西不对」而不是程序出错，只打印一行说明；进入菜单后的失败照常抛出，
   * 那些才是需要看堆栈的缺陷。
   */
  prepare(argv: string[]): Options {
    try {
      const options = parseArgs(argv)
      // 根目录要在任何路径常量被读之前定下来：进入菜单后第一件事就是打印它。
      if (options.root !== undefined) this.env.setBaseRoot(options.root)
      // 启动工作目录同理：它要在第一次启动子进程之前定下来，而这两步都要在路径被读之前完成。
      if (options.cwd !== undefined) this.env.setLaunchCwd(options.cwd)
      return options
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      throw new ExitRequested(1)
    }
  }
}

/**
 * 退出代理的接口。
 *
 * 实现在入口 `main.ts` 里就地注册进容器（`helper.proxy(...)`），这里只声明形状，供控制器按类型取用。
 */
export interface Exiter {
  /**
   * 销毁容器并结束进程。
   *
   * 销毁本身包含终端复位（见 `Terminal.destroy()`），因此调用方不必再单独复位终端。
   * @returns 永不正常返回，返回类型用 `never` 让调用方不必再写后续分支。
   */
  quit(code: number): Promise<never>
}

/**
 * 「该结束了」的信号，由入口捕获后交给退出代理。
 *
 * `prepare()` 是同步的，而退出代理的 `quit()` 是异步的（它要等容器销毁），同步方法里不能 `await`。
 * 于是这里抛一个专用异常把「怎么退出、退多少」交给入口——入口本来就有一段 `try` 包着整个流程，
 * 那是唯一适合收尾的地方。不用 `process.exit` 直接退，是因为那样会跳过容器的销毁。
 */
export class ExitRequested extends Error {
  constructor(readonly code: number) {
    super(`exit requested with code ${String(code)}`)
  }
}
