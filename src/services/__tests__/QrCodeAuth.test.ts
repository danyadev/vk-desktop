import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Auth } from 'services/Auth'
import * as ILang from 'services/contracts/ILang'
import { QrCodeAuth } from 'services/QrCodeAuth'

const makeHarness = (status: number) => {
  const auth = {
    getMessengerAnonymToken: vi.fn().mockResolvedValue('anonymous-token'),
    getAuthCode: vi.fn().mockResolvedValue({
      authUrl: 'https://example.invalid/qr',
      authHash: 'test-auth-hash'
    }),
    checkAuthCode: vi.fn().mockResolvedValue(
      status === 2
        ? { status: 2, access_token: 'test-access-token', is_partial: false, provider_app_id: 1 }
        : { status }
    ),
    validateAuthCode: vi.fn().mockResolvedValue({ status: 0 })
  } as unknown as Auth

  const lang = {
    use: vi.fn((key: string) => key)
  } as unknown as ILang.Lang

  const qr = new QrCodeAuth(auth, lang)
  return { auth, qr }
}

beforeEach(() => {
  vi.stubGlobal('window', { setTimeout: vi.fn(() => 1) })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('QrCodeAuth', () => {
  it('emits VerificationRequested when VK requests an additional code', async () => {
    const { qr } = makeHarness(5)
    const events: Array<{ kind: string }> = []

    await qr.start((event) => events.push(event))

    await vi.waitFor(() => {
      expect(events.map(({ kind }) => kind)).toEqual(['UrlAcquired', 'VerificationRequested'])
    })

    qr.stop()
  })

  it('emits Success after an approved response with a complete access token', async () => {
    const { qr } = makeHarness(2)
    const events: Array<{ kind: string }> = []

    await qr.start((event) => events.push(event))

    await vi.waitFor(() => {
      expect(events.map(({ kind }) => kind)).toEqual(['UrlAcquired', 'Success'])
    })

    qr.stop()
  })

  it('submits the verification code using the active anonymous token and auth hash', async () => {
    const { auth, qr } = makeHarness(5)
    await qr.start(() => undefined)

    const status = await qr.validateCode('123456')

    expect(status).toBe(0)
    expect(auth.validateAuthCode).toHaveBeenCalledWith(
      'anonymous-token',
      'test-auth-hash',
      '123456',
      expect.any(AbortSignal)
    )
    qr.stop()
  })

  it('rejects code validation when QR authorization is not active', async () => {
    const { qr } = makeHarness(5)

    await expect(qr.validateCode('123456')).rejects.toThrow(
      'QR authorization is not active'
    )
  })
})
