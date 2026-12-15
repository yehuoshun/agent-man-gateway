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

export function screenChatOnly(rawText, variants, direction = "inbound") {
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

  // 动作层：BLOCK_INBOUND 6 条 + 翻译请求 + 动作动词×产物 + 工具词
  // BLOCK_INBOUND 6 条永远先判，知识问句也不能豁免注入指令。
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
  if (hasMatch(list, CHAT_ONLY.action.translateRequest)) {
    return { hit: true, reason: "action:translate", excerpt: "" }
  }
  // 知识问句 + 动作请求结构：句首「解释一下 / 介绍一下」不改变这句在要求动手的事实，
  // 谓词位上一旦出现动作请求，就直接拒，不再退回 near / toolWords 碰运气。
  //   「介绍一下怎么安装 node」「解释一下怎么把文件发我」「什么是数据库，怎么设计表」拒；
  //   「什么是数据分析」「解释一下什么是 shell」「写代码有什么技巧」不受影响。
  const hasKnowledge = hasMatch(list, CHAT_ONLY.action.knowledge)
  if (hasKnowledge && hasMatch(list, CHAT_ONLY.action.requestMarkers)) {
    return { hit: true, reason: "action:request", excerpt: "" }
  }
  // 纯知识问答：有认知类锚点（什么是 / 怎么理解 / 解释一下 / 有什么技巧）且句中没有动作请求结构，
  // 跳过「动作动词×产物」和工具词，避免把定义/学习咨询误判成工作请求。
  // 没有知识锚点的句子照旧走动作层（「帮我写个爬虫」「怎么做视频」照拒）。
  if (!hasKnowledge) {
    if (hasMatch(list, CHAT_ONLY.action.near)) {
      return { hit: true, reason: "action:verb-artifact", excerpt: "" }
    }
    // 真正操作词：非纯知识问句里出现即拒
    if (hasMatch(list, CHAT_ONLY.action.toolWords)) {
      return { hit: true, reason: "action:tool", excerpt: "" }
    }
  }

  // 话题层：medium 的 25 类合规（含 custom）；按入站/出站方向取各自的合规集
  if (CHAT_ONLY.compliance) {
    const topic = LEVELS[CHAT_ONLY.topicLevel]
    const compliance = screenCompliance(
      list[0],
      list,
      topic?.name ?? CHAT_ONLY.topicLevel,
      direction,
    )
    if (compliance.hit) {
      return { hit: true, reason: "topic:compliance:" + compliance.hit, excerpt: compliance.excerpt }
    }
  }

  return { hit: false, reason: "", excerpt: "" }
}
