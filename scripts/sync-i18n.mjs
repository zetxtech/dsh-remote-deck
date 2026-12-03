import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractJsonObject } from './i18n-utils.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const clientPath = join(root, 'client.js')
const catalogPath = join(root, 'locale', 'en-ui.json')
const guidePath = join(root, 'locale', 'README.md')

const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'))
const sorted = Object.fromEntries(Object.entries(catalog).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0))
const client = readFileSync(clientPath, 'utf8')
const embedded = extractJsonObject(client, 'const UI_EN = ')
const marker = 'const UI_EN = '
const markerIndex = client.indexOf(marker)
const objectStart = client.indexOf('{', markerIndex + marker.length)
const objectEnd = (() => {
  let depth = 0
  let quote = ''
  let escaped = false
  for (let index = objectStart; index < client.length; index += 1) {
    const char = client[index]
    if (quote) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) quote = ''
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return index + 1
    }
  }
  throw new Error('UI_EN object is not balanced')
})()

const formatted = JSON.stringify(sorted, null, 2).split('\n').map((line, index) => index === 0 ? line : '    ' + line).join('\n')
const nextClient = client.slice(0, objectStart) + formatted + client.slice(objectEnd)
const nextCatalog = JSON.stringify(sorted, null, 2) + '\n'
const parameterized = Object.keys(sorted).filter((key) => /\{\w+\}/.test(key)).length
const complete = Object.keys(sorted).length - parameterized
let guide = readFileSync(guidePath, 'utf8')
const countLine = '- 词条数：**' + Object.keys(sorted).length + '** 条（完整字符串 ' + complete + ' 条 + 参数化模板 ' + parameterized + ' 条）'
if (/^- 词条数：.*$/m.test(guide)) {
  guide = guide.replace(/^- 词条数：.*$/m, countLine)
} else {
  guide = guide.replace(/^(# 英文界面词条维护\n)/, '$1\n' + countLine + '\n')
}

if (JSON.stringify(embedded) !== JSON.stringify(sorted)) writeFileSync(clientPath, nextClient)
if (readFileSync(catalogPath, 'utf8') !== nextCatalog) writeFileSync(catalogPath, nextCatalog)
if (readFileSync(guidePath, 'utf8') !== guide) writeFileSync(guidePath, guide)

console.log('I18N synchronized: ' + Object.keys(sorted).length + ' English UI entries.')
