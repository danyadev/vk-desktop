import { Methods } from 'services/contracts/api'
import * as IApi from 'services/contracts/IApi'
import { EngineRecorder } from 'services/EngineRecorder'
import { useSettingsStore } from 'store/settings'
import { useViewerStore } from 'store/viewer'
import { useGlobalModal } from 'hooks'
import { getMapValueOrCompute, isNonEmptyArray, random, sleep, toUrlParams } from 'misc/utils'
import { appUserAgent } from 'misc/constants'
import { Semaphore } from 'misc/Semaphore'

const API_DEFAULT_FETCH_TIMEOUT = 20000
const API_MIN_RETRY_DELAY = 500

const API_DEFAULT_RATE_LIMIT = { capacity: 3, window: 1000 }
const API_MESSENGER_RATE_LIMIT = { capacity: 9, window: 2000 }

const METHODS_TO_BE_FETCHED_WITH_OFFICIAL_TOKEN: Array<keyof Methods> = [
  'messages.getConversations',
  'messages.getConversationsById',
  'messages.getHistory',
  'messages.getByConversationMessageId',
  'messages.getDiffContent',
  'messages.getDiff',
  'messages.getLongPollServer',
  'account.setSilenceMode',
  'account.ban',
  'account.unban',
  'messages.archiveConversation',
  'messages.unarchiveConversation',
  'messages.markAsUnreadConversation',
  'messages.pinConversation',
  'messages.unpinConversation',
  'messages.getMessageReadPeers',
  'messages.markAsPlayed',
  'messages.recogniseAudioMessage',
  'docs.add',
  'docs.delete'
]

type RetryState = {
  attempts: number
  rateLimitAttempts: number
}

export class Api implements IApi.Api {
  private semaphores = new Map<string | undefined, Semaphore>()
  private globalErrorHandler?: Promise<unknown>
  private messengerTokenRefresh?: Promise<void>

  constructor(private refreshMessengerToken: (exchangeToken: string) => Promise<string>) {}

  public async fetch<Method extends keyof Methods>(
    method: Method,
    params: IApi.MethodParams<Method>,
    fetchOptions: IApi.FetchOptions = {}
  ): Promise<Methods[Method]['response']> {
    const { lang } = useSettingsStore()
    const { viewer } = useViewerStore()

    const retryState: RetryState = {
      attempts: 0,
      rateLimitAttempts: 0
    }

    if (!params.access_token) {
      fetchOptions.messengerToken ??= METHODS_TO_BE_FETCHED_WITH_OFFICIAL_TOKEN.includes(method)
    }

    const rateLimit = fetchOptions.messengerToken
      ? API_MESSENGER_RATE_LIMIT
      : API_DEFAULT_RATE_LIMIT

    try {
      while (true) {
        const fullParams: IApi.MethodParams<Method> = {
          access_token: fetchOptions.messengerToken ? viewer?.messengerToken : viewer?.accessToken,
          v: IApi.VERSION,
          lang,
          ...params
        }
        const anonymToken = 'anonymous_token' in params && typeof params.anonymous_token === 'string'
          ? params.anonymous_token
          : undefined
        const semaphore = this.getSemaphore(
          anonymToken || fullParams.access_token,
          rateLimit.capacity,
          rateLimit.window
        )

        const release = await semaphore.lock(fetchOptions.signal)

        const recordResponse = import.meta.env.DEV
          ? EngineRecorder.recordApiRequest(method, params)
          : undefined

        try {
          const response = await this.doFetch(method, fullParams, fetchOptions)
          recordResponse?.({ response })
          return response
        } catch (error) {
          recordResponse?.({ error })
          await this.handleErrors(
            error,
            params,
            fetchOptions,
            fullParams.access_token,
            retryState,
            release
          )
        } finally {
          release()
        }
      }
    } catch (error) {
      if (fetchOptions.signal?.aborted && !(error instanceof IApi.AbortError)) {
        throw new IApi.AbortError(fetchOptions.signal.reason)
      }

      throw error
    }
  }

  /**
   * Последовательно с помощью execute выполняет переданные методы
   *
   * Использование:
   * ```ts
   * const [users, groups] = await api.fetchMany([
   *   api.buildMethod('users.get', { user_ids: 1 }),
   *   groupId !== 0 && api.buildMethod('groups.get', { group_ids: groupId })
   * ])
   * ```
   */
  public fetchMany<CurrentMethodsList extends IApi.FetchManyRequestMethod[]>(
    methods: [...CurrentMethodsList],
    fetchOptions: IApi.FetchOptions = {}
  ): Promise<{
    [Index in keyof CurrentMethodsList]: IApi.FetchManyResponseMethod<CurrentMethodsList[Index]>
  }> {
    if (!methods.some(Boolean)) {
      return Promise.resolve(methods.map(() => null)) as Promise<never>
    }

    const methodsCalls = methods.map((methodInfo) => {
      if (!methodInfo) {
        return 'null'
      }

      const [method, params] = methodInfo
      return `API.${method}(${JSON.stringify(params)})`
    })

    fetchOptions.messengerToken ??= methods.some((method) => (
      method && METHODS_TO_BE_FETCHED_WITH_OFFICIAL_TOKEN.includes(method[0])
    ))

    return this.fetch('execute', {
      code: [
        'return [',
        methodsCalls.join(',\n'),
        '];'
      ].join('\n')
    }, fetchOptions) as Promise<never>
  }

  /**
   * Параллельно с помощью execute выполняет переданные методы
   *
   * Использование:
   * ```ts
   * const [users, groups] = await api.fetchParallel([
   *   api.buildMethod('users.get', { user_ids: 1 }),
   *   groupId !== 0 && api.buildMethod('groups.get', { group_ids: groupId })
   * ])
   * ```
   */
  public fetchParallel<CurrentMethodsList extends IApi.FetchManyRequestMethod[]>(
    methods: [...CurrentMethodsList],
    fetchOptions: IApi.FetchOptions = {}
  ): Promise<{
    [Index in keyof CurrentMethodsList]: IApi.FetchManyResponseMethod<CurrentMethodsList[Index]>
  }> {
    if (!methods.some(Boolean)) {
      return Promise.resolve(methods.map(() => null)) as Promise<never>
    }

    const forkDeclarations = methods.map((methodInfo, index) => {
      if (!methodInfo) {
        return ''
      }

      const [method, params] = methodInfo
      return `var m${index} = fork(API.${method}(${JSON.stringify(params)}));`
    })
    const waitExpressions = methods.map((methodInfo, index) => {
      return methodInfo ? `wait(m${index})` : 'null'
    })

    fetchOptions.messengerToken ??= methods.some((method) => (
      method && METHODS_TO_BE_FETCHED_WITH_OFFICIAL_TOKEN.includes(method[0])
    ))

    return this.fetch('execute', {
      code: [
        forkDeclarations.join('\n'),
        'return [',
        waitExpressions.join(',\n'),
        '];'
      ].join('\n')
    }, fetchOptions) as Promise<never>
  }

  public buildMethod<Method extends keyof Methods>(
    method: Method,
    params: IApi.MethodParams<Method> = {}
  ): [Method, IApi.MethodParams<Method>] {
    return [method, params]
  }

  private async handleErrors<Method extends keyof Methods>(
    err: unknown,
    params: IApi.MethodParams<Method>,
    fetchOptions: IApi.FetchOptions,
    accessToken: string | undefined,
    retryState: RetryState,
    release: () => void
  ): Promise<void> {
    if (err instanceof IApi.FetchError) {
      release()

      if (retryState.attempts >= (fetchOptions.retries ?? 0)) {
        throw err
      }

      retryState.rateLimitAttempts = 0

      await sleep(this.getRetryDelay(retryState.attempts++), fetchOptions.signal)
      return
    }

    if (!(err instanceof IApi.MethodError || err instanceof IApi.ExecuteError)) {
      throw err
    }

    const error = err instanceof IApi.MethodError ? err.apiError : err.errors[0]

    retryState.attempts = 0

    if (this.globalErrorHandler || error.error_code !== 6) {
      release()
      retryState.rateLimitAttempts = 0
    }

    if (this.globalErrorHandler) {
      try {
        await this.globalErrorHandler
        return
      } catch {
        throw err
      }
    }

    switch (error.error_code) {
      // TODO: 9 (Слишком много однотипных действий)
      // TODO: 10 (Internal server error)
      // TODO: 29 (Rate limit reached, может означать "метод отключен из-за сильной нагрузки")
      // TODO: 43 (раздел отключен, когда вк упал)

      // Сессия завершена или токен истек
      case 5: {
        const { viewer, logout } = useViewerStore()
        if (!viewer || 'access_token' in params) {
          throw err
        }

        if (!fetchOptions.messengerToken) {
          logout()
          throw err
        }

        if (accessToken !== viewer.messengerToken) {
          return
        }

        this.messengerTokenRefresh ??= this.refreshMessengerToken(viewer.messengerExchangeToken)
          .then((token) => {
            viewer.messengerToken = token
          })
          .catch((error: unknown) => {
            logout()
            throw error
          })
          .finally(() => {
            this.messengerTokenRefresh = undefined
          })

        try {
          await this.messengerTokenRefresh
          return
        } catch {
          throw err
        }
      }

      // Слишком много запросов в секунду
      case 6: {
        await sleep(this.getRetryDelay(retryState.rateLimitAttempts++), fetchOptions.signal)
        return
      }

      // Капча
      case 14: {
        const captchaPromise = new Promise<boolean>((resolve) => {
          if (!error.captcha_img || !error.captcha_sid) {
            resolve(false)
            return
          }

          const { captchaModal } = useGlobalModal()

          captchaModal.open({
            captchaImg: error.captcha_img,
            onClose(captchaKey) {
              if (captchaKey) {
                params.captcha_sid = error.captcha_sid
                params.captcha_key = captchaKey
              }

              resolve(!!captchaKey)
            }
          })
        })

        this.globalErrorHandler = new Promise<void>((resolve, reject) => {
          captchaPromise.then((isResponded) => {
            if (isResponded) {
              resolve()
            } else {
              reject(err)
            }
          })
        })

        const isResponded = await captchaPromise
        this.globalErrorHandler = undefined

        if (!isResponded) {
          throw err
        }

        return
      }

      default:
        throw err
    }
  }

  private async doFetch<Method extends keyof Methods>(
    method: Method,
    fullParams: IApi.MethodParams<Method>,
    fetchOptions: IApi.FetchOptions
  ): Promise<Methods[Method]['response']> {
    const abortController = new AbortController()
    const abortTimeoutId = window.setTimeout(
      () => abortController.abort('timeout'),
      fetchOptions.timeout ?? API_DEFAULT_FETCH_TIMEOUT
    )

    const abortBySignal = () => abortController.abort(fetchOptions.signal?.reason)
    fetchOptions.signal?.addEventListener('abort', abortBySignal, { once: true })

    try {
      fetchOptions.signal?.throwIfAborted()

      const response = await fetch(`https://api.vk.com/method/${method}`, {
        method: 'POST',
        body: toUrlParams(fullParams),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-User-Agent': appUserAgent,
          ...fetchOptions.headers
        },
        signal: abortController.signal
      })

      if (!response.ok) {
        const errorReason = `api responded with status ${response.status}`
        return Promise.reject(new IApi.FetchError('ServerError', errorReason))
      }

      const result = await response.json() as IApi.Result<Methods[Method]['response']>

      if ('error' in result) {
        return Promise.reject(new IApi.MethodError(method, result.error))
      }

      if ('execute_errors' in result) {
        if (!isNonEmptyArray(result.execute_errors)) {
          const errorReason = 'api responded with empty execute_errors'
          return Promise.reject(new IApi.FetchError('ServerError', errorReason))
        }

        return Promise.reject(new IApi.ExecuteError(result.execute_errors))
      }

      return result.response
    } catch (error) {
      console.warn('[Api]', error)

      if (fetchOptions.signal?.aborted) {
        throw new IApi.AbortError(fetchOptions.signal.reason)
      }

      throw new IApi.FetchError('NetworkError', String(error))
    } finally {
      fetchOptions.signal?.removeEventListener('abort', abortBySignal)
      window.clearTimeout(abortTimeoutId)
    }
  }

  private getSemaphore(token: string | undefined, capacity: number, window: number): Semaphore {
    return getMapValueOrCompute(this.semaphores, token, () => new Semaphore(capacity, window))
  }

  private getRetryDelay(attempt: number): number {
    // https://aws.amazon.com/ru/blogs/architecture/exponential-backoff-and-jitter
    const exponentialBackoff = API_MIN_RETRY_DELAY * (2 ** Math.min(attempt, 5))
    return (exponentialBackoff / 2) + random(0, exponentialBackoff / 2)
  }
}
