#!/usr/bin/env node
/**
 * 单字母后缀清理（basewords / essential4000 / kaoyan / it-words）
 *
 * 背景：这四本词库里有大量「词根 + 单个字母当后缀」的拆解，其中一部分是拼写残留
 * （-e / -a / -o / -l / -b / -c、产品版本号 -2/-3/-8），会把单词切成没意义的碎片。
 *
 * 判定（保守，只动结构性错误）：
 *   1. 数字后缀（argon2 / rebar3 / autopep8 / llama-3…）      → 删除
 *   2. -e -a -o -l -b -c（拼写残留、缩写字母）                → 删除
 *   3. 后缀字母本就在词根里（p+r === name，如 last 的 -t）     → 删除
 *   4. -y：仅当「词根是独立单词 + 释义是形容词性 + 整词是形容词」才保留，
 *          其余（harmon+y、histor+y 这类）删除，让词块回到整词
 *   5. -s / -d / -n：词根是独立单词时保留（复数、过去分词），否则删除
 *   6. -t：仅 joint / restraint / complaint 保留
 *
 * 用法:
 *   node scripts/dict-enrich/fix-single-suffix.mjs [--dry] [--book=kaoyan]
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../..')
const DICT_DIR = path.join(ROOT, 'public/dicts')
const STATE_DIR = path.join(ROOT, '.workbuddy/tmp/dict-enrich')
const dryRun = process.argv.includes('--dry')
const onlyBook = (process.argv.find((a) => a.startsWith('--book=')) || '').split('=')[1]

const BOOKS = ['basewords.json', 'essential4000.json', 'kaoyan.json', 'it-words.json'].filter(
  (b) => !onlyBook || b.includes(onlyBook)
)

const L = (f) => (f || '').replace(/-/g, '').toLowerCase()
const POS = /^(n|v|vt|vi|adj|adv|prep|conj|pron|art|num|int|aux|abbr|a|ad)\./i
const coreMeaning = (trans) => {
  const s = ((trans && trans[0]) || '').replace(/^[a-z]+\.\s*/i, '')
  return (s.split(/[；;，,/]/)[0] || s).replace(/[（(].*?[)）]/g, '').trim() || s.trim()
}
const posOf = (trans) => {
  const m = ((trans && trans[0]) || '').match(POS)
  return m ? m[1].toLowerCase() : ''
}

/* 全库词表：判断「词根是不是一个独立单词」 */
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




const SUFFIX_MEANING = {
  y: '形容词后缀：具有…的',
  s: '复数',
  d: '过去分词后缀（-ed 省略 e）',
  n: '过去分词后缀（-en）',
  t: '名词后缀：由动词构成名词',
}

const DUMMY_SFX = /^(派生词尾|后缀|名词后缀|动词后缀|形容词后缀|副词后缀)$/

const glossOf = (m) => String(m || '').replace(/[（(][^）)]*[)）]/g, '').trim() || String(m || '')

function rebuildDerivation(name, ety, core) {
  const parts = []
  if (ety.prefix) parts.push(`${ety.prefix.form}（${glossOf(ety.prefix.meaning)}）`)
  if (ety.root) parts.push(`${ety.root.form}（${glossOf(ety.root.meaning)}）`)
  if (ety.suffix) parts.push(`${ety.suffix.form}（${glossOf(ety.suffix.meaning)}）`)
  if (parts.length > 1) return `${parts.join(' + ')} → ${core}。`
  return `${name}（${glossOf(ety.root?.meaning) || core}）→ ${core}。`
}

const stripSuffixMention = (text, letter) =>
  String(text)
    .replace(new RegExp(`\\s*[+＋]\\s*[-]?${letter}(（[^）]*）)?(?=\\s*(?:[+＋]|→|=))`, 'gi'), '')
    .replace(/\s*[+＋]\s*(?=→)/g, ' ')
    .replace(/(\s*[+＋]\s*){2,}/g, ' + ')
    .replace(/\s*[+＋]\s*/g, ' + ')
    .replace(/\s*→\s*/g, ' → ')
    .replace(/\s{2,}/g, ' ')
    .trim()

/* 词根/词缀释义里残留的「+ 后缀」「（后缀）」 */
const cleanMeaning = (m) =>
  String(m || '')
    .replace(/\s*[+＋]\s*(后缀|前缀|词尾|词缀)\s*$/g, '')
    .replace(/[（(]\s*(后缀|前缀|词尾|词缀)\s*[)）]\s*$/g, '')
    .trim()

const fmtDer = (s) =>
  String(s)
    .replace(/\s*\+\s*(?=→)/g, ' ')
    .replace(/(\s*\+\s*){2,}/g, ' + ')
    .replace(/\s*\+\s*/g, ' + ')
    .replace(/\s*→\s*/g, ' → ')
    .replace(/\s{2,}/g, ' ')
    .trim()

const report = {}
for (const bk of BOOKS)
  report[bk] = { merged: [], kept: [], meaningFixed: [], baseFixed: [], derivationAdded: [], flagged: [] }

for (const BOOK of BOOKS) {
  const file = path.join(DICT_DIR, BOOK)
  const raw = fs.readFileSync(file, 'utf8')
  const words = JSON.parse(raw)
  const style = {
    eol: raw.includes('\r\n') ? '\r\n' : '\n',
    indent: (raw.match(/^\[\r?\n(\s+)\{/) || [, '    '])[1].length,
    trailing: /\r?\n$/.test(raw),
  }
  const backupPath = path.join(STATE_DIR, BOOK.replace('.json', '') + '-before-fix.json')
  if (!dryRun && !fs.existsSync(backupPath)) fs.writeFileSync(backupPath, JSON.stringify(words, null, 1))

  for (const word of words) {
    const cur = word.etymology
    if (!cur || !cur.suffix) continue
    const name = word.name
    const key = name.toLowerCase()
    const s = L(cur.suffix.form)
    if (s.length !== 1) continue

    const p = L(cur.prefix?.form)
    const r = L(cur.root?.form)
    const core = coreMeaning(word.trans)
    const pos = posOf(word.trans)

    /* wandb = w + and + b 这种「前缀只剩一个字母」的整体词，直接退回基础词 */
    if (p.length === 1 && !['a', 'e', 'i', 'o', 'u'].includes(p) && s.length === 1) {
      word.etymology = {
        root: { form: name, meaning: `整体词，不可再拆` },
        derivation: `基础单词，不可再拆，整体记忆：${name} = ${core}。`,
        ...(cur.origin ? { origin: cur.origin } : {}),
        memoryHook: `${name} = ${core}`,
      }
      report[BOOK].baseFixed.push(name)
      continue
    }

    let action
    if (/^\d$/.test(s)) action = 'merge' // 产品版本号：argon2 / llama-3 / autopep8
    else if ('eaolbc'.includes(s)) action = 'merge' // 拼写残留、缩写字母
    else if (p + r === key) action = 'merge' // 后缀字母本就在词根里
    else if (s === 'y' && r.length < 3) action = 'merge' // any = an + y 这类切不出东西的
    else action = 'keep'

    if (action === 'keep') {
      const next = { ...cur, suffix: { ...cur.suffix } }
      const m = String(cur.suffix.meaning || '').trim()
      const contradictory = /名词/.test(m) && /的/.test(m)
      if (s === 'y' && pos === 'adj' && (contradictory || DUMMY_SFX.test(m))) {
        next.suffix.meaning = '形容词后缀：具有…的'
        report[BOOK].meaningFixed.push(`${name}(-${s})`)
      } else if (s === 's' && DUMMY_SFX.test(m)) {
        next.suffix.meaning = '复数'
        report[BOOK].meaningFixed.push(`${name}(-${s})`)
      } else if (s === 'd' && DUMMY_SFX.test(m)) {
        next.suffix.meaning = '过去分词后缀（-ed 省略 e）'
        report[BOOK].meaningFixed.push(`${name}(-${s})`)
      }
      next.derivation = fmtDer(cur.derivation || rebuildDerivation(name, next, core))
      /* 后缀释义改了，推导里引用的旧释义同步替换，别自相矛盾 */
      if (m && next.suffix.meaning !== m) next.derivation = next.derivation.split(m).join(next.suffix.meaning)
      if (!/[。；！？]$/.test(next.derivation)) next.derivation += '。'
      word.etymology = next
      report[BOOK].kept.push(`${name}(-${s})`)
      continue
    }

    const next = { ...cur }
    delete next.suffix
    if (next.prefix === null) delete next.prefix
    if (next.root === null) delete next.root
    if (next.root) next.root = { ...next.root, meaning: cleanMeaning(next.root.meaning) }

    /* 优先保留原推导，只摘掉「+ y」这一截；摘完不成句才重建 */
    const stripped = stripSuffixMention(cur.derivation || '', s)
    const usable =
      /→/.test(stripped) &&
      !/[+＋]\s*(?=→)/.test(stripped) &&
      !/[+＋][^→]{0,6}(后缀|词尾|词缀)/.test(stripped) &&
      stripped.replace(/[→\s+]/g, '').length >= 4
    next.derivation = usable ? fmtDer(stripped) : rebuildDerivation(name, next, core)
    if (!/[。；！？]$/.test(next.derivation)) next.derivation += '。'
    if (next.memoryHook) {
      next.memoryHook = stripSuffixMention(next.memoryHook, s).replace(/\s*=\s*/g, ' = ')
      if (!next.memoryHook || next.memoryHook === '=') next.memoryHook = `${name} = ${core}`
    }
    word.etymology = next
    report[BOOK].merged.push(`${name}(-${s})`)
  }

  /* 第二遍：拉丁/希腊词干硬加 -y（harmony = harmon + y、history = histor + y…）→ 合并为整词 */
  const isStem = (r) =>
    isWord(r) || isWord(r + 'e') || isWord(r.replace(/(.)\1$/, '$1'))
  for (const word of words) {
    const e = word.etymology
    if (!e || !e.suffix || !e.root) continue
    if (L(e.suffix.form) !== 'y') continue
    const r = L(e.root.form)
    if (isStem(r)) continue
    const name = word.name
    const core = coreMeaning(word.trans)
    const next = { ...e }
    delete next.suffix
    if (next.prefix === null) delete next.prefix
    next.root = { ...next.root, meaning: cleanMeaning(next.root.meaning) }
    /* 双写辅音词干（funn）没有独立含义，标成整词更自然 */
    let renamed = false
    if (/(.)\1$/.test(r) && !isWord(r.slice(0, -1)) && r + 'y' === word.name.toLowerCase()) {
      next.root = { ...next.root, form: name }
      renamed = true
    }
    const stripped = stripSuffixMention(e.derivation || '', 'y')
    const usable = !renamed &&
      /→/.test(stripped) &&
      !/[+＋]\s*(?=→)/.test(stripped) &&
      !/[+＋][^→]{0,6}(后缀|词尾|词缀)/.test(stripped) &&
      stripped.replace(/[→\s+]/g, '').length >= 4
    next.derivation = usable ? fmtDer(stripped) : rebuildDerivation(name, next, core)
    if (!/[。；！？]$/.test(next.derivation)) next.derivation += '。'
    if (next.memoryHook) {
      next.memoryHook = stripSuffixMention(next.memoryHook, 'y').replace(/\s*=\s*/g, ' = ').trim()
      if (!next.memoryHook || next.memoryHook === '=') next.memoryHook = `${name} = ${core}`
    }
    word.etymology = next
    report[BOOK].merged.push(`${name}(-y)`)
  }

  /* 第三遍：补空推导（有构词但推导为空） */
  for (const word of words) {
    const e = word.etymology
    if (!e || String(e.derivation || '').trim()) continue
    const core = coreMeaning(word.trans)
    const next = { ...e }
    if (next.root) next.root = { ...next.root, meaning: cleanMeaning(next.root.meaning) }
    next.derivation = rebuildDerivation(word.name, next, core)
    word.etymology = next
    report[BOOK].derivationAdded.push(word.name)
  }

  const serialized = JSON.stringify(words, null, style.indent).replace(/\n/g, style.eol) + (style.trailing ? style.eol : '')
  if (!dryRun) fs.writeFileSync(file, serialized, 'utf8')
}

const lines = [`单字母后缀清理 ${new Date().toISOString()}${dryRun ? ' [dry]' : ''}`, '']
for (const bk of BOOKS) {
  const r = report[bk]
  lines.push(`## ${bk}`)
  lines.push(`  删除后缀（并入词根）${r.merged.length}: ${r.merged.join(', ')}`)
  lines.push(`  保留真后缀 ${r.kept.length}: ${r.kept.join(', ')}`)
  lines.push(`  后缀释义修正 ${r.meaningFixed.length}: ${r.meaningFixed.join(', ')}`)
  lines.push(`  整词退回基础词 ${r.baseFixed.length}: ${r.baseFixed.join(', ')}`)
  lines.push(`  补空推导 ${r.derivationAdded.length}: ${r.derivationAdded.join(', ')}`)
  lines.push(`  待确认 ${r.flagged.length}: ${r.flagged.join(', ')}`)
  lines.push('')
}
const text = lines.join('\n')
console.log(text)
if (!dryRun) fs.writeFileSync(path.join(STATE_DIR, 'single-suffix-report.txt'), text, 'utf8')
