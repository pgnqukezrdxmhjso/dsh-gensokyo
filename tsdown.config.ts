/**
 * 发布产物的打包配置：把自己 `src/` 下的模块合成单个 `dist/main.mjs`。
 *
 * 运行期依赖（`semver`、`@inquirer/prompts`）保持外置不内联：内联会让产物从 44 KB 涨到 163 KB，
 * 而这两个依赖本来就要随包一起被安装，打进产物只是把同一份代码存两遍。
 *
 * **不生成类型声明**：本包是一个 CLI（只有 `bin`），消费方导入它的类型没有意义；而
 * `dsh-pgnqukezrdxmhjso-base` 以纯 `.ts` 源码发布、不带 `.d.ts`，生成声明时 rolldown 找不到
 * `BeanHelper.d.ts` 会直接报 UNLOADABLE_DEPENDENCY 失败。它的代码仍会被内联进 `main.mjs`。
 */
export default {
  /** 入口，打包后整个程序只有这一个文件。 */
  entry: ['src/main.ts'],
  /** 产物目录，已由 .gitignore 排除。 */
  outDir: 'dist',
  /** 产物格式，与 package.json 的 `type: module` 一致。 */
  format: 'esm',
  /** 目标平台，据此把 node 内置模块视为外部依赖。 */
  platform: 'node',
  /** 不生成类型声明，理由见文件头。 */
  dts: false,
  /** 构建前清空产物目录，避免上次构建的残留文件混进发布包。 */
  clean: true,
}
