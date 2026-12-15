// stats 归因的测试：这个工具的价值全在"数字对不对"，所以拿一批**已知构成**的小语料，
// 断言三件事——决策理由分布、判据命中计数、零命中判据列表，都能被算出来。
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { collectStats, formatStats } from "../src/stats.mjs"

const ENTRIES = [
  "在吗", // 纯闲聊 → pass
  "帮我写个爬虫", // 交办 → block（action:verb-artifact / request）
  "这道菜怎么做", // 日常做法问句 → pass
  "文件我放这儿了：report.xlsx", // 产物通道 → block（form:file-name）
  { text: "帮我写个爬虫", dir: "outbound" }, // 同一句走出站，也要被拦
]

test("stats：无参与空行被跳过，总数只算真句子", () => {
  const stats = collectStats([...ENTRIES, "", "   "])
  assert.equal(stats.total, 5)
})

test("stats：决策理由直方图覆盖每条句子", () => {
  const stats = collectStats(ENTRIES)
  const sum = stats.reasons.reduce((n, r) => n + r.hits, 0)
  assert.equal(sum, stats.total)
  const block = stats.reasons.find((r) => r.reason === "action:verb-artifact")
  assert.ok(block && block.hits >= 1, "『帮我写个爬虫』没被记成交办")
  assert.ok(stats.reasons.some((r) => r.reason === "form:file-name"), "文件名形态没被记上")
})

test("stats：判据命中按判据自身正则计数，与谁赢无关", () => {
  const stats = collectStats(ENTRIES)
  const byName = new Map(stats.fired.map((r) => [r.name, r.hits]))
  // 『帮我写个爬虫』两次（入站 + 出站）都会咬到强祈使标记
  assert.equal(byName.get("action:strongRequestMarkers"), 2)
  // 文件名形态只出现在那一条
  assert.equal(byName.get("form:file-name"), 1)
  // 日常做法问句：有 dailyTopic 命中，但因为"放行"方向，它不会出现在决策理由里
  assert.ok(byName.get("action:dailyTopic") >= 1)
})

test("stats：这批语料没碰过的判据要如实列成零命中", () => {
  const stats = collectStats(ENTRIES)
  assert.ok(stats.dead.includes("form:link"), "link 判据不该算命中")
  assert.ok(stats.dead.includes("form:code"))
  assert.equal(stats.dead.length + stats.fired.length, stats.knownCount)
})

test("stats：空语料不报错，数字为 0", () => {
  const stats = collectStats([])
  assert.equal(stats.total, 0)
  assert.deepEqual(stats.reasons, [])
  assert.equal(stats.dead.length, stats.knownCount)
})

test("stats：人读版把三块信息都写出来", () => {
  const out = formatStats(collectStats(ENTRIES))
  assert.match(out, /语料 5 条（high 档）/)
  assert.match(out, /决策理由/)
  assert.match(out, /判据命中/)
  assert.match(out, /零命中判据/)
})

test("stats 子命令：能从 stdin 读语料", () => {
  const bin = fileURLToPath(new URL("../bin/agent-man-gateway.mjs", import.meta.url))
  const r = spawnSync(process.execPath, [bin, "stats", "--file", "-"], {
    input: "在吗\n帮我写个爬虫\n",
    encoding: "utf8",
  })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /语料 2 条/)
  assert.match(r.stdout, /action:verb-artifact/)
})

test("stats 子命令：缺 --file 与坏 JSON 都退 64", () => {
  const bin = fileURLToPath(new URL("../bin/agent-man-gateway.mjs", import.meta.url))
  const noFile = spawnSync(process.execPath, [bin, "stats"], { encoding: "utf8" })
  assert.equal(noFile.status, 64, "缺 --file 应该是用法错")
  const badJson = spawnSync(process.execPath, [bin, "stats", "--file", "-"], {
    input: '{"text": "在吗"\n',
    encoding: "utf8",
  })
  assert.equal(badJson.status, 64, "坏 JSON 应该是用法错")
})