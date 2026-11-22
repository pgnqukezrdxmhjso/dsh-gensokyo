# 操作成功后不再让用户按回车，新建 profile 加上「新建中」

## 直接原因

两件事，方向相反：一类是**已经结束却还要按一次键**，另一类是**正在跑却什么也不显示**。

前者：删除 profile、profile 改名、新建 profile、设为默认启动、删除实例、改 Electron 镜像、改 GitHub 代理——这些动作做完之后配置已经写好，屏幕上却摆一行结论等回车确认。

后者：新建 profile 要起一个 dsh 子进程（`--profile <名> --from-default-profile web --help`），它装依赖、写目录，期间屏幕是空的。用户输完名字之后什么都看不到，无法判断是在跑还是卡住了。

## 解决方案

1. 七处操作成功后去掉 `waitEnter` 与结论行，直接回到上一层：
   - profile 改名 → 回 profile 管理；
   - 删除 profile → 回 profile 管理；
   - 新建 profile → 回 profile 管理；
   - 设为默认启动（桌面版）→ `continue` 刷新这一层；
   - 删除实例 → 成功即 `return true` 回实例管理；
   - 改 Electron 镜像 / 改 GitHub 代理 → 回设置层。
2. `renameExistingProfile` 与 `renameExistingSpace` 同构：返回值从 `Flow` 改成 `{ flow, name }`，上层按新名字继续留在原层。
3. 新增 `PROFILE_CREATE_IN_PROGRESS = '新建中'`，在 `createProfile` 调用之前写入屏幕。
4. 随之删除已无调用方的文案：`profileRenamed`、`profileCreated`、`PROFILE_DELETED`、`DESKTOP_DEFAULT_DONE`、`SPACE_DELETED`、`mirrorUpdated`、`MIRROR_RESTORED`、`githubProxyUpdated`、`GITHUB_PROXY_CLEARED`。

**失败提示全部保留**：`PROFILE_DELETE_FAILED`、`PROFILE_RENAME_FAILED`、`SPACE_DELETE_FAILED`、`profileCreateFailed` 等仍写结论并等回车。

## 思路

**去掉回车的判据是「下一屏本身是不是就是确认」。** 删除之后那个条目不在列表里了、改名之后列表里就是新名字、改镜像之后菜单项文字带着新地址——这些都是下一帧直接可见的确认，再来一行字等于把同一件事说两遍。而新建 profile 的名字、创建实例的数据目录、生成启动脚本的路径属于**用户需要记住或复制**的内容，那些仍要停下来。

**失败不能一起去掉。** 失败时界面看不出任何变化——列表还是原样，用户会以为自己按错了。因此失败路径保留结论行与回车，那里的一行字是他唯一的线索。

**「新建中」只写四个字，不给进度。** 子进程是 dsh 自己跑的，管理器拿不到它的进度；而给一个假的百分比比不给更糟。

**改名要连带改上层循环的查找键。** 这一条是两个改名函数共同的坑：上层用参数里的旧名字查找，改名成功后 `find` 返回 undefined，整层直接退出去——用户看到的就是「改完名回到了上一层」。因此两处都把名字放进可变量，改名成功时更新它。

## 验证

| 情形 | 结果 |
|---|---|
| profile 改名成功 | 停在 profile 管理，列表里是新名字 |
| 删除 profile 成功 | 回到 profile 管理，该条目已不在列表里 |
| 新建 profile | 先显示「新建中」，成功后回到 profile 管理，新 profile 在列表里 |
| 设为默认启动（桌面版） | 菜单项文字立即变为「已是默认启动」 |
| 删除实例成功 | 回到实例管理，该实例不在列表里 |
| 改镜像 / 改 GitHub 代理 | 回到设置层，菜单项文字带新地址 |
| 上述任一操作失败 | 仍写失败结论并等回车 |
