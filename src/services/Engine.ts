import { MessagesLongpollCredentials } from 'services/contracts/api/objects/MessagesLongpollCredentials'
import * as IApi from 'services/contracts/IApi'
import * as IEngine from 'services/contracts/IEngine'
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

    while (this.active) {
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

      if (!result) {
        // Получили ошибку сети, просто делаем запрос еще раз
        connection.status = 'syncing'
        await sleep(2500)
        continue
      }

      if ('failed' in result) {
        connection.status = 'syncing'

        switch (result.failed) {
          case 1:
            try {
              this.credentials = await handleEngineResync(IEngine.VERSION, pts)
              connection.status = 'connected'
              continue
            } catch (error) {
              if (error instanceof IEngine.ResyncInvalidateCacheError) {
                onFail(IEngine.FailReason.INVALIDATE_CACHE)
              } else {
                onFail(IEngine.FailReason.SYNC_ERROR)
              }

              console.error(error)
              throw new Error('[engine] Resync failed', { cause: error })
            }

          case 2: {
            try {
              const { key } = await this.api.fetch('messages.getLongPollServer', {
                lp_version: IEngine.VERSION,
                need_pts: 0
              }, { retries: Infinity })

              this.credentials.key = key
              continue
            } catch (error) {
              onFail(IEngine.FailReason.RETRIEVE_KEY_ERROR)
              console.error(error)
              throw new Error('[engine] Couldn\'t obtain a new key', { cause: error })
            }
          }

          case 4:
          default:
            onFail(IEngine.FailReason.OTHER)
            throw new Error('[engine] Failed: ' + JSON.stringify(result))
        }
      }

      this.credentials.ts = result.ts
      this.credentials.pts = result.pts

      try {
        await handleEngineUpdates(result.updates)
      } catch (error) {
        onFail(IEngine.FailReason.SYNC_ERROR)
        console.error(error)
        throw new Error('[engine] Update handling failed', { cause: error })
      }
      connection.status = 'connected'
    }
  }

  stop() {
    this.active = false
  }
}
