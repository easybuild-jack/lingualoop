#!/usr/bin/env node
/**
 * 全量扫描待补构词的单词，按「前缀 + 词根 + 后缀」反推拆解候选。
 *
 * 用法:
 *   node scripts/dict-enrich/scan.mjs basewords.json [--out plan.json] [--limit 300]
 *
 * 输出:
 *   - plan.json     每个待补词的候选拆解（confidence: high/mid/low/none）
 *   - 控制台统计     各类候选数量
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../..')
const DICT_DIR = path.join(ROOT, 'public/dicts')

const args = process.argv.slice(2)
const bookFile = args.find((a) => !a.startsWith('--'))
if (!bookFile) {
  console.error('用法: node scripts/dict-enrich/scan.mjs <bookFile> [--out plan.json] [--limit N]')
  process.exit(1)
}
const outArg = args.indexOf('--out')
const outFile = outArg >= 0 ? args[outArg + 1] : `.workbuddy/tmp/dict-enrich/plan-${bookFile.replace('.json', '')}.json`
const limitArg = args.indexOf('--limit')
const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : 0

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z]/g, '')
const expand = (form) =>
  (form || '')
    .replace(/\([^)]*\)/g, '')
    .split('/')
    .map((x) => norm(x))
    .filter((x) => x.length >= 1)

/* ---------- 词缀表 ---------- */
const prefixMap = new Map() // form -> meaning
const suffixMap = new Map()
for (const p of JSON.parse(fs.readFileSync(path.join(DICT_DIR, 'roots/prefixes.json'), 'utf8'))) {
  for (const f of expand(p.form)) if (f.length >= 2 && f.length <= 6 && !prefixMap.has(f)) prefixMap.set(f, p.meaning)
}
for (const s of JSON.parse(fs.readFileSync(path.join(DICT_DIR, 'roots/suffixes.json'), 'utf8'))) {
  for (const f of expand(s.form)) if (f.length >= 1 && f.length <= 9 && !suffixMap.has(f)) suffixMap.set(f, s.meaning)
}

/* ---------- 词根表：内置词根 + 各词库已拆好的词根 ---------- */
const rootMap = new Map() // stem -> meaning
for (const r of JSON.parse(fs.readFileSync(path.join(DICT_DIR, 'roots/roots.json'), 'utf8'))) {
  for (const f of expand(r.form)) if (f.length >= 3) rootMap.set(f, r.meaning)
}

const BOOKS = ['basewords.json', 'essential4000.json', 'CET_4_6.json', 'kaoyan.json', 'it-words.json']
const allWords = new Map() // name -> trans
const wordsByBook = new Map()
for (const b of BOOKS) {
  const list = JSON.parse(fs.readFileSync(path.join(DICT_DIR, b), 'utf8'))
  wordsByBook.set(b, list)
  for (const w of list) {
    const k = norm(w.name)
    if (!allWords.has(k)) allWords.set(k, w.trans)
    const e = w.etymology || {}
    if (e.root?.form && e.root?.meaning) {
      for (const f of expand(e.root.form)) if (f.length >= 3 && !rootMap.has(f)) rootMap.set(f, e.root.meaning)
    }
  }
}

/* ---------- 待补判定 ---------- */
const needsFill = (w) => {
  const e = w.etymology || {}
  return !e.prefix && !e.root && !e.suffix
}

/* ---------- 词干匹配 ---------- */
const stemVariants = (mid) => {
  const out = new Set([mid])
  // 双写末字母: beginn -> begin
  if (/([b-df-hj-km-np-rt-v-z])\1$/.test(mid)) out.add(mid.slice(0, -1))
  // 去尾 e / 加 e
  if (mid.endsWith('e')) out.add(mid.slice(0, -1))
  out.add(mid + 'e')
  // y/i 互换
  if (mid.endsWith('i')) out.add(mid.slice(0, -1) + 'y')
  if (mid.endsWith('y')) out.add(mid.slice(0, -1) + 'i')
  return [...out]
}

const findStem = (mid) => {
  for (const v of stemVariants(mid)) {
    if (rootMap.has(v)) return { stem: v, meaning: rootMap.get(v) }
    if (allWords.has(v)) return { stem: v, meaning: null, isBase: true }
  }
  return null
}

/* ---------- 候选拆解 ---------- */
const PREFIXES = [...prefixMap.keys()].sort((a, b) => b.length - a.length)
const SUFFIXES = [...suffixMap.keys()].sort((a, b) => b.length - a.length)

function analyze(word) {
  const n = norm(word)
  if (n.length < 4) return { kind: 'none', reason: 'too-short' }

  const cands = []
  const preOpts = [{ p: '', m: null }]
  for (const p of PREFIXES) {
    if (n.startsWith(p) && n.length - p.length >= 3) preOpts.push({ p, m: prefixMap.get(p) })
  }
  const sufOpts = [{ s: '', m: null }]
  for (const s of SUFFIXES) {
    if (n.endsWith(s) && n.length - s.length >= 2) sufOpts.push({ s, m: suffixMap.get(s) })
  }

  for (const pre of preOpts) {
    for (const suf of sufOpts) {
      if (!pre.p && !suf.s) continue
      const mid = n.slice(pre.p.length, n.length - suf.s.length)
      if (mid.length < 2) continue
      const hit = findStem(mid)
      if (!hit) continue
      // 质量评分：词根越像样越高；前缀短且常见也可
      let score = 0
      score += hit.meaning ? 3 : 1
      score += mid.length >= 4 ? 2 : mid.length === 3 ? 1 : 0
      score += pre.p ? 1 : 0
      score += suf.s ? 1 : 0
      cands.push({
        prefix: pre.p ? { form: pre.p, meaning: pre.m } : null,
        root: { form: mid, meaning: hit.meaning, isBase: !!hit.isBase, stem: hit.stem },
        suffix: suf.s ? { form: suf.s, meaning: suf.m } : null,
        score,
      })
    }
  }

  if (!cands.length) {
    // 后缀前是完整基础词（teach + er）
    for (const suf of sufOpts) {
      if (!suf.s) continue
      const mid = n.slice(0, n.length - suf.s.length)
      if (allWords.has(mid) || allWords.has(mid + 'e')) {
        const stem = allWords.has(mid) ? mid : mid + 'e'
        return {
          kind: 'affix',
          confidence: 'high',
          split: {
            prefix: null,
            root: { form: stem, meaning: null, isBase: true, stem },
            suffix: { form: suf.s, meaning: suf.m },
          },
          note: '基础词 + 后缀',
        }
      }
    }
    return { kind: 'none' }
  }

  cands.sort((a, b) => b.score - a.score)
  const best = cands[0]
  const kind = best.prefix && best.suffix ? 'prefix+root+suffix' : best.prefix ? 'prefix+root' : 'root+suffix'
  const confidence = best.score >= 6 ? 'high' : best.score >= 4 ? 'mid' : 'low'
  return { kind: 'affix', confidence, split: best, alternatives: cands.slice(1, 3) }
}

/* ---------- 主流程 ---------- */
const list = wordsByBook.get(bookFile)
if (!list) {
  console.error('找不到词库:', bookFile)
  process.exit(1)
}
const todo = list.filter(needsFill)
const plan = []
const stat = { high: 0, mid: 0, low: 0, none: 0 }
for (const w of todo) {
  const r = analyze(w.name)
  if (r.kind !== 'affix') {
    stat.none++
    continue
  }
  stat[r.confidence]++
  plan.push({ name: w.name, trans: w.trans, unitId: w.unitId, ...r })
}

const byKind = {}
for (const p of plan) byKind[p.kind] = (byKind[p.kind] || 0) + 1

fs.mkdirSync(path.dirname(path.resolve(ROOT, outFile)), { recursive: true })
fs.writeFileSync(path.resolve(ROOT, outFile), JSON.stringify({ book: bookFile, total: list.length, todo: todo.length, stat, byKind, words: limit ? plan.slice(0, limit) : plan }, null, 2), 'utf8')

console.log(`${bookFile}  总 ${list.length}  待补 ${todo.length}`)
console.log('可拆候选:', stat.high + stat.mid + stat.low, `(high ${stat.high} / mid ${stat.mid} / low ${stat.low})`)
console.log('按结构:', JSON.stringify(byKind))
console.log('无拆解（走基础词模板）:', stat.none)
console.log('输出:', outFile)
