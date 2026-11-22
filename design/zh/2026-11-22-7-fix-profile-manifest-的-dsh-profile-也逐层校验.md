# profile manifest 的 dsh.profile 也逐层校验

## 直接原因

`readManifest` 会把读到的内容归一化之后写回，因此它的每个展开点都必须是「已经确认是对象」。`dsh` 这一层有校验，它下面那层没有：

```ts
const dsh = typeof rawDsh === 'object' && rawDsh !== null && !Array.isArray(rawDsh)
  ? rawDsh as { profile?: { bundles?: unknown } }
  : undefined
```

`as` 断言让 `dsh.profile` 被当成对象，而实际内容可以是任何东西。归一化时用了 `{ ...dsh?.profile, bundles }`，展开运算符对非对象的行为是：

| `dsh.profile` 的值 | 展开结果 |
|---|---|
| `'abc'` | `{"0":"a","1":"b","2":"c"}` |
| `['a','b']` | `{"0":"a","1":"b"}` |
| `null` / `42` / `true` | `{}` |

前两种会把那三个垃圾键写回用户的 `package.json`。

## 解决方案

把 `profile` 也当成未知值校验一遍，再交给后面的代码：

```ts
const rawProfile = dsh?.profile
const profile = typeof rawProfile === 'object' && rawProfile !== null && !Array.isArray(rawProfile)
  ? rawProfile as { bundles?: unknown }
  : undefined
```

后面的 `rawBundles` 与返回值都改用 `profile`。

## 思路

**`as` 断言只对声明负责，不对运行时负责。** `dsh: { profile?: { bundles?: unknown } }` 这个类型声明是给本文件的代码用的，它不会去检查磁盘上的 JSON 是否真的长这样。只要有一层靠 `as` 定性而没有实际判断，那一层之下的展开就是危险的。

**每一层展开都要单独校验，外层合法不代表内层合法。** 之前只校验了 `dsh` 是对象，于是 `dsh.profile` 那层被漏掉。这是嵌套结构的通病：修一层时容易以为整条链都安全了。

**校验写法与 `dsh` 那层保持三段式。** `typeof === 'object'`、`!== null`、`!Array.isArray` 三个条件缺一不可：`null` 的 `typeof` 也是 `object`，而数组虽然是对象但不能当键值容器。`.filter` 过滤数组那种写法在这里不适用，因为要的是「不是数组就整体丢掉」而不是「丢掉数组里的某些项」。

**归一化的目标是让写回安全，不是让读出的数据好看。** 这些判断不是为了让界面显示得更漂亮，而是因为 `setEnabled` 会把归一化结果整个写回磁盘。任何在这一步被放行的脏数据都会被持久化。

## 验证

| `dsh` 的值 | 归一化后的 `dsh` |
|---|---|
| `{ profile: 'abc' }` | `{ profile: { bundles: [] } }` |
| `{ profile: ['a','b'] }` | `{ profile: { bundles: [] } }` |
| `{ profile: null }` | `{ profile: { bundles: [] } }` |
| `{ profile: { bundles: ['x','y'] } }` | `{ profile: { bundles: ['x','y'] } }` |
| `'str'` | `{ profile: { bundles: [] } }` |
| `{ profile: { bundles: [1,'ok',null] } }` | `{ profile: { bundles: ['ok'] } }` |

| 检查项 | 结果 |
|---|---|
| 字符串展开成索引键 | 不再发生 |
| 数组展开成索引键 | 不再发生 |
| 合法配置原样保留 | 是 |
| 非字符串的 bundle 名被过滤 | 是 |
| `npx tsc --noEmit` | 0 错误 |
| `npx oxlint src` | 0 警告 0 错误 |
