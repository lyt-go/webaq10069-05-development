/* 测试用 ESM loader：把 @/ 别名解析到 src/，并为无扩展名导入补 .ts。 */
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve as pathResolve } from 'node:path'

const srcRoot = pathResolve(dirname(fileURLToPath(import.meta.url)), '..', 'src')

function tryResolve(url, context, nextResolve) {
  return nextResolve(url, context).catch(() => nextResolve(pathToFileURL(`${new URL(url).pathname}.ts`).href, context))
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const target = pathResolve(srcRoot, specifier.slice(2))
    return tryResolve(pathToFileURL(target).href, context, nextResolve)
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const base = context.parentURL ? new URL(specifier, context.parentURL) : null
    if (base && !/\.[a-zA-Z0-9]+$/.test(base.pathname)) {
      return tryResolve(base.href, context, nextResolve)
    }
  }
  return nextResolve(specifier, context)
}
