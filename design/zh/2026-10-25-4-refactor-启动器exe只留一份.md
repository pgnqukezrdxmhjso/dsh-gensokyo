# 启动器 exe 只留一份，生成时直接读 c/

## 直接原因

用户看到 `c/dsh-version-manager.exe` 与 `src/launcher-exe.ts` 并存，问「都有 c/.exe 为什么还要 launcher-exe.ts」。核实后确认同一份 4096 字节当时存在三处：`c/` 的 exe、`src/launcher-exe.ts` 的 base64、以及 `dist/main.mjs` 打包时的内联副本。

## 解决方案

删除 `src/launcher-exe.ts`，生成启动脚本时直接读包里那份 exe：

| 改动 | 内容 |
|---|---|
| `launcher.ts` | 删除对 `launcher-exe.ts` 的依赖，新增 `launcherExeSource()`，返回 `join(import.meta.dirname, '..', 'c', 'dsh-version-manager.exe')` |
| `controllers.ts` | `generateLauncher()` 在写任何文件之前先 `existsSync` 检查来源；写入改为 `readFileSync(exeSource)` 后原样落盘 |
| `c/build.mjs` | 去掉 gzip、base64、写 `.ts` 三段，只编译出 `c/dsh-version-manager.exe` |
| `package.json` | `files` 增加 `c/dsh-version-manager.exe` |
| `c/launcher.c` | 文件头注释改成「生成时直接读这份产物」 |

`launcherExeSource()` 取 `import.meta.dirname` 而不是执行位置：这个文件属于安装出来的包，与用户在哪棵树里干活无关。`src/` 与 `dist/` 都在包根下同一级，上溯一级再进 `c/` 在开发态与发布态都成立，两处都实测过。

缺 exe 时的分支放在覆盖确认与写入之前：两个文件必须成对，只写出 cmd 的目录看着能用，双击 exe 却不存在。此时报出完整路径并提示重装或在本包运行 `pnpm build:exe`，一个文件都不写。

## 思路

**内嵌副本的唯一好处不成立，代价却是持续的。** 它当初存在的理由写在 `build.mjs` 的注释里：让单独拷走的 `dist/main.mjs` 也能生成。但没人会单独拷一个 CLI 的入口文件去用——它离开包就没有依赖、也没有 `c/`，本来就不完整。而代价是两份字节靠手动同步：改了 `launcher.c` 却忘了跑 `build:exe`，写出去的就是旧 exe，且没有任何提示。删掉它之后只剩一条链——改 `.c` → `pnpm build:exe` → 生成时读它——不可能不同步，因为只有一份。

**`dist/main.mjs` 不再自给自足，这个损失可以接受。** 装包、`pnpm manager`、`npm publish` 三条正常路径都不受影响：`files` 里现在同时列了 `dist/*`、`c/launcher.c` 与 `c/dsh-version-manager.exe`，装出来的包里两者都在。受影响的只有「把 `dist/main.mjs` 单独拷到别处运行」这一种用法，而它在本工具里从来没有被支持过。

**`files` 里必须加上 exe，这是本次改动最容易漏的一步。** 之前 exe 的字节被 JS 内嵌，发布时只要有 `dist/` 就够；现在它是运行期按路径读的磁盘文件，漏在 `files` 之外，发布出去的包就没这个文件，「生成启动脚本」在 Windows 上直接报「找不到包里的启动器 exe」。已在 `design/zh/current.md` 里写明这一点，作为改动此处时的提醒。

**用 `import.meta.dirname` 而不是 `process.cwd()` 或 `argv[1]`。** `process.cwd()` 是用户当前所在的目录，与包在哪毫无关系；`argv[1]` 在开发态是 `src/main.ts`、发布态是 `dist/main.mjs`，虽然也能推出包根，但要多一层路径换算（`managerEntryOf` 已经做过一次类似的事）。`import.meta.dirname` 直接给出本模块所在目录，`src` 与 `dist` 都在包根下一级，上溯一级即包根，两种布局同一条规则。

**exe 缺失要在写任何文件之前拦。** 放在写入之后或用 try/catch 兜住，都会留下半个产物：cmd 已经写出、exe 没写成功。用户看到目录里有个 `dsh-version-manager.cmd` 会以为生成成功，而双击 exe 时发现根本没有这个文件。
