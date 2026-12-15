// 判据归因：一批句子过一遍，回答两个问题——**每条判据咬到了几句**、**哪条一句都没咬到**。
//
// 为什么要按判据（而不是按 reason）计数：动作层的多数 key（knowledge / near / narrative / chatSignal…）
// 是"分支条件"，它们本身不产生 reason —— 只统计 reason 会把它们全算成"零命中"，得出假结论。
// 所以这里直接拿判据自己的正则去咬句子：命中计数与"最后由哪个分支赢"彻底解耦。
//
// 分母口径：只跑 high 档（chatGate 只在这一档生效）；low/medium 走合规与信任链路，判据命中没有意义。
import { BLOCK_INBOUND, CHAT_ONLY } from "./rules.mjs"
import { matchVariants, matchesAnyVariant } from "./surface.mjs"
import { screenInbound, screenOutbound } from "./index.mjs"


// 判据全集：每条都能单独咬句子，因此每条都能被独立计数。
function ruleTable() {
  const rows = []
  for (const [name, re] of CHAT_ONLY.form) rows.push({ name: "form:" + name, re, layer: "form" })
  for (const [key, re] of Object.entries(CHAT_ONLY.action)) {
    rows.push({ name: "action:" + key, re, layer: "action" })
  }
  for (const [key, re] of Object.entries(BLOCK_INBOUND ?? {})) {
    rows.push({ name: "blocked:" + key, re, layer: "blocked" })
  }
  return rows
}

function reasonOf(result) {
  const flags = (result.flags ?? []).filter((f) => f !== "normalized" && f !== "truncated")
  if (flags.length === 0) return "pass"
  const first = flags[0]
  const bare = first.startsWith("chat-only:") ? first.slice("chat-only:".length) : first
  return bare.startsWith("too-long") ? "too-long" : bare
}

export function collectStats(entries, { level = "high" } = {}) {
  const rules = ruleTable().map((r) => ({ ...r, hits: 0, sample: "" }))
  const reasons = new Map()
  const verdicts = new Map()
  let total = 0
  let normalized = 0

  for (const entry of entries) {
    const text = typeof entry === "string" ? entry : String(entry?.text ?? "")
    const dir = typeof entry === "object" && entry?.dir === "outbound" ? "outbound" : "inbound"
    if (!text.trim()) continue
    total += 1

    const variants = [text, ...matchVariants(text)]
    for (const rule of rules) {
      if (matchesAnyVariant(variants, rule.re)) {
        rule.hits += 1
        if (!rule.sample) rule.sample = text.slice(0, 40)
      }
    }

    const result =
      dir === "outbound"
        ? screenOutbound({ text, level })
        : screenInbound({ text, level, source: entry?.source ?? "group:mock-stats", trust: entry?.trust ?? "untrusted" })
    verdicts.set(result.verdict, (verdicts.get(result.verdict) ?? 0) + 1)
    if ((result.flags ?? []).includes("normalized")) normalized += 1
    const why = reasonOf(result)
    reasons.set(why, (reasons.get(why) ?? 0) + 1)
  }

  const fired = rules.filter((r) => r.hits > 0).sort((a, b) => b.hits - a.hits || a.name.localeCompare(b.name))
  const dead = rules.filter((r) => r.hits === 0).map((r) => r.name)
  const reasonList = [...reasons.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

  return {
    level,
    total,
    normalized,
    verdicts: Object.fromEntries([...verdicts.entries()].sort()),
    fired: fired.map(({ name, hits, sample, layer }) => ({ name, hits, sample, layer })),
    dead,
    knownCount: rules.length,
    reasons: reasonList.map(([reason, hits]) => ({ reason, hits })),
  }
}

// 人读版：先给这批语料把闸门推到了什么结果，再给"谁在干活"和"谁一次没响"。
export function formatStats(stats) {
  const lines = []
  const verdicts = Object.entries(stats.verdicts).map(([k, v]) => k + " " + v).join(" / ")
  lines.push("语料 " + stats.total + " 条（" + stats.level + " 档）→ " + verdicts)
  if (stats.normalized) lines.push("其中 " + stats.normalized + " 条带归一化标记（说明有人在改字形/插字符）")
  lines.push("")
  lines.push("决策理由（对外 reason，降序）：")
  if (stats.reasons.length === 0) lines.push("  （没有非空句子）")
  for (const r of stats.reasons) lines.push("  " + String(r.hits).padStart(4) + "  " + r.reason)
  lines.push("")
  lines.push("判据命中（按判据自身正则计数，降序）：")
  if (stats.fired.length === 0) lines.push("  （一条判据都没咬到任何句子）")
  for (const r of stats.fired) {
    lines.push("  " + String(r.hits).padStart(4) + "  " + r.name + "  [" + r.layer + "]  ← " + r.sample)
  }
  lines.push("")
  lines.push("零命中判据（" + stats.dead.length + "/" + stats.knownCount + "，死判据候选）：")
  if (stats.dead.length === 0) lines.push("  （全部判据都至少咬到一条）")
  for (const name of stats.dead) lines.push("  · " + name)
  return lines.join("\n") + "\n"
}