/**
 * TCP 端口的占用探测。
 *
 * 无状态工具：只依赖 `node:net`，不读配置、不碰容器，可以整体搬到别的项目。
 */
import { createServer } from 'node:net'

/** 端口号的上限。 */
const MAX_PORT = 65535

/**
 * 在某个地址上试着绑定一个端口。
 */
function canBind(host: string, port: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const server = createServer()
    server.once('error', () => {
      resolve(false)
    })
    server.once('listening', () => {
      server.close(() => {
        resolve(true)
      })
    })
    server.listen({ host, port, exclusive: true })
  })
}

/**
 * 端口是否空闲。
 *
 * **两个地址都要试**：Windows 上绑定 `0.0.0.0` 发现不了 `127.0.0.1` 已被占用，反过来也一样
 * （实测：`127.0.0.1:34567` 被占时绑 `0.0.0.0:34567` 仍然成功），因此只探一个地址会把已占用的
 * 端口判成空闲，启动后与别人抢同一个端口。
 */
export async function isPortFree(port: number): Promise<boolean> {
  if (!Number.isInteger(port) || port < 1 || port > MAX_PORT) return false
  // 顺序而非并发：两个探测都要绑同一个端口，并发时它们会互相判成「被占用」。
  if (!(await canBind('0.0.0.0', port))) return false
  return await canBind('127.0.0.1', port)
}

/**
 * 从起点向上找第一个空闲端口。
 *
 * 只增不减：起点是用户自己写下的端口时，他希望「能就用这个」，往上挪一格比往下更符合预期。
 * 不设窗口上限——探测一次约 1 毫秒（实测），正常情况下一两格就能找到；设了窗口反而要定义「窗口内
 * 没找到」这种用户无法处置的状态，而那种状态下能给的结论只有「换个端口」。
 *
 * 最坏情况是整段到顶都被占用，那时要扫几万次、接近一分钟。这不成问题：真到那一步本身说明机器上
 * 跑着几万个监听，继续等下去比给一个「找不到端口」的报错更接近用户想要的。
 */
export async function findFreePort(from: number): Promise<number | undefined> {
  for (let port = Math.max(1, from); port <= MAX_PORT; port += 1) {
    if (await isPortFree(port)) return port
  }
  return undefined
}

/**
 * 已拆好的参数里 `--port` 指定的值。
 *
 * 只认 `--port <值>` 与 `--port=<值>` 两种写法；值不是合法端口号时当作没写。
 *
 * **取最后一个而不是第一个**：`--port` 是交给 dsh 解析的，而它用 commander 处理，重复给出时后者
 * 覆盖前者（实测 `--port 3080 --port 3090` 得到 3090）。这里若报第一个，管理器在日志标题里显示的
 * 端口就会与实际监听的不同——用户照着标题去开浏览器，开到的是空端口。
 *
 * 不合法的那一项跳过、继续看后面的，而不是就此放弃：写成 `--port abc --port 3090` 时，后一个才是
 * 用户真正要的。
 */
export function portInArgs(args: string[]): number | undefined {
  let found: number | undefined
  for (const [index, arg] of args.entries()) {
    const raw = arg === '--port' ? args[index + 1] : arg.startsWith('--port=') ? arg.slice(7) : undefined
    if (raw === undefined) continue
    const port = Number(raw)
    if (Number.isInteger(port) && port >= 1 && port <= MAX_PORT) found = port
  }
  return found
}

/**
 * 去掉参数里的 `--port` 及其值，两种写法都处理。
 */
export function stripPort(args: string[]): string[] {
  const kept: string[] = []
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? ''
    if (arg === '--port') {
      index += 1
      continue
    }
    if (arg.startsWith('--port=')) continue
    kept.push(arg)
  }
  return kept
}
