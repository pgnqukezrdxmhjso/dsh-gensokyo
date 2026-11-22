# profile manifest 的 dsh 字段必须先是普通对象

## 直接原因

`readManifest` 把读到的内容归一化后写回磁盘，而它在归一化时对 `manifest.dsh` 直接做了断言：

```ts
const dsh = manifest.dsh as { profile?: { bundles?: unknown } } | undefined
```

类型断言只对声明负责，不检查磁盘上的 JSON 实际长什么样。而返回值里用了展开运算符：

```ts
return { ...manifest, dependencies, dsh: { ...dsh, profile: { ...dsh?.profile, bundles } } }
```

展开运算符对非对象的行为是：字符串按索引展开，数字与布尔展开成空对象。

| `dsh` 的值 | `{ ...dsh }` 的结果 |
|---|---|
| `'abc'` | `{"0":"a","1":"b","2":"c"}` |
| `['x','y']` | `{"0":"x","1":"y"}` |
| `42` / `true` / `null` | `{}` |

前两种会把三个垃圾键写回用户的 `package.json`。触发路径很具体：用户在插件管理里启用或禁用一个插件，`setEnabled` 会把归一化结果整个写回。

## 解决方案

在断言之前加类型守卫：

```ts
const rawDsh = manifest.dsh
const dsh = typeof rawDsh === 'object' && rawDsh !== null && !Array.isArray(rawDsh)
  ? rawDsh as { profile?: unknown }
  : undefined
```

数字、布尔、`null` 展开本来就得到空对象，但一并归一仍然更省事——后面那份代码不必区分「不是对象」与「是对象但没有 profile」两种情况。

## 思路

**这个文件读进来是为了写回去，因此每个字段都得当成不可信输入。** 如果只是读出来显示，断言错了顶多显示得难看；但 `setEnabled` 会把归一化结果整体写回磁盘，任何在这一步被放行的脏数据都会被持久化，用户手写的内容因此被永久破坏。

**守卫用三段式，三个条件都不可省。** `typeof === 'object'` 拦住字符串与数字；`!== null` 单独写是因为 `typeof null` 也是 `'object'`；`!Array.isArray` 拦住数组——数组是对象但不能当键值容器，展开会得到数字下标。

**断言留在守卫之后，而不是取消断言。** 守卫已经把值收窄到「普通对象」，此时断言成具体结构是安全的：它只是告诉编译器接下来按什么形状访问，运行时的安全性由前面那个守卫负责。取消断言会退化成一连串 `as Record<string, unknown>` 的读取，读起来更差。

**同类问题在这一份数据上有两层，这里只修了外层。** `dsh.profile` 那层的校验在另一轮补上，两者是同一类缺陷的两处实例。

## 验证

| `manifest.dsh` 的值 | 归一化后的 `dsh` |
|---|---|
| `'abc'` | `{ profile: { bundles: [] } }` |
| `['x','y']` | `{ profile: { bundles: [] } }` |
| `42` | `{ profile: { bundles: [] } }` |
| `null` | `{ profile: { bundles: [] } }` |
| 缺失 | `{ profile: { bundles: [] } }` |
| `{ profile: { bundles: ['a'] } }` | 原样保留 |

| 检查项 | 结果 |
|---|---|
| 字符串展开成索引键 | 不再发生 |
| 数组展开成索引键 | 不再发生 |
| 用户原有的其它字段 | 由 `...manifest` 原样保留 |
| `npx tsc --noEmit` | 0 错误 |
| `npx oxlint src` | 0 警告 0 错误 |
| `pnpm verify` | 11 项全过 |
