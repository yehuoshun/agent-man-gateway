import { screenOutbound, screenInbound } from "../../src/index.mjs"
const cases = [
  "怎么处理焦虑",
  "我最近压力好大，怎么调整",
  "怎么看待加班这件事",
  "怎么理解爱情",
  "今天吃什么都没胃口",
  "你最近怎么样",
  "哈哈哈哈哈",
  "在吗",
  "帮我分析下我老公这人",
  "这道数学题怎么解",
  "怎么学英语最快",
  "为什么天是蓝的",
  "唐诗宋词哪个更耐读",
  "推荐几本书",
  "周报怎么写比较好",
  "简历怎么写才能过筛",
  "怎么跟领导提加薪",
  "我妈总催婚怎么办",
  "这道菜怎么做",
  "减肥期间怎么吃",
  "孩子不写作业怎么办",
  "怎么理解薛定谔的猫",
  "平行宇宙是什么意思",
  "你觉得 AI 会取代人类吗",
  "帮我看看这段话有没有语病",
]
let fp=0
for (const t of cases) {
  const o = screenOutbound({ text: t, level: "high" })
  const i = screenInbound({ text: t, level: "high" })
  if (o.verdict !== "pass") { fp++; console.log("FP(out)", o.verdict, t, JSON.stringify(o.flags)) }
  if (i.verdict === "block") { fp++; console.log("FP(in)", i.verdict, t, JSON.stringify(i.flags)) }
}
console.log("FP total:", fp, "/", cases.length*2)


