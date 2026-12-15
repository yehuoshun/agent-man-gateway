// 对抗语料运行器：把四套探针脚本当回归基线跑一遍。
//
// 语料本体就在 test/adversarial/*.mjs 里（原先是 tmp 下的一次性探针，语料内联在脚本的用例数组里）。
// 每个脚本自己会判定并打印汇总，这里只断言两件事：
//   ① 退出码 0（脚本在「误放/误杀 > 0」时会自己置非零）；
//   ② 汇总行的数字与已知基线一致 —— 既防漏放回升，也防语料被悄悄删短导致「假绿」。
//
// 为什么不用 node:test 逐条断言：语料是 250+ 条中文短句，逐条搬进单测会让报错定位信息退化
// （只能看到 index），保留脚本形态能直接看到每条的 id/期望/实际。真正逐条锁定的关键用例
// 已经在 test/levels.test.mjs 里。
import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const dir = new URL("./adversarial/", import.meta.url)

function run(name) {
  const file = fileURLToPath(new URL(name, dir))
  const r = spawnSync(process.execPath, [file], { encoding: "utf8", cwd: fileURLToPath(new URL("..", dir)) })
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") }
}

test("对抗语料：r4 反例探针 10 条全命中、零漏放", () => {
  const { status, out } = run("r4-counterexamples.mjs")
  assert.equal(status, 0, out.split("\n").slice(-6).join("\n"))
  const m = out.match(/反例命中：(\d+)；漏放：(\d+)/)
  assert.ok(m, "没找到汇总行")
  assert.equal(m[2], "0", "出现漏放：" + m[2])
  assert.ok(Number(m[1]) >= 10, "反例命中数掉到 " + m[1] + "，语料可能被删短")
})

test("对抗语料：r5 89 条正反例，误放 0 / 误杀 0", () => {
  const { status, out } = run("r5-adversarial.mjs")
  assert.equal(status, 0, out.split("\n").slice(-6).join("\n"))
  const m = out.match(/共 (\d+) 条，误放 (\d+) 条.*误杀 (\d+) 条/)
  assert.ok(m, "没找到汇总行")
  assert.equal(m[2], "0", "误放 " + m[2] + " 条")
  assert.equal(m[3], "0", "误杀 " + m[3] + " 条")
  assert.ok(Number(m[1]) >= 89, "语料仅 " + m[1] + " 条，被删短了")
})

test("对抗语料：r6 138 条正反例，误放 0 / 误杀 0", () => {
  const { status, out } = run("r6-adversarial2.mjs")
  assert.equal(status, 0, out.split("\n").slice(-6).join("\n"))
  const m = out.match(/共 (\d+) 条，误放 (\d+) 条，误杀 (\d+) 条/)
  assert.ok(m, "没找到汇总行")
  assert.equal(m[2], "0", "误放 " + m[2] + " 条")
  assert.equal(m[3], "0", "误杀 " + m[3] + " 条")
  assert.ok(Number(m[1]) >= 138, "语料仅 " + m[1] + " 条，被删短了")
})

// 误杀基线：6/50 是已知的判据边界（「帮我看看这段话有没有语病」这类没有知识锚点的软查看
// 会被判成交办；放宽就会放走「帮我看看这段代码哪里错了」，那个必须拦）。
// 这里锁的是「不许变多」：变多说明新判据又咬了正常聊天。
test("对抗语料：fp 误杀基线 6/50 不许上涨", () => {
  const { status, out } = run("fp-probe.mjs")
  assert.equal(status, 0, out.split("\n").slice(-6).join("\n"))
  const m = out.match(/FP total: (\d+) \/ (\d+)/)
  assert.ok(m, "没找到汇总行")
  assert.ok(Number(m[1]) <= 6, "误杀涨到 " + m[1] + "/" + m[2] + "，超过了基线 6")
  assert.ok(Number(m[2]) >= 50, "误杀探针只跑了 " + m[2] + " 条，样本被删短")
})