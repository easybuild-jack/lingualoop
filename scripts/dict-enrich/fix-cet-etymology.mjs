#!/usr/bin/env node
/**
 * CET_4_6.json 构词质量修复（不改词义、例句、音标）
 *
 * 修复范围：
 *   1. 单字母假后缀（-e / -y / -a / -t …）——并入词根或改写为真实后缀
 *   2. 缺 root 的条目（root: null）——重建 prefix/root/suffix
 *   3. 「派生词尾」「后缀」等占位释义——换成真实后缀义
 *   4. form 里混入中文注释的条目
 *   5. 缺 derivation 的条目
 *   6. 推导与结构错配（dragon、pattern、compass…）
 *
 * 用法:
 *   node scripts/dict-enrich/fix-cet-etymology.mjs [--dry]
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../..')
const DICT_DIR = path.join(ROOT, 'public/dicts')
const STATE_DIR = path.join(ROOT, '.workbuddy/tmp/dict-enrich')
const BOOK = 'CET_4_6.json'
const dryRun = process.argv.includes('--dry')

const raw = fs.readFileSync(path.join(DICT_DIR, BOOK), 'utf8')
const words = JSON.parse(raw)
const style = {
  eol: raw.includes('\r\n') ? '\r\n' : '\n',
  indent: (raw.match(/^\[\r?\n(\s+)\{/) || [, '    '])[1].length,
  trailing: /\r?\n$/.test(raw),
}

const letters = (f) => (f || '').replace(/-/g, '').toLowerCase()
const POS = /^(n|v|vt|vi|adj|adv|prep|conj|pron|art|num|int|aux|abbr|a|ad)\.\s*/i
function coreMeaning(trans) {
  const s = ((trans && trans[0]) || '').replace(POS, '')
  const first = s.split(/[；;，,/]/)[0].replace(/[（(].*?[)）]/g, '').trim()
  return first || s.trim()
}

// 全库词表，用于判断「词干是不是一个独立单词」
const allWords = new Set()
for (const f of fs.readdirSync(DICT_DIR).filter((x) => x.endsWith('.json') && !x.includes('units') && x !== 'roots')) {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(DICT_DIR, f), 'utf8'))
    if (!Array.isArray(list)) continue
    for (const w of list) if (w && w.name) allWords.add(w.name.toLowerCase())
  } catch {
    /* 跳过非词库文件 */
  }
}
const isWord = (s) => s.length >= 2 && allWords.has(s)

/* ---------------- 人工重建：缺 root / 结构错配 ---------------- */
const MANUAL = {
  external: {
    root: { form: 'extern', meaning: '外面的' },
    suffix: { form: '-al', meaning: '…的' },
    derivation: 'extern（外面的）+ -al（…的）→ 外部的。',
    memoryHook: 'extern + al = external',
  },
  medium: {
    root: { form: 'medi', meaning: '中间' },
    suffix: { form: '-um', meaning: '名词后缀：物' },
    derivation: 'medi（中间）+ -um（名词后缀：物）→ 中间之物 → 媒介、中等的。',
    memoryHook: 'medi + um = medium',
  },
  identical: {
    root: { form: 'ident', meaning: '相同' },
    suffix: { form: '-ical', meaning: '…的' },
    derivation: 'ident（相同）+ -ical（…的）→ 完全相同的。',
    memoryHook: 'ident + ical = identical',
  },
  exterior: {
    root: { form: 'exter', meaning: '外面' },
    suffix: { form: '-ior', meaning: '比较级：更…的' },
    derivation: 'exter（外面）+ -ior（比较级：更…的）→ 更外面的 → 外部的。',
    memoryHook: 'exter + ior = exterior',
  },
  obey: {
    root: { form: 'obey', meaning: '听从、服从' },
    derivation: '基础单词，不可再拆，整体记忆：obey = 服从（源自拉丁语 obedire，ob-「向」+ audire「听」→ 听从）。',
    memoryHook: 'obey：ob-（向）+ audire（听）→ 听从 → 服从',
  },
  priority: {
    root: { form: 'prior', meaning: '在前的' },
    suffix: { form: '-ity', meaning: '名词后缀：性质' },
    derivation: 'prior（在前的）+ -ity（名词后缀：性质）→ 优先、重点。',
    memoryHook: 'prior + ity = priority',
  },
  primary: {
    root: { form: 'prim', meaning: '第一' },
    suffix: { form: '-ary', meaning: '…的' },
    derivation: 'prim（第一）+ -ary（…的）→ 首要的、最初的。',
    memoryHook: 'prim + ary = primary',
  },
  parliament: {
    root: { form: 'parl', meaning: '说' },
    suffix: { form: '-iament', meaning: '名词后缀：机构' },
    derivation: 'parl（说）+ -iament（名词后缀：机构）→ 说话的场所 → 议会。',
    memoryHook: 'parl（说）+ iament = parliament',
  },
  interior: {
    root: { form: 'inter', meaning: '内' },
    suffix: { form: '-ior', meaning: '比较级：更…的' },
    derivation: 'inter（内）+ -ior（比较级：更…的）→ 更里面的 → 内部的。',
    memoryHook: 'inter + ior = interior',
  },
  nuclear: {
    root: { form: 'nucle', meaning: '核' },
    suffix: { form: '-ar', meaning: '…的' },
    derivation: 'nucle（核）+ -ar（…的）→ 核的、核能的。',
    memoryHook: 'nucle + ar = nuclear',
  },
  peculiar: {
    root: { form: 'peculi', meaning: '私有' },
    suffix: { form: '-ar', meaning: '…的' },
    derivation: 'peculi（私有）+ -ar（…的）→ 私有的 → 特有的、古怪的。',
    memoryHook: 'peculi + ar = peculiar',
  },
  positive: {
    root: { form: 'posit', meaning: '放、安置' },
    suffix: { form: '-ive', meaning: '…的' },
    derivation: 'posit（放、安置）+ -ive（…的）→ 被放定、确定的 → 肯定的、积极的。',
    memoryHook: 'posit + ive = positive',
  },
  pressure: {
    root: { form: 'press', meaning: '压' },
    suffix: { form: '-ure', meaning: '名词后缀：行为、结果' },
    derivation: 'press（压）+ -ure（名词后缀：行为、结果）→ 压的行为 → 压力、压强。',
    memoryHook: 'press + ure = pressure',
  },
  vitamin: {
    root: { form: 'vita', meaning: '生命' },
    suffix: { form: '-min', meaning: '名词后缀：物质' },
    derivation: 'vita（生命）+ -min（名词后缀：物质）→ 维持生命的物质 → 维生素。',
    memoryHook: 'vita（生命）+ min = vitamin',
  },
  unique: {
    root: { form: 'uni', meaning: '单一' },
    suffix: { form: '-que', meaning: '…的' },
    derivation: 'uni（单一）+ -que（…的）→ 唯一的、独一无二的。',
    memoryHook: 'uni + que = unique',
  },
  inferior: {
    root: { form: 'infer', meaning: '低' },
    suffix: { form: '-ior', meaning: '比较级：更…的' },
    derivation: 'infer（低）+ -ior（比较级：更…的）→ 更低的 → 下等的、劣等的。',
    memoryHook: 'infer + ior = inferior',
  },
  identity: {
    root: { form: 'ident', meaning: '相同' },
    suffix: { form: '-ity', meaning: '名词后缀：性质' },
    derivation: 'ident（相同）+ -ity（名词后缀：性质）→ 相同性 → 身份、同一性。',
    memoryHook: 'ident + ity = identity',
  },
  manual: {
    root: { form: 'manu', meaning: '手' },
    suffix: { form: '-al', meaning: '…的' },
    derivation: 'manu（手）+ -al（…的）→ 用手的 → 手工的、手册。',
    memoryHook: 'manu（手）+ al = manual',
  },
  vocabulary: {
    root: { form: 'vocabul', meaning: '词' },
    suffix: { form: '-ary', meaning: '名词后缀：集合' },
    derivation: 'vocabul（词）+ -ary（名词后缀：集合）→ 词的总汇 → 词汇表。',
    memoryHook: 'vocabul（词）+ ary = vocabulary',
  },
  private: {
    root: { form: 'priv', meaning: '私有' },
    suffix: { form: '-ate', meaning: '…的' },
    derivation: 'priv（私有）+ -ate（…的）→ 私人的、秘密的。',
    memoryHook: 'priv + ate = private',
  },
  identify: {
    root: { form: 'ident', meaning: '相同' },
    suffix: { form: '-ify', meaning: '使…' },
    derivation: 'ident（相同）+ -ify（使…）→ 使与…相同 → 认出、鉴定。',
    memoryHook: 'ident + ify = identify',
  },
  modify: {
    root: { form: 'mod', meaning: '尺度、限度' },
    suffix: { form: '-ify', meaning: '使…' },
    derivation: 'mod（尺度、限度）+ -ify（使…）→ 调整尺度 → 修改、修饰。',
    memoryHook: 'mod + ify = modify',
  },
  similar: {
    root: { form: 'simil', meaning: '相同' },
    suffix: { form: '-ar', meaning: '…的' },
    derivation: 'simil（相同）+ -ar（…的）→ 相似的。',
    memoryHook: 'simil + ar = similar',
  },
  specify: {
    root: { form: 'speci', meaning: '种类' },
    suffix: { form: '-fy', meaning: '使…' },
    derivation: 'speci（种类）+ -fy（使…）→ 使具体到种类 → 指定、详述。',
    memoryHook: 'speci + fy = specify',
  },
  partial: {
    root: { form: 'part', meaning: '部分' },
    suffix: { form: '-ial', meaning: '…的' },
    derivation: 'part（部分）+ -ial（…的）→ 部分的；偏向一方的 → 偏袒的。',
    memoryHook: 'part + ial = partial',
  },
  trial: {
    root: { form: 'tri', meaning: '试、审判（源自古法语 trier）' },
    suffix: { form: '-al', meaning: '名词后缀' },
    derivation: 'tri（试、审判）+ -al（名词后缀）→ 试验、审判。',
    memoryHook: 'tri（试）+ al = trial',
  },
  notion: {
    root: { form: 'not', meaning: '知道' },
    suffix: { form: '-ion', meaning: '名词后缀：动作或结果' },
    derivation: 'not（知道）+ -ion（名词后缀：动作或结果）→ 知道的东西 → 观念、想法。',
    memoryHook: 'not（知道）+ ion = notion',
  },
  tractor: {
    root: { form: 'tract', meaning: '拉' },
    suffix: { form: '-or', meaning: '表物' },
    derivation: 'tract（拉）+ -or（表物）→ 拉东西的机器 → 拖拉机。',
    memoryHook: 'tract（拉）+ or = tractor',
  },
  superb: {
    root: { form: 'superb', meaning: '卓越的' },
    derivation: '基础单词，不可再拆，整体记忆：superb = 极好的（源自拉丁语 superbus「高傲的、卓越的」）。',
    memoryHook: 'superb = 极好的',
  },
  negative: {
    root: { form: 'neg', meaning: '否定' },
    suffix: { form: '-ative', meaning: '…的' },
    derivation: 'neg（否定）+ -ative（…的）→ 否定的、消极的。',
    memoryHook: 'neg + ative = negative',
  },
  miracle: {
    root: { form: 'mir', meaning: '惊奇' },
    suffix: { form: '-acle', meaning: '名词后缀：事物' },
    derivation: 'mir（惊奇）+ -acle（名词后缀：事物）→ 令人惊奇之事 → 奇迹。',
    memoryHook: 'mir（惊奇）+ acle = miracle',
  },
  publish: {
    root: { form: 'publ', meaning: '公开' },
    suffix: { form: '-ish', meaning: '动词后缀：使…' },
    derivation: 'publ（公开）+ -ish（动词后缀：使…）→ 使公开 → 出版、发表。',
    memoryHook: 'publ（公开）+ ish = publish',
  },
  decade: {
    root: { form: 'dec', meaning: '十' },
    suffix: { form: '-ade', meaning: '名词后缀：集合' },
    derivation: 'dec（十）+ -ade（名词后缀：集合）→ 十个一组 → 十年。',
    memoryHook: 'dec（十）+ ade = decade',
  },
  primitive: {
    root: { form: 'prim', meaning: '第一' },
    suffix: { form: '-itive', meaning: '…的' },
    derivation: 'prim（第一）+ -itive（…的）→ 最早的 → 原始的、粗糙的。',
    memoryHook: 'prim + itive = primitive',
  },
  speculate: {
    root: { form: 'specul', meaning: '观察' },
    suffix: { form: '-ate', meaning: '动词后缀' },
    derivation: 'specul（观察）+ -ate（动词后缀）→ 观察推想 → 推测、投机。',
    memoryHook: 'specul（观察）+ ate = speculate',
  },
  military: {
    root: { form: 'milit', meaning: '士兵' },
    suffix: { form: '-ary', meaning: '…的' },
    derivation: 'milit（士兵）+ -ary（…的）→ 士兵的 → 军事的。',
    memoryHook: 'milit（兵）+ ary = military',
  },
  solve: {
    root: { form: 'solv', meaning: '松开、解开' },
    derivation: 'solv（松开、解开）→ 把结解开 → 解决、解答。',
    memoryHook: 'solv（解开）→ solve',
  },
  superior: {
    root: { form: 'super', meaning: '上' },
    suffix: { form: '-ior', meaning: '比较级：更…的' },
    derivation: 'super（上）+ -ior（比较级：更…的）→ 更高的 → 上级的、优越的。',
    memoryHook: 'super（上）+ ior = superior',
  },
  penalty: {
    root: { form: 'penal', meaning: '惩罚的' },
    suffix: { form: '-ty', meaning: '名词后缀：性质' },
    derivation: 'penal（惩罚的）+ -ty（名词后缀：性质）→ 处罚、罚金。',
    memoryHook: 'penal + ty = penalty',
  },

  /* ---- 结构错配 ---- */
  proof: {
    root: { form: 'proof', meaning: '证据；防…的' },
    derivation: '基础单词，不可再拆，整体记忆：proof = 证据；作后缀 -proof 时表示「防…的、耐…的」。',
    memoryHook: 'proof：证据 → -proof（防…的）',
  },
  vehicle: {
    root: { form: 'veh', meaning: '运载' },
    suffix: { form: '-icle', meaning: '名词后缀：工具' },
    derivation: 'veh（运载）+ -icle（名词后缀：工具）→ 运载工具 → 车辆。',
    memoryHook: 'veh（运载）+ icle = vehicle',
  },
  pattern: {
    root: { form: 'pattern', meaning: '模式、式样' },
    derivation: '基础单词，不可再拆，整体记忆：pattern = 模式、式样（源自古法语 patron「范本、保护人」）。',
    memoryHook: 'pattern ← patron（范本）→ 模式',
  },
  dragon: {
    root: { form: 'dragon', meaning: '龙' },
    derivation: '基础单词，不可再拆，整体记忆：dragon = 龙（源自希腊语 drakōn「巨蛇」）。',
    memoryHook: 'dragon = 龙',
  },
  slice: {
    root: { form: 'slice', meaning: '薄片、切片' },
    derivation: '基础单词，不可再拆，整体记忆：slice = 薄片（源自古法语 esclice「碎片」，与 slit「切开」同源）。',
    memoryHook: 'slice ← slit（切）→ 切下的薄片',
  },
  necessity: {
    root: { form: 'necess', meaning: '必需' },
    suffix: { form: '-ity', meaning: '名词后缀：性质' },
    derivation: 'necess（必需）+ -ity（名词后缀：性质）→ 必要性、必需品。',
    memoryHook: 'necess + ity = necessity',
  },
  avenue: {
    prefix: { form: 'a-', meaning: '向、到' },
    root: { form: 'venue', meaning: '来到之处、入口' },
    derivation: 'a-（向、到）+ venue（来到之处）→ 通向的地方 → 大街、林荫道。',
    memoryHook: 'a（到）+ venue（来到之处）→ 走到的路 → 大街',
  },
  challenge: {
    root: { form: 'challenge', meaning: '挑战' },
    derivation: '基础单词，不可再拆，整体记忆：challenge = 挑战（源自古法语 chalenge「控告、指责」）。',
    memoryHook: 'challenge：提出指控 → 挑战、质疑',
  },
  carpet: {
    root: { form: 'carpet', meaning: '地毯' },
    derivation: '基础单词，不可再拆，整体记忆：carpet = 地毯（源自拉丁语 carpere「割、摘」，指割下的羊毛织物）。',
    memoryHook: 'carpet ← carpere（割羊毛）→ 地毯',
  },
  cable: {
    root: { form: 'cable', meaning: '缆、索' },
    derivation: '基础单词，不可再拆，整体记忆：cable = 缆索、电缆（源自拉丁语 capulum「绳索」）。',
    memoryHook: 'cable：粗绳 → 电缆',
  },
  cripple: {
    root: { form: 'cripp', meaning: '爬、跛' },
    suffix: { form: '-le', meaning: '名词后缀：人' },
    derivation: 'cripp（爬、跛）+ -le（名词后缀：人）→ 只能爬行的人 → 跛子、残疾人。',
    memoryHook: 'cripp（爬）+ le = cripple',
  },
  bureau: {
    root: { form: 'bureau', meaning: '办公桌、局' },
    derivation: '基础单词，不可再拆，整体记忆：bureau = 局、处（源自法语 bureau「粗布桌面 → 办公桌」）。',
    memoryHook: 'bureau：粗布桌面 → 办公桌 → 局',
  },
  candy: {
    root: { form: 'candy', meaning: '糖果' },
    derivation: '基础单词，不可再拆，整体记忆：candy = 糖果（源自阿拉伯语 qandi「糖」）。',
    memoryHook: 'candy：结晶糖 → 糖果',
  },
  Bible: {
    root: { form: 'Bible', meaning: '圣经' },
    derivation: '基础单词，不可再拆，整体记忆：Bible = 圣经（源自希腊语 biblia「书」）。',
    memoryHook: 'bibl（书）+ ia → 圣书 → 圣经',
  },
  ditch: {
    root: { form: 'ditch', meaning: '沟渠' },
    derivation: '基础单词，不可再拆，整体记忆：ditch = 沟渠（古英语 dīc，与 dike 同源）。',
    memoryHook: 'ditch = 沟、渠',
  },
  headquarters: {
    root: { form: 'headquarter', meaning: '总部' },
    suffix: { form: '-s', meaning: '复数' },
    derivation: 'headquarter（总部）+ -s（复数）→ 司令部、总部。',
    memoryHook: 'headquarter + s = headquarters',
  },
  tropic: {
    root: { form: 'tropic', meaning: '回归线；转向' },
    derivation: '基础单词，不可再拆，整体记忆：tropic = 回归线（源自希腊语 tropikos「转向」，太阳到此回转）。',
    memoryHook: 'tropic ← trope（转）→ 太阳转向之处 → 回归线',
  },
  gasoline: {
    root: { form: 'gas', meaning: '气' },
    suffix: { form: '-oline', meaning: '化学名词后缀：油' },
    derivation: 'gas（气）+ -oline（化学名词后缀：油）→ 易气化的油 → 汽油。',
    memoryHook: 'gas（气）+ oline（油）→ 汽油',
  },
  romantic: {
    root: { form: 'roman', meaning: '罗马' },
    suffix: { form: '-tic', meaning: '…的' },
    derivation: 'roman（罗马）+ -tic（…的）→ 罗马式的 → 浪漫的。',
    memoryHook: 'roman（罗马）+ tic → 罗马式的 → 浪漫的',
  },
  worship: {
    root: { form: 'worship', meaning: '崇拜' },
    derivation: '基础单词，不可再拆，整体记忆：worship = 崇拜（古英语 weorþscipe，worth「价值」+ -ship「身份」→ 给人定价值 → 尊崇）。',
    memoryHook: 'worth（价值）+ ship → 尊崇 → 崇拜',
  },
  luggage: {
    root: { form: 'luggage', meaning: '行李' },
    derivation: '基础单词，不可再拆，整体记忆：luggage = 行李（lug「拖」+ -age「集合」→ 拖来拖去的一堆东西）。',
    memoryHook: 'lug（拖）+ age（集合）→ 行李',
  },
  cancel: {
    root: { form: 'canc', meaning: '格子、交叉' },
    suffix: { form: '-el', meaning: '名词后缀：小物' },
    derivation: 'canc（格子、交叉）+ -el（名词后缀：小物）→ 在格子上划掉 → 取消、删除。',
    memoryHook: 'canc（格子）+ el → 划格子 → 取消',
  },
  qualify: {
    root: { form: 'qual', meaning: '性质、某类' },
    suffix: { form: '-ify', meaning: '使…' },
    derivation: 'qual（性质）+ -ify（使…）→ 使具备某种性质 → 合格、取得资格。',
    memoryHook: 'qual（性质）+ ify（使…）= qualify',
  },
  tension: {
    root: { form: 'tens', meaning: '拉、伸' },
    suffix: { form: '-ion', meaning: '名词后缀：行为、过程' },
    derivation: 'tens（拉、伸）+ -ion（名词后缀：行为、过程）→ 拉紧的状态 → 紧张、张力。',
    memoryHook: 'tens（拉紧）+ ion = tension',
  },
  tense: {
    root: { form: 'tens', meaning: '拉、伸' },
    derivation: 'tens（拉、伸）→ 被拉紧的 → 紧张的；作名词指时态。',
    memoryHook: 'tens（拉紧）→ tense',
  },
  prove: {
    root: { form: 'prov', meaning: '验证、试验' },
    derivation: 'prov（验证、试验）→ 验证过 → 证明。',
    memoryHook: 'prov（验证）→ prove',
  },
  'X-ray': {
    root: { form: 'X-ray', meaning: 'X 射线' },
    derivation: 'X（未知）+ ray（光线）→ 未知的射线 → X 射线。',
    memoryHook: 'X + ray = X-ray',
  },
  umbrella: {
    root: { form: 'umbr', meaning: '影' },
    suffix: { form: '-ella', meaning: '表小' },
    derivation: 'umbr（影）+ -ella（表小）→ 小影子 → 遮阳挡雨之物 → 伞。',
    memoryHook: 'umbr（影）+ ella（小）→ 伞',
  },
}

/* ---------------- 合成词：写出两个构词成分 ---------------- */
const COMPOUND = {
  'up-to-date': [['up', '向上'], ['to', '到'], ['date', '日期']],
  workman: [['work', '工作'], ['man', '人']],
  sunrise: [['sun', '太阳'], ['rise', '升起']],
  whoever: [['who', '谁'], ['ever', '无论']],
  standpoint: [['stand', '站'], ['point', '点']],
  workshop: [['work', '工作'], ['shop', '场所']],
  salesman: [['sales', '销售'], ['man', '人']],
  whichever: [['which', '哪个'], ['ever', '无论']],
  'so-called': [['so', '如此'], ['called', '被称作']],
  highway: [['high', '高'], ['way', '路']],
  'sightseeing': [['sight', '景观'], ['seeing', '观看']],
  landlord: [['land', '土地'], ['lord', '主人']],
  whereas: [['where', '那里'], ['as', '而']],
  spokesman: [['spokes', '发言'], ['man', '人']],
  shortcoming: [['short', '短'], ['coming', '来到']],
  thereby: [['there', '那里'], ['by', '通过']],
  nevertheless: [['never', '永不'], ['the', '那'], ['less', '更少']],
  household: [['house', '房子'], ['hold', '持有']],
  fortnight: [['fourteen', '十四'], ['night', '夜']],
  layout: [['lay', '放置'], ['out', '出']],
  sunshine: [['sun', '太阳'], ['shine', '照耀']],
  moreover: [['more', '更多'], ['over', '超过']],
  railroad: [['rail', '铁轨'], ['road', '路']],
  newsstand: [['news', '新闻'], ['stand', '摊']],
  landscape: [['land', '土地'], ['scape', '景象']],
  handwriting: [['hand', '手'], ['writing', '书写']],
  handbag: [['hand', '手'], ['bag', '包']],
  'world-wide': [['world', '世界'], ['wide', '宽广']],
  typewriter: [['type', '打字'], ['writer', '书写者']],
  therefore: [['there', '那里'], ['fore', '前']],
  viewpoint: [['view', '看'], ['point', '点']],
  meantime: [['mean', '中间'], ['time', '时间']],
  spacecraft: [['space', '太空'], ['craft', '船、器']],
  whatever: [['what', '什么'], ['ever', '无论']],
  furthermore: [['further', '更远'], ['more', '更多']],
  nearby: [['near', '近'], ['by', '旁']],
  footstep: [['foot', '脚'], ['step', '步']],
  highlight: [['high', '高'], ['light', '光']],
  neighbourhood: [['neighbour', '邻居'], ['hood', '集体']],
  mainland: [['main', '主要'], ['land', '陆地']],
  likewise: [['like', '相似'], ['wise', '方式']],
  greenhouse: [['green', '绿'], ['house', '房']],
  worthwhile: [['worth', '值得'], ['while', '时间']],
  mainframe: [['main', '主要'], ['frame', '框架']],
  software: [['soft', '软'], ['ware', '制品']],
  sunlight: [['sun', '太阳'], ['light', '光']],
  notebook: [['note', '笔记'], ['book', '本']],
  nightmare: [['night', '夜'], ['mare', '梦魇']],
  youngster: [['young', '年轻'], ['ster', '表人']],
}

/* ---------------- 后缀链写错：重建为「词干 + 真实后缀」 ---------------- */
const DERIVED2 = {
  exceedingly: { root: { form: 'exceed', meaning: '超过' }, suffix: { form: '-ingly', meaning: '副词后缀：…地' } },
  alternative: { root: { form: 'altern', meaning: '交替' }, suffix: { form: '-ative', meaning: '…的' } },
  developmental: { root: { form: 'development', meaning: '发展' }, suffix: { form: '-al', meaning: '…的' } },
  emotional: { root: { form: 'emotion', meaning: '情感' }, suffix: { form: '-al', meaning: '…的' } },
  relationship: { root: { form: 'relation', meaning: '关系' }, suffix: { form: '-ship', meaning: '名词后缀：身份、关系' } },
  equality: { root: { form: 'equal', meaning: '相等' }, suffix: { form: '-ity', meaning: '名词后缀：性质' } },
  definitely: { root: { form: 'definite', meaning: '确定的' }, suffix: { form: '-ly', meaning: '副词后缀' } },
  fascinating: { root: { form: 'fascinat', meaning: '迷住' }, suffix: { form: '-ing', meaning: '…的' } },
  graduate: { root: { form: 'gradu', meaning: '步、等级' }, suffix: { form: '-ate', meaning: '动词或名词后缀' } },
  fortunately: { root: { form: 'fortunate', meaning: '幸运的' }, suffix: { form: '-ly', meaning: '副词后缀' } },
  improvement: { root: { form: 'improve', meaning: '改进' }, suffix: { form: '-ment', meaning: '名词后缀：行为、结果' } },
  environment: { root: { form: 'environ', meaning: '围绕' }, suffix: { form: '-ment', meaning: '名词后缀：行为、结果' } },
  elderly: { root: { form: 'elder', meaning: '年长的' }, suffix: { form: '-ly', meaning: '…的' } },
  increasingly: { root: { form: 'increasing', meaning: '不断增加' }, suffix: { form: '-ly', meaning: '副词后缀' } },
  evidently: { root: { form: 'evident', meaning: '明显的' }, suffix: { form: '-ly', meaning: '副词后缀' } },
  teenager: { root: { form: 'teenage', meaning: '十几岁的' }, suffix: { form: '-er', meaning: '表人' } },
  excitement: { root: { form: 'excite', meaning: '使兴奋' }, suffix: { form: '-ment', meaning: '名词后缀：行为、结果' } },
  fertilizer: { root: { form: 'fertilize', meaning: '施肥' }, suffix: { form: '-er', meaning: '表物' } },
}

const BASE_ONLY = {
  whilst: '基础单词，不可再拆，整体记忆：whilst = 当…时（while 的变体，多用于英式英语）。',
  partner: '基础单词，不可再拆，整体记忆：partner = 伙伴（源自古法语 parçonier「分享者」，与 part「部分」同源）。',
}

/* ---------------- 后缀释义表（替换占位文字） ---------------- */
const SUFFIX_MEANING = {
  asy: '名词后缀：状态',
  ain: '名词后缀：物',
  se: '名词后缀：动作或结果',
  icent: '…的',
  ificent: '…的',
  ely: '副词后缀',
  edly: '副词后缀',
  ile: '…的',
  ique: '名词后缀：技艺、风格',
  ery: '名词后缀：场所、集合',
  im: '名词后缀：物、人',
  ey: '名词或动词词尾',
  le: '名词后缀：小物、用具；或 -able 的变体（…的）',
  ow: '名词后缀',
  t: '名词后缀：动作或结果',
  ated: '…的',
  ce: '名词后缀：状态、事物',
  on: '名词后缀：物',
  icion: '名词后缀：动作或结果',
  ius: '名词后缀：人、性质',
  ority: '名词后缀：性质',
  ary: '…的；与…有关的',
  eity: '名词后缀：性质',
  is: '名词后缀',
  at: '名词后缀：结果',
  atics: '学科',
  imen: '名词后缀：物',
  iament: '名词后缀：机构',
  ential: '…的',
  ol: '名词后缀：物质',
  ry: '名词后缀：集合',
  ium: '名词后缀：场所、物',
  omenon: '名词后缀：现象',
  sure: '名词后缀：结果',
  ter: '名词后缀：物；反复动作',
  min: '名词后缀：物质',
  que: '…的',
  io: '名词后缀：比例、关系',
  atical: '…的',
  ute: '动词后缀：使…',
  ibility: '名词后缀：能力、性质',
  ication: '名词后缀：过程、结果',
  ific: '…的（使…的）',
  ting: '名词后缀：动作',
  hant: '表人',
  ulous: '多…的',
  low: '名词或形容词词尾',
  ale: '名词后缀',
  lite: '名词后缀：物',
  ors: '复数',
  ilar: '…的',
  fy: '使…',
  uum: '名词后缀：状态',
  itory: '…的；场所',
  ein: '名词后缀：物质',
  ning: '名词后缀：动作',
  ten: '…的（过去分词）',
  icant: '…的；表人',
  eer: '表人',
  tive: '…的',
  est: '最高级',
  rn: '名词后缀',
  cle: '名词后缀：小物',
  ics: '学科',
  ace: '名词后缀',
  eous: '…的',
  ade: '名词后缀：行动、集合',
  lish: '动词后缀',
  el: '名词后缀：小物',
  ex: '名词后缀',
  rence: '名词后缀：状态',
  atic: '…的',
  some: '易…的',
  ient: '…的',
  iative: '名词或形容词后缀',
  ety: '名词后缀：性质',
  ulate: '动词后缀',
  tal: '…的',
  ory: '…的；场所',
  itary: '…的',
  logy: '学科',
  ior: '比较级：更…的',
  etic: '…的',
  ble: '…的（-able 变体）',
  etical: '…的',
  endous: '…的',
  alty: '名词后缀：性质',
  ly: '副词后缀',
  th: '名词后缀：性质、状态',
  ish: '动词后缀：使…',
  ise: '动词后缀',
  enge: '名词后缀',
  ple: '名词后缀',
  y: '…的；名词后缀',
  ion: '名词后缀：动作或结果',
  us: '名词后缀',
  er: '表人或工具',
  ar: '…的；表物',
  n: '名词后缀',
  e: '名词后缀',
  ate: '动词后缀：使…；或…的',
  et: '名词后缀：小',
  ue: '名词后缀',
  id: '…的',
  istic: '…主义的、…的',
  ional: '…的',
  en: '动词后缀：使…；或形容词后缀：由…制成',
  ian: '表人',
  an: '…的；表人',
  ies: '复数',
  imum: '最高级',
  ily: '副词后缀',
  our: '英式拼写后缀',
  ization: '名词后缀：过程',
  ize: '使…化',
  ician: '表人（…专家）',
  atics: '学科',
  imen: '名词后缀：物',
  ium: '名词后缀：场所、物',
  omenon: '名词后缀：现象',
  ibility: '名词后缀：能力、性质',
  ication: '名词后缀：过程、结果',
  ting: '名词后缀：动作',
  lite: '名词后缀：物',
  ors: '复数',
  uum: '名词后缀：状态',
  au: '名词后缀',
  itory: '…的；场所',
  ein: '名词后缀：物质',
  ning: '名词后缀：动作',
  ten: '…的（过去分词）',
  ee: '受动者',
  rn: '名词后缀',
  ion: '名词后缀：动作或结果',
  ise: '动词后缀',
  ics: '学科',
  ssity: '名词后缀：性质',
  lish: '动词后缀',
  rence: '名词后缀：状态',
  iative: '名词或形容词后缀',
  line: '名词后缀',
  abulary: '名词后缀：集合',
  etical: '…的',
  enge: '名词后缀',
  itive: '…的',
  ition: '名词后缀：动作或结果',
  acle: '名词后缀：事物',
  ature: '名词后缀：行为、集合',
  me: '名词后缀',
  ual: '…的',
  ality: '名词后缀：性质',
  ement: '名词后缀：行为、结果',
  ture: '名词后缀：行为、结果',
  in: '名词后缀',
  ice: '名词后缀',
}

const VAGUE = /^(派生词尾|后缀|名词后缀|动词后缀|形容词后缀|副词后缀|名词化|名词|动词)$|派生词尾|^…的状态 \(n\.\) \/ 副词后缀$/

/* ---------------- 单字母后缀判定 ---------------- */
const KEEP_Y = new Set(['thirsty', 'guilty', 'bloody', 'delivery'])
const KEEP_T = new Set(['complaint', 'restraint', 'joint'])

function judgeSingleLetter(word, ety, s) {
  const name = word.name.toLowerCase()
  const p = letters(ety.prefix?.form)
  const r = letters(ety.root?.form)

  if (p + r === name) return { action: 'drop' } // 后缀字母本就在词根里
  const reconstructs = p + r + s === name

  if (s === 'y' && KEEP_Y.has(name)) return { action: 'keep', meaning: name === 'delivery' ? '名词后缀：行为、结果' : '形容词后缀：具有…的' }
  if (s === 't' && KEEP_T.has(name)) return { action: 'keep', meaning: '名词后缀：由动词构成名词' }
  if (s === 's' && reconstructs && isWord(r) && /复数/.test(ety.suffix?.meaning || '')) return { action: 'keep', meaning: '复数' }
  if (s === 'r' && reconstructs && isWord(r + 'e')) return { action: 'keep', meaning: '表人、表物（-er 省略 e）' }
  if (s === 'n' && reconstructs && isWord(r) && r.length >= 3) return { action: 'keep', meaning: '动词后缀：使…' }
  return { action: 'merge' }
}

/* ---------------- 主流程 ---------------- */
const report = { total: 0, manual: [], compound: [], derived2: [], baseNormalized: [], singleKept: [], singleMerged: [], singleDropped: [], meaningFixed: [], derivationAdded: [], flagged: [] }

function buildDerivation(ety, core) {
  const parts = []
  if (ety.prefix) parts.push(`${ety.prefix.form}（${ety.prefix.meaning}）`)
  parts.push(`${ety.root.form}（${ety.root.meaning}）`)
  if (ety.suffix) parts.push(`${ety.suffix.form}（${ety.suffix.meaning}）`)
  return `${parts.join(' + ')} → ${core}。`
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const fmtDer = (s) =>
  String(s)
    .replace(/\s*\+\s*(?=→)/g, ' ')
    .replace(/(\s*\+\s*){2,}/g, ' + ')
    .replace(/\s*\+\s*/g, ' + ')
    .replace(/\s*→\s*/g, ' → ')
    .replace(/\s{2,}/g, ' ')
    .trim()

for (const word of words) {
  const name = word.name
  const key = name.toLowerCase()
  const cur = word.etymology
  if (!cur) continue
  report.total++

  const core = coreMeaning(word.trans)

  /* 1) 人工清单 */
  if (MANUAL[name]) {
    const m = MANUAL[name]
    const next = {}
    if (m.prefix) next.prefix = m.prefix
    next.root = m.root
    if (m.suffix) next.suffix = m.suffix
    next.derivation = fmtDer(m.derivation)
    if (!/[。；！？]$/.test(next.derivation)) next.derivation += '。'
    if (cur.origin) next.origin = cur.origin
    next.memoryHook = m.memoryHook || cur.memoryHook
    word.etymology = next
    report.manual.push(name)
    continue
  }

  let ety = { ...cur }
  let structureChanged = false

  /* 2) 合成词 / 后缀链错写 / 纯基础词 */
  if (COMPOUND[name]) {
    const next = { root: { form: name, meaning: `${core}（复合词）` } }
    next.derivation = fmtDer(COMPOUND[name].map(([en, cn]) => `${en}（${cn}）`).join(' + ') + ` → ${core}。`)
    if (cur.origin) next.origin = cur.origin
    if (cur.memoryHook) next.memoryHook = cur.memoryHook
    word.etymology = next
    report.compound.push(name)
    continue
  }
  if (DERIVED2[name]) {
    const d = DERIVED2[name]
    const next = { root: d.root, suffix: d.suffix }
    next.derivation = buildDerivation(next, core)
    if (cur.origin) next.origin = cur.origin
    next.memoryHook = cur.memoryHook
    word.etymology = next
    report.derived2.push(name)
    continue
  }
  if (BASE_ONLY[name]) {
    const next = { root: { form: name, meaning: `${core}` } }
    next.derivation = BASE_ONLY[name]
    if (cur.origin) next.origin = cur.origin
    if (cur.memoryHook) next.memoryHook = cur.memoryHook
    word.etymology = next
    report.compound.push(name)
    continue
  }

  /* 3) 单字母后缀 */
  const sfxForm = letters(cur.suffix?.form)
  if (cur.suffix && sfxForm.length === 1) {
    const verdict = judgeSingleLetter(word, cur, sfxForm)
    if (verdict.action === 'keep') {
      ety.suffix = { ...cur.suffix, meaning: verdict.meaning }
      report.singleKept.push(`${name}(-${sfxForm})`)
    } else if (verdict.action === 'merge' || verdict.action === 'drop') {
      const p = letters(cur.prefix?.form)
      const prefixOk = p && name.toLowerCase().startsWith(p) && p.length < name.length
      let start = prefixOk ? p.length : 0
      let end = name.toLowerCase().endsWith(sfxForm) ? name.length - 1 : name.length
      if (start >= end) {
        report.flagged.push(`${name}: 单字母后缀 -${sfxForm} 切完后词根为空（${letters(cur.prefix?.form)}+${letters(cur.root?.form)}）`)
      } else {
        // 词根形态保持原样（词卡按实际切片显示，改动词根反而会让推导文字对不上）
        if (p && !prefixOk) {
          delete ety.prefix
          report.flagged.push(`${name}: 前缀 ${cur.prefix.form} 与拼写开头不符，已移除`)
        }
        delete ety.suffix
        structureChanged = true
        ;(verdict.action === 'merge' ? report.singleMerged : report.singleDropped).push(`${name}(-${sfxForm})`)
      }
      // 从推导 / 助记里摘掉这个字母
      if (ety.derivation) {
        ety.derivation = ety.derivation
          .replace(new RegExp(`\\s*\\+\\s*${esc(sfxForm)}(?=\\s*[+→])`, 'g'), '')
          .replace(/\s*\+\s*(?=→)/g, '')
      }
      if (ety.memoryHook) {
        ety.memoryHook = ety.memoryHook.replace(new RegExp(`\\s*\\+\\s*${esc(sfxForm)}(?=\\s*=)`, 'g'), '')
      }
    } else {
      report.flagged.push(`${name}: 单字母后缀 -${sfxForm} 结构对不上（${letters(cur.prefix?.form)}+${letters(cur.root?.form)}+${sfxForm} ≠ ${key}）`)
    }
  }

  /* 3) 占位释义 */
  for (const k of ['prefix', 'root', 'suffix']) {
    const a = ety[k]
    if (!a || !a.meaning) continue
    const m = String(a.meaning).trim()
    // 有词缀的词，词根不该再标「基础词」
    if (k === 'root' && (ety.prefix || ety.suffix) && /（基础词）$/.test(m)) {
      ety[k] = { ...a, meaning: m.replace(/（基础词）$/, '') }
      continue
    }
    if (!VAGUE.test(m)) continue
    if (k === 'suffix') {
      const f = letters(a.form)
      const repl = SUFFIX_MEANING[f]
      if (repl) {
        ety[k] = { ...a, meaning: repl }
        report.meaningFixed.push(`${name}(${a.form})`)
      } else {
        report.flagged.push(`${name}: 后缀 ${a.form} 无可用释义`)
      }
    } else if (k === 'root' && m === '后缀') {
      ety[k] = { ...a, meaning: '词根' }
      report.flagged.push(`${name}: 词根释义误写为「后缀」`)
    }
  }

  /* 4) 结构变动后重建推导（原推导里残留旧词根形态时） */
  if (structureChanged && ety.derivation) {
    const stemMentioned = ety.prefix
      ? ety.derivation.includes(letters(cur.prefix.form))
      : true
    if (!stemMentioned) ety.derivation = buildDerivation(ety, core)
  }
  if (structureChanged && !ety.derivation) ety.derivation = buildDerivation(ety, core)

  /* 5) 缺推导 */
  if (!ety.derivation || !String(ety.derivation).trim()) {
    if (ety.prefix || ety.suffix) ety.derivation = buildDerivation(ety, core)
    else ety.derivation = `基础单词，不可再拆，整体记忆：${name} = ${ety.root?.meaning || core}。`
    report.derivationAdded.push(name)
  }

  /* 5.5) 基础词句式统一：「基础词 → X」→「基础单词，不可再拆，整体记忆：word = X」 */
  {
    const m = String(ety.derivation || '').match(/^基础词(（[^）]*）)?\s*→\s*(.+)$/)
    if (m) {
      const note = m[1] || ''
      const body = m[2].replace(/[。\s]+$/, '').replace(/\s*→\s*/g, '，引申为')
      ety.derivation = `基础单词，不可再拆，整体记忆：${name} = ${body}${note}。`
      report.baseNormalized.push(name)
    }
  }

  /* 6) 推导排版：+ 与 → 两侧留空格，清掉孤立的加号 */
  ety.derivation = fmtDer(ety.derivation)
  if (!/[。；！？]$/.test(ety.derivation)) ety.derivation += '。'

  word.etymology = ety
}

/* ---------------- 写出 ---------------- */
const serialized = JSON.stringify(words, null, style.indent).replace(/\n/g, style.eol) + (style.trailing ? style.eol : '')

const reportText = [
  `CET 构词修复 ${new Date().toISOString()}`,
  `扫描 ${report.total} 条`,
  ``,
  `人工重建 ${report.manual.length}: ${report.manual.join(', ')}`,
  ``,
  `合成词重建 ${report.compound.length}: ${report.compound.join(', ')}`,
  `后缀链重建 ${report.derived2.length}: ${report.derived2.join(', ')}`,
  ``,
  `单字母后缀保留 ${report.singleKept.length}: ${report.singleKept.join(', ')}`,
  `单字母后缀并入词根 ${report.singleMerged.length}`,
  `单字母后缀直接删除 ${report.singleDropped.length}: ${report.singleDropped.join(', ')}`,
  ``,
  `占位释义替换 ${report.meaningFixed.length}`,
  `基础词句式统一 ${report.baseNormalized.length}`,
  `补充推导 ${report.derivationAdded.length}`,
  ``,
  `待人工确认 ${report.flagged.length}`,
  ...report.flagged.map((x) => '  - ' + x),
].join('\n')

if (!dryRun) {
  fs.writeFileSync(path.join(DICT_DIR, BOOK), serialized, 'utf8')
  fs.mkdirSync(STATE_DIR, { recursive: true })
  fs.writeFileSync(path.join(STATE_DIR, 'cet-repair-report.txt'), reportText + '\n', 'utf8')
}

console.log(reportText)
console.log(`\n${dryRun ? '[dry] 未写入（格式可无损还原）' : '已写入 ' + BOOK}`)
