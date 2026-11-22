/**
 * 全部显示给用户看的文案。带占位的内容写成函数而不是模板字符串常量，占位值要到调用时才拿到。
 */

export const DESKTOP_TITLE = '桌面版'

/* ── 版本管理里的桌面版 ─────────────────────────────── */

export const VERSION_DESKTOP_BUILD = `构建${DESKTOP_TITLE}`

export const VERSION_DESKTOP_NOT_READY = '桌面版未构建'

export function versionBuildMenuTitle(versionName: string): string {
  return `${versionName}：${VERSION_DESKTOP_BUILD}`
}

/* ── 桌面版在列表里的标记 ────────────────────────────── */

export const DESKTOP_MARK_DEFAULT = '默认'

export const DESKTOP_MARK_DISABLED = '未启用'

export const DESKTOP_MARK_NOT_READY = '未就绪'

export function desktopLine(marks: readonly string[]): string {
  return marks.length === 0 ? DESKTOP_TITLE : `${DESKTOP_TITLE}（${marks.join(' · ')}）`
}

/* ── 桌面版子菜单 ──────────────────────────────────── */

export const DESKTOP_ENABLE = '启用'

export const DESKTOP_DISABLE = '禁用'

export const DESKTOP_SET_DEFAULT = '设为默认启动'

export const DESKTOP_ALREADY_DEFAULT = '已是默认启动'

export const DESKTOP_DELETE_DATA = '删除数据'

export function desktopMenuTitle(spaceName: string): string {
  return `${spaceName}-${DESKTOP_TITLE}`
}

export const DESKTOP_ENABLED_DONE = '已启用'

export function desktopDefaultMoved(profileName: string): string {
  return ` · 默认启动已改为 ${profileName}`
}

export const DESKTOP_DELETE_CONFIRM = '确认删除数据？'

export const DESKTOP_DELETED_DONE = '已删除数据'

export const DESKTOP_DELETE_FAILED = '删除失败：目录仍然存在'

/* ── 构建子菜单 ───────────────────────────────────── */

export const BUILD_ALL = '全流程（三步依次）'

export const BUILD_APP = '1. 构建应用'

export const BUILD_RUNTIME = '2. 准备运行时'

export const BUILD_ELECTRON = '3. 下载 Electron'

export const BUILD_STEP_APP = '构建应用'

export const BUILD_STEP_RUNTIME = '准备运行时'

export const BUILD_STEP_ELECTRON = '下载 Electron'

export const BUILD_NO_PROXY_HINT = '构建中将会下载依赖文件，若下载过慢可在主菜单开启代理'

/* ── 桌面版启动 ───────────────────────────────────── */

export const DESKTOP_PREPARE_FIRST = `未就绪，将执行完整${VERSION_DESKTOP_BUILD}`

export const DESKTOP_PREPARE_FIRST_NOTE = ' · 首次会下载运行时与 Electron，耗时较长'

export const DESKTOP_LAUNCH_FAILED = '启动失败'

/**
 * 形如「qwe 桌面版（v0.2.1-rc.2）」。
 */
export function desktopLogTitle(spaceName: string, versionName: string): string {
  return `${spaceName} ${DESKTOP_TITLE}（${versionName}）`
}

export function desktopBuildLogTitle(versionName: string): string {
  return `准备 ${versionName}`
}

export function desktopMissing(spaceName: string, versionName: string): [string, string] {
  return [`实例 ${spaceName} 的 dsh ${versionName} 没有${DESKTOP_TITLE}`, '请改用带桌面版的 dsh 版本']
}

/* ── 桌面版进程内部日志（desktop.ts）────────────────── */

export const ELECTRON_CHECKING = '正在确认 Electron 二进制……'
export function electronPath(executable: string): string {
  return `Electron 可执行文件：${executable}`
}

export const ELECTRON_NO_PATH = '未取得 Electron 可执行文件路径'

export function buildStepHeading(index: number, total: number, label: string): string {
  return `── 第 ${String(index)}/${String(total)} 步：${label}`
}

export function runningCommand(command: string): string {
  return `正在执行 ${command}……`
}

/* ── 桌面版启动时的环境说明（local.ts）──────────────── */

export function userDataLine(path: string): string {
  return `用户数据：${path}`
}

/* ── 主菜单两个设置项 ───────────────────────────────── */

export function proxyOn(url: string | undefined): string {
  return url === undefined ? '跟随系统代理（系统未设置代理）' : `跟随系统代理（${url}）`
}

export const PROXY_OFF = '跟随系统代理（已关闭）'

export function mirrorSet(mirror: string): string {
  return mirror === '' ? 'Electron 镜像（未设置）' : `Electron 镜像（${mirror}）`
}

/* ── 镜像设置页 ───────────────────────────────────── */

export function mirrorPrompt(): string {
  return 'Electron 镜像地址'
}

export function mirrorPromptNote(current: string): [string, string] {
  return [
    current === '' ? '尚未设置镜像地址' : `当前 ${current}`,
    `留空恢复默认，${CLEAR_INPUT}，${QUIT_INPUT}`,
  ]
}

/* ── GitHub 代理设置页 ─────────────────────────────── */

export function githubProxySet(prefix: string): string {
  return prefix === '' ? 'GitHub 代理（未设置）' : `GitHub 代理（${prefix}）`
}

export function githubProxyPrompt(): string {
  return 'GitHub 代理地址'
}

export function githubProxyPromptNote(current: string): [string, string, string] {
  return [
    current === '' ? '尚未设置代理' : `当前 ${current}`,
    'git 链接将会直接拼接在后面，末尾需带 / 或 =',
    `留空恢复默认，${CLEAR_INPUT}，${QUIT_INPUT}`,
  ]
}

/* ── `-r` 直启路径（console.error）────────────────────── */

export function desktopNotReadyForRun(spaceName: string, versionName: string): [string, string] {
  return [
    `实例 ${spaceName} 的${DESKTOP_TITLE}未就绪，无法通过 -r 启动`,
    `请先不带参数启动，在「版本管理」中选中 ${versionName} 并${VERSION_DESKTOP_BUILD}`,
  ]
}

export const RUN_ABORTED = '已中止启动'

export function runFailed(detail: string): string {
  return `启动失败：${detail}`
}

/* ── 通用按键提示 ─────────────────────────────────── */

export const BACK_ENTER = '回车返回'

/**
 * 按键字母一律大写是「按一下某个键」的通行写法。输入框里的 `:q`、`:e` 相反，那是要逐字键入的文本。
 */
export const BACK_Q = 'Q 返回'

export const QUIT_INPUT = ':q 取消编辑'

export const CLEAR_INPUT = ':e 清空'

/* ── 主菜单 ───────────────────────────────────────── */

export const MAIN_MENU_INSTANCES_HEADING = '实例'

export const MAIN_MENU_SPACES = '实例管理'

export const MAIN_MENU_VERSIONS = '版本管理'

export const MAIN_MENU_LAUNCHER = '生成启动脚本'

/* ── 版本管理 ─────────────────────────────────────── */

export const VERSION_MENU_TAGS = 'tag 列表'

export const VERSION_MENU_TITLE = '版本管理'

export const NO_TAGS = '未找到可用的 tag'

export const PICK_TAG = '选择 tag'

export const TAG_CLONE = '克隆到本地'

export const TAG_RELEASE = '查看 release 说明'

export const TAG_MARK_LOCAL = '本地已存在'

export function tagMenuTitle(version: string): string {
  return version
}

export const PICK_DSH_VERSION = '选择 dsh 版本'

export const PICK_ALL_VERSIONS = 'tag 列表'

export const ENTRY_DISABLED = '这一项当前不可选'

export const VERSION_MARK_NO_DESKTOP = '无桌面版'

export function switchCloneLogTitle(tag: string): string {
  return `${tag}：克隆并构建`
}

export function switchedToVersion(versionName: string): string {
  return `已切换到 ${versionName}`
}

export function switchNoDesktopAborted(versionName: string): [string, string] {
  return [
    `${versionName} 没有桌面版，已中止`,
    '这个实例启用了桌面版，换过去它的桌面版启动项就没有了',
  ]
}

export const VERSION_MARK_NOT_BUILT = '未构建'

export const VERSION_BUILD = '构建'

export const VERSION_REBUILD = '重新构建'

export const VERSION_DELETE = '删除'

export const VERSION_DELETE_BLOCKED = '存在已绑定实例，禁止删除'

export const VERSION_DELETED = '已删除'

export function versionGone(versionName: string): string {
  return `${versionName} 已不存在`
}

export function versionMenuTitle(versionName: string): string {
  return versionName
}

export function versionBuildLogTitle(action: string, versionName: string): string {
  return `${action} ${versionName}`
}

export function versionBuilt(versionName: string): string {
  return `${versionName} 构建完成`
}

export function versionBuildAborted(versionName: string): string {
  return `${versionName} 已中止`
}

export function versionBuildFailed(versionName: string, detail: string): string {
  return `${versionName} 构建失败（${detail}）`
}

export function versionDeleteConfirm(versionName: string): string {
  return `确认删除 ${versionName}？`
}

export const NO_BUILT_VERSION = '没有已构建的 dsh 版本'

export const NO_BUILT_VERSION_HINT = '请先在「版本管理」克隆并构建'

/* ── 实例管理 ─────────────────────────────────────── */

/** 实例管理列表里「创建」那一项。 */
export const SPACE_CREATE = '创建'

export const SPACE_MENU_TITLE = '实例管理'

export const SPACE_MARK_DEFAULT = '默认'

export const SPACE_MARK_PINNED = '已固定'

export function spaceNotBuilt(spaceName: string, versionName: string): [string, string] {
  return [
    `实例 ${spaceName} 的 dsh ${versionName} 未构建`,
    `请先不带参数启动，在「版本管理」中选中 ${versionName} 并构建`,
  ]
}

export function spaceConfigUnreadableShort(spaceName: string): string {
  return `${spaceName}（配置读取失败）`
}

export function spaceConfigUnreadable(spaceName: string, root: string, then?: string): string {
  const consequence = then === undefined ? '' : `，${then}`
  return `读取实例 ${spaceName} 配置失败${consequence}：${root}`
}

export function spaceConfigUnreadableCannotLaunch(spaceName: string, root: string): string {
  return spaceConfigUnreadable(spaceName, root, '无法启动')
}

export const SPACE_PIN = '固定到主菜单'

export const SPACE_UNPIN = '取消固定'

export const SPACE_SET_DEFAULT = '设为默认'

export const SPACE_UNSET_DEFAULT = '取消默认'

export const SPACE_HEADING_PROFILE = 'profile'

export const SPACE_HEADING_SPACE = '实例'

export const SPACE_CHANGE_VERSION = '修改 dsh 版本'

export const SPACE_RENAME = '修改名称'

export const SPACE_DELETE = '删除'

export const SPACE_DELETE_DEFAULT_BLOCKED = '默认实例不可删除'

export const SPACE_DELETE_FAILED = '删除失败：目录仍被占用'

export function cloneCopyGlobalConfirm(path: string): string {
  return `构建成功后将创建默认实例，是否复制本机全局数据（${path}）？`
}

export function spaceDeleteConfirm(spaceName: string): string {
  return `确认删除 ${spaceName}？`
}

export const SPACE_NAME_EMPTY = '实例名不可为空'

export const SPACE_NAME_INVALID = '仅允许字母、数字、下划线与连字符，且不可与已有实例重名'

export function spaceNamePrompt(isFirst: boolean, defaultName: string): string {
  return isFirst ? `实例名（默认 ${defaultName}，${QUIT_INPUT}）` : `实例名（${QUIT_INPUT}）`
}

export function spaceMenuTitle(spaceName: string, versionName: string): string {
  return `${spaceName}（${versionName}）`
}

export const SPACE_DATA_SOURCE = '数据来源'

export const SPACE_DATA_SOURCE_EMPTY = '新建（不复制任何数据）'

export function spaceRenamePrompt(current: string): string {
  return `新的名字（当前 ${current}，${QUIT_INPUT}）`
}

export const SPACE_RENAME_FAILED = '修改失败：目录未能改名'

export function copySpaceData(spaceName: string): string {
  return `复制 ${spaceName} 的数据`
}

export function copyGlobalData(path: string): string {
  return `复制本机全局数据（${path}）`
}

export function spaceCreated(spaceName: string, versionName: string, dataPath: string): [string, string, string] {
  return [`已创建 ${spaceName}`, ` · ${versionName}`, ` · 数据目录 ${dataPath}`]
}

export function spaceCreateFailed(spaceName: string): string {
  return `创建实例 ${spaceName} 失败`
}

/* ── profile 管理 ─────────────────────────────────── */

export const PROFILE_CREATE = '创建'

export const PROFILE_MARK_DEFAULT = '默认'

export const PROFILE_MARK_NOT_LAUNCHABLE = '不可启动'

export const LAUNCH = '启动'

export const PROFILE_EDIT_ARGS = '修改启动参数'

export const PROFILE_RENAME = '修改名称'

export const PROFILE_SET_DEFAULT = '设为默认启动'

export const PROFILE_ALREADY_DEFAULT = '已是默认启动'

export const PROFILE_DELETE = '删除'

export const PROFILE_ARGS_FORBIDDEN = 'profile 参数由本管理器自动指定，无需填写'

/**
 * 只写「在改什么」，当前值、回车去向与退出键由 {@link profileArgsPromptNote} 另起两行画在输入框上方。
 */
export function profileArgsPrompt(): string {
  return '启动参数'
}

export function profileArgsPromptNote(current: string): [string, string] {
  return [
    current === '' ? '尚未设置启动参数' : `当前 ${current}`,
    `留空清空，${CLEAR_INPUT}，${QUIT_INPUT}`,
  ]
}

export function profileArgsUpdated(text: string): string {
  return `启动参数已更新为「${text}」`
}

export const PROFILE_ARGS_CLEARED = '启动参数已清空'

export const PROFILE_NAME_EMPTY = '名称不可为空'

export function profileNameInvalid(builtinNames: readonly string[]): string {
  return `仅允许字母、数字、下划线与连字符，不可重名，也不可使用内置名（${builtinNames.join('、')}）`
}

export function profileRenamePrompt(current: string): string {
  return `新的名字（当前 ${current}，${QUIT_INPUT}）`
}

export function profileCreateUnsupported(spaceName: string, versionName: string): string {
  return `实例 ${spaceName} 的 dsh ${versionName} 版本过低，无法创建 profile`
}

export function profileCreateLogTitle(spaceName: string, profileName: string): string {
  return `创建 profile ${spaceName}-${profileName} 失败`
}

export function profileCreateFailed(profileName: string): string {
  return `未能创建 profile ${profileName}`
}

export function profileUnsupportedType(profileName: string): string {
  return `${profileName} 是保留的 profile 名，不可启动、改名、删除`
}

export const PROFILE_DELETE_DEFAULT_BLOCKED = '默认 profile 不可删除'

export function profileDeleteConfirm(spaceName: string, profileName: string): string {
  return `确认删除 ${spaceName}-${profileName}？`
}

export const PROFILE_DELETE_FAILED = '删除失败：目录仍然存在'

export const PROFILE_RENAME_FAILED = '修改失败：目录可能已不存在'

export const PROFILE_RENAME_ROLLED_BACK = '修改失败：配置未能写入，目录未改动'

export function profileNamePrompt(): string {
  return `profile 名（${QUIT_INPUT}）`
}

export function profileMenuTitle(spaceName: string, profileName: string, marks: readonly string[]): string {
  const suffix = marks.length === 0 ? '' : `（${marks.join(' · ')}）`
  return `${spaceName}-${profileName}${suffix}`
}

/* ── 插件管理 ─────────────────────────────────────── */

export const PROFILE_PLUGINS = '插件管理'

export const PLUGIN_UPGRADE_ALL = '升级所有插件'

export const PLUGIN_MARK_ENABLED = '已启用'

export const PLUGIN_MARK_DISABLED = '已禁用'

export const PLUGIN_ENABLE = '启用'

export const PLUGIN_DISABLE = '禁用'

export const PLUGIN_CHANGE_VERSION = '修改版本'

export const PLUGIN_UPGRADE = '升级插件'

export const PLUGIN_DELETE = '删除'

export const PLUGIN_ENABLED_DONE = '已启用'

export const PLUGIN_DISABLED_DONE = '已禁用'

export const PLUGIN_DELETE_CONFIRM = '确认删除插件？'

export const PLUGIN_DELETED_DONE = '已删除'

export const PLUGIN_MANIFEST_UNREADABLE = '无法读取该 profile 的配置，不能管理插件'

export const PLUGIN_EMPTY = 'profile 内没有插件'

export const PLUGIN_NO_VERSIONS = '没有可选的版本'

export const PLUGIN_ALREADY_LATEST = '已是最新版本'

export const PLUGIN_NO_REMOTE = '查不到远端版本，无法升级'

export const PLUGIN_QUERY_FAILED = '查不到可用版本，无法判断是否需要升级'

/**
 * github 源读的是仓库里的 `package.json`，读不到多半是网络或仓库本身；其余来源查的是 registry 或
 * 本地目录，失败了更可能是「这次查询没成」。
 */
export function pluginUnknownReason(source: string): string {
  return source === 'github' ? PLUGIN_NO_REMOTE : PLUGIN_QUERY_FAILED
}

export const PLUGIN_UPGRADE_UNSUPPORTED = '来源不支持升级，跳过'

export const PLUGIN_UPGRADED_DONE = '已升级'

export const PLUGIN_VERSION_CHANGED_DONE = '已切换版本'

/**
 * 只报版本号，不报类别：`rc` 与 `alpha` 在 semver 里同属 prerelease，但前者功能冻结、后者才刚起步，
 * 用一个类别词盖住两者会让用户判断不了风险。
 */
export function pluginOnlyPrerelease(version: string): string {
  return `没有更新的稳定版，仅有 ${version}`
}

export const PLUGIN_ASK_PRERELEASE = '确认升级上述版本？'

export function pluginPrereleaseOnlyCount(count: number): string {
  return `${count} 个插件没有更新的稳定版，仅有以下版本可升：`
}

export const PLUGIN_PRERELEASE_ROUND_CHANGED = '上游已发布正式版，本次不升级'

export const PLUGIN_PRERELEASE_ALL_CHANGED = '上游已发布正式版，这一批插件本次均无需升级'

export function pluginPrereleaseDone(upgraded: number, failed: number): string {
  return `完成：升级 ${upgraded} 个，失败 ${failed} 个`
}

export const PLUGIN_SAME_VERSION = '这是当前安装的版本'

export const PLUGIN_UPGRADE_HINT = '将重新安装依赖，可能需要下载，耗时较长'

export const PLUGIN_CHECKING_UPSTREAM = '正在查上游版本……'

export function pluginRunning(subcommand: string): string {
  const label = subcommand === 'remove' ? PLUGIN_ACTION_REMOVING : PLUGIN_ACTION_INSTALLING
  return `正在${label}……`
}

const PLUGIN_ACTION_INSTALLING = '安装依赖'

const PLUGIN_ACTION_REMOVING = '卸载插件'

export function pluginCurrentVersion(version: string): string {
  return `${version}（${PLUGIN_MARK_CURRENT}）`
}

export const PLUGIN_MARK_CURRENT = '当前'

export function pluginVersionTitle(profileName: string, pluginName: string): string {
  return `${profileName}：${pluginName} 选择版本`
}

export function pluginOperationLogTitle(pluginName: string): string {
  return `${pluginName} ${PLUGIN_OPERATION_LOG_SUFFIX}`
}

const PLUGIN_OPERATION_LOG_SUFFIX = '插件操作'

export function pluginUpgradeAllLogTitle(profileName: string): string {
  return `${profileName} ${PLUGIN_UPGRADE_ALL}`
}

export function pluginOperationFailed(detail: string): string {
  return `操作失败：${detail}`
}

export function pluginUpgradeAborted(): string {
  return '已中止，其余插件未升级'
}

export function pluginLine(entry: PluginEntryView): string {
  const state = entry.enabled ? PLUGIN_MARK_ENABLED : PLUGIN_MARK_DISABLED
  return `${entry.name}（${entry.version} · ${state}）`
}

/**
 * 只声明界面用到的部分，不引 `plugins.ts` 的类型：文案文件不该反过来依赖业务模块。
 */
export interface PluginEntryView {
  /** 包名。 */
  name: string
  /** 已装版本；读不到时为该插件的 spec 原文，因此不一定是合法版本号。 */
  version: string
  /** 是否启用。 */
  enabled: boolean
}

export function pluginManagementTitle(profileName: string): string {
  return `${profileName}：${PROFILE_PLUGINS}`
}

export function pluginMenuTitle(profileName: string, pluginName: string): string {
  return `${profileName}：${pluginName}`
}

export function pluginVersionChange(from: string, to: string): string {
  return from === '' ? `→ ${to}` : `${from} → ${to}`
}

export function pluginUpgradeLine(name: string, detail: string): string {
  return `· ${name}：${detail}`
}

/**
 * 五项之和必须等于这轮处理的插件数：某一类不列出来，用户会以为那批插件不存在。
 */
export function pluginUpgradeSummary(
  upgraded: number,
  failed: number,
  latest: number,
  waiting: number,
  skipped: number,
): string {
  return `完成：升级 ${String(upgraded)} 个，失败 ${String(failed)} 个，已是最新 ${String(latest)} 个，待确认 ${String(waiting)} 个，跳过 ${String(skipped)} 个`
}

/* ── 日志界面 ─────────────────────────────────────── */

export const LOG_DONE_OK = '已完成'

export const LOG_DONE_FAILED = '出现错误'

export const LOG_DONE_ABORTED = '已中止'

export const LOG_RUNNING_FOLLOW = '运行中 · 跟随'

export const LOG_RUNNING_PAUSED = '运行中 · 已暂停'

export const LOG_NO_OUTPUT = '（无输出）'

export const LOG_ABORT_HINT = 'Ctrl+C 中止'

/**
 * 不写成「已中止」：状态行末尾已经有这三个字。这一行要回答的是「现在到底还在不在跑」。
 */
export const LOG_ABORT_DONE = '子进程已结束'

/* ── 启动器生成 ───────────────────────────────────── */

export const LAUNCHER_NO_ENTRY = '未找到管理器入口，请先构建'

export const LAUNCHER_NO_EXE = '未找到包内的启动器 exe，无法生成'

export const LAUNCHER_NO_EXE_HINT = '发布包不完整，请重新安装本管理器'

export function launcherOverwriteConfirm(names: readonly string[]): string {
  return `确认覆盖 ${names.join(' 与 ')}？`
}

export const LAUNCHER_NO_PERMISSION = '生成失败：没有写入权限'

export const LAUNCHER_DONE_HINT = ' · 运行任意一个即可启动默认实例'

export function launcherGenerated(name: string): string {
  return `已生成 ${name}`
}

export function launcherLocation(path: string): string {
  return ` · 位置 ${path}`
}

/**
 * 挂在结论下面的补充行，以「 · 」起头。
 */
export function bulletLine(text: string): string {
  return ` · ${text}`
}

/* ── 启动与 `-r` ──────────────────────────────────── */

export const FETCHING_TAGS = '正在获取上游 tag……'

/**
 * 不带失败原因：菜单上方那几行受屏幕高度限制，长错误会被截断；完整原因另用 `console.log` 打一次。
 */
export const FETCH_TAGS_FAILED = '获取 tag 失败'

export const FETCH_FAILED_ENTER = '回车进入菜单'

/**
 * 上游只有 alpha 版本时说的那句。
 *
 * 不写「非 alpha」：用户看到的是一次「检查过了、没有结论」，而 alpha 这个词对他判断该怎么办没有
 * 帮助——他也无法据此决定要不要升级。
 */
export const UPDATE_NO_COMPARABLE = '上游暂无正式版本，跳过版本检查'

export function mainMenuTitle(
  baseRoot: string,
  update?: string,
): { primary: string; secondary: string } {
  const primary = '主菜单：'
  const detail = update === undefined ? baseRoot : `${baseRoot}；${update}`
  return { primary, secondary: `（${detail}）` }
}

export function updateNoLocalVersion(latest: string): string {
  return `未能读取本地版本号，无法与最新的 ${latest} 比较`
}

/**
 * 版本检查：发现新版本。
 */
export function updateNewer(current: string, latest: string): string {
  return `发现新版本：本地最高 ${current}，上游最新 ${latest}`
}

/**
 * 与 {@link updateNewer} 分开：那句是给人读的完整句子，用在菜单上方单独占一行时说得清；并进提示语后
 * 括号里放不下那么多字。
 */
export function updateNewerShort(current: string, latest: string): string {
  return `发现新版本：${current} -> ${latest}`
}

export function updateLatestShort(current: string): string {
  return `已是最新：${current}`
}

export function updateLatest(current: string, latest: string): string {
  return `本地最高 ${current} 已是最新（上游最新 ${latest}）`
}

export function fetchTagsFailed(detail: string): string {
  return `获取 tag 失败：${detail}`
}

export function fetchingRelease(tag: string): string {
  return `正在获取 ${tag} 的 release……`
}

export function releaseFetchFailed(detail: string): string {
  return `获取 release 失败：${detail}`
}

export function releaseMissing(tag: string): string {
  return `${tag} 没有发布 release`
}

export function releasePageTitle(tag: string): string {
  return `${tag} release：`
}

export function cloneTargetExists(target: string): string {
  return `${target} 已存在，未做改动`
}

export function cloneBuildConfirm(versionName: string): string {
  return `${versionName}：克隆选项`
}

export const CLONE_BUILD_RUNTIME = '构建本体'

export const CLONE_BUILD_ALL = '构建本体和桌面版'

export const CLONE_BUILD_NONE = '不构建'

export function cloneLogTitle(versionName: string): string {
  return `克隆 ${versionName}`
}

export function cloneAborted(versionName: string): string {
  return `${versionName} 克隆已中止，残留目录已删除`
}

export function cloneFailed(versionName: string, detail: string): string {
  return `${versionName} 克隆失败（${detail}），残留目录已删除`
}

export function cloneBuiltStart(versionName: string): string {
  return `${versionName} 已克隆，开始构建`
}

export function cloneAutoSpace(spaceName: string, versionName: string): string {
  return `没有任何实例，已创建默认实例 ${spaceName}（${versionName}）`
}

export function cloneNoDesktop(versionName: string): string {
  return `${versionName} 不含桌面版，只构建本体`
}

export function cloneDoneNoBuild(versionName: string): string {
  return `${versionName} 已克隆，未构建`
}

export const RUN_NO_SPACE = '没有默认实例，无法启动'

export const RUN_NO_SPACE_HINT = '请先不带参数启动，在「实例管理」中设定默认实例'

export function runSpaceNotFound(target: string): [string, string] {
  return [`未找到实例 ${target}`, '请先不带参数启动，在「实例管理」中查看已有实例']
}

export const RUN_NO_PROFILE = '实例没有任何 profile，无法启动'

export const RUN_NO_PROFILE_HINT = '请先不带参数启动，在实例中创建 profile'

export function runProfileUnsupported(profileName: string, spaceName: string): [string, string] {
  return [
    `默认 profile「${profileName}」不能由本管理器启动`,
    `换个 profile 启动：dsh-gensokyo -r -t ${spaceName} -- --profile ${profileName}`,
  ]
}

/* ── 其他 ─────────────────────────────────────────── */

export const RUNNING_PNPM_CLEAN = '正在执行 pnpm run clean……'

export function launchAborted(who: string): string {
  return `已中止 ${who}`
}

export function launchExited(who: string): string {
  return `${who} 已退出`
}

export function launchFailed(who: string, detail: string): string {
  return `启动 ${who} 失败（${detail}）`
}

export const NO_FREE_PORT = '未找到空闲端口，本次不指定 --port'

/* ── 删除过程 ─────────────────────────────────────── */

/**
 * 只写一句，不给百分比：删除走 `rmSync`，它在整个执行期间占住事件循环，连定时器都不会触发，因此转圈
 * 都动不起来；要报真实进度就得改用异步删除并自己按条目计数，那要么先遍历一遍整棵树，要么每删一个
 * 条目回报一次（几十万次回报本身就成了开销）。
 */
export const DELETE_IN_PROGRESS = '删除中'

/* ── 创建过程 ─────────────────────────────────────── */

/**
 * 创建要起一个 dsh 子进程，它装依赖、写目录，期间屏幕本来就是空的；不给一行字时用户无法判断是在跑
 * 还是卡住了。
 */
export const PROFILE_CREATE_IN_PROGRESS = '创建中'

/* ── 确认框 ───────────────────────────────────────── */

export const CONFIRM_YES = '是'

export const CONFIRM_NO = '否'

/* ── 翻页界面 ─────────────────────────────────────── */

export const PAGE_UP = 'B/↑ 上一页'

export const PAGE_DOWN = '空格/↓ 下一页'

/** 到端时用标记顶替该方向的按键：按下去没反应的按键不该列出来，只删掉又像少了一项。 */
export const AT_TOP = '已到顶'

export const AT_BOTTOM = '已到底'

export const FIRST_LAST = 'Home/End 首尾'

export const QUIT = 'Q 退出'

export const TO_MAIN_HINT = 'Ctrl+H 主菜单'

export function pageHints(atTop: boolean, atBottom: boolean): [string, string] {
  return [atTop ? AT_TOP : PAGE_UP, atBottom ? AT_BOTTOM : PAGE_DOWN]
}
