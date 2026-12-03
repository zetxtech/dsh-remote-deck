import assert from 'node:assert/strict'
import test from 'node:test'
import { extractTranslationKeys, findChineseUiSinks, placeholderNames } from '../scripts/i18n-utils.mjs'

test('translation scanner finds direct and conditional t keys', () => {
  const source = "const a = t('连接失败')\n" +
    "const b = t(flag ? '已保存' : '已取消', { n: 2 })\n" +
    "const c = t('{n} 个', { n: t('机器') })\n" +
    "const ignored = 't(不是函数调用)'"
  assert.deepEqual(extractTranslationKeys(source), ['{n} 个', '已保存', '已取消', '机器', '连接失败'])
})

test('Chinese text in visible DOM sinks is reported', () => {
  const source = "node.textContent = '下载中'\n" +
    "const title = { title: t('标题') }\n" +
    "new Error(t('错误'))"
  const issues = findChineseUiSinks(source)
  assert.deepEqual(issues.map((issue) => [issue.sink, issue.text]), [['textContent', '下载中']])
})

test('placeholder names are compared independent of order', () => {
  assert.deepEqual(placeholderNames('{name} {count}'), ['count', 'name'])
})
