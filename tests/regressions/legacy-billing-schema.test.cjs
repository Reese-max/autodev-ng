const assert = require('node:assert/strict')
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const test = require('node:test')
const Database = require('better-sqlite3')

test('global accounting reads a legacy ledger without an engine column', async t => {
  const { globalCostReport } = await import('../../dist/globalcost.js')
  const dir = mkdtempSync(join(tmpdir(), 'adng-legacy-billing-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cfg = join(dir, 'project.json')
  writeFileSync(cfg, JSON.stringify({ dataDir: 'data', timezoneOffsetHours: 8 }))
  mkdirSync(join(dir, 'data'))
  const db = new Database(join(dir, 'data', 'run.db'))
  try {
    db.exec(`CREATE TABLE attempts(seq INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL,
      ts TEXT NOT NULL, ok INTEGER NOT NULL, cost_usd REAL NOT NULL, detail TEXT NOT NULL);
      INSERT INTO attempts(task_id, ts, ok, cost_usd, detail)
      VALUES ('legacy', '2026-07-12T01:00:00Z', 1, 2, 'old attempt');`)
  } finally { db.close() }

  assert.deepEqual(globalCostReport(cfg, '2026-07-14T03:00:00Z'), {
    complete: true, bookedUsd: 0, databases: 1, errors: [],
  })
  const sameDay = globalCostReport(cfg, '2026-07-12T03:00:00Z')
  assert.equal(sameDay.complete, false)
  assert.match(sameDay.errors[0], /unresolved metered cost provenance/)
})
