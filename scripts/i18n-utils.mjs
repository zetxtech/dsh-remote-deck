export function hasHan(value) {
  return /[\u3400-\u9fff]/.test(String(value))
}

export function readJsString(source, start) {
  const quote = source[start]
  let value = ''
  let index = start + 1
  while (index < source.length) {
    const char = source[index]
    if (char === quote) return { value, end: index + 1 }
    if (char !== '\\') {
      value += char
      index += 1
      continue
    }
    const next = source[index + 1]
    if (next === undefined) break
    if (next === 'u') {
      const hex = source.slice(index + 2, index + 6)
      if (/^[0-9a-f]{4}$/i.test(hex)) {
        value += String.fromCharCode(parseInt(hex, 16))
        index += 6
        continue
      }
    }
    if (next === 'x') {
      const hex = source.slice(index + 2, index + 4)
      if (/^[0-9a-f]{2}$/i.test(hex)) {
        value += String.fromCharCode(parseInt(hex, 16))
        index += 4
        continue
      }
    }
    const escapes = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0' }
    value += Object.prototype.hasOwnProperty.call(escapes, next) ? escapes[next] : next
    index += 2
  }
  throw new Error('Unterminated JavaScript string at offset ' + start)
}

function skipTemplateLiteral(source, index) {
  let escaped = false
  for (let cursor = index + 1; cursor < source.length; cursor += 1) {
    const char = source[cursor]
    if (escaped) escaped = false
    else if (char === '\\') escaped = true
    else if (char.charCodeAt(0) === 96) return cursor + 1
  }
  return source.length
}

function skipLineComment(source, index) {
  const end = source.indexOf('\n', index + 2)
  return end < 0 ? source.length : end + 1
}

function skipBlockComment(source, index) {
  const end = source.indexOf('*/', index + 2)
  return end < 0 ? source.length : end + 2
}

export function extractJsonObject(source, marker) {
  const markerIndex = source.indexOf(marker)
  if (markerIndex < 0) throw new Error('Missing object marker: ' + marker)
  const start = source.indexOf('{', markerIndex + marker.length)
  if (start < 0) throw new Error('Missing object body: ' + marker)
  let depth = 0
  let index = start
  while (index < source.length) {
    const char = source[index]
    if (char.charCodeAt(0) === 96) {
      index = skipTemplateLiteral(source, index)
      continue
    }
    if (char === '"' || char === "'") {
      index = readJsString(source, index).end
      continue
    }
    if (char === '/' && source[index + 1] === '/') {
      index = skipLineComment(source, index)
      continue
    }
    if (char === '/' && source[index + 1] === '*') {
      index = skipBlockComment(source, index)
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return JSON.parse(source.slice(start, index + 1))
    }
    index += 1
  }
  throw new Error('Unterminated object: ' + marker)
}

function firstArgumentStrings(source, openIndex) {
  const values = []
  let index = openIndex + 1
  let parentheses = 0
  let braces = 0
  let brackets = 0
  while (index < source.length) {
    const char = source[index]
    if (source.charCodeAt(index) === 96) {
      index = skipTemplateLiteral(source, index)
      continue
    }
    if (char === '"' || char === "'") {
      const parsed = readJsString(source, index)
      values.push(parsed.value)
      index = parsed.end
      continue
    }
    if (char === '/' && source[index + 1] === '/') {
      index = skipLineComment(source, index)
      continue
    }
    if (char === '/' && source[index + 1] === '*') {
      index = skipBlockComment(source, index)
      continue
    }
    if (char === '(') parentheses += 1
    else if (char === ')') {
      if (parentheses === 0 && braces === 0 && brackets === 0) break
      parentheses -= 1
    } else if (char === '{') braces += 1
    else if (char === '}') braces -= 1
    else if (char === '[') brackets += 1
    else if (char === ']') brackets -= 1
    else if (char === ',' && parentheses === 0 && braces === 0 && brackets === 0) break
    index += 1
  }
  return values
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1')
}

export function extractTranslationKeys(source) {
  source = stripComments(source)
  const keys = new Set()
  const patterns = [
    /\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g,
    /\bt\(\s*[^,\n)]{0,120}?\?\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*:\s*(['"])((?:\\.|(?!\3)[^\\])*)\3/g,
  ]
  for (const pattern of patterns) {
    let match
    while ((match = pattern.exec(source)) !== null) {
      const values = match.length === 3 ? [match[2]] : [match[2], match[4]]
      for (const value of values) {
        const decoded = value.replace(/\\(['"\\])/g, '$1')
        if (hasHan(decoded)) keys.add(decoded)
      }
    }
  }
  return [...keys].sort()
}

export function placeholderNames(value) {
  return [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
}

export function findChineseUiSinks(source) {
  const patterns = [
    ['textContent', /\.textContent\s*=\s*(['"])(.*?)\1/g],
    ['title', /\btitle\s*:\s*(['"])(.*?)\1/g],
    ['placeholder', /\bplaceholder\s*:\s*(['"])(.*?)\1/g],
    ['aria-label', /['"]aria-label['"]\s*:\s*(['"])(.*?)\1/g],
    ['label', /\blabel\s*:\s*(['"])(.*?)\1/g],
    ['Error', /new Error\(\s*(['"])(.*?)\1/g],
    ['setError', /\bsetError\(\s*(['"])(.*?)\1/g],
    ['pushInfo', /\bpushInfo\(\s*(['"])(.*?)\1/g],
    ['pushNotice', /\bpushNotice\(\s*(['"])(.*?)\1/g],
  ]
  const issues = []
  for (const [name, pattern] of patterns) {
    let match
    while ((match = pattern.exec(source)) !== null) {
      if (!hasHan(match[2])) continue
      issues.push({
        sink: name,
        line: source.slice(0, match.index).split('\n').length,
        text: match[2],
      })
    }
  }
  return issues
}
