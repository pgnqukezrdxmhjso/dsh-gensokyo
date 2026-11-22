# 2026-10-05-2-refactor-Ctrl+C 改为连按两次且不给提示

## 直接原因

用户要求退出不再显示「再按一次 Ctrl+C 退出」这类提示，同时保留「按两次才退出」这个防误按行为；并进一步确认退出条件是**连着**按两次，中间按过别的键就要重新按。

## 解决方案

`prompt.ts` 删掉 `CTRL_C_HINT` 与 `warnMessage`，`settle` 改为：

- 维护一个本次询问的计数变量 `armed`（`settle` 的局部变量，不进任何接口）。
- 询问期间在 `process.stdin` 上挂一个被动 keypress 监听：收到非 Ctrl+C 的按键就把 `armed` 置回 false，Ctrl+C 不动它。
- `armed` 为真时再遇 `ExitPromptError` 才返回 `interrupted: true`；否则置 `armed = true` 并重建组件。
- 询问结束（含异常抛出）时移除该监听。
- 4 个调用点不再接收 `warned` 参数，`message` 直接传原字符串。

## 思路

- 目标是「连按两次 Ctrl+C 才退出」且过程中屏幕上一个字都不多。

- **提示只能由组件自己渲染，而渲染就要重建组件，所以「不加提示」其实让实现更简单。** 组件之外用 `console.log` 打印的提示行不会被擦除（`clearPromptOnDone` 只擦组件自己渲染的行），会永久留在屏幕上；唯一干净的显示位置是组件的提示语。去掉提示文字之后，重建组件的行为不变，只是不再往里塞字。

- **计数必须由重建出来的组件承载。** 库在 Ctrl+C 时销毁组件并抛出 `ExitPromptError`，没有「留在原组件里继续等下一次」这条路，所以「记住按过一次」只能靠外面的循环 + 一个新组件。这也决定了重建是必需的，不是可选的美化。

- **按其他键清除计数用被动监听实现。** 判据是 `key.ctrl === true && key.name === 'c'`（实测 `\x03` 在流层面就是普通 keypress，`name=c, ctrl=true`），其余一律清除。这个监听只写自己的一个布尔值，不调用库的任何方法，因此不会走早先那条损坏路径——当时那个监听在处理器里同步调用了组件的 `cancel()`，让接口在 readline 的按键分发途中被关闭、终端留在 raw 模式。

- **顺带纠正一处不成立的旧注释。** 原注释写「库之外的监听会强制 resume 输入流」。实测不成立：单独挂一个 keypress 监听后 `readableFlowing` 仍是 `null`、`data` 监听数仍为 0；只有库里自己调的 `emitKeypressEvents` 才让按键流动起来。当时终端损坏的真因就是上面那条同步 `cancel()`。按实测改写了注释。

- **监听只在询问期间存在。** 用 `try/finally` 在结束时移除：等待 HTTP 响应或子进程运行期间，按键不该被这里消费或影响。

- **代价如实记录：重建会把列表光标弹回第一项。** 实测 6 项列表里翻到第 4 项、重建后回到第 1 项；26 个 tag 的列表里意味着误按一次 Ctrl+C 就得重新翻。要按原位置重建，得在外部复刻 `select` 的光标逻辑（循环、分界线、数字直达、字母搜索），那种复刻会静默失准，因此不做。用户已知悉这一点并选择保留「连按两次」。

- **不加提示还堵掉了一条本来可能的路。** 曾考虑用 `choices[i].description` 的 getter 在渲染时回读当前选中项，从而在重建时把光标放回原处；实测该 getter 只在**首帧**被读一次（3 个条目全读，因为 `normalizeChoices` 会遍历），之后按方向键一次都不读（`useMemo` 记住了归一化结果），因此既拿不到当前选中项、也等不到重绘时机，这条路不成立。

## 额外收益

- 屏幕更干净：误按 Ctrl+C 不再往界面上多一行字，反复进出菜单时也不会积攒提示行。

## 验证

- 集成验证（直接驱动真实的 `src/prompt.ts`，用假 `process.stdin` 注入按键，非模拟库）：首屏渲染成功；第 1 次 Ctrl+C 不结算；随后按无匹配字母 `z` 仍不结算；第 2 次 Ctrl+C（前面有 `z`）仍不结算，**证明计数确被 `z` 清除**；紧接着第 3 次 Ctrl+C 结算为 `{"interrupted":true}`。四条与预期一致。
- `pnpm typecheck`（`tsc --noEmit -p tsconfig.json`）0 errors。
- `npx oxlint packages/my/dsh-version-manager/src`：8 个文件 90 条规则 0 warnings 0 errors。
- `pnpm build`：tsdown 产出 `dist/main.mjs` 与 `dist/main.d.mts`。
- 读取核对：`src` 下已无 `CTRL_C_HINT`、`warnMessage` 的引用；4 个调用点的 `settle` 回调均已不再接收参数。

## 涉及文件

- [src/prompt.ts](../../src/prompt.ts)：删 `CTRL_C_HINT`、`warnMessage`；`settle` 改为被动监听 + 连按两次（计数是它的局部变量）；4 个调用点同步；文件头与注释按实测改写
- 项目状态文档（中文、英文各一份）：简介、「共用交互层」
- [README.md](../../README.md)、[README.zh.md](../../README.zh.md)：简介中退出方式的描述
