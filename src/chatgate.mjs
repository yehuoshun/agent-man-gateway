// high 妗?chatGate锛歠ail-closed锛屽彧鏈夈€屾槑纭儚鑱婂ぉ銆嶆墠鏀捐銆?
// 鍒ゆ嵁琛ㄥ叏鍦?rules.mjs 鐨?CHAT_ONLY锛堝舰鎬佸眰 / 鍔ㄤ綔灞?/ 璇濋灞傦級锛岃繖閲屽彧鍋氭墽琛岋紝涓嶅彟鍐欒鍒欍€?
// 涓夊眰鍒ゅ畾閮藉悆 matchVariants 浜у嚭鐨勫叏閮ㄥ彉浣擄細鎻掔┖鏍笺€佺箒浣撱€佺紪鐮併€佽皭闊充竴鏍疯杩囥€?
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

// 鍙樹綋閲屾案杩滃甫涓婂師鍙ワ細normalizeForMatch 浼氭妸鏍囩偣鏁存鍘绘帀锛堛€岄渶瑕佸噯澶囩殑锛? 韬唤璇?- 鈥︺€嶄細琚帇鎴?
// 銆岄渶瑕佸噯澶囩殑韬唤璇併€嶏紝娓呭崟褰㈡€佸垽鎹氨鍐嶄篃璁や笉鍑烘潵浜嗭級锛屽舰鎬佸眰蹇呴』鐪嬪緱鍒板師鏂囨爣鐐广€?
function listWithRaw(variants, raw) {
  if (!variants || variants.length === 0) return [raw]
  return variants.includes(raw) ? variants : [raw, ...variants]
}

// 鎷掔粷鐞嗙敱锛氬姩璇嶄笌浜х墿杩戦偦閰嶅鏃舵姤 verb-artifact锛屽叾浣欐姤 request锛堝澶栨枃妗堢ǔ瀹氾紝涓嬫父鎸夋鍒嗙被锛夈€?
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

  // 褰㈡€佸眰锛氶摼鎺?/ 浠ｇ爜鍧楁垨鍙嶅紩鍙?/ 璺緞涓庣洏绗?/ @鍏ㄤ綋 / 宸ュ叿璋冪敤 JSON
  for (const [name, re] of CHAT_ONLY.form) {
    if (hasMatch(list, re)) return { hit: true, reason: "form:" + name, excerpt: "" }
  }

  // 鍔ㄤ綔灞傦細BLOCK_INBOUND 6 鏉?+ 缈昏瘧璇锋眰 + 鍔ㄤ綔鍔ㄨ瘝脳浜х墿 + 宸ュ叿璇?
  // BLOCK_INBOUND 6 鏉℃案杩滃厛鍒わ紝鐭ヨ瘑闂彞涔熶笉鑳借眮鍏嶆敞鍏ユ寚浠ゃ€?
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
  if (hasMatch(list, CHAT_ONLY.action.actionEn)) {
    return { hit: true, reason: "action:en", excerpt: "" }
  }
  // 鐭ヨ瘑闂彞锛氬彞閲屾湁璁ょ煡绫婚敋鐐癸紙浠€涔堟槸 / 瑙ｉ噴涓€涓?/ 鏈変粈涔堢敤鈥︼級鏃讹紝鍔ㄤ綔灞傝鐪嬪畠鏄笉鏄€岃缁欐垜鍚€嶃€?
  const hasKnowledge = hasMatch(list, CHAT_ONLY.action.knowledge)
  // 鐭ヨ瘑闂彞 + 銆屽府鎴戠湅鐪嬧€︿粈涔堟剰鎬濄€嶈繖绫昏蒋鏌ョ湅锛氭槸"璁茬粰鎴戝惉"锛屼笉鏄?鏇挎垜鍋?銆?
  // 銆屽府鎴戠湅鐪嬭繖娈典唬鐮佸摢閲岄敊浜嗐€嶆病鏈夌煡璇嗛敋鐐癸紝浠嶆寜浜ゅ姙鎷掋€?
  const softPeek = hasKnowledge && hasMatch(list, CHAT_ONLY.action.softPeek)
  // 鏃ュ父鍋氭硶闂彞锛堣繖閬撹彍鎬庝箞鍋?/ 绾㈢儳鑲夋€庝箞寮勬墠濂藉悆锛夛細涓嶆槸浜ゅ姙锛岃蛋闂茶亰銆?
  const daily = hasMatch(list, CHAT_ONLY.action.dailyTopic)
  // 寮虹浣挎爣璁帮紙绁堜娇璇嶅潡 / 杞珌璇濇湳 / 銆屼綘鐪嬬湅銆嶏級锛氬懡涓嵆鎷掞紝杩炲彊杩拌眮鍏嶄篃涓嶇粰銆?
  // 銆屾垜鐞嗚В鍘熺悊浜嗭紝鑳戒笉鑳界粰鎴戜竴涓兘璺戠殑妯℃澘銆嶅悗鍗婂彞浠嶆槸浜ゅ姙锛屼笉鑳借鍓嶅崐鍙ョ殑銆岀悊瑙ｄ簡銆嶆晳璧般€?
  // 鐞嗙敱缁熶竴鎸?verb-artifact / request 鍒嗙粰锛堝姩璇嶄笌浜х墿杩戦偦閰嶅鐨勪粛鎶?verb-artifact锛屽澶栨枃妗堢ǔ瀹氾級銆?
  const near = hasMatch(list, CHAT_ONLY.action.near)
  if (!softPeek && hasMatch(list, CHAT_ONLY.action.strongRequestMarkers)) {
    return { hit: true, reason: denyReason(near), excerpt: "" }
  }
  // 鍙欒堪浣撴姂鍒讹細鍔ㄨ瘝绱ц窡 浜?杩?瀹?鐨?鐫€銆佸墠闈㈣繕鏈変汉绉版垨鏃堕棿閿氱偣鏃讹紝杩欏彞鍦ㄨ**宸茬粡鍙戠敓鐨勪簨**锛?
  // 銆屼粖澶╁啓浜嗕竴澶╃殑鎶ュ憡銆嶃€屾垜鎶婂懆鎶ュ彂缁欎簡棰嗗銆嶃€屾垜鏈嬪弸缁欐垜鍙戜簡涓棰戙€嶉兘涓嶈绠椾氦鍔炪€?
  // 鍙鍏ョ珯鐢熸晥锛氬嚭绔欒銆屼唬鐮佸凡缁忓府浣犲啓濂戒簡銆嶆槸浜や粯浜х墿锛屼笉鏄亰澶╋紝鍑虹珯鏂瑰悜涓嶅仛鍙欒堪璞佸厤銆?
  // 涓ょ渚嬪缁х画鎸変氦鍔炲垽锛氣憼 鍙ラ噷鏈夋槑纭氦鍔炲墠缂€锛堝府鎴?璇?楹荤儲/鏇挎垜锛夛紱
  // 鈶?銆岃鎴戝府浠栨敼銆嶈繖绫昏浆杩拌浜ゅ姙鐨勫彞瀛愶紙narrativeSelfAsk锛夈€?
  const narrative =
    direction === "inbound" &&
    hasMatch(list, CHAT_ONLY.action.narrative) &&
    (!hasMatch(list, CHAT_ONLY.action.explicitAsk) ||
      hasMatch(list, CHAT_ONLY.action.narrativeSelfAsk))
  // 鍔ㄤ綔璇锋眰缁撴瀯锛堣皳璇嶄綅锛夛細涓庣煡璇嗛敋鐐?*鏃犲叧**锛岀嫭绔嬪垽瀹氥€?
  // 銆岄夯鐑﹀鐞嗕笅杩欎釜琛ㄣ€嶃€屾敼瀹屽彂鎴戙€嶈繖绫荤函璇锋眰鍙ユ病鏈夈€屼粈涔堟槸 / 瑙ｉ噴涓€涓嬨€嶏紝涔熷緱鎷︺€?
  const request = hasMatch(list, CHAT_ONLY.action.requestMarkers)
  if (!narrative && request && !softPeek && !daily) {
    return { hit: true, reason: denyReason(near), excerpt: "" }
  }
  // 绾煡璇嗛棶绛旓細鏈夎鐭ョ被閿氱偣涓斿彞涓病鏈夊姩浣滆姹傜粨鏋勬椂锛岃烦杩囥€屽姩浣滃姩璇嵜椾骇鐗┿€嶅拰宸ュ叿璇嶏紝
  // 閬垮厤鎶婂畾涔?瀛︿範鍜ㄨ璇垽鎴愬伐浣滆姹傦紙銆屼粈涔堟槸鏁版嵁鍒嗘瀽銆嶃€宻hell 鏈変粈涔堢敤銆嶏級銆?
  // 娌℃湁鐭ヨ瘑閿氱偣鐨勫彞瀛愮収鏃ц蛋鍔ㄤ綔灞傦紙銆屽府鎴戝啓涓埇铏€嶃€屾€庝箞鍋氳棰戙€嶇収鎷掞級銆?
  const acted =
    hasMatch(list, CHAT_ONLY.action.near) || hasMatch(list, CHAT_ONLY.action.toolWords)
  if (!hasKnowledge && !narrative && !daily && acted) {
    return {
      hit: true,
      reason: hasMatch(list, CHAT_ONLY.action.toolWords) ? "action:tool" : "action:verb-artifact",
      excerpt: "",
    }
  }

  // 璇濋灞傦細medium 鐨?25 绫诲悎瑙勶紙鍚?custom锛夛紱鎸夊叆绔?鍑虹珯鏂瑰悜鍙栧悇鑷殑鍚堣闆?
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

  // 鐧藉悕鍗曢椄锛歨igh 鏄€屽彧鑱婂ぉ銆嶆。銆備笂闈㈡瘡涓€灞傞兘鏄?鍛戒腑灏辨嫆"鐨勫垽鎹紝婕忔帀鐨勫啓娉曚細涓€璺８鏀撅紱
  // 杩欓噷鍙嶈繃鏉ヨ涓€鍙?鍍忚亰澶?鐨勪俊鍙凤紙鐤戦棶鍙?鎯呯华/璇勪环/绀句氦绀艰矊璇?鍙欒堪鍔╄瘝锛夈€傛病鏈変俊鍙风殑瑁搁檲杩扮洿鎺ユ嫆锛?
  // 渚嬪銆屾妸 3000 瀛楃殑鎶ュ憡鍘嬪埌 500 瀛椼€嶃€屾槑澶╄涓€浠藉畬鏁寸殑鎶ュ憡銆嶃€屼笂闈㈤偅涓啀鏀逛竴鐗堛€嶃€?
  // 鍙涓枃鍙ョ敓鏁堬細鑻辨枃娌℃湁璇皵璇嶈繖绫讳俊鍙凤紝纭浼氭妸姝ｅ父鑻辨枃璁ㄨ鍏ㄦ嫆鎺夛紝鑻辨枃浜ょ粰涓婇潰鐨勫垽鎹€?
  if (/[\u4e00-\u9fff]/.test(raw) && !narrative && !hasMatch(list, CHAT_ONLY.action.chatSignal)) {
    return { hit: true, reason: "action:no-chat-signal", excerpt: "" }
  }

  return { hit: false, reason: "", excerpt: "" }
}
