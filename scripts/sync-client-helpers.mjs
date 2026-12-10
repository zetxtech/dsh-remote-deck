import { readFileSync, writeFileSync } from 'node:fs'
const client = new URL('../client.js', import.meta.url)
const helpers = new URL('../lib/client-helpers.js', import.meta.url)
const source = readFileSync(client, 'utf8')
const code = readFileSync(helpers, 'utf8').trimEnd().replace(/^export /gm, '').split('\n').map(line => line ? '    ' + line : '').join('\n')
const start = '    // BEGIN GENERATED CLIENT HELPERS'
const end = '    // END GENERATED CLIENT HELPERS'
const from = source.indexOf(start)
const to = source.indexOf(end, from)
if (from < 0 || to < 0) throw new Error('Client helper markers are missing.')
const next = source.slice(0, from) + start + '\n' + code + '\n' + source.slice(to)
if (process.argv.includes('--check')) {
  if (source !== next) throw new Error('Client helpers are out of date. Run npm run client:sync.')
} else if (source !== next) writeFileSync(client, next)
