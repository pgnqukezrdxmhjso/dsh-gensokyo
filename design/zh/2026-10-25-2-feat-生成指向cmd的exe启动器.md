# 生成启动脚本时同时写一个双击可用的 exe

## 直接原因

上一版只生成 `dsh-version-manager.cmd`。用户问「能不能生成个静态的 exe 指向 cmd」——希望目录里有个双击就能用的东西，不必先开终端敲文件名。

## 解决方案

`generateLauncher()` 在写完 cmd 之后，Windows 上再写一个同名的 `dsh-version-manager.exe`：

| 文件 | 内容 |
|---|---|
| `dsh-version-manager.cmd` | 照旧：固化管理器入口与基础文件夹 |
| `dsh-version-manager.exe` | 4096 字节的启动器，不含任何路径，靠自身位置找同目录的 cmd |

exe 的行为：取自身所在目录 → 拼出同目录的 `dsh-version-manager.cmd` → 交给 `%COMSPEC%` 跑 `/s /c ""<路径>""` → 等它结束 → 退出码原样返回。同目录没有 cmd 时打两行错并退出 1。

覆盖确认改成把**已存在的文件名全部列出来**再问一次（`确认覆盖 dsh-version-manager.cmd 与 dsh-version-manager.exe？`），成功回显改成列出两个文件。

新增 `src/launcher-exe.ts`：`launcherExeBytes()` 返回内嵌的 exe 字节（gzip + base64，解压后 4096 字节）。`launcher.ts` 增加 `launcherExeName()`，非 Windows 返回 undefined。

## 思路

**exe 不含任何路径，因为它只需要找到同目录的 cmd。** 若把管理器入口与基础文件夹也写进 exe，那两个文件就成了两份必须同步的配置——用户在 cmd 里改了什么，exe 里还是旧的；而 exe 要能双击用，唯一的前提就是与 cmd 成对存在。让它只做「找到邻居并执行」这一件事，cmd 内容将来怎么变都不用重编 exe。

**exe 存编译产物而不存 C 源码。** 生成脚本时现场编译需要目标机有编译器；这台机器上有 MSVC，但普通用户的机器上不会有，为生成一个 4 KB 的外壳要求装 Visual Studio 显然不成立。存产物则生成时只需拷一次。源码在 [c/launcher.c](../../c/launcher.c)，重编方法与这条决策的完整理由见 [增加 c 目录存放启动器源码](2026-10-25-3-refactor-增加c目录存放启动器源码.md)。

**用 C 写、不链接运行库。** 先用 C# 试过：`csc.exe` 编译产物 4608 字节，但依赖 .NET Framework 运行时——精简版 Windows 或容器里未必有，而这个 exe 的全部工作只是 CreateProcess 一次。改用 C 后试了三种链接方式：默认 127 KB（依赖 KERNEL32 与 VCRUNTIME）、`/MT` 同样 127 KB、`/NODEFAULTLIB` 4096 字节（只依赖 KERNEL32）。选第三种，因为体积直接决定它在仓库里的占用。代价是两个：编译器会为一个结构体清零生成对 `memset` 的调用，得自己写一个；局部大数组会引出运行库里的 `__chkstk`，因此缓冲区全部改成静态变量。

**路径用 `/s /c ""<路径>""` 交给 cmd。** 这一点实测过六种目录名与四种写法：

| 目录名 | `/c "<路径>"` | `/s /c ""<路径>""` | `/c call "<路径>"` |
|---|---|---|---|
| `a b` | 通过 | 通过 | 通过 |
| `a & b` | **拆坏** | 通过 | 通过 |
| `a ^ b` | **拆坏** | 通过 | 失败 |
| `a (b)` | 通过 | 通过 | 通过 |
| `a %PATH% b` | 失败 | 失败 | 失败 |

`%` 那一列是死路：cmd 在拿到路径之前就把 `%VAR%` 展开了，`%%`、`^%`、8.3 短路径三种写法实测都不行。因此 exe 里不为此加分支，`cmd` 自己会报 `The filename, directory name, or volume label syntax is incorrect`，而这类目录名本身就极罕见。

**用 `CreateProcessW` 而不是 ShellExecute。** 试过 ShellExecute：它能在全部目录名（含 `%`）下正确启动，但拿不到子进程句柄，也就拿不到退出码，`-r` 的成败无法传回去。退出码比 `%` 目录的支持重要。

**覆盖确认把两个文件名都写全。** 只写其中一个时，用户看不到自己将要替换掉什么——尤其 exe 是二进制，用户不会去比对它。
