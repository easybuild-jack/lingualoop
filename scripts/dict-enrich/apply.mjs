/**
 * 词库构词补全：补丁合并工具
 *
 * 用法：
 *   node scripts/dict-enrich/apply.mjs <bookFile> <patchFile> [--dry]
 *
 * 补丁文件格式（JSON）：
 *   { "unitId": "ielts_abstract_general", "words": { "cat": { "root": {...}, "derivation": "..." } } }
 *
 * 行为：
 *   1. 校验补丁中每个单词都存在于目标词库
 *   2. 只补空缺（默认不覆盖已有 etymology），--force 才覆盖
 *   3. 保持原文件的缩进宽度 / 换行符 / 结尾换行风格
 *   4. 校验词缀形态是否与拼写边界吻合，给出告警
 *   5. 写入后更新 .workbuddy/tmp/dict-enrich/progress.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const DICT_DIR = path.join(ROOT_DIR, 'public/dicts')
const STATE_DIR = path.join(ROOT_DIR, '.workbuddy/tmp/dict-enrich')
const PROGRESS_FILE = path.join(STATE_DIR, 'progress.json')

const args = process.argv.slice(2)
const dryRun = args.includes('--dry')
const force = args.includes('--force')
// --merge: 对「已有词源文字但没有词根拆解」的词，只补结构字段，保留原 origin / memoryHook
const merge = args.includes('--merge')
// --fill-root: 对「已有前缀/后缀但缺词根」的词，只补 root，保留其余字段
const fillRoot = args.includes('--fill-root')
// --rebuild: 重写结构字段（prefix/root/suffix/derivation），保留原 origin / memoryHook
const rebuild = args.includes('--rebuild')
const [bookFile, patchFile] = args.filter((a) => !a.startsWith('--'))

if (!bookFile || (!patchFile && !args.includes('--normalize'))) {
  console.error('用法: node scripts/dict-enrich/apply.mjs <bookFile> <patchFile> [--dry] [--force]')
  console.error('      node scripts/dict-enrich/apply.mjs <bookFile> --normalize   # 只统一字段顺序')
  process.exit(1)
}

const targetPath = path.join(DICT_DIR, bookFile)
const raw = fs.readFileSync(targetPath, 'utf8')

/** 探测原文件的排版风格 */
function detectStyle(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const firstIndentMatch = text.match(/^\[\r?\n(\s+)\{/)
  const indent = firstIndentMatch ? firstIndentMatch[1].length : 2
  const trailingNewline = /\r?\n$/.test(text)
  return { eol, indent, trailingNewline }
}

const style = detectStyle(raw)
const words = JSON.parse(raw)
const patch = patchFile ? JSON.parse(fs.readFileSync(path.resolve(patchFile), 'utf8')) : { groups: [] }
// 支持两种补丁结构：{unitId, words:{...}} 或 {groups:[{unitId, unitName, words:{...}}]}
const groups = patch.groups || [{ unitId: patch.unitId, unitName: patch.unitName, words: patch.words || patch }]

// 同名词条可能重复出现，按名收集为数组，逐个补齐
const byName = new Map()
for (const w of words) {
  const key = w.name.toLowerCase()
  if (!byName.has(key)) byName.set(key, [])
  byName.get(key).push(w)
}
const problems = []
const warnings = []
let filled = 0
let skipped = 0
let missing = 0
const perGroupFilled = new Map()

const stripDashes = (form) => (form || '').replace(/-/g, '').toLowerCase()

for (const group of groups) {
  perGroupFilled.set(group, 0)
  for (const [name, ety] of Object.entries(group.words || {})) {
    const matches = byName.get(name.toLowerCase()) || []
    if (!matches.length) {
      problems.push(`词库中不存在: ${name}`)
      missing++
      continue
    }

    // 结构校验（每个补丁条目只校验一次）
    if (!ety || typeof ety !== 'object') {
      problems.push(`${name}: etymology 不是对象`)
      continue
    }
    const hasAny = ety.prefix || ety.root || ety.suffix || ety.origin || ety.memoryHook || ety.derivation
    if (!hasAny) {
      problems.push(`${name}: etymology 为空，等于没补`)
      continue
    }

    const lower = name.toLowerCase()
    const prefix = stripDashes(ety.prefix?.form)
    const suffix = stripDashes(ety.suffix?.form)
    let start = 0
    let end = lower.length
    if (prefix && lower.startsWith(prefix)) start = prefix.length
    else if (prefix) warnings.push(`${name}: 前缀 ${ety.prefix.form} 与拼写开头不匹配，词卡会退化为整词词根`)
    if (suffix && lower.endsWith(suffix) && end - suffix.length >= start) end -= suffix.length
    else if (suffix) warnings.push(`${name}: 后缀 ${ety.suffix.form} 与拼写结尾不匹配，词卡会退化为整词词根`)
    if (end - start <= 0) warnings.push(`${name}: 前后缀切走后词根为空，词卡只剩词缀块`)

    for (const word of matches) {
      if (rebuild) {
        const cur = word.etymology || {}
        const next = { ...ety }
        if (cur.origin) next.origin = cur.origin
        if (cur.memoryHook) next.memoryHook = cur.memoryHook
        word.etymology = next
        filled++
        perGroupFilled.set(group, perGroupFilled.get(group) + 1)
        continue
      }

      if (fillRoot) {
        const cur = word.etymology
        if (cur && cur.root && cur.root.meaning) {
          skipped++
          continue
        }
        if (!ety.root) {
          problems.push(`${name}: 缺少 root`)
          continue
        }
        const rootForm = stripDashes(ety.root.form)
        if (rootForm !== lower.slice(start, end)) {
          warnings.push(`${name}: 词根 ${ety.root.form} 与实际切分 ${lower.slice(start, end)} 不一致`)
        }
        word.etymology = { ...(cur || {}), root: ety.root, derivation: ety.derivation || cur?.derivation }
        filled++
        perGroupFilled.set(group, perGroupFilled.get(group) + 1)
        continue
      }

      const current = word.etymology
      const hasContent =
        current &&
        (current.prefix || current.root || current.suffix || current.origin || current.memoryHook || current.derivation)
      const needsStructure =
        current && !current.prefix && !current.root && !current.suffix && (current.origin || current.memoryHook || current.derivation)
      if (hasContent && !needsStructure && !force) {
        skipped++
        continue
      }
      if (needsStructure && !merge) {
        skipped++
        continue
      }

      if (needsStructure) {
        const merged = { ...ety }
        if (current.origin) merged.origin = current.origin
        if (current.memoryHook) merged.memoryHook = current.memoryHook
        if (!merged.derivation && current.derivation) merged.derivation = current.derivation
        word.etymology = merged
      } else {
        word.etymology = ety
      }
      filled++
      perGroupFilled.set(group, perGroupFilled.get(group) + 1)
    }
  }
}

if (problems.length) {
  console.error(`✗ 校验未通过（${problems.length} 项）：`)
  for (const p of problems.slice(0, 30)) console.error('  - ' + p)
  process.exit(1)
}

// 统一字段顺序：以该词库中出现最多的字段顺序为模板，避免新补的 etymology 落到 unitId 之后
function dominantKeyOrder(list) {
  const counter = new Map()
  for (const w of list) {
    const k = Object.keys(w).join(',')
    counter.set(k, (counter.get(k) || 0) + 1)
  }
  let best = ''
  let bestCount = -1
  for (const [k, c] of counter) {
    if (c > bestCount) {
      best = k
      bestCount = c
    }
  }
  return best.split(',')
}

const template = dominantKeyOrder(words)
for (let i = 0; i < words.length; i++) {
  const w = words[i]
  const keys = Object.keys(w)
  const sameSet = keys.length === template.length && keys.every((k) => template.includes(k))
  if (!sameSet) continue
  const reordered = {}
  for (const k of template) reordered[k] = w[k]
  words[i] = reordered
}

const serialized = JSON.stringify(words, null, style.indent).replace(/\n/g, style.eol) + (style.trailingNewline ? style.eol : '')

if (!dryRun) {
  fs.writeFileSync(targetPath, serialized, 'utf8')

  // 更新断点记录
  fs.mkdirSync(STATE_DIR, { recursive: true })
  let progress = { books: {}, updatedAt: null }
  if (fs.existsSync(PROGRESS_FILE)) {
    progress = JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'))
  }
  progress.books[bookFile] = progress.books[bookFile] || { units: {} }
  const bookState = progress.books[bookFile]
  for (const group of groups) {
    const unitKey = group.unitId || '(unknown)'
    bookState.units[unitKey] = {
      name: group.unitName || bookState.units[unitKey]?.name || unitKey,
      filled: (bookState.units[unitKey]?.filled || 0) + perGroupFilled.get(group),
      lastRunAt: new Date().toISOString(),
      lastWords: Object.keys(group.words || {}),
    }
  }
  progress.updatedAt = new Date().toISOString()
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2), 'utf8')
}

// 输出统计
const totalCount = words.length
const blank = words.filter((w) => {
  const e = w.etymology || {}
  return !e.prefix && !e.root && !e.suffix && !e.origin && !e.memoryHook && !e.derivation
}).length
const noExample = words.filter((w) => !w.examples || !w.examples.length).length

console.log(`${dryRun ? '[dry] ' : ''}${bookFile} 写入 ${filled} 个 | 跳过(已有内容) ${skipped} | 未命中 ${missing}`)
if (warnings.length) {
  console.log(`告警 ${warnings.length} 项：`)
  for (const w of warnings.slice(0, 15)) console.log('  ! ' + w)
}
console.log(`当前词库 ${totalCount} 词，构词仍空白 ${blank} 个，缺例句 ${noExample} 个`)
