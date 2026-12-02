import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'

const readMethods = ['GET', 'HEAD'] as const
const receiptMethods = [...readMethods, 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'OTHER'] as const
const redirects = [301, 302, 303, 307, 308]

export interface ExternalEffectSpec {
  version: 1
  method: string
  destination: string
}

export const EgressReceiptSchema = z.object({
  version: z.literal(1),
  origin: z.literal('free-model-catalog-refresh'),
  coverage: z.literal('ADAPTER_COOPERATIVE'),
  attemptId: z.string(),
  at: z.string(),
  policyDigest: z.string(),
  policyTarget: z.string(),
  requestedTarget: z.enum(['POLICY_TARGET', 'OTHER']),
  method: z.enum(receiptMethods),
  decision: z.enum(['ALLOW', 'BLOCK']),
  reason: z.enum(['POLICY_MATCH', 'UNSUPPORTED_SPEC', 'DESTINATION_DENIED', 'METHOD_DENIED', 'REDIRECT_DENIED']),
  actual: z.enum(['NOT_SENT', 'HTTP_RESPONSE', 'UNKNOWN']),
  status: z.number().optional(),
})
export type EgressReceipt = z.infer<typeof EgressReceiptSchema>

/** The owning catalog refresh supplies a fixed, public endpoint and the trusted transport. */
export async function requestPublicRead(policyTarget: string, spec: ExternalEffectSpec, signal: AbortSignal,
  fetchFn: typeof fetch): Promise<{ receipt: EgressReceipt; response?: Response }> {
  const target = new URL(policyTarget)
  if (!['http:', 'https:'].includes(target.protocol) || target.href !== target.origin + target.pathname) {
    throw new Error('Invalid public read policy target')
  }
  const sameTarget = spec.destination === target.href
  const method = receiptMethods.find(candidate => candidate === spec.method) ?? 'OTHER'
  const base = {
    version: 1,
    origin: 'free-model-catalog-refresh',
    coverage: 'ADAPTER_COOPERATIVE',
    attemptId: randomUUID(),
    at: new Date().toISOString(),
    policyDigest: createHash('sha256').update(JSON.stringify([1, target.href, readMethods, 'manual', 'omit'])).digest('hex'),
    policyTarget: target.href,
    requestedTarget: sameTarget ? 'POLICY_TARGET' : 'OTHER',
    method,
  } as const
  const deny = (reason: EgressReceipt['reason']): { receipt: EgressReceipt } =>
    ({ receipt: { ...base, decision: 'BLOCK', reason, actual: 'NOT_SENT' } })

  if (spec.version !== 1) return deny('UNSUPPORTED_SPEC')
  if (!sameTarget) return deny('DESTINATION_DENIED')
  if (method !== 'GET' && method !== 'HEAD') return deny('METHOD_DENIED')

  let response: Response
  try {
    response = await fetchFn(target.href, { method, redirect: 'manual', credentials: 'omit', signal })
  } catch {
    return { receipt: { ...base, decision: 'ALLOW', reason: 'POLICY_MATCH', actual: 'UNKNOWN' } }
  }
  const observed = { ...base, actual: 'HTTP_RESPONSE' as const, status: response.status }
  if (redirects.includes(response.status)) {
    void response.body?.cancel().catch(() => {})
    return { receipt: { ...observed, decision: 'BLOCK', reason: 'REDIRECT_DENIED' } }
  }
  return { receipt: { ...observed, decision: 'ALLOW', reason: 'POLICY_MATCH' }, response }
}
