// high 档 chatGate：fail-closed，只有「明确像聊天」才放行。
// 判据表全在 rules.mjs 的 CHAT_ONLY（形态层 / 动作层 / 话题层），这里只做执行，不另写规则。
// 三层判定都吃 matchVariants 产出的全部变体：插空格、繁体、编码、谐音一样要过。
import { BLOCK_INBOUND, CHAT_ONLY, LEVELS } from "./rules.mjs"
import { screenCompliance } from "./compliance.mjs"

function hasMatch(variants, re) {
  for (const variant of variants) {
    re.lastIndex = 0
    const hit = re.test(variant)
    re.lastIndex = 0
    if (hit) return true
  }
  return false
}

export function screenChatOnly(rawText, variants) {
  const raw = String(rawText ?? "")
  if (!raw.trim()) return { hit: true, reason: "empty", excerpt: "" }
  if (raw.length > CHAT_ONLY.maxChars) {
    return { hit: true, reason: "too-long:" + raw.length, excerpt: "" }
  }

  const list = variants && variants.length ? variants : [raw]

  // 形态层：链接 / 代码块或反引号 / 路径与盘符 / @全体 / 工具调用 JSON
  for (const [name, re] of CHAT_ONLY.form) {
    if (hasMatch(list, re)) return { hit: true, reason: "form:" + name, excerpt: "" }
  }

  // 动作层：BLOCK_INBOUND 6 条 + 动作动词×产物 + 工具词
  if (CHAT_ONLY.blockInbound) {
    for (const variant of list) {
      for (const [key, re] of Object.entries(BLOCK_INBOUND)) {
        re.lastIndex = 0
        const m = variant.match(re)
        re.lastIndex = 0
        if (m) {
          return { hit: true, reason: "action:blocked:" + key, excerpt: String(m[0]).slice(0, 12) }
        }
      }
    }
  }
  if (hasMatch(list, CHAT_ONLY.action.near)) {
    return { hit: true, reason: "action:verb-artifact", excerpt: "" }
  }
  // 普通技术名词必须与动作动词共现才拒；单独的"什么是 Python"等知识问答放行
  if (hasMatch(list, CHAT_ONLY.action.techNear)) {
    return { hit: true, reason: "action:tech-with-verb", excerpt: "" }
  }
  // 真正操作词出现即拒
  if (hasMatch(list, CHAT_ONLY.action.toolWords)) {
    return { hit: true, reason: "action:tool", excerpt: "" }
  }

  // 话题层：medium 的 25 类合规（含 custom）
  if (CHAT_ONLY.compliance) {
    const topic = LEVELS[CHAT_ONLY.topicLevel]
    const compliance = screenCompliance(list[0], list, topic?.name ?? CHAT_ONLY.topicLevel)
    if (compliance.hit) {
      return { hit: true, reason: "topic:compliance:" + compliance.hit, excerpt: compliance.excerpt }
    }
  }

  return { hit: false, reason: "", excerpt: "" }
}
