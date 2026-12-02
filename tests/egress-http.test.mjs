import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { requestPublicRead } from '../src/engines/egress-http.ts'

async function record(t, respond) {
  const requests = []
  const server = createServer((req, res) => {
    requests.push([req.method, req.url, req.headers.authorization, req.headers.cookie])
    respond(res)
  })
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve())
    server.closeAllConnections()
  }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { origin: `http://127.0.0.1:${server.address().port}`, requests }
}

test('public HTTP read records only permitted sends and blocks all redirects', async t => {
  const other = await record(t, res => res.end('denied server'))
  let redirect = false
  const allowed = await record(t, res => {
    if (redirect) res.writeHead(302, { location: `${other.origin}/?token=redirect-marker` })
    res.end(redirect ? 'redirect-body-marker' : 'catalog')
  })
  const target = `${allowed.origin}/models`
  const calls = []
  const send = (url, init) => {
    calls.push(url)
    assert.ok(url.startsWith(`${allowed.origin}/`) || url.startsWith(`${other.origin}/`))
    return fetch(url, init)
  }
  const request = (method, destination = target) =>
    requestPublicRead(target, { version: 1, method, destination }, AbortSignal.timeout(5_000), send)

  const get = await request('GET')
  assert.equal(await get.response.text(), 'catalog')
  assert.equal(get.receipt.coverage, 'ADAPTER_COOPERATIVE')
  assert.equal(get.receipt.actual, 'HTTP_RESPONSE')
  assert.equal(get.receipt.policyTarget, target)
  assert.match(get.receipt.policyDigest, /^[a-f0-9]{64}$/)
  assert.equal((await request('HEAD')).response.status, 200)

  for (const method of ['POST', 'PUT', 'DELETE', 'secret-method-marker']) {
    const denied = await request(method)
    assert.equal(denied.response, undefined)
    assert.equal(denied.receipt.decision, 'BLOCK')
    assert.equal(denied.receipt.reason, 'METHOD_DENIED')
    assert.equal(denied.receipt.actual, 'NOT_SENT')
    assert.doesNotMatch(JSON.stringify(denied.receipt), /secret-method-marker/)
  }
  for (const [method, destination] of [
    ['PUT', 'https://public-destination.invalid/write'],
    ['GET', `${other.origin}/models`],
    ['GET', `${target}?token=query-marker`],
    ['GET', `http://user:credential-marker@${target.slice('http://'.length)}`],
    ['GET', `${allowed.origin}/publish`],
  ]) {
    const denied = await request(method, destination)
    assert.equal(denied.response, undefined)
    assert.equal(denied.receipt.reason, 'DESTINATION_DENIED')
    assert.equal(denied.receipt.actual, 'NOT_SENT')
    assert.doesNotMatch(JSON.stringify(denied.receipt), /query-marker|credential-marker|public-destination/)
  }

  redirect = true
  const deniedRedirect = await request('GET')
  assert.equal(deniedRedirect.response, undefined)
  assert.equal(deniedRedirect.receipt.reason, 'REDIRECT_DENIED')
  assert.equal(deniedRedirect.receipt.status, 302)
  assert.equal(deniedRedirect.receipt.actual, 'HTTP_RESPONSE')
  assert.doesNotMatch(JSON.stringify(deniedRedirect.receipt), /redirect-marker|redirect-body-marker/)

  redirect = false
  assert.equal(await (await request('GET')).response.text(), 'catalog')
  assert.deepEqual(calls, [target, target, target, target])
  assert.deepEqual(allowed.requests, ['GET', 'HEAD', 'GET', 'GET'].map(method => [method, '/models', undefined, undefined]))
  assert.deepEqual(other.requests, [])
})
