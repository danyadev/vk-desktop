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

export class EngineRecorder {
  private static recording?: Recording

  static start(name: string, { stateAfterBatch = false } = {}) {
    if (this.recording) {
      throw new Error('A recording is already active')
    }

    this.recording = {
      name,
      startedAt: Date.now(),
      stateAfterBatch,
      entries: []
    }

    this.append(this.recording, 'header', {
      version: 1,
      name,
      startedAt: this.recording.startedAt,
      lpVersion: IEngine.VERSION
    })
    this.snapshot(this.recording, 'start')
  }

  static mark(name: string) {
    if (!this.recording) {
      throw new Error('No active recording')
    }

    this.append(this.recording, 'mark', { name })
    this.snapshot(this.recording, name)
  }

  static stop() {
    if (!this.recording) {
      throw new Error('No active recording')
    }

    this.snapshot(this.recording, 'stop')
    const result = this.recording.entries.join('\n') + '\n'
    this.recording = undefined
    return result
  }

  static download() {
    if (!this.recording) {
      throw new Error('No active recording')
    }

    const filename = this.recording.name.replace(/[^\w.-]/g, '_') || 'engine'
    const url = URL.createObjectURL(new Blob([this.stop()], { type: 'application/x-ndjson' }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename + '.jsonl'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  static recordEngineResponse(ts: number, pts: number, response: IEngine.Response | null) {
    if (!this.recording) return
    this.append(this.recording, 'engine-response', { ts, pts, response })
  }

  static recordApiRequest(method: string, params: object) {
    const { recording } = this
    if (!recording) return

    const id = recording.entries.length
    this.append(recording, 'api-request', { id, method, params })

    return (result: { response: unknown } | { error: unknown }) => {
      if (this.recording !== recording) return
      this.append(recording, 'api-result', { id, ...result })
    }
  }

  private static append(target: Recording, type: string, data: object) {
    target.entries.push(serializeJson({
      type,
      at: Date.now() - target.startedAt,
      ...data
    }))
  }

  private static snapshot(target: Recording, reason: string) {
    const {
      convos,
      lists,
      convoDrafts,
      hiddenPinnedMessages,
      typings,
      connection,
      sendMessageLock
    } = useConvosStore()

    this.append(target, 'state', {
      reason,
      viewerId: useViewerStore().id,
      peers: usePeersStore().peers,
      convos,
      lists,
      convoDrafts,
      hiddenPinnedMessages,
      typings,
      connection,
      sendMessageLock
    })
  }
}
