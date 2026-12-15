// 唯一的发送出口。结构上强制，不靠纪律：
// 票据只能由 authorize() 签发，签发后只能被 send() 用一次，别的模块拿不到发送函数。
// 档位与文本除公开属性外还留一份模块私有快照：screened 被改字段就签不出票，
// ticket 被 Object.freeze 锁死，伪造的副本不在 WeakMap 里，发不出去。
import { DEFAULT_LEVEL } from "./rules.mjs"
import { resolveLevel } from "./level.mjs"

// ticket → 签发时的快照；screened → screenOutbound 返回时的快照。
// 都是模块私有，外部拿不到，所以无法靠改属性冒充高档结果。
const ticketSnapshots = new WeakMap()
const screenedSnapshots = new WeakMap()
// 同一份筛查结果只能签一张票：否则"过一次闸"能变成"过 N 次"，
// 一份 pass 的 screened 对象被循环二十遍就是二十条消息，闸门等于没有。
const signed = new WeakSet()

function snapshotOf(value) {
  return Object.freeze({
    verdict: value.verdict,
    text: value.text,
    scope: value.scope,
    level: value.level,
  })
}

// 只给 screenOutbound 的 pass 结果做登记；authorize 只认登记过的对象。
export function rememberScreened(result) {
  if (result && typeof result === "object") screenedSnapshots.set(result, snapshotOf(result))
  return result
}

export function authorize(screened, meta = {}) {
  if (!screened || typeof screened !== "object") {
    throw new Error("authorize 需要 screenOutbound 的结果")
  }
  const snap = screenedSnapshots.get(screened)
  if (!snap) {
    throw new Error(
      "未过闸：这不是 screenOutbound 返回的筛查结果（verdict=" +
      String(screened.verdict ?? "未知") + "）",
    )
  }
  // 公开字段必须与出闸时一致：有人事后把 low 结果改成 high 也签不出票
  if (
    screened.verdict !== snap.verdict ||
    screened.text !== snap.text ||
    screened.scope !== snap.scope ||
    screened.level !== snap.level
  ) {
    throw new Error("未过闸：筛查结果在出闸后被改动")
  }
  // 白名单：只有 pass 能签票。quarantine 的 text 是"带隔离块的原文"，放它出门等于绕过出站闸。
  if (snap.verdict !== "pass") {
    throw new Error("未过闸：" + String(snap.verdict ?? "未知") + " 的筛查结果不许签发票据")
  }
  // 档位必须一致：low 档筛过的结果不能拿去 high 档发，反之亦然（否则会用低档结果冒充高档）。
  const screenedLevel = resolveLevel(snap.level)
  const wantLevel = resolveLevel(meta.level)
  if (!screenedLevel || !wantLevel || screenedLevel !== wantLevel) {
    throw new Error(
      "未过闸：档位不一致（screened=" + String(snap.level ?? DEFAULT_LEVEL) +
      "，请求=" + String(meta.level ?? DEFAULT_LEVEL) + "）",
    )
  }
  if (signed.has(screened)) {
    throw new Error("这份筛查结果已经签过票了：要再发一条，重新 screenOutbound 一次")
  }
  signed.add(screened)
  const ticket = Object.freeze({
    text: snap.text,
    scope: snap.scope ?? meta.scope ?? "private",
    level: screenedLevel,
  })
  ticketSnapshots.set(ticket, Object.freeze({
    text: ticket.text,
    scope: ticket.scope,
    level: ticket.level,
  }))
  return ticket
}

export function send(ticket, transport, meta = {}) {
  if (!ticket || typeof ticket !== "object") {
    throw new Error("未过闸：这不是网关签发的票据")
  }
  const snap = ticketSnapshots.get(ticket)
  if (!snap) throw new Error("未过闸：这不是网关签发的票据")
  // 票据已冻结；这里再对一遍私有快照，万一属性被换掉也不发送
  if (ticket.text !== snap.text || ticket.scope !== snap.scope || ticket.level !== snap.level) {
    throw new Error("未过闸：票据在签发后被改动")
  }
  if (typeof transport !== "function") throw new Error("send 需要 transport 函数")
  // 票据档位与调用方声明的档位也必须一致（缺省 medium）
  if (meta && meta.level !== undefined) {
    const ticketLevel = resolveLevel(snap.level)
    const wantLevel = resolveLevel(meta.level)
    if (!ticketLevel || !wantLevel || ticketLevel !== wantLevel) {
      throw new Error("未过闸：票据档位不一致")
    }
  }
  ticketSnapshots.delete(ticket) // 一次性：发过就作废，防重复投递
  return transport(snap.text)
}
