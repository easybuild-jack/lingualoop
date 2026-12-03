#!/usr/bin/env node
/**
 * 生成构词补丁：可拆词按「前缀 + 词根 + 后缀」生成，其余走基础词模板。
 *
 * 用法:
 *   node scripts/dict-enrich/generate.mjs basewords.json [--out patch.json] [--only affix|base]
 *
 * 依赖:
 *   .workbuddy/tmp/dict-enrich/plan-<book>.json   scan.mjs 产出
 *   .workbuddy/tmp/dict-enrich/overrides-<book>.json  人工修正（可选）
 *     格式: { "word": { "prefix": {...}|null, "root": {...}, "suffix": {...}|null, "derivation": "..." } | { "base": true } }
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../..')
const DICT_DIR = path.join(ROOT, 'public/dicts')
const STATE_DIR = path.join(ROOT, '.workbuddy/tmp/dict-enrich')

const args = process.argv.slice(2)
const bookFile = args.find((a) => !a.startsWith('--'))
if (!bookFile) {
  console.error('用法: node scripts/dict-enrich/generate.mjs <bookFile> [--out patch.json] [--only affix|base]')
  process.exit(1)
}
const getArg = (k) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : null
}
const only = getArg('--only')
const outFile = getArg('--out') || `.workbuddy/tmp/dict-enrich/patches/${bookFile.replace('.json', '')}/auto.json`

/* ---------- 人工整理的词缀核心义（短、单一，供卡片显示） ---------- */
const P = {
  pre: '预先、在前', re: '再、回', dis: '分开、否定', dif: '分开', in: '向内、不', im: '向内、不',
  il: '不', ir: '不', sub: '在下', suc: '在下', sup: '在下', sus: '在下', con: '共同、彻底',
  com: '共同、彻底', col: '共同', cor: '共同、彻底', pro: '向前', ex: '向外、出', e: '向外、出',
  ef: '向外、出', trans: '越过、转变', inter: '在…之间', un: '不', non: '非', mis: '错误地',
  anti: '反对', ant: '反对', de: '向下、去除', counter: '相反', contro: '相反', post: '在后',
  fore: '在前、预先', super: '在上、超过', supra: '在上', over: '过度、在上', under: '在下、不足',
  out: '向外、超过', up: '向上', down: '向下', mid: '中间', extra: '额外、超出', ultra: '极端、超出',
  auto: '自己', co: '共同', tele: '远', bio: '生命', multi: '多', semi: '半', micro: '微小',
  mono: '单一', uni: '单一', bi: '二', di: '二', tri: '三', self: '自我', vice: '副', step: '步、继',
  ante: '在前', retro: '向后', circum: '环绕', intra: '在内', intro: '向内', sur: '在上、超过',
  macro: '宏大', kilo: '千', milli: '千分之一', photo: '光', geo: '地球', thermo: '热',
  psycho: '心理', neo: '新', proto: '原始', meta: '超越、变化', hyper: '过度', hypo: '在下、不足',
  pseudo: '假', bene: '好', mal: '坏', male: '坏', amb: '周围', ambi: '周围', para: '旁边、辅助',
  peri: '周围', epi: '在上、附加', sym: '共同', syn: '共同', sys: '共同', homo: '相同',
  hetero: '不同', equ: '相等', aequ: '相等', omni: '全部', pan: '全部', dia: '穿过',
}

const S = {
  tion: '名词后缀：动作或结果', sion: '名词后缀：动作或结果', ation: '名词后缀：动作或结果',
  able: '能…的', ible: '能…的', ment: '名词后缀：行为或结果', ive: '…的', ative: '…的',
  ful: '充满…的', less: '无…的', ly: '副词后缀', ize: '使…化', ise: '使…化', ify: '使…',
  fy: '使…', ity: '名词后缀：性质', ty: '名词后缀：性质', er: '表人或工具', or: '表人或工具',
  ness: '名词后缀：性质', ance: '名词后缀：状态', ence: '名词后缀：状态', ancy: '名词后缀：状态',
  ency: '名词后缀：状态', ship: '名词后缀：身份、关系', dom: '名词后缀：领域、状态',
  hood: '名词后缀：身份、时期', ism: '主义、学说', ist: '表人', age: '名词后缀：行为、集合',
  ure: '名词后缀：行为、结果', th: '名词后缀', ous: '多…的', ious: '多…的', eous: '…的',
  al: '…的', ial: '…的', ic: '…的', ical: '…的', y: '…的、名词后缀', ish: '有点…的',
  en: '使…、由…制成', ary: '…的、场所', ory: '…的、场所', ant: '表人或…的', ent: '表人或…的',
  like: '像…的', some: '易…的', ate: '使…、…的', ward: '朝…方向', wards: '朝…方向',
  wise: '在…方面', ways: '在…方面', logy: '学科', ology: '学科', ee: '受动者', eer: '表人',
  ier: '表人', ette: '小', let: '小', ling: '小', graph: '写、记录', graphy: '记录法',
  metry: '测量', meter: '测量仪', pathy: '情感、疗法', archy: '统治', arch: '首领、统治',
  cracy: '统治', crat: '统治者', itude: '名词后缀：性质', esque: '…风格的', worthy: '值得…的',
  proof: '防…的', free: '无…的', bound: '受限于…的', minded: '有…心志的', hearted: '有…心的',
  le: '小、反复', ster: '表人',
}

const POS = /^(n|v|vt|vi|adj|adv|prep|conj|pron|art|num|int|aux|abbr|a|ad)\.\s*/i
const POS_CN = { n: '名词', v: '动词', vt: '动词', vi: '动词', adj: '形容词', adv: '副词', prep: '介词', conj: '连词', pron: '代词', num: '数词', art: '冠词', int: '感叹词', aux: '助动词' }

/** 从释义数组提取核心义（取第一个义项的首个词） */
function coreMeaning(trans) {
  const raw = (trans && trans[0]) || ''
  const s = raw.replace(POS, '')
  const first = s.split(/[；;，,/]/)[0].replace(/[（(].*?[)）]/g, '').trim()
  return first || s.trim()
}

/** 拆出 {pos, cn} 列表 */
function parseTrans(trans) {
  return (trans || []).map((t) => {
    const m = t.match(POS)
    const pos = m ? m[1].toLowerCase() : ''
    const body = t.replace(POS, '')
    const cn = body.split(/[；;，,/]/)[0].replace(/[（(].*?[)）]/g, '').trim() || body.trim()
    return { pos, cn, posCn: POS_CN[pos] || '' }
  })
}

const bare = (s) => s.replace(/的$/, '')

const short = (m, n = 12) => {
  if (!m) return ''
  const clean = m.replace(/[（(][^)）]*[)）]/g, '').split(/[、，,/]/)[0].trim()
  return clean.length > n ? clean.slice(0, n) : clean
}

/* ---------- 载入 ---------- */
const planPath = path.join(STATE_DIR, `plan-${bookFile.replace('.json', '')}.json`)
if (!fs.existsSync(planPath)) {
  console.error('缺少扫描结果，请先运行 scan.mjs:', planPath)
  process.exit(1)
}
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'))
const overridesPath = path.join(STATE_DIR, `overrides-${bookFile.replace('.json', '')}.json`)
const overrides = fs.existsSync(overridesPath) ? JSON.parse(fs.readFileSync(overridesPath, 'utf8')) : {}
// 人工复核后判为「不可拆」的词：强制走基础词模板
const baseSet = new Set((overrides._base || []).map((x) => x.toLowerCase()))

const book = JSON.parse(fs.readFileSync(path.join(DICT_DIR, bookFile), 'utf8'))

// 全库词 → 核心义，用于「root 是基础词」时给出该词自己的释义（而不是派生词的释义）
const BOOKS = ['basewords.json', 'essential4000.json', 'CET_4_6.json', 'kaoyan.json', 'it-words.json']
const glossMap = new Map()
for (const b of BOOKS) {
  const list = JSON.parse(fs.readFileSync(path.join(DICT_DIR, b), 'utf8'))
  for (const w of list) {
    const k = w.name.toLowerCase()
    if (!glossMap.has(k)) glossMap.set(k, coreMeaning(w.trans))
  }
}
const pending = book.filter((w) => {
  const e = w.etymology || {}
  return !e.prefix && !e.root && !e.suffix
})
const pendingNames = new Set(pending.map((w) => w.name.toLowerCase()))

const affixPlan = new Map(plan.words.map((w) => [w.name.toLowerCase(), w]))
const groups = new Map()
const push = (unitId, name, ety) => {
  const key = unitId || '(unknown)'
  if (!groups.has(key)) groups.set(key, {})
  groups.get(key)[name] = ety
}

let nAffix = 0
let nBase = 0
const skipped = []

for (const w of pending) {
  const key = w.name.toLowerCase()
  const core = coreMeaning(w.trans)
  const ov = overrides[key]

  if (ov && ov.base) {
    push(w.unitId, w.name, baseEty(w))
    nBase++
    continue
  }

  if (ov && ov.root) {
    const ety = {}
    if (ov.prefix) ety.prefix = ov.prefix
    ety.root = ov.root
    if (ov.suffix) ety.suffix = ov.suffix
    ety.derivation = ov.derivation || buildDerivation(ov, core)
    if (ov.origin) ety.origin = ov.origin
    if (ov.memoryHook) ety.memoryHook = ov.memoryHook
    push(w.unitId, w.name, ety)
    nAffix++
    continue
  }

  const cand = affixPlan.get(key)
  if (cand && (!only || only === 'affix') && !baseSet.has(key)) {
    const sp = cand.split
    const ety = {}
    if (sp.prefix) ety.prefix = { form: sp.prefix.form + '-', meaning: P[sp.prefix.form] || short(sp.prefix.meaning) }
    const rootGloss = sp.root.meaning || glossMap.get(sp.root.form) || ''
    ety.root = { form: sp.root.form, meaning: rootGloss || `${core}（基础词）` }
    if (sp.suffix) {
      const sfxMeaning = /^(seven|six|five|four|three|two|nine|eigh|twen|thir|for|fif)/.test(sp.root.form) && sp.suffix.form === 'ty'
        ? '数词后缀：构成十位数'
        : S[sp.suffix.form] || short(sp.suffix.meaning)
      ety.suffix = { form: '-' + sp.suffix.form, meaning: sfxMeaning }
    }
    ety.derivation = buildDerivation(ety, core)
    push(w.unitId, w.name, ety)
    nAffix++
    continue
  }

  if (only === 'affix') {
    skipped.push(w.name)
    continue
  }

  push(w.unitId, w.name, baseEty(w))
  nBase++
}

function baseEty(w) {
  const list = parseTrans(w.trans)
  const first = list[0] || { pos: '', cn: coreMeaning(w.trans), posCn: '' }
  const core = bare(first.cn)
  const second = list[1]
  let extra = ''
  if (second && second.cn && bare(second.cn) !== core) {
    const samePos = !second.posCn || second.posCn === first.posCn
    extra = samePos ? `；也表示「${bare(second.cn)}」` : `；也可作${second.posCn}，表示「${bare(second.cn)}」`
  }
  return {
    root: { form: w.name, meaning: `${core}（基础词）` },
    derivation: `基础单词，不可再拆，整体记忆：${w.name} = ${first.cn}${extra}。`,
  }
}

function buildDerivation(ety, core) {
  const parts = []
  if (ety.prefix) parts.push(`${ety.prefix.form}（${ety.prefix.meaning}）`)
  parts.push(`${ety.root.form}（${ety.root.meaning}）`)
  if (ety.suffix) parts.push(`${ety.suffix.form}（${ety.suffix.meaning}）`)
  return `${parts.join(' + ')} → ${core}。`
}

/* ---------- 输出 ---------- */
const out = { groups: [...groups.entries()].map(([unitId, words]) => ({ unitId, words })) }
fs.mkdirSync(path.dirname(path.resolve(ROOT, outFile)), { recursive: true })
fs.writeFileSync(path.resolve(ROOT, outFile), JSON.stringify(out, null, 2), 'utf8')

console.log(`${bookFile}: 可拆 ${nAffix} | 基础词 ${nBase} | 跳过 ${skipped.length}`)
console.log(`输出 ${outFile}（${groups.size} 个单元分组）`)
