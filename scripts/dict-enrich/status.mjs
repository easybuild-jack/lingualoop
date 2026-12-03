/**
 * 词库完整度状态查看
 * 用法: node scripts/dict-enrich/status.mjs [bookFile]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const DICT_DIR = path.join(ROOT_DIR, 'public/dicts')

const BOOKS = [
  ['basewords.json', 'basewords.units.json'],
  ['essential4000.json', 'essential4000.units.json'],
  ['CET_4_6.json', 'cet4.units.json'],
  ['kaoyan.json', 'kaoyan.units.json'],
  ['it-words.json', 'it-words.units.json'],
]

const only = process.argv[2]

const level = (w) => {
  const e = w.etymology || {}
  if (e.prefix || e.root || e.suffix) return 'full'
  if (e.origin || e.memoryHook || e.derivation) return 'text'
  return 'none'
}

for (const [file, unitsFile] of BOOKS) {
  if (only && file !== only) continue
  const words = JSON.parse(fs.readFileSync(path.join(DICT_DIR, file), 'utf8'))
  const catalog = JSON.parse(fs.readFileSync(path.join(DICT_DIR, unitsFile), 'utf8'))
  const unitName = new Map(catalog.units.map((u) => [u.id, u.name]))
  const stat = {}
  for (const w of words) {
    const uid = w.unitId || '(none)'
    stat[uid] = stat[uid] || { total: 0, full: 0, text: 0, none: 0, noEx: 0 }
    stat[uid].total++
    stat[uid][level(w)]++
    if (!w.examples || !w.examples.length) stat[uid].noEx++
  }
  const tot = Object.values(stat).reduce(
    (a, s) => ({
      total: a.total + s.total,
      full: a.full + s.full,
      text: a.text + s.text,
      none: a.none + s.none,
      noEx: a.noEx + s.noEx,
    }),
    { total: 0, full: 0, text: 0, none: 0, noEx: 0 },
  )
  console.log(`\n=== ${file}  总 ${tot.total} | 含拆解 ${tot.full} | 仅词源文字 ${tot.text} | 空白 ${tot.none} | 缺例句 ${tot.noEx}`)
  for (const [uid, s] of Object.entries(stat)) {
    if (s.none === 0 && s.noEx === 0) continue
    console.log(
      `  ${(unitName.get(uid) || uid).padEnd(22, '　')} 空白 ${String(s.none).padStart(4)}/${String(s.total).padStart(4)}  仅文字 ${String(s.text).padStart(4)}  缺例句 ${s.noEx}`,
    )
  }
}
