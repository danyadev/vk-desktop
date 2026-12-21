import { MessagesLongpollCredentials } from 'services/contracts/api/objects/MessagesLongpollCredentials'
import * as IApi from 'services/contracts/IApi'
import * as IEngine from 'services/contracts/IEngine'
import { engineRecorder } from 'services/EngineRecorder'
import { useConvosStore } from 'store/convos'
import { handleEngineResync, handleEngineUpdates } from 'actions'
import { sleep, toUrlParams } from 'misc/utils'

const ENGINE_MAX_CONNECTION_DURATION_SEC = 10
const ENGINE_FETCH_TIMEOUT = (ENGINE_MAX_CONNECTION_DURATION_SEC + 5) * 1000
const ENGINE_MODE =
  (1 << 1) | // возвращать кладжи
  (1 << 3) | // возвращать расширенную информацию в некоторых событиях
  (1 << 5) | // возвращать pts
  (1 << 7) | // возвращать random_id
  (1 << 9) | // возвращать события о бизнес-уведомлениях
  (1 << 10) // поддержка @online в marked_users

export class Engine {
  active = false
  credentials: MessagesLongpollCredentials | null = null

  private retryResolver?: () => void

  constructor(private api: IApi.Api) {}

  async start(
    credentials: MessagesLongpollCredentials,
    onFail: (reason: IEngine.FailReason) => void
  ) {
    const { connection } = useConvosStore()

    if (this.active) {
      throw new Error('[engine] The engine is already active')
    }

    this.active = true
    this.credentials = credentials

    let failReason = IEngine.FailReason.OTHER

    try {
      while (true) {
        failReason = IEngine.FailReason.OTHER

        const { server, key, ts, pts } = this.credentials
        const timeoutSignal = AbortSignal.timeout(ENGINE_FETCH_TIMEOUT)

        const result = await fetch(`https://${server}?act=a_check`, {
          method: 'POST',
          body: toUrlParams({
            key,
            ts,
            version: IEngine.VERSION,
            mode: ENGINE_MODE,
            wait: connection.status === 'syncing' ? 0 : ENGINE_MAX_CONNECTION_DURATION_SEC
          }),
          signal: timeoutSignal
        })
          .then<IEngine.Response | null>((response) => {
            if (response.status !== 200) return null
            return response.json()
          })
          .catch(() => null)

        const recordApplied = import.meta.env.DEV
          ? engineRecorder.engineResponse(ts, pts, result)
          : undefined

        if (!result) {
          // Получили ошибку сети, просто делаем запрос еще раз
          connection.status = 'syncing'
          recordApplied?.()
          await sleep(2500)
          continue
        }

        if ('failed' in result) {
          connection.status = 'syncing'

          switch (result.failed) {
            case 1:
              failReason = IEngine.FailReason.SYNC_ERROR
              this.credentials = await handleEngineResync(IEngine.VERSION, pts)
              connection.status = 'connected'
              recordApplied?.()
              continue

            case 2: {
              failReason = IEngine.FailReason.RETRIEVE_KEY_ERROR

              const { key } = await this.retryOnFailure(() => (
                this.api.fetch('messages.getLongPollServer', {
                  lp_version: IEngine.VERSION,
                  need_pts: 0
                }, { retries: Infinity })
              ))

              this.credentials.key = key
              recordApplied?.()
              continue
            }

            case 4:
            default:
              throw new Error('[engine] Failed: ' + JSON.stringify(result))
          }
        }

        failReason = IEngine.FailReason.SYNC_ERROR
        await handleEngineUpdates(result.updates)

        this.credentials.ts = result.ts
        this.credentials.pts = result.pts
        connection.status = 'connected'
        recordApplied?.()
      }
    } catch (error) {
      console.error('[engine] Failed', error)

      onFail(error instanceof IEngine.ResyncInvalidateCacheError
        ? IEngine.FailReason.INVALIDATE_CACHE
        : failReason)
    } finally {
      this.active = false
      this.retryResolver = undefined
      connection.status = 'disconnected'
    }
  }

  async retryOnFailure<T>(operation: () => Promise<T>): Promise<T> {
    const { connection } = useConvosStore()

    while (true) {
      try {
        return await operation()
      } catch (error) {
        if (!(
          error instanceof IApi.FetchError ||
          error instanceof IApi.MethodError ||
          error instanceof IApi.ExecuteError
        )) {
          throw error
        }

        console.warn('[engine] Retry failed', error)

        await new Promise<void>((resolve) => {
          this.retryResolver = resolve
          connection.status = 'syncFailed'
        })

        connection.status = 'syncing'
      }
    }
  }

  retry(): void {
    const resolve = this.retryResolver
    this.retryResolver = undefined
    resolve?.()
  }
}
