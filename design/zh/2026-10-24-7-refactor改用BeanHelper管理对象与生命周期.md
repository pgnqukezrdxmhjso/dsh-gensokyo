# 改用 BeanHelper 管理对象与生命周期

## 直接原因

用户要求：「看 dsh-llm-codebuddy-power/src/index.ts 学里面的 BeanHelper 用法 把本项目也改成用BeanHelper」，并在追问后明确选择「严格 OO：main.ts 拆成 Controller 类」。

本项目此前是纯函数式结构：14 个模块导出函数，状态散在模块级 `let` 里（`environment.ts` 的 `baseRootOverride`、`launchCwdOverride`，`terminal.ts` 的 `ownedRows`、`cursorOnLastRow`、`owning`，`state.ts` 无状态但有 IO），没有任何类，也没有统一的创建与销毁路径。

## 解决方案

- 引入 `dsh-pgnqukezrdxmhjso-base`，**放在 `devDependencies`**。
- 状态型模块改为继承 `BeanHelper.BeanType` 的类：`Environment`、`Terminal`、`StateStore`、`SpaceStore`、`ProfileStore`、`LocalOperations`。
- `main.ts` 拆成 `VersionController`、`ProfileController`、`SpaceController`、`MenuController` 四个类。
- `prompt.ts` 新增 `useContainer()` 与 `terminalOf()` / `environmentOf()`，供 `pager.ts`、`logview.ts`、`versions.ts` 这些模块级函数取容器里同一份实例。
- `tsdown.config.ts` 关闭 `dts` 生成，`package.json` 去掉 `types` 字段。

## 思路

**放 `devDependencies` 就能在打包时内联进产物，这是有意的选择。** 用户问「能不能在 dev 依赖 然后打包的时候打包到代码里」，答案是可以，而且这才是正确做法。实测 tsdown 的默认外置集合取自 `package.json` 的 `dependencies` + `peerDependencies` + `optionalDependencies`（`format-*.mjs:220-224`），**不包含 `devDependencies`**；因此放进 dev 的包默认就会被内联进产物。产物实测 182.02 KB、构建日志打出 `Detected dependencies in bundle: dsh-pgnqukezrdxmhjso-base`、`grep "from 'dsh-pgnqukezrdxmhjso-base'" dist/main.mjs` 无命中——三条独立证据说明它在产物里而不在运行时依赖里。

**`main.ts` 必须整体重写，增量改会让中间态不可编译。** `writeLines`、`clearLines` 等函数在 `main.ts` 里约 60 处调用，`pager.ts`、`logview.ts`、`prompt.ts` 也有。把 `terminal.ts` 改成类的那一刻，所有调用点同时失效（实测 `tsc` 一次报出 7 个 TS2305）。函数式代码没有 `this`，要拿到 Bean 就只能把调用链上的函数搬进类，因此这是一次原子改写。

**`prompt.ts` 保持模块级函数、只加一个取容器的入口，是因为包成类没有收益。** 用户选的是「严格 OO：main.ts 拆成 Controller」，范围是 `main.ts`；`prompt.ts` 里 `askChoice`/`askText`/`askConfirm`/`waitEnter` 都是无状态交互函数，包成类只会让 30 多个调用点各先取一次实例，收益为零。但那 4 个 `main.ts` 之外的模块级函数（`pager`、`logview`、`versions`）确实需要终端与环境，所以加 `useContainer()` 让入口把容器放进来、它们从容器取**同一份**实例。关键点是「同一份」——各自 `new Terminal()` 会让区域记账分裂成多个副本，`writeLines` 与 `clearLines` 数不到彼此的行，屏幕上就会残留。实测验证 `terminalOf() === helper.instance(Terminal)` 为 `true`。

**`MenuController` 的入口方法不能叫 `start`，否则与生命周期钩子签名冲突。** `BeanType` 有 `start(): void | Promise<void>` 生命周期钩子，容器 `start()` 时会无参调用它。第一版把它命名为 `start(options)`，`tsc` 直接报 TS2416/TS4114：签名不兼容、且缺 `override`。改名为 `runMenu()` 后无参、与钩子不再冲突。这是使用 BeanType 时一个必须知道的约束。

**关闭 `dts` 是因为依赖包不带声明文件。** 首次构建失败于 `UNLOADABLE_DEPENDENCY: 找不到 BeanHelper.d.ts`。实查 `dsh-pgnqukezrdxmhjso-base` 以纯 `.ts` 源码发布（`exports` 指向 `./src/common/*`，`files` 只有 `src/**/*`），**不带 `.d.ts`**；而 tsdown 生成 `main.d.mts` 时要去读那个不存在的声明文件。本包是 CLI（只有 `bin`），消费方导入它的类型没有意义，因此关掉 `dts` 并同步删除 `package.json` 的 `types`，而不是让一个不存在的东西继续被声明。

**`Terminal` 的顶层兜底用 `helper.instance(Terminal)` 而不是 `new Terminal()`，因为裸 `new` 会让 `beanHelper` 为空。** `BeanType` 的构造函数收 `beanHelper`，裸 `new` 会让 `this.beanHelper` 为 undefined，后续任何兄弟取用都会炸。因此容器提到模块顶层，`finally` 里用 `helper.instance(Terminal)` 取同一份实例复位终端——这条路径在任何退出方式下都要执行，取的必须是同一个对象。

**`args.ts`、`github.ts`、`versions.ts`、`keys.ts` 保持模块级导出，因为它们没有生命周期。** 前三个是纯函数（参数解析、HTTP、版本比较），没有生命周期；`keys.ts` 只有常量与字符串拼接。把它们包成 Bean 会增加代理层与字符串键，而不带来任何生命周期收益。
