// 档位解析：缺省 medium（兼容旧调用），非法值返回 null 由调用方 fail-closed 拦下。
import { DEFAULT_LEVEL, LEVELS } from "./rules.mjs"

export function resolveLevel(level) {
  if (level === undefined || level === null || level === "") return DEFAULT_LEVEL
  if (typeof level !== "string" || !Object.hasOwn(LEVELS, level)) return null
  return level
}
