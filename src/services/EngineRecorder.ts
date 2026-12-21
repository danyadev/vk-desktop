import * as IEngine from 'services/contracts/IEngine'
import { useConvosStore } from 'store/convos'
import { usePeersStore } from 'store/peers'
import { useViewerStore } from 'store/viewer'
import { serializeJson } from 'misc/jsonSerializer'

type Recording = {
  name: string
  startedAt: number
  stateAfterBatch: boolean
  entries: string[]
}

let recording: Recording | undefined

function append(target: Recording, type: string, data: object) {
  try {
    target.entries.push(serializeJson({
      type,
      at: Date.now() - target.startedAt,
      ...data
    }))
  } catch (error) {
    console.warn('[EngineRecorder] Failed to record', type, error)
    target.entries.push(serializeJson({
      type: 'recording-error',
      at: Date.now() - target.startedAt,
      entryType: type
    }))
  }
}

function snapshot(target: Recording, reason: string) {
  try {
    const {
      convos,
      lists,
      convoDrafts,
      hiddenPinnedMessages,
      typings,
      connection,
      sendMessageLock
    } = useConvosStore()

    append(target, 'state', {
      reason,
      viewerId: useViewerStore().id,
      peers: usePeersStore().peers,
      convos,
      lists,
      convoDrafts: new Map([...convoDrafts].map(([peerId, draft]) => [peerId, {
        ...draft,
        uploadingAttaches: [],
        editing: draft.editing && {
          ...draft.editing,
          previousDraft: { ...draft.editing.previousDraft, uploadingAttaches: [] }
        }
      }])),
      hiddenPinnedMessages,
      typings: new Map([...typings].map(([peerId, users]) => [
        peerId,
        users.map(({ peerId, type }) => ({ peerId, type }))
      ])),
      connection,
      sendMessageLock
    })
  } catch (error) {
    console.warn('[EngineRecorder] Failed to capture state', error)
    append(target, 'recording-error', { entryType: 'state', reason })
  }
}

const sensitiveApiKey = /token|password|secret|captcha|auth_hash|authorization|cookie|^key$|^request_params$/i

function redactApiData(data: unknown): unknown {
  return JSON.parse(JSON.stringify(data, (key, value: unknown) => (
    sensitiveApiKey.test(key) ? '[redacted]' : value
  ))) as unknown
}

function isSensitiveMethod(method: string, params: object) {
  if (/^(auth|oauth|secure)\./i.test(method)) {
    return true
  }

  // execute содержит вложенные вызовы в виде строки, а не объекта.
  if (method === 'execute' && 'code' in params && typeof params.code === 'string') {
    return /\bAPI\.(auth|oauth|secure)\./i.test(params.code) ||
      [...params.code.matchAll(/"([^"]+)"\s*:/g)]
        .some((match) => sensitiveApiKey.test(match[1] ?? ''))
  }

  return false
}

export const engineRecorder = {
  start(name: string, { stateAfterBatch = false } = {}) {
    if (recording) {
      throw new Error('A recording is already active')
    }

    recording = {
      name,
      startedAt: Date.now(),
      stateAfterBatch,
      entries: []
    }

    append(recording, 'header', {
      version: 1,
      name,
      startedAt: recording.startedAt,
      lpVersion: IEngine.VERSION
    })
    snapshot(recording, 'start')
  },

  mark(name: string) {
    if (!recording) {
      throw new Error('No active recording')
    }

    append(recording, 'mark', { name })
    snapshot(recording, name)
  },

  stop() {
    if (!recording) {
      throw new Error('No active recording')
    }

    snapshot(recording, 'stop')
    const result = recording.entries.join('\n') + '\n'
    recording = undefined
    return result
  },

  download() {
    if (!recording) {
      throw new Error('No active recording')
    }

    const filename = recording.name.replace(/[^\w.-]/g, '_') || 'engine'
    const url = URL.createObjectURL(new Blob([this.stop()], { type: 'application/x-ndjson' }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename + '.jsonl'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  },

  engineResponse(ts: number, pts: number, response: IEngine.Response | null) {
    const target = recording
    if (!target) return

    const id = target.entries.length
    append(target, 'engine-response', { id, ts, pts, response })

    return () => {
      if (recording !== target) return

      append(target, 'engine-handled', { id, status: useConvosStore().connection.status })

      if (target.stateAfterBatch && (!response || 'failed' in response || response.updates.length > 0)) {
        snapshot(target, 'engine-handled:' + id)
      }
    }
  },

  apiRequest(method: string, params: object) {
    const target = recording
    if (!target) return

    const id = target.entries.length
    try {
      const sensitive = isSensitiveMethod(method, params)
      append(target, 'api-request', {
        id,
        method,
        params: sensitive ? '[redacted]' : redactApiData(params)
      })

      return (response: object) => {
        if (recording !== target) return

        try {
          append(target, 'api-response', {
            id,
            response: sensitive ? '[redacted]' : redactApiData(response)
          })
        } catch (error) {
          console.warn('[EngineRecorder] Failed to record API response', error)
          append(target, 'recording-error', { entryType: 'api-response', id })
        }
      }
    } catch (error) {
      console.warn('[EngineRecorder] Failed to record API request', error)
      append(target, 'recording-error', { entryType: 'api-request', id })
    }
  }
}
