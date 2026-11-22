#!/usr/bin/env node
/**
 * dsh 多版本管理器的入口：只做容器组装，业务全在 `controllers.ts` 一层之下。
 *
 * 用法：`dsh-gensokyo [-r] [-t 实例名] [--root 基础文件夹] [-- 转发给 dsh 的参数...]`；
 * 在本仓库内开发时用 `pnpm gensokyo` 走同一入口的源码版本。
 *
 * 这个文件刻意只做三件事：建容器、往容器里注册退出代理、把控制权交给菜单。任何一处「要结束了」
 * ——正常退出、参数不对、启动失败、抛出异常——都经容器里的退出代理走同一条收尾路径：销毁容器
 * （其中 `Terminal.destroy()` 复位终端），然后结束进程。
 */
import { BeanHelper } from 'dsh-pgnqukezrdxmhjso-base/common/BeanHelper.ts'
import type { Exiter } from './controllers.ts'
import { ExitRequested, MenuController } from './controllers.ts'

/** 进程级容器。所有 Bean 都由它创建与销毁。 */
const helper = new BeanHelper()

// 退出代理是普通对象而非 Bean：它由容器持有，但自己不参与 `start()` / `destroy()` 遍历——
// 否则「用它来销毁容器」这件事就成了自指。
//
// 用闭包而不是 `this`：`BeanHelper` 的惰性代理会把取到的方法 `bind` 到代理目标上，方法体里的
// `this` 因此不是这个对象；闭包捕获的 `helper` 才是可靠的那一份。
helper.proxy<Exiter>(() => ({
  async quit(code: number): Promise<never> {
    try {
      await helper.destroy()
    } catch {
      // 销毁失败也要退：进程已经在结束路径上，让一个收尾异常把终端留在未复位状态更糟。
    }
    return process.exit(code)
  },
}), 'exit')

/**
 * 走同一条收尾路径：销毁容器并结束进程。
 *
 * 两处调用（异常出口与正常出口）写的是同一件事，抽出来免得将来改其中一处漏掉另一处。`getByName`
 * 对未注册的名字返回 `undefined as T`，而 `'exit'` 就在上面注册过，因此这里不会拿到空值。
 * @param code 进程退出码。
 * @returns 永不正常返回。
 */
async function exitWith(code: number): Promise<never> {
  return await helper.getByName<Exiter>('exit').quit(code)
}

try {
  const menu = helper.instance(MenuController)
  const options = menu.prepare(process.argv.slice(2))
  if (options.run) await menu.startDirect(options)
  else await menu.runMenu()
} catch (error) {
  // `ExitRequested` 是同步路径要求的退出信号（见它的注释），不是错误；其余异常要打出来。
  if (!(error instanceof ExitRequested)) {
    console.error(error instanceof Error ? error.message : String(error))
  }
  await exitWith(error instanceof ExitRequested ? error.code : 1)
}

// 走到这里说明用户正常退出了菜单，也走同一条收尾路径。
await exitWith(0)
