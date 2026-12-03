import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extractJsonObject, extractTranslationKeys, findChineseUiSinks, hasHan, placeholderNames } from './i18n-utils.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const problems = []
const client = read('client.js')
const embedded = extractJsonObject(client, 'const UI_EN = ')
const catalog = JSON.parse(read('locale/en-ui.json'))
const keys = Object.keys(catalog)
const sortedKeys = [...keys].sort((left, right) => left < right ? -1 : left > right ? 1 : 0)

if (JSON.stringify(keys) !== JSON.stringify(sortedKeys)) problems.push('locale/en-ui.json keys are not sorted')
if (JSON.stringify(embedded) !== JSON.stringify(catalog)) problems.push('client.js UI_EN is out of sync with locale/en-ui.json')

const sourceKeys = extractTranslationKeys(client)
for (const key of sourceKeys) {
  if (typeof catalog[key] !== 'string') problems.push('missing English translation: ' + key)
}

for (const [key, value] of Object.entries(catalog)) {
  if (hasHan(value)) problems.push('English translation contains Chinese: ' + key)
  if (JSON.stringify(placeholderNames(key)) !== JSON.stringify(placeholderNames(value))) {
    problems.push('placeholder mismatch: ' + key + ' -> ' + value)
  }
}

for (const issue of findChineseUiSinks(client)) {
  problems.push('hard-coded Chinese UI text at client.js:' + issue.line + ' (' + issue.sink + '): ' + issue.text)
}

const readme = read('README.md')
const chineseReadme = read('README.zh-CN.md')
const detail = read('DETAIL.en.md')
const chineseDetail = read('DETAIL.zh.md')
const metadata = JSON.parse(read('locale/en.json'))
const chineseMetadata = JSON.parse(read('locale/zh.json'))
const packageJson = JSON.parse(read('package.json'))
const userDocs = [readme, detail, chineseReadme, chineseDetail]
const internalTerms = /(^|[^A-Za-z0-9_])(?:remote_job|remote_forward|run_in_background|job_list|job_output|job_kill|setsid|remote_memory)(?=$|[^A-Za-z0-9_])|DSH_REMOTE_DECK_(?:FOREGROUND_TIMEOUT_MS|MAX_OUTPUT_BYTES)/i

if (hasHan(readme)) problems.push('README.md contains Chinese text')
if (hasHan(detail)) problems.push('DETAIL.en.md contains Chinese text')
if (!hasHan(chineseReadme)) problems.push('README.zh-CN.md is missing Chinese user documentation')
if (!hasHan(chineseDetail)) problems.push('DETAIL.zh.md is missing Chinese user documentation')
if (metadata.meta.title !== 'DSH Remote Deck' || hasHan(metadata.meta.description)) problems.push('locale/en.json must use the DSH Remote Deck title and an English description')
if (chineseMetadata.meta.title !== 'DSH Remote Deck' || !hasHan(chineseMetadata.meta.description)) problems.push('locale/zh.json must use the DSH Remote Deck title and a Chinese description')
if (metadata.meta.detail !== 'DETAIL.en.md') problems.push('locale/en.json must reference DETAIL.en.md')
if (chineseMetadata.meta.detail !== 'DETAIL.zh.md') problems.push('locale/zh.json must reference DETAIL.zh.md')
if (!packageJson.files.includes('README.zh-CN.md')) problems.push('package.json files is missing README.zh-CN.md')
if (!packageJson.files.includes('DETAIL.en.md') || !packageJson.files.includes('DETAIL.zh.md')) problems.push('package.json files is missing a localized detail page')

for (const [index, document] of userDocs.entries()) {
  if (internalTerms.test(document)) problems.push('User documentation contains internal Agent or process-management details at document index ' + index)
}
if (/(?<!DSH )\bRemote Deck\b/.test(readme + detail)) problems.push('English user documentation uses the old product name Remote Deck')

const localeGuide = read('locale/README.md')
const parameterized = keys.filter((key) => /\{\w+\}/.test(key)).length
const complete = keys.length - parameterized
const expectedCount = '- 词条数：**' + keys.length + '** 条（完整字符串 ' + complete + ' 条 + 参数化模板 ' + parameterized + ' 条）'
if (!localeGuide.includes(expectedCount)) problems.push('locale/README.md translation counts are stale')

if (problems.length > 0) {
  console.error('I18N check failed:')
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}

console.log('I18N check passed: ' + keys.length + ' entries; ' + sourceKeys.length + ' unique source keys.')
