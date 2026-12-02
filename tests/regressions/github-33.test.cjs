const assert = require('node:assert/strict')
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const test = require('node:test')

test('Herdr failed receipt with no stop proof quarantines the original writer', async t => {
  const { HerdrEngine } = await import('../../dist/engines/herdr.js')
  const { PreflightCache } = await import('../../dist/preflight.js')
  const root = mkdtempSync(join(tmpdir(), 'adng-herdr-failed-receipt-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const command = join(root, 'launcher.ps1'), partial = join(root, 'partial.txt')
  writeFileSync(command, '# Inert launcher fixture')
  writeFileSync(join(root, '.adng-worktree'), '{}')
  const task = { id: 'issue-33', text: 'Preserve partial work', line: 1, status: 'open' }
  const job = { task, projectPath: root, executionId: 'original-writer' }
  const baseCommit = 'a'.repeat(40)
  let dispatches = 0
  const engine = () => new HerdrEngine({
    command, dataDir: root, cache: new PreflightCache(join(root, 'preflight.json')),
    getCommitHash: () => baseCommit,
    commitChanges: () => assert.fail('The host must preserve a failed candidate without committing'),
    runProcess: async ({ args, cwd }) => {
      dispatches++
      const value = flag => args[args.indexOf(flag) + 1]
      writeFileSync(partial, 'unfinished changes')
      writeFileSync(value('-ResultFile'), JSON.stringify({
        schemaVersion: 1, requestId: value('-RequestId'), executionId: value('-ExecutionId'),
        repo: cwd, taskId: task.id, baseCommit, server: 'fixture-server',
        session: 'herdr-autopilot', pane: 'fixture-pane', status: 'failed', detail: 'gate failed',
      }))
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 1 }
    },
  })

  const outcome = await engine().run(job)
  assert.equal(outcome.ok, false)
  assert.equal(outcome.recoveryRequired, true)
  assert.equal(outcome.backendRecovery.nextAction, 'preserve-partial-and-review')
  assert.equal(outcome.backendRecovery.backendStopConfirmed, false)
  assert.equal((await engine().run(job)).recoveryRequired, true)
  assert.equal(dispatches, 1)
  assert.equal(readFileSync(partial, 'utf8'), 'unfinished changes')
})
