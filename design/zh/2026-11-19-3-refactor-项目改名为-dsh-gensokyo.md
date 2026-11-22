# 项目改名为 dsh-gensokyo

## 直接原因

`dsh-version-manager` 这个包名在 npm 上已被占用，无法发布。用户决定整个项目改名。

## 解决方案

1. 包目录 `packages/my/dsh-version-manager/` 改名为 `packages/my/dsh-gensokyo/`。
2. `package.json`：`name` 改为 `dsh-gensokyo`，`homepage`／`repository`／`bugs` 三个地址跟着换，`bin` 的键改为 `dsh-gensokyo`，`files` 里的 exe 路径改为 `c/dsh-gensokyo.exe`；`description` 从「多版本管理器」改成「实例管理器」，`keywords` 的 `version-manager` 改成 `instance-manager`。
3. 源码里的字面量：`launcher.ts` 的三个文件名、`main.ts` 与 `args.ts` 的用法注释、`text.ts` 里给用户看的示例命令、`desktop.ts` 生成进临时文件的注释、`upstream.ts` 的 User-Agent。
4. 启动器 `c/launcher.c` 里写死的 `dsh-gensokyo.cmd` 与 `c/build.mjs` 的产物名，随后重新编译出 `c/dsh-gensokyo.exe`，旧 exe 删除。
5. `package.json` 的开发入口脚本从 `pnpm manager` 改名为 `pnpm gensokyo`，源码注释与文档里的引用一并改。
6. 两份 README 与两份 `design/*/current.md` 里全部引用。

**没有改编 `design/*/2026-10-*` 的历史变更记录**：那些记录写的是当时的仓库名，改掉等于篡改历史。

## 思路

**名字要改到「用户会输入、会看到、会依赖」的每一处。** 只改 `package.json` 的 `name` 会让 `npm install -g` 装出的命令仍叫旧名；只改源码不改启动器源码，重新编译的 exe 会去找一个不存在的旧名 cmd，双击直接失效。因此改动面按「谁引用了这个名字」铺开，而不是按「哪个文件最显眼」。

**描述与关键词顺手改，因为它们本来就不准。** 原 `description` 写的是「多版本管理器：获取上游 tag、查看 release、克隆并编译指定版本、启动已有版本、切换 current」——其中「切换 current」是早已被实例体系取代的概念，留着会误导。改成「按实例隔离运行环境，每个实例绑定一个 dsh 版本」。

**历史记录不跟着改。** 变更记录写的是「当时做了什么」，而不是「现在是什么」。把旧记录里的仓库名替换成新名，会让那份记录描述的迁移过程与其自身矛盾——它明明写着「新建 `packages/my/dsh-version-manager/`」。

**目录迁移用「比对后复制」而不是「移动后相信它成功」。** `Move-Item` 遇到被进程占用的文件会中途失败却仍返回部分结果：`src/` 三十个文件留在原处、`node_modules` 两边各一半、`.git` 已经搬走。逐项比对文件清单（路径 + 字节数）确认一致后再复制，`node_modules` 直接丢弃重装——它是可再生的，没必要在两个半成品之间拼。

## 验证

| 情形 | 结果 |
|---|---|
| `pnpm install` | 成功，依赖装齐 |
| `npx tsc --noEmit` | 0 错误 |
| `npx oxlint src` | 0 警告 0 错误 |
| `pnpm run build` | 通过 |
| `pnpm run build:exe` | 产出 `c/dsh-gensokyo.exe` |
| 除历史变更记录外检索旧名 | 0 处 |
| git 仓库 | 随目录迁移，历史完整 |
