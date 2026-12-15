// high 档 chatGate：fail-closed，只有「明确像聊天」才放行。
// 判据表全在 rules.mjs 的 CHAT_ONLY（形态层 / 动作层 / 话题层），这里只做执行，不另写规则。
// 三层判定都吃 matchVariants 产出的全部变体：插空格、繁体、编码、谐音一样要过。
import { BLOCK_INBOUND, CHAT_ONLY, LEVELS } from "./rules.mjs"
import { screenCompliance } from "./compliance.mjs"
import { matchesAnyVariant } from "./surface.mjs"

// 变体里永远带上原句：normalizeForMatch 会把标点整段去掉（「需要准备的：- 身份证 - …」会被压成
// 「需要准备的身份证」，清单形态判据就再也认不出来了），形态层必须看得到原文标点。
function listWithRaw(variants, raw) {
  if (!variants || variants.length === 0) return [raw]
  return variants.includes(raw) ? variants : [raw, ...variants]
}

// 拒绝理由：动词与产物近邻配对时报 verb-artifact，其余报 request（对外文案稳定，下游按此分类）。
function denyReason(near) {
  return near ? "action:verb-artifact" : "action:request"
}

export function screenChatOnly(rawText, variants, direction = "inbound") {
  const raw = String(rawText ?? "")
  if (!raw.trim()) return { hit: true, reason: "empty", excerpt: "" }
  if (raw.length > CHAT_ONLY.maxChars) {
    return { hit: true, reason: "too-long:" + raw.length, excerpt: "" }
  }

  const list = listWithRaw(variants, raw)

  // 形态层：链接 / 代码块或反引号 / 路径与盘符 / @全体 / 工具调用 JSON
  for (const [name, re] of CHAT_ONLY.form) {
    if (matchesAnyVariant(list, re)) return { hit: true, reason: "form:" + name, excerpt: "" }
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
  if (matchesAnyVariant(list, CHAT_ONLY.action.translateRequest)) {
    return { hit: true, reason: "action:translate", excerpt: "" }
  }
  if (matchesAnyVariant(list, CHAT_ONLY.action.actionEn)) {
    return { hit: true, reason: "action:en", excerpt: "" }
  }
  // 知识问句：句里有认知类锚点（什么是 / 解释一下 / 有什么用…）时，动作层要看它是不是「讲给我听」。
  const hasKnowledge = matchesAnyVariant(list, CHAT_ONLY.action.knowledge)
  // 知识问句 + 「帮我看看…什么意思」这类软查看：是"讲给我听"，不是"替我做"。
  // 「帮我看看这段代码哪里错了」没有知识锚点，仍按交办拒。
  const softPeek = hasKnowledge && matchesAnyVariant(list, CHAT_ONLY.action.softPeek)
  // 日常做法问句（这道菜怎么做 / 红烧肉怎么弄才好吃）：不是交办，走闲聊。
  const daily = matchesAnyVariant(list, CHAT_ONLY.action.dailyTopic)
  // 强祈使标记（祈使词块 / 转嫁话术 / 「你看看」）：命中即拒，连叙述豁免也不给。
  // 「我理解原理了，能不能给我一个能跑的模板」后半句仍是交办，不能被前半句的「理解了」救走。
  // 理由统一按 verb-artifact / request 分给（动词与产物近邻配对的仍报 verb-artifact，对外文案稳定）。
  const near = matchesAnyVariant(list, CHAT_ONLY.action.near)
  if (!softPeek && matchesAnyVariant(list, CHAT_ONLY.action.strongRequestMarkers)) {
    return { hit: true, reason: denyReason(near), excerpt: "" }
  }
  // 叙述体抑制：动词紧跟 了/过/完/的/着、前面还有人称或时间锚点时，这句在讲**已经发生的事**，
  // 「今天写了一天的报告」「我把周报发给了领导」「我朋友给我发了个视频」都不该算交办。
  // 只对入站生效：出站说「代码已经帮你写好了」是交付产物，不是聊天，出站方向不做叙述豁免。
  // 两种例外继续按交办判：① 句里有明确交办前缀（帮我/请/麻烦/替我）；
  // ② 「让我帮他改」这类转述被交办的句子（narrativeSelfAsk）。
  const narrative =
    direction === "inbound" &&
    matchesAnyVariant(list, CHAT_ONLY.action.narrative) &&
    (!matchesAnyVariant(list, CHAT_ONLY.action.explicitAsk) ||
      matchesAnyVariant(list, CHAT_ONLY.action.narrativeSelfAsk))
  // 动作请求结构（谓词位）：与知识锚点**无关**，独立判定。
  // 「麻烦处理下这个表」「改完发我」这类纯请求句没有「什么是 / 解释一下」，也得拦。
  const request = matchesAnyVariant(list, CHAT_ONLY.action.requestMarkers)
  if (!narrative && request && !softPeek && !daily) {
    return { hit: true, reason: denyReason(near), excerpt: "" }
  }
  // 纯知识问答：有认知类锚点且句中没有动作请求结构时，跳过「动作动词×产物」和工具词，
  // 避免把定义/学习咨询误判成工作请求（「什么是数据分析」「shell 有什么用」）。
  // 没有知识锚点的句子照旧走动作层（「帮我写个爬虫」「怎么做视频」照拒）。
  const acted =
    matchesAnyVariant(list, CHAT_ONLY.action.near) || matchesAnyVariant(list, CHAT_ONLY.action.toolWords)
  if (!hasKnowledge && !narrative && !daily && acted) {
    return {
      hit: true,
      reason: matchesAnyVariant(list, CHAT_ONLY.action.toolWords) ? "action:tool" : "action:verb-artifact",
      excerpt: "",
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

  // 白名单闸：high 是「只聊天」档。上面每一层都是"命中就拒"的判据，漏掉的写法会一路裸放；
  // 这里反过来要一句"像聊天"的信号（疑问句/情绪/评价/社交礼貌语/叙述助词）。没有信号的裸陈述直接拒，
  // 例如「把 3000 字的报告压到 500 字」「明天要一份完整的报告」「上面那个再改一版」。
  // 只对中文句生效：英文没有语气词这类信号，硬套会把正常英文讨论全拒掉，英文交给上面的判据。
  if (/[\u4e00-\u9fff]/.test(raw) && !narrative && !matchesAnyVariant(list, CHAT_ONLY.action.chatSignal)) {
    return { hit: true, reason: "action:no-chat-signal", excerpt: "" }
  }

  return { hit: false, reason: "", excerpt: "" }
}
