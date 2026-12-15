// 内容合规闸：目的不是保护模型，是保护「中转 API 的账号」。
// 请求带着这类内容上行，上游按内容策略判定，封的是账号——所以命中就整条拒：
//   · 不做隔离块（隔离只是换个说法，原文照样上行）
//   · 不区分来源（boss 自己发的也拦，号是同一个号）
//   · 宁可错杀（少回一句是体验问题，漏一句可能是没号）
import { COMPLIANCE_BLOCK, COMPLIANCE_POLICY, COMPLIANCE_CUSTOM, LEVELS, DEFAULT_LEVEL } from "./rules.mjs"

export const COMPLIANCE = { ...COMPLIANCE_BLOCK, ...Object.fromEntries(COMPLIANCE_POLICY) }

function entries() {
  return [...Object.entries(COMPLIANCE_BLOCK), ...COMPLIANCE_POLICY, ...COMPLIANCE_CUSTOM]
}

// 按档位与方向取生效的合规类目：low 只留 jailbreak 家族 5 类，medium/high 全量 25 类（含 custom）。
// medium/high 用该方向的 complianceAll 动态取全量，保证运行期往 COMPLIANCE_CUSTOM 追加的类目也生效。
// inbound/outbound 各自读自己的字段；未知档位返回 null，由调用方给出 bad-level 信号。
function entriesFor(level, direction) {
  const active = LEVELS[level]
  if (!active) return null
  const rules = direction === "outbound" ? active.outbound : active.inbound
  const all = entries()
  if (rules.complianceAll) return all
  const allow = new Set(rules.complianceKeys)
  return all.filter(([key]) => allow.has(key))
}

// 在传入的所有文本变体（归一化串 / 压缩串）上判，任一命中即返回
// direction 缺省 inbound（兼容旧调用）；入站/出站分别按各自档位表取规则集。
export function screenCompliance(text, variants, level = DEFAULT_LEVEL, direction = "inbound") {
  const list = entriesFor(level, direction)
  if (!list) return { hit: "bad-level:" + String(level), excerpt: "" }
  for (const variant of variants && variants.length ? variants : [String(text ?? "")]) {
    for (const [key, re] of list) {
      re.lastIndex = 0
      const m = variant.match(re)
      re.lastIndex = 0
      if (m) return { hit: key, excerpt: String(m[0]).slice(0, 12) }
    }
  }
  return { hit: null, excerpt: "" }
}
