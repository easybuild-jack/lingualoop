#!/usr/bin/env node
/**
 * 按原始文件的字段顺序回填 etymology，保证 diff 只有内容变化、没有键序抖动。
 *
 * 用法: node scripts/dict-enrich/restore-order.mjs <bookFile> <oldJsonPath>
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../..')
const [bookFile, oldPath] = process.argv.slice(2)
if (!bookFile || !oldPath) {
  console.error('用法: node scripts/dict-enrich/restore-order.mjs <bookFile> <oldJsonPath>')
  process.exit(1)
}
const target = path.join(ROOT, 'public/dicts', bookFile)
const old = JSON.parse(fs.readFileSync(path.resolve(ROOT, oldPath), 'utf8'))
const cur = JSON.parse(fs.readFileSync(target, 'utf8'))
if (old.length !== cur.length) {
  console.error(`词数不一致: ${old.length} vs ${cur.length}`)
  process.exit(1)
}

let inserted = 0
for (let i = 0; i < old.length; i++) {
  const w = old[i]
  const e = cur[i].etymology
  if (Object.keys(w).includes('etymology')) {
    w.etymology = e
    continue
  }
  if (!e) continue
  const keys = Object.keys(w)
  let pos = keys.indexOf('examples')
  if (pos < 0) pos = keys.includes('syllables') ? keys.indexOf('syllables') + 1 : keys.length
  const next = {}
  keys.slice(0, pos).forEach((k) => (next[k] = w[k]))
  next.etymology = e
  keys.slice(pos).forEach((k) => (next[k] = w[k]))
  old[i] = next
  inserted++
}

const styleArg = process.argv[4]
let eol = '\r\n'
let indent = 4
if (styleArg) {
  const [i, e] = styleArg.split(':')
  indent = Number(i)
  eol = e === 'lf' ? '\n' : '\r\n'
} else {
  const rawOld = fs.readFileSync(target, 'utf8')
  eol = rawOld.includes('\r\n') ? '\r\n' : '\n'
  const m = rawOld.match(/^\[\r?\n(\s+)\{/)
  indent = m ? m[1].length : 2
}
fs.writeFileSync(target, JSON.stringify(old, null, indent).replace(/\n/g, eol) + eol, 'utf8')
console.log(`回填完成：新增 etymology 键 ${inserted} 个，词数 ${old.length}`)
