const assert = require('node:assert/strict')
const { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const test = require('node:test')

test('appendOnce retries a cost alert after a failed event write', async t => {
  const { EventLog } = await import('../../src/events.ts')
  const dir = mkdtempSync(join(tmpdir(), 'adng-event-retry-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'events.jsonl')
  const type = 'cost-hard-stop'

  mkdirSync(file)
  assert.throws(() => new EventLog(dir).appendOnce(type))
  renameSync(file, join(dir, 'previous-obstacle'))

  assert.equal(new EventLog(dir).appendOnce(type), true)
  assert.equal(new EventLog(dir).appendOnce(type), false)
  const records = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(records.map(record => record.type), [type])
})
