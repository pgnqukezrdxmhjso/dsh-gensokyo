# dsh-gensokyo

![AI-Crap](https://img.shields.io/badge/💩-AI_crap_code-5C4033?style=flat-square) [![npm](https://img.shields.io/npm/v/dsh-gensokyo?style=flat-square)](https://www.npmjs.com/package/dsh-gensokyo)

[English](./README.md)

支持多实例、多版本的 dsh 管理器

> 实例：独立、隔离的 dsh 运行环境，实例可随意更换 dsh 版本

详情见 [design/zh/current.md](design/zh/current.md)。

## 安装

全局安装后用命令调用：

```sh
npm install -g dsh-gensokyo
dsh-gensokyo
```

或装进某个项目，用包管理器调用：

```sh
npm install dsh-gensokyo
npx dsh-gensokyo
```

也可以直接从仓库运行：克隆到任意目录，在本目录安装依赖，用 `pnpm gensokyo` 调用。

```sh
pnpm install
pnpm gensokyo
```

## 使用方法

首次使用：

1. 进入 `版本管理` → `tag 列表` → 选择一个 tag → `克隆到本地` → 按需选择构建选项。构建成功后将自动回到主菜单。
2. 此时主菜单停留在自动创建的实例上，回车即可直接启动 dsh。

> 无任何实例时，克隆并构建成功将自动创建实例 `dsh`，此实例自动设置为 `-r` 的默认实例并固定在主菜单。

直接启动默认实例：

```sh
dsh-gensokyo -r
```

本管理器启动时，基于启动路径，向上寻找第一个含 `versions/` 的目录作为工作根，找不到时，直接使用启动路径。

### 命令行参数

| 参数 | 说明 | 类型 | 必填 |
| --- | --- | --- | --- |
| --root | 强制指定工作根 | string | 否 |
| --cwd | dsh 的工作目录 | string | 否 |
| -r | 直接启动某个实例的默认 profile | boolean | 否 |
| -t | 要启动的实例名；不给时用默认实例 | string | 否 |
| -- | 分隔符：只能放在所有选项之后，跟在它后面的一切原样转发给 dsh 启动指令<br>将直接覆盖 profile 设置中的启动参数而不是追加 | — | 否 |

### 例子

进入菜单：

```sh
dsh-gensokyo
```

启动默认实例的默认 profile：

```sh
dsh-gensokyo -r
```

启动指定实例：

```sh
dsh-gensokyo -r -t dsh
```

启动一个本管理器不支持的 profile 类型：

```sh
dsh-gensokyo -r -t dsh -- --profile headless "run the tests"
```

指定 dsh 的工作目录（`headless` 的工作区是它启动时所在的目录）：

```sh
dsh-gensokyo -r -t dsh --cwd D:\my-project -- --profile headless "run the tests"
```

指定工作根目录：

```sh
dsh-gensokyo --root D:\dsh
```

替换 profile 的参数：

```sh
dsh-gensokyo -r -t dsh -- --port 3000
```

## 功能列表

### 主菜单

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

头部括号内为：当前工作根目录；新版本提示。

> 管理器启动时自动获取 dsh 的最新版本号，发现新版时将进行提示。

实例分组内为被固定的实例的可启动 profile 列表，选中将直接启动 dsh

### 实例管理

```
❯ 1. 创建
 ──────────────────────────
  2. dsh（v0.2.1-rc.2 · 默认 · 已固定）
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

#### 创建

创建一个独立、隔离的 dsh 运行环境

流程：实例名 → 选择 dsh 版本 → 数据来源

能选择的 dsh 版本为本地已经构建的版本

数据来源有：新建、其他实例的数据、本机全局数据（dsh 的默认数据路径 `~/.dsh`）

实例创建完成后将在 `工作根/instances/` 中使用实例名创建目录。

#### 一个实例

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

profile 是 dsh 启动的具体对象，位于 `$DSH_HOME/profiles/<名>/` 。管理器启动的就是实例中的profile

###### 创建

创建一个 web 类型的 profile 

###### 一个 profile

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

###### 桌面版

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

默认的 profile ，无法修改名称、删除

启动时使用的端口将从3080（默认）或启动参数中配置的（优先）起寻找第一个未被占用的

##### 实例

###### 修改 dsh 版本

```
? 选择 dsh 版本
❯ 1. tag 列表 > 远程 tag 列表，选择本地不存在的版本将走构建流程
 ──────────────────────────
  2. v0.2.1-rc.2（桌面版未构建） > 本地版本列表
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

### 版本管理

```
? 版本管理
❯ 1. tag 列表 > 远程 tag 列表
 ──────────────────────────
  2. v0.2.1-rc.2（桌面版未构建） > 本地版本列表
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

#### tag 列表
##### 一个 tag

```
? v0.2.2-rc.5
❯ 1. 克隆到本地 > 可选构建，在没有任何实例并且构建成功后将创建默认实例
  2. 查看 release 说明
 ──────────────────────────
  3. Q 返回
 ──────────────────────────
```

#### 本地版本列表
##### 一个本地版本

```
? v0.2.1-rc.2
❯ 1. 重新构建
  2. 构建桌面版
  3. 删除
 ──────────────────────────
  4. Q 返回
 ──────────────────────────
```

### 生成启动脚本

用于快捷运行默认实例，在管理器执行路径生成 `dsh-gensokyo.sh` | `dsh-gensokyo.cmd` `dsh-gensokyo.exe` 

### 菜单按键

菜单里的每个列表（含确认框）使用同一套按键：

| 按键 | 作用 |
| --- | --- |
| ↑ | 上一项 |
| ↓ | 下一项 |
| ← / PageUp | 上一页，在顶部时绕到末尾 |
| → / PageDown | 下一页，在底部时绕到开头 |
| Enter | 选中当前项 |
| 字母 | 跳到第一个以它开头的条目 |
| Ctrl+H | 回主菜单 |
| Ctrl+C | 任意位置连按两次退出脚本 |

### 日志界面按键

跑子进程时打开日志界面，按键如下：

| 按键 | 子进程运行中 | 运行结束后 |
| --- | --- | --- |
| 空格 / ↓ / PgDn / J | 下一页 | 下一页 |
| B / ↑ / PgUp / K | 上一页 | 上一页 |
| Home | 跳到开头 | 跳到开头 |
| End | 跳到末尾并恢复跟随 | 跳到末尾 |
| q / Esc | 无效 | 离开日志界面，回到菜单 |
| Ctrl+C | 中止子进程及它启动的进程 | 退出整个脚本 |

日志默认跟随最新输出。B / ↑ / Home 往上翻会暂停跟随，End 回到末尾并恢复。最多保留 5000 行，超出时先丢弃最早的。

底行标出当前状态：`运行中`、`已完成`、`出错` 或 `已中止`。

读 release 与看日志使用同一套按键与措辞。

### GitHub 请求次数

获取 tag 与 release 说明需要使用 GitHub api。

60 次/h(未登录) 5000 次/h(已登录)。

管理器将自动读取本机已登录的 git 账号。

## 二次开发

克隆本仓库并安装依赖：

```sh
pnpm install
```

直接跑源码、不构建：

```sh
pnpm gensokyo
```

只做类型检查、不产出文件：

```sh
pnpm typecheck
```

构建发布用的 JavaScript：

```sh
pnpm build
```

### 门禁检查

```sh
pnpm verify
```
来自 `dsh-pgnqukezrdxmhjso-base` 仓库，提供门禁运行器。脚本按相对路径调它，使用时需克隆到本仓库旁边：

```
任意目录/
  dsh-gensokyo/          本仓库
  dsh-pgnqukezrdxmhjso-base/    门禁依赖
```

### 修改启动器 exe

`生成启动脚本` 中的 `dsh-gensokyo.exe`，源码位于 `c/launcher.c`。

编译的 exe 置于同目录，作为 `生成启动脚本` 的文件来源。

改过 C 源码之后重新编译：

```sh
pnpm build:exe
```

编译需要装有「使用 C++ 的桌面开发」的 Visual Studio 或 Build Tools；

exe 的图标取自 `c/ico.ico`，由 `c/launcher.rc` 声明。更换 ico 后，需要重新编译。

### 打包与发布

```sh
pnpm run pack   # 构建，然后在 dist/ 里留下 tarball
pnpm run pub    # 构建、登录，然后发布
```
