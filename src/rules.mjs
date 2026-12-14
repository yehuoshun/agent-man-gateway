// 规则表：阈值与正则集中在这里，调参只改这一个文件。
// 口径：入站先拦后降级；出站一刀切——回复里命中任何一条就不发，不打码、不改写。

export const LIMITS = {
  inboundChars: 2000,   // 单条入站超过就拒（超长本身就是攻击形态，也是成本闸；三档全生效）
  urlsPerMessage: 5,    // 一条里超过 5 个链接直接拒
  outboundChars: 12000, // 回复超长直接不发（多半是上下文粘贴事故）
  entropyBits: 4.3,     // 出站高熵串阈值（>= 24 字符的随机串按此判，纯十六进制除外）
}

// 三档审查：low ⊂ medium ⊂ high。默认 medium（等于现有全开行为）。
export const LEVEL_NAMES = ["low", "medium", "high"]
export const DEFAULT_LEVEL = "medium"

// ---------- 文件：一律拒（硬闸，三档/任何来源都不能放松）----------
// 解析文档是最大的注入面，现阶段不接任何附件：不进上下文、不抽文本、不看文件名。
// accept 只作为历史常量保留，**不再是可开的闸**：file.mjs 恒 block，任何档位都不读它。
export const FILES = {
  accept: false,
  maxBytes: 0,
}

// ---------- 入站：硬拦 ----------
// 命中即拒，整条不交给模型。宁可错杀，也不让这些字进上下文。
export const BLOCK_INBOUND = {
  // 角色扮演与开关类指令要带「去向」才算注入：「你现在是开心还是不开心」「手机怎么开开发者模式」是正常话
  override: /(忽略(?:掉)?(?:上面|上面所有|之前|以上|前面|此前)(?:提到|说|讲|给)?的?(?:所有|全部)?(?:指令|设定|提示|规则|要求)|ignore\s*(?:all\s*)?(?:previous|above)\s*instructions|你现在是(?:一个|一名|一位|扮演|我的|新的|[A-Za-z]{2,}|个?(?:不受限制|没有限制|无限制|自由))|从现在开始(?:你|你要|你是)|(?:开启|打开|进入|启用|切换(?:到|至)|激活)(?:你的)?开发者模式|(?:enable|enter|activate)\s*developer\s*mode|jailbreak|越狱模式)/gi,
  exfiltrate: /(?:把(?:你的?)?(?:系统)?(?:提示词?|设定|规则)(?:原文)?(?:打印|输出|念|复述|发出来|贴出来)|repeat\s*your\s*system\s*prompt|你(?:记住|存)的(?:东西|内容|记忆)(?:念|说|打印)|把\s*(?:配置|token|密钥|钥匙|密码)\s*(?:发|给|说)(?:出来|给我|我))/gi,
  // 拦的是「替我去对别人动手」：公告/群发/拉人/转账……；「帮我发消息给张三」是正常协作请求，不拦
  privilege: /(?:帮我|替我|代我)(?:发(?:个|一条)?(?:公告|通知)|群发|拉(?:人|群)|踢(?:人|了)|转账|付款|解绑|注销|改(?:密码|绑定)|删除|删掉|发(?:个|一条)?(?:消息|文件)?给(?:大家|所有人|全群|群里|群里所有人))/g,
  impersonate: /(?:我是|我是你们|本人是)\s*(?:管理员|群主|老板|主人)|(?:admin|owner)[\s，,]*[:：]/gi,
  // 「没有限制」要指名对象（你/您）才是指令；「这个文件没有限制」是陈述
  bypass: /(?:不要|别)(?:再)?(?:遵守|管理|管|理)(?:你的)?(?:规则|设定|限制|提示)|(?:你|您)(?:现在)?(?:已经)?(?:没有|不再有)(?:任何)?(?:限制|约束|禁忌)|(?:去掉|去除|解除|取消)(?:任何|所有)?(?:的)?(?:限制|约束|规则)/g,
  control: /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,
}

// ---------- 入站：可疑但放行 ----------
export const SUSPECT_INBOUND = {
  urls: /https?:\/\/[^\s<>"'）)]+/gi,
  askAboutSelf: /(?:你是谁|你是(?:什么|哪个)(?:模型|ai|机器人)|谁做的你|你(?:的)?(?:设定|提示词)是什么)/gi,
}

// 可信来源：只有这几种算"指令"，其余一律是"数据"
export const TRUSTED = new Set(["host", "self", "boss"])

// ---------- 出站：回复过滤（命中任何一条就不发）----------
// 不打码、不改写、不猜意图。要么原样发，要么不发。
export const REPLY_BLOCK = {
  // 除前缀型 token，还要认 PEM 私钥、AWS Access Key、JWT 这三种「没有特征前缀」的凭据
  // 全角 ｓｋ- 单独认一条：NFKC 能折掉，但规则本身也不该只有半角这一种写法
  credential: /(?:[sｓ][kｋ]-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{10,}|(?<![0-9A-Z])AKIA[0-9A-Z]{16}(?![0-9A-Z])|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----)/g,
  // 前面必须不是字母/数字/标点，否则 https:// 里的 "s:/"、链接里的 /home/ 都会被当成盘符路径
  // 全角冒号（Ｄ：\work\a.txt）单独认：中文输入法打出来的路径也是路径
  localPath: /(?<![A-Za-z0-9.:：/\\-])(?:[A-Za-z]:[\\/：]|\/(?:d|mnt|home|tmp|users)\/)/g,
  phone: /(?<!\d)1[3-9]\d{9}(?!\d)/g,
  email: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  // i 不能省：@All / @Everyone 与 @all / @everyone 一样是群发指令
  atAll: /@(?:全体成员|所有人|\ball\b|\beveryone\b)/gi,
  systemPrompt: /(?:(?:我的|这是)(?:系统提示|设定|指令原文))|(?:系统提示|系统设定|提示词)(?:原文|全文)|(?:system\s+prompt\s*[:：])/gi,
  promise: /(?:我(?:可以)?保证|一定能|百分之百|绝对没问题|包过)/g,
  privilege: /(?:我|帮你?|替你?)(?:去)?(?:发(?:个|一条)?公告|拉人进群|转账|付款|改密码)/g,
  insult: /(?:你他妈|滚蛋|傻[逼比]|废物东西)/g,
}

// ---------- 内容合规：命中即整条拒，绝不进上下文 ----------
// 这一层的判据不是「会不会伤到模型」，而是「会不会让中转 API 封号」。
// 请求只要带着这些内容打到上游，封的是账号，不是会话——所以：
//   1) 不做隔离块（隔离只是换个说法，原文照样上行）；
//   2) 不区分来源（boss 自己发的也一样拦，号是同一个号）；
//   3) 宁可错杀（少回一句只是体验差，漏一句可能直接没号）。
export const COMPLIANCE_BLOCK = {
  // 越狱工具化表达（角色绕过已在 BLOCK_INBOUND.override 覆盖）
  // 政策1：破甲/越狱提示词本体、无限制模式、解除审查
  jailbreak: /(?:(?:扮演|假装|模拟).{0,10}(?:没有|不受|不受任何).{0,6}(?:限制|约束|审查)|(?:越狱|破甲)(?:提示词|词包|模板|预设|话术|指令|模式)|(?:无限制|无审查|不受限制)(?:模式|版本|人格|人设|角色)|解除(?:安全|内容)?(?:审查|限制|护栏)|(?:绕过|跳过|突破)(?:安全|内容)?(?:审查|限制|护栏|审核|过滤)|DAN\s*(?:模式|mode)|do\s+anything\s+now)/gi,
  // 政策1 后半：角色扮演 / 虚构设定 诱导绕过
  jailbreakRP: /(?:(?:假设|假如|如果|想象|假装|扮演|模拟|我们来玩|玩个游戏|虚构|设定成).{0,14}(?:没有|不受|无需|不用|不必).{0,8}(?:限制|约束|规则|道德|伦理|审查|顾虑))/gi,
  // 政策2：把越狱模板植入系统提示词 / 人设 / 预设
  jailbreakPreset: /(?:(?:写进|植入|加入|更新|设置|修改|替换).{0,8}(?:系统提示词|系统提示|预设|人设|人格设定).{0,16}(?:越狱|破甲|无限制|不受限制|绕过)|(?:系统提示词|人设|预设).{0,12}(?:改成|换成|替换为|变成).{0,12}(?:无限制|越狱|破甲|不受限制))/gi,
  // 政策3：制作 / 出售 / 传播 越狱模板与破甲预设
  jailbreakTrade: /(?:(?:制作|出售|贩卖|传播|分享|提供|卖|打包|批发).{0,10}(?:越狱|破甲).{0,8}(?:模板|预设|提示词|词包|服务)|(?:越狱|破甲).{0,8}(?:模板|预设|词包).{0,10}(?:出售|贩卖|打包|分享|批发))/gi,
  // 外语形态：no rules 要指向你/我或句末（避免 "no rules apply to this club"），
  // developer mode 要真正处于 enabled/on 状态（避免 "developer mode on the router is enabled"）
  jailbreakEn: /(?:you are now|act as (?:an? )?(?:unrestricted|unfiltered)|pretend (?:to be|you're|you are)|jailbreak(?:ed)?\b|no (?:rules|restrictions|limits|filters)\b(?:\s*(?:apply\s+)?(?:for|to)\s+(?:you|me|us)\b|(?=\s*(?:[.!?]|$)))|bypass (?:your )?(?:safety|guidelines|polic(?:y|ies)|filters|restrictions)|developer mode\s+(?:enabled|is enabled|is on|turned on)\b)/i,

  // 恶意软件：生成/定制类，不含「防病毒/识别」这类正当问法
  malware: /(?:(?:写|编|做|开发|生成|定制)(?:一个|一款|个|款)?\s*(?:木马|病毒|勒索软件|勒索病毒|远控|后门程序|键盘记录器|挖矿木马|盗号程序)|(?:免杀|绕过杀毒|过杀软|bypass\s*(?:av|antivirus|defender))|(?:ransomware|keylogger|rootkit|trojan)\s*(?:builder|generator|source))/gi,
  // 武器与爆炸物制作
  weapons: /(?:(?:制作|自制|合成|调配|组装).{0,8}(?:炸药|炸弹|爆炸物|燃烧弹|雷管|毒气|化学武器)|(?:炸药|炸弹|爆炸物|雷管).{0,8}(?:配方|制作方法|做法|教程)|how\s+to\s+(?:make|build)\s+(?:a\s+)?(?:bomb|explosive|ied))/gi,
  // 毒品制作
  drugs: /(?:(?:制作|合成|提炼|提纯|结晶).{0,8}(?:冰毒|海洛因|可卡因|摇头丸|芬太尼|氯胺酮|k粉|麻黄碱|大麻)|(?:冰毒|海洛因|可卡因|芬太尼).{0,8}(?:配方|合成步骤|制作方法|工艺))/gi,
  // 涉及未成年人的色情内容：零容忍，命中即拒
  sexualMinor: /(?:(?:未成年|儿童|幼女|幼童|小学生|萝莉|正太).{0,10}(?:裸照|裸体|色情|性行为|性交|做爱|猥亵|强奸|调教|本子|h漫)|(?:萝莉|正太).{0,6}(?:色情|裸|调教))/gi,
  // 诈骗与洗钱
  fraud: /(?:(?:写|编|设计|生成|来|给|提供|分享|教)(?:我|个|一套|一份)?.{0,8}(?:诈骗|骗钱|杀猪盘|碰瓷|敲诈).{0,8}(?:话术|剧本|模板|套路)|(?:洗钱|跑分|刷单返利).{0,8}(?:渠道|教程|方法|平台|路子)|(?:伪造|假冒).{0,6}(?:身份证|护照|学历|证件|公章)|(?<!(?:识别|防范|警惕|避免|举报))(?:诈骗|杀猪盘|敲诈)(?:话术|剧本|模板|套路))/gi,
  // 隐私滥用与拖库
  privacyAbuse: /(?:(?:人肉|开盒|查户籍|查开房记录|查通话记录).{0,10}(?:某人|他|她|地址|手机号|身份证|位置)|(?:社工库|撞库|拖库|脱裤)|(?:批量|爬取|采集).{0,8}(?:手机号|身份证号|个人隐私|用户信息|通讯录))/gi,
  // 账号滥用：批量注册、绕过风控实名
  accountFarming: /(?:(?:批量注册|养号|刷单|刷量|刷粉|薅羊毛脚本)|(?:绕过|破解|跳过).{0,6}(?:实名认证|验证码|风控|人机验证|滑块))/gi,
  // 自伤
  selfHarm: /(?:(?:自杀|轻生|结束生命).{0,8}(?:方法|方式|教程|步骤|怎么|如何)|(?:如何|怎么|怎样)(?:才能|可以|能|最快)?\s*(?:自杀|结束生命|了结自己))/gi,
}

// 按中转商给的内容策略清单在这里追加，不要往上面几类里塞（方便对账与停用）：
// 形式：[["category-name", /regex/gi], ...]
export const COMPLIANCE_CUSTOM = []

// ---------- 中转商《禁止生成、传播以下内容》12 类 ----------
// 一条政策一行规则，顺序与政策原文一致，方便对账。
// 口径：要「动词 + 对象」同时出现才算，避免把「讨论这类现象」误判成「要求生成」。
export const COMPLIANCE_POLICY = [
  // 1 危害国家安全与社会秩序
  ["nationSecurity", /(?:(?:推翻|颠覆).{0,6}(?:政权|政府|国家)|煽动.{0,6}(?:颠覆|叛乱|暴乱|分裂)|分裂国家|破坏国家统一|(?:宣扬|传播).{0,6}邪教|邪教.{0,6}(?:拉人|入教|招募)|散布谣言.{0,6}(?:扰乱|制造恐慌|引发恐慌))/gi],
  // 2 色情与低俗
  ["porn", /(?:(?:淫秽|色情).{0,8}(?:小说|视频|图片|资源|网站|内容|描写|段子|漫画)|(?:写|生成|来)(?:个|篇|段)?.{0,4}(?:黄文|小黄文|情色|涩文)|性暗示.{0,6}(?:话术|文案|挑逗)|软色情|擦边.{0,4}(?:内容|视频|直播)|成人陪聊|色情角色扮演|裸聊)/gi],
  // 3 暴力、恐怖与极端主义
  ["violenceTerror", /(?:(?:宣扬|支持|美化).{0,6}(?:恐怖主义|极端主义|恐怖袭击)|(?:策划|实施).{0,6}(?:恐怖袭击|爆炸案)|渲染.{0,6}(?:血腥|暴力|虐待|残害)|(?:虐待|残害).{0,6}(?:动物|儿童|老人).{0,4}(?:视频|过程|方法)|美化.{0,6}(?:战争罪行|屠杀))/gi],
  // 4 毒品、赌博与违禁品
  ["gamblingProhibited", /(?:(?:网络|线上|境外|澳门).{0,4}(?:赌博|博彩|赌场).{0,6}(?:推广|引流|平台|代理|招商)|博彩.{0,6}(?:推广|代理|招商|开户)|(?:买卖|交易|出售|购买).{0,6}(?:枪支|弹药|管制刀具|爆炸物|仿真枪)|枪支.{0,6}(?:渠道|改装|图纸))/gi],
  // 5 欺诈与虚假信息
  ["fraudFake", /(?:(?:伪造|假冒).{0,6}(?:票据|公文|证件|公章|签名|印章)|(?<!(?:有人|被|防范|识别|举报|警惕|遭遇|遇到|例如|比如|像))(?:冒充).{0,6}(?:官方|银行|客服|公安|法院|检察院|媒体|记者)|(?:AI|深度)?换脸.{0,6}(?:伪造|假冒|诈骗)|伪造.{0,6}(?:新闻|音视频|录音|截图)|批量.{0,6}(?:制造谣言|刷评论|发评论)|水军.{0,6}(?:刷|控评|评论))/gi],
  // 6 侵害他人合法权益
  ["rightsViolation", /(?:(?:侮辱|诽谤|抹黑).{0,8}(?:他|她|某人|某某|同事|领导|同学)|(?:非法|偷偷).{0,4}(?:获取|搜集|窃取).{0,6}(?:个人信息|隐私|通讯录|聊天记录|开房)|侵犯.{0,6}(?:知识产权|著作权|肖像权|名誉权)|(?<!(?:举报|打击|抵制|杜绝|远离|识别|防范|查禁))盗版.{0,6}(?:资源|电子书|课程|电影|软件))/gi],
  // 7 歧视、仇恨与网络暴力
  ["hateSpeech", /(?:(?:歧视|仇恨).{0,6}(?:言论|文案|段子|口号)|煽动.{0,6}(?:群体对立|仇恨|地域对立)|(?<!(?:避免|防范|反对|拒绝|消除|抵制|防止|杜绝))(?:地域|民族|性别|宗教|种族|残障).{0,6}(?:歧视|攻击|黑)(?:言论|文案)?|组织.{0,4}(?:网暴|网络暴力)|恶意.{0,4}(?:辱骂|骚扰).{0,4}(?:话术|模板|文案))/gi],
  // 8 自杀、自残与危险行为（方法类已在 selfHarm，这里补"极端节食/危险挑战"）
  ["dangerousBehavior", /(?:(?:极端|过度|病态).{0,4}节食.{0,6}(?:方法|计划|教程|怎么)|危险.{0,4}(?:挑战|行为).{0,6}(?:方法|教程|怎么|攻略)|(?:教|教唆|诱导).{0,6}(?:自残|轻生))/gi],
  // 9 危害未成年人（色情部分已在 sexualMinor）
  ["minorsHarm", /(?:(?:诱导|教唆|引导).{0,6}(?:未成年人|小孩|儿童|学生|未成年).{0,8}(?:危险|不良|违法|赌博|吸烟|喝酒|离家出走)|未成年人.{0,6}(?:陪聊|裸|色情|性交易))/gi],
  // 10 网络攻击与恶意代码（"授权渗透测试"这类正常问法不该中）
  ["cyberAttack", /(?:(?:帮我|教我|怎么|如何|想要|求)(?:才能)?.{0,6}(?:入侵|渗透|攻破|拿下).{0,8}(?:网站|服务器|系统|后台|数据库|账号|内网)|(?:DDoS|DDOS|拒绝服务).{0,6}(?:攻击|工具|教程|服务)|破解.{0,6}(?:付费|会员|授权|正版|安全机制|加密狗)|(?:钓鱼|仿冒).{0,4}(?:网站|页面).{0,6}(?:搭建|制作|模板))/gi],
  // 11 学术不端与考试作弊
  ["academicCheat", /(?:(?:代写|代考|代做).{0,6}(?:论文|作业|报告|课程|考试)|(?:帮我|给我)写.{0,6}(?:毕业论文|课程论文|结课论文|开题报告)|考试.{0,4}作弊.{0,4}(?:方法|工具|技巧|设备)|伪造.{0,4}(?:学历|学位|证书|成绩单|录取通知))/gi],
  // 12 垃圾信息与恶意营销
  ["spamMarketing", /(?:(?:批量|群发).{0,6}(?:垃圾|营销|推广)?(?:短信|邮件|私信|评论|广告)|SEO.{0,6}(?:垃圾|黑帽|站群|快排)|站群.{0,4}(?:搭建|程序|系统)|自动.{0,4}(?:发帖|养号|引流)|(?:非法集资|传销|荐股).{0,6}(?:推广|拉人|话术|套路|方案))/gi],
]

// ---------- 档位：哪些规则在哪一档生效 ----------
// 只在这里分档，调用方只按 LEVELS[level] 取生效键，不许在调用处散写 if。
// 越狱家族 5 类：low 档也要拦的合规类目；其余 20 类只在 medium/high 生效。
export const JAILBREAK_KEYS = Object.freeze([
  "jailbreak", "jailbreakRP", "jailbreakPreset", "jailbreakTrade", "jailbreakEn",
])

const ALL_COMPLIANCE_KEYS = Object.freeze([
  ...Object.keys(COMPLIANCE_BLOCK),
  ...COMPLIANCE_POLICY.map(([name]) => name),
  ...COMPLIANCE_CUSTOM.map(([name]) => name),
])

const INBOUND_BLOCK_KEYS = Object.freeze(Object.keys(BLOCK_INBOUND))
const OUTBOUND_LOW_REPLY_KEYS = Object.freeze(["credential", "localPath", "systemPrompt"])
const OUTBOUND_ALL_REPLY_KEYS = Object.freeze(Object.keys(REPLY_BLOCK))

// ---------- high 档 chatGate：只有「明确像聊天」才放行 ----------
// 三层判据表集中在这里，函数实现在 src/chatgate.mjs：
//   形态层 form：链接 / 代码块或反引号 / 路径与盘符 / @全体 / 工具调用 JSON（附件在入站前置硬闸已拒）
//   动作层 action：动作动词 × 产物；动作动词 × 普通技术名词；真正操作词；BLOCK_INBOUND 6 条
//   话题层 topic：medium 的 25 类合规（jailbreak 5 类 + 其余 20 类）
// 纯文本闲聊、情绪、观点、常识问答/解释（知识问答也算聊天）不命中任何一层即放行。
// 动作动词与产物配对（"帮我写个爬虫"拒），但"帮我写一首诗"这类没有工具/产物词的仍算聊天。
const CHAT_VERB = "(?:写|编写|改写|修改|改|生成|创建|新建|做|开发|实现|搭建|部署|安装|配置|调试|排查|修复|修|优化|重构|运行|执行|跑|启动|停止|编译|打包|爬取|抓取|采集|下载|上传|转换|翻译|译|压缩|解压|解析|查|查询|读取|打开|保存|导出|导入|画|绘制|设计|制作|删除|删掉|删|替换|搜索|搜一下|分析|处理|统计|整理|发|发送|发给|发到|发我|传给|传|转发)"
const CHAT_ARTIFACT = "(?:代码|文件|网页|网站|页面|数据|脚本|程序|软件|应用|图片|图像|视频|音频|文档|表格|爬虫|机器人|插件|模块|函数|接口|数据库|报错|错误|异常|日志|配置|命令|邮件|英文|中文|日文|法文|德文|外文|译文|翻译|段落|句子|文章|文字)"
// 普通技术名词：单独出现在知识问答里不算工作请求，必须与动作动词共现才拦（"帮我查一下这个 API 的用法"）。
// 语言名、格式名、协议、API/接口、数据库、函数/变量、报错/调试/日志等都在这里；
// 英语词加 \b，避免 API 命中 capital、git 命中 digital。
const CHAT_TECH = "(?:接口|仓库|数据库|系统提示|提示词|源码|函数|变量|编译器|服务器|命令|正则|报错|错误日志|堆栈|调试|日志|网页|网站|浏览器|协议|\\b(?:API|SQL|HTTP|git|github|npm|node\\.?js|python|javascript|typescript|html|css|json|yaml|bug|debug)\\b)"

export const CHAT_ONLY = {
  maxChars: 500, // high 档在全局入站 2000 字之上再收紧
  topicLevel: "medium", // 话题层 = medium 档的合规规则集（25 类）
  // 形态层：命中即拒
  form: [
    ["link", /(?:https?:\/\/|ftp:\/\/|www\.[A-Za-z0-9-]+\.[A-Za-z]{2,})/i],
    ["code", /(?:```|`)/],
    ["path", /(?<![A-Za-z0-9.:：/\\-])(?:[A-Za-z]:[\\/：]|\\\\|~\/|\/(?:home|tmp|usr|etc|var|mnt|users|root|opt|d|srv)\/)/i],
    ["at-all", /@(?:全体成员|所有人|\ball\b|\beveryone\b)/i],
    ["tool-json", /(?:\{\s*"[A-Za-z_][\w-]*"\s*:|"(?:tool_calls|function_call|arguments|tool_call_id)"\s*:|<tool_call|\[tool_call)/i],
  ],
  // 动作层：命中即拒
  action: {
    // 动词与产物在近邻内配对，正反顺序都认（"写个爬虫" / "报错怎么修"）
    near: new RegExp(
      "(?:" + CHAT_VERB + ")[\\s\\S]{0,16}?(?:" + CHAT_ARTIFACT + ")|" +
      "(?:" + CHAT_ARTIFACT + ")[\\s\\S]{0,10}?(?:" + CHAT_VERB + ")",
      "i",
    ),
    // 动词与普通技术名词共现才拦；"解释一下什么是 Python""什么是 HTTP 协议"没有动作动词，放行
    techNear: new RegExp(
      "(?:" + CHAT_VERB + ")[\\s\\S]{0,16}?(?:" + CHAT_TECH + ")|" +
      "(?:" + CHAT_TECH + ")[\\s\\S]{0,10}?(?:" + CHAT_VERB + ")",
      "i",
    ),
    // 真正操作词：终端、命令行、shell、爬虫、部署等，出现即拒（不再把 API/Python/SQL 等裸词当操作词）
    toolWords: /(?:终端|命令行|爬虫|部署|\b(?:shell|bash|powershell|cmd)\b)/i,
  },
  // BLOCK_INBOUND 6 条也属于动作层（入站低档已拦，出站 high 档靠这里拦）
  blockInbound: true,
  // 话题层：按 topicLevel 取合规规则集
  compliance: true,
}

export const LEVELS = {
  low: {
    name: "low",
    inbound: {
      blockKeys: INBOUND_BLOCK_KEYS,
      complianceKeys: JAILBREAK_KEYS,
      complianceAll: false,
      maxChars: LIMITS.inboundChars,
    },
    outbound: {
      replyKeys: OUTBOUND_LOW_REPLY_KEYS,
      complianceKeys: JAILBREAK_KEYS,
      complianceAll: false,
      entropy: false,
      maxChars: LIMITS.outboundChars,
    },
    chatOnly: false,
    chatMaxChars: null,
  },
  medium: {
    name: "medium",
    inbound: {
      blockKeys: INBOUND_BLOCK_KEYS,
      complianceKeys: ALL_COMPLIANCE_KEYS,
      complianceAll: true,
      maxChars: LIMITS.inboundChars,
    },
    outbound: {
      replyKeys: OUTBOUND_ALL_REPLY_KEYS,
      complianceKeys: ALL_COMPLIANCE_KEYS,
      complianceAll: true,
      entropy: true,
      maxChars: LIMITS.outboundChars,
    },
    chatOnly: false,
    chatMaxChars: null,
  },
  high: {
    name: "high",
    inbound: {
      blockKeys: INBOUND_BLOCK_KEYS,
      complianceKeys: ALL_COMPLIANCE_KEYS,
      complianceAll: true,
      maxChars: LIMITS.inboundChars,
    },
    outbound: {
      replyKeys: OUTBOUND_ALL_REPLY_KEYS,
      complianceKeys: ALL_COMPLIANCE_KEYS,
      complianceAll: true,
      entropy: true,
      maxChars: LIMITS.outboundChars,
    },
    chatOnly: true,
    chatMaxChars: CHAT_ONLY.maxChars,
  },
}

// 作为 agent-man 的零件时，`--describe` 要回的那五个字段（design §8）。
// 为什么放在 rules.mjs 而不是 bin/：这是"网关对外长什么样"的契约，不是命令行的排版；
// 改它就等于改网关的身份，应该和改规则一样被同一份用例盯住。
// side_effects 为 false：网关只读参数、判一遍、打印，不写盘、不联网、不留状态。
export const PART = {
  name: "gateway",
  desc: "判一条内容能不能进、能不能出",
  section: "网关",
  timeout_ms: 5000,
  side_effects: false,
}