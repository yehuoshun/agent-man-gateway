// 出站：一刀切。回复里命中任何一条过滤规则就不发——不打码、不改写、不猜意图。
// 简单粗暴的理由：打码会把一句本来该拦的话变成"看起来能发"的话，留个半成品出去比不发更危险。
//
// 判定前处理与入站共用同一份（surface.mjs）：繁简、拆字、编码、谐音在这里一样要吃透，
// 否则「入站拦得住、出站照样发出去」——回复里带违规内容，封的也是同一个账号。
// 唯一仍按**原文**量的是长度：归一化只用于判定，不是压缩放行的凭证。
//
// 档位（low ⊂ medium ⊂ high，默认 medium）：生效规则键取自 rules.mjs 的 LEVELS。
//   low：credential / localPath / systemPrompt + 合规仅 jailbreak 5 类，不做高熵
//   medium：low + REPLY_BLOCK 其余（phone/email/atAll/promise/privilege/insult）+ 高熵 + 全量合规
//   high：medium + chatGate（fail-closed，只有明确像聊天的话才放行）
import { REPLY_BLOCK, LIMITS, LEVELS } from "./rules.mjs"
import { screenCompliance } from "./compliance.mjs"
import { screenChatOnly } from "./chatgate.mjs"
import { resolveLevel } from "./level.mjs"
import { rememberScreened } from "./send.mjs"
import { matchVariants } from "./surface.mjs"

// 高熵串：不认格式、只认"像不像随机串"，兜住所有没进规则表的新凭据形态。
// 纯十六进制串不算（提交 SHA、对象 ID、UUID 都长这样），这类靠前缀规则兜。
const CANDIDATE = /[A-Za-z0-9+/=_-]{24,}/g
const PURE_HEX = /^[0-9a-f]+$/

function shannon(s) {
  const freq = new Map()
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1)
  let h = 0
  for (const n of freq.values()) {
    const p = n / s.length
    h -= p * Math.log2(p)
  }
  return h
}

export function screenOutbound(input) {
  const text = String(input?.text ?? "")
  const level = resolveLevel(input?.level)

  // 档位写错不许静默降级成 medium：按 fail-closed 拒掉
  if (!level) {
    return {
      verdict: "block",
      text: "",
      level: String(input?.level ?? ""),
      flags: ["bad-level:" + String(input?.level ?? "")],
    }
  }
  const active = LEVELS[level]

  if (!text.trim()) return { verdict: "block", text: "", level, flags: ["empty"] }
  if (text.length > active.outbound.maxChars) {
    return { verdict: "block", text: "", level, flags: ["too-long:" + text.length] }
  }

  // 判定变体：与入站同一个入口，不设名额，所有变体 × 所有规则
  const variants = matchVariants(text)
  const flags = []
  if (variants[0] !== text) flags.push("normalized")

  // 回复里带违规内容，发到微信/QQ 一样会把平台账号搭进去——先判合规
  const compliance = screenCompliance(variants[0], variants, level, "outbound")
  if (compliance.hit) {
    return {
      verdict: "block",
      text: "",
      level,
      flags: ["compliance:" + compliance.hit, ...flags],
      excerpt: compliance.excerpt,
    }
  }

  const replyKeys = new Set(active.outbound.replyKeys)
  for (const variant of variants) {
    for (const [key, re] of Object.entries(REPLY_BLOCK)) {
      if (!replyKeys.has(key)) continue
      re.lastIndex = 0
      const hits = variant.match(re)
      re.lastIndex = 0
      if (hits) {
        return {
          verdict: "block",
          text: "",
          level,
          flags: ["blocked:" + key + ":" + hits.length, ...flags],
          excerpt: String(hits[0]).slice(0, 12),
        }
      }
    }
  }

  if (active.outbound.entropy) {
    for (const m of text.matchAll(CANDIDATE)) {
      const s = m[0]
      if (PURE_HEX.test(s)) continue
      if (shannon(s) >= LIMITS.entropyBits) {
        return { verdict: "block", text: "", level, flags: ["high-entropy:" + s.length] }
      }
    }
  }

  // high 档：medium 之上再过 chatGate（fail-closed，只有明确像聊天的话才放行）
  if (active.chatOnly) {
    const chat = screenChatOnly(text, variants, "outbound")
    if (chat.hit) {
      const reason = chat.reason.startsWith("too-long:") ? chat.reason : "chat-only:" + chat.reason
      return {
        verdict: "block",
        text: "",
        level,
        flags: [reason, ...flags],
        excerpt: chat.excerpt,
      }
    }
  }

  // 登记私有快照：authorize 只认 screenOutbound 真正返回过的 pass 结果，
  // 手工拼造或事后改字段的 screened 都签不出票。
  const result = { verdict: "pass", text, level, flags: [] }
  rememberScreened(result)
  return result
}
