# 默认实例名从 `default` 改为 `dsh`

## 直接原因

用户要求：「默认实例名 default 改成 dsh」。

第一个实例（一个实例都没有时直接回车创建的那个）原本叫 `default`。

## 解决方案

- `space.ts` 的 `DEFAULT_SPACE_NAME` 改为 `'dsh'`，并在注释里说明为什么取这个名字。
- `main.ts` 的 `createNewSpace` 注释里「`default` 这个名字只留给第一个实例」同步改成 `dsh`。
- `README.md`、`README.zh.md` 的示例命令 `-t default` 全部改为 `-t dsh`，创建说明里的 `default` 一并改为 `dsh`。
- 两份 `current.md` 里对应的那条思路同步更新。

## 思路

改的只是一个常量，但这个常量决定了三处可见行为：输入框的提示语（`实例名（直接回车用 dsh，:q 退出）`）、`-t` 的典型取值、以及 README 里所有示例命令。因此改完常量之后必须把文案一处不漏地跟过去——否则用户照着 README 抄 `-t default` 会得到一个「实例不存在」的错，而代码本身没有任何问题。之所以用 `-replace '-t default','-t dsh'` 批量处理后还逐个核对行号，是因为批量替换在文档里既可能漏（措辞不同的地方）也可能多（`--reporter=default` 这类无关的 `default`）——实测两条正则都只命中了目标行，`--reporter=default`、`default instance` 等表述没有被动到。

名字取 `dsh` 而不是 `default` 是有意义的：这个实例就是「本机那套 dsh 数据」本身——它的 `data/` 就是 DSH_HOME，`-r` 不带 `-t` 时启动的也是它。`default` 只说明「它是缺省值」，读者还得再问一句「缺省的是哪个东西」；`dsh` 直接回答了那个问题，与 `web`（dsh 内置的默认 profile 名）也构成一种读起来顺的关系。

不需要迁移旧实例：`instances/` 目录当前是空的（实查确认），没有已存在的 `default` 实例会因为这个改名而失联。如果将来有人从旧版本升上来，他那个实例仍叫 `default` 且仍然可用——`DEFAULT_SPACE_NAME` 只在「创建第一个实例且名字留空」时被读取，不对既存实例做任何假设，也不参与查找。
