# dsh-gensokyo

![AI-Crap](https://img.shields.io/badge/💩-AI_crap_code-5C4033?style=flat-square) [![npm](https://img.shields.io/npm/v/dsh-gensokyo?style=flat-square)](https://www.npmjs.com/package/dsh-gensokyo)

[中文](./README.zh.md)

**Instance**: an independent, isolated DSH runtime; instances never affect one another.

An instance may bind any dsh version; the manager handles fetching and compiling, so upgrading dsh is easy.

See [design/en/current.md](design/en/current.md) for details.

## Installation

Install it globally and run the command:

```sh
npm install -g dsh-gensokyo
dsh-gensokyo
```

Or install it into a project and run it through the package manager:

```sh
npm install dsh-gensokyo
npx dsh-gensokyo
```

It also runs straight from the repository: clone it into any directory, install dependencies in that directory, and use `pnpm gensokyo`.

```sh
pnpm install
pnpm gensokyo
```

It works from wherever you put it; `pnpm install` installs only this directory's dependencies.

## Usage

On the first run, two things happen in the menu:

1. **Install a version.** Open "Version management", pick one from the upstream tag list, and clone it into `versions/` with a build. Clone and build output share one log view you can scroll while it runs.
2. **Launch it.** Back on the main menu, pressing Enter launches it.

With no instance at all, a successful clone and build creates the instance `dsh` automatically, and that instance becomes the default target of `-r` and is pinned to the main menu.

In daily use there is usually only one command:

```sh
dsh-gensokyo -r
```

It skips the menu and launches the default instance's default profile.

The directory the command runs from decides where the managed data lives: it walks up from there to the first directory containing `versions/`, which becomes this tool's root. If nothing on the way up has one, the current directory becomes the root and a new tree is created there. Use `--root` when the automatic result is not what you want.

### Command-line options

| Option | Description | Type | Required |
| --- | --- | --- | --- |
| -r | Skip the menu and launch an instance's default profile | boolean | no |
| -t | Name of the instance to launch; defaults to the default instance | string | no |
| --root | Root to use instead of the detected one | string | no |
| --cwd | Working directory for the launched dsh | string | no |
| -- | Separator: everything after it is forwarded to dsh verbatim | — | no |

`-t` names a target rather than belonging to `-r`; today only `-r` consumes it, so using `-t` on its own is an error instead of being silently ignored. Anything between the options and `--` that is not recognised is also an error.

What follows `--` **replaces** the arguments stored for that instance's default profile entirely, rather than being appended to them.

### Examples

Enter the menu:

```sh
dsh-gensokyo
```

Launch the default instance's default profile:

```sh
dsh-gensokyo -r
```

Launch a specific instance:

```sh
dsh-gensokyo -r -t dsh
```

Launch a profile this tool does not start itself:

```sh
dsh-gensokyo -r -t dsh -- --profile headless "run the tests"
```

Run the launched dsh in another directory — useful for `headless`, whose workspace is the directory it is started in:

```sh
dsh-gensokyo -r -t dsh --cwd D:\my-project -- --profile headless "run the tests"
```

Manage a different tree:

```sh
dsh-gensokyo --root D:\dsh
```

Replace the default profile's stored arguments:

```sh
dsh-gensokyo -r -t dsh -- --port 3000
```

Arguments after `--` are passed through untouched, so `-r`, `-t`, `--root` and `--cwd` appearing there belong to dsh, not to this tool.

## Features

### Main menu

~~~
? 主菜单：（D:\data\code\deepseek-harness；发现新版本：v0.2.1-rc.2 -> v0.2.2-rc.5）
 ── 实例 ──────────────────
 asd(v0.2.1-rc.2)
❯ 1. web
 dsh(v0.2.1-rc.2)
  2. 桌面版
  3. web
  4. test
 ──────────────────────────
  5. 实例管理
  6. 版本管理
  7. 生成启动脚本
  8. 跟随系统代理（http://127.0.0.1:8889）
  9. GitHub 代理（https://gh-proxy.org/）
  10. Electron 镜像（https://npmmirror.com/mirrors/electron/）
  11. Q 退出

~~~

The parentheses hold the current root directory, and the update notice.

> The manager fetches the latest dsh version on startup and reports it when one is newer.

Each instance group lists the launchable profiles of a pinned instance; selecting one launches dsh directly.

### Instance management

```
❯ 1. 创建
 ──────────────────────────
  2. dsh（v0.2.1-rc.2 · 默认 · 已固定）
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

#### Create

Creates an independent, isolated dsh runtime.

Flow: instance name → dsh version → data source

Only locally built dsh versions can be chosen.

Data sources: new, another instance's data, or the machine's global data (dsh's default path `~/.dsh`).

The instance directory is created as `工作根/instances/<name>/`.

#### Inside an instance

~~~
? dsh（v0.2.1-rc.2）
 ── profile ───────────────
  1. 创建
  2. 桌面版
  3. web（默认）
  4. test
 ── 实例 ──────────────────
❯ 5. 取消固定 > 固定到主菜单
  6. 取消默认 > -r 启动管理器时的默认实例
  7. 修改 dsh 版本
  8. 修改名称
  9. 删除
 ──────────────────────────
  10. Q 返回
 ──────────────────────────
~~~

##### profile

A profile is what dsh actually starts, living at `$DSH_HOME/profiles/<name>/`. The manager launches the profiles inside an instance.

###### Create

Creates a web-type profile.

###### Inside a profile

```
❯ 1. 启动
  2. 设为默认启动 > -r 启动管理器时的默认 profile ，只有实例为默认时才显示
  3. 插件管理 > 管理 profile 的插件
  4. 修改启动参数 > 启动 profile 时的默认参数
  5. 修改名称
  6. 删除
 ──────────────────────────
  7. Q 返回
 ──────────────────────────
```

###### Desktop app

```
? dsh-桌面版
❯ 1. 启动
  2. 设为默认启动
  3. 插件管理
  4. 禁用 > 禁用桌面版
  5. 删除数据 > 删除桌面版的 profile 数据与 Electron 数据
 ──────────────────────────
  6. Q 返回
 ──────────────────────────
```

###### web

The default profile; it cannot be renamed or removed.

The port to launch on is the first free one found from 3080 (the default), or from the one configured in the launch arguments when present (which takes precedence).

##### Instance

###### Change dsh version

```
? 选择 dsh 版本
❯ 1. tag 列表 > 远程 tag 列表，选择本地不存在的版本将走构建流程
 ──────────────────────────
  2. v0.2.1-rc.2（桌面版未构建） > 本地版本列表
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

### Version management

```
? 版本管理
❯ 1. tag 列表 > 远程 tag 列表
 ──────────────────────────
  2. v0.2.1-rc.2（桌面版未构建） > 本地版本列表
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

#### Tag list
##### Inside a tag

```
? v0.2.2-rc.5
❯ 1. 克隆到本地 > 可选构建，在没有任何实例并且构建成功后将创建默认实例
  2. 查看 release 说明
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

#### Local version list
##### Inside a local version

```
? v0.2.1-rc.2
❯ 1. 重新构建
  2. 构建桌面版
  3. 删除
 ──────────────────────────
  4. Q 返回
 ──────────────────────────
```

### Generate launcher

For running the default instance quickly. Generates `dsh-gensokyo.sh` or `dsh-gensokyo.cmd` plus `dsh-gensokyo.exe` in the manager's working directory.

### Menu keys

Every list in the menu (confirmation boxes included) uses the same keys:

| Key | Action |
| --- | --- |
| ↑ | previous item |
| ↓ | next item |
| ← / PageUp | previous page, wrapping to the end at the top |
| → / PageDown | next page, wrapping to the start at the bottom |
| Enter | select the highlighted item |
| a letter | jump to the first item starting with it |
| Ctrl+H | back to the main menu |
| Ctrl+C | pressed twice anywhere to exit the script |

### Log view keys

Running a subprocess opens the log view, whose keys are:

| Key | While the subprocess runs | After it ends |
| --- | --- | --- |
| space / ↓ / PgDn / J | next page | next page |
| B / ↑ / PgUp / K | previous page | previous page |
| Home | jump to the start | jump to the start |
| End | jump to the end and resume following | jump to the end |
| q / Esc | no effect | leave the log view and return to the menu |
| Ctrl+C | abort the subprocess and the processes it started | exit the whole script |

The log follows the newest output by default. Scrolling up with B / ↑ / Home pauses following, and End returns to the end and resumes it. At most 5000 lines are kept, dropping the oldest first.

The bottom line states the current condition: `运行中`, `已完成`, `出错` or `已中止`.

Reading a release and viewing a log use the same keys and the same wording.

### GitHub request limits

Fetching tags and release notes uses the GitHub API.

60/h (not signed in), 5000/h (signed in).

The manager reads the machine's signed-in git account automatically.

## Secondary development

Clone this repository and install dependencies in this directory:

```sh
pnpm install
```

Run the sources without building:

```sh
pnpm gensokyo
```

Type-check without emitting anything:

```sh
pnpm typecheck
```

Build the JavaScript that gets published:

```sh
pnpm build
```

Change behaviour by editing the files under `src/`. The build type-checks first and then bundles everything into the single file `dist/main.mjs`, which is what gets published; a type error fails the build before anything is written.

### Gate checks

`pnpm verify` needs `dsh-pgnqukezrdxmhjso-base` in addition to this repository — a separate repository providing the gate runner. The script calls it by relative path, so clone it next to this repository:

```
any directory/
  dsh-gensokyo/          this repository
  dsh-pgnqukezrdxmhjso-base/    the gate dependency
```

They only need to sit side by side; the parent directory can be named anything. Without it only `pnpm verify` is unavailable — `pnpm gensokyo`, `pnpm build` and `pnpm typecheck` are unaffected, and using the tool never needs it.

### Changing the launcher exe

On Windows, "Generate launcher" also writes a `dsh-gensokyo.exe` whose source is `c/launcher.c`; the compiled exe sits in that same directory, and generation copies it verbatim rather than keeping a second copy. After changing the C source, rebuild:

```sh
pnpm build:exe
```

That compiles `c/dsh-gensokyo.exe`. It needs Visual Studio or Build Tools with "Desktop development with C++" installed; without it the command fails and leaves the existing artifact untouched. Ordinary use and `pnpm build` never need it.

The exe takes its icon from `c/ico.ico`, declared by `c/launcher.rc`. Change the icon by replacing that file and rerunning the command above; deleting the ico temporarily also compiles, yielding an exe with no custom icon at about 4 KB.

The sizes inside the icon determine how sharp each view looks. Windows' four views request `16`, `32`, `48` and `256` respectively and take the smallest entry no smaller than the request, so an ico should carry all four; whichever is missing makes that view downscale a larger one. The current ico has exactly these four.

### Packaging and publishing

```sh
pnpm run pack   # build, then leave a tarball in dist/
pnpm run pub    # build, log in, then publish
```

Both start with the build, so the tarball always carries freshly built output. Use `pnpm run pack`, not `pnpm pack`: the latter is pnpm's own packaging command and ignores the script of the same name, producing a tarball with no `dist/` in it.

A bare `npm publish` or `pnpm publish` does not build first, so run one of the two scripts above instead of publishing directly.

---

No runtime invariant companion is published because this repository is a development-time tool with no runtime registration and no independent runtime relation to check.
