import { reactive, watch } from 'vue'
import { defineStore } from 'pinia'
import * as Convo from 'model/Convo'
import * as ConvoDraft from 'model/ConvoDraft'
import * as Lists from 'model/Lists'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { JsonStorage, LocalStorageBackend } from 'store/Storage'
import { useViewerStore } from 'store/viewer'
import { getMapValueOrCompute } from 'misc/utils'

export type ViewportPosition = {
  /** Cmid of the topmost visible message in the viewport */
  cmid: Message.Cmid
  /** Offset from the viewport beginning, can be negative (i.e. the message was partly invisible) */
  offset: number
}

export type NavigationRequest =
  | {
      kind: 'Message'
      cmid: Message.Cmid
      /** True by default */
      highlight?: boolean
      /** Whether to fall back to a nearby message if this cmid is unavailable */
      landNearbyIfMissing?: boolean
      /** A position to return back in case the message is unavailable. Filled automatically */
      origin?: ViewportPosition
    }
  | { kind: 'Unread', cmid: Message.Cmid }
  | { kind: 'Bottom' }

export type LoadConvoHistoryLock = {
  status: 'loading' | 'error'
  startCmid: Message.Cmid
  controller: AbortController
}

export type ConvoSession = {
  anchorCmid: Message.Cmid | 0
  viewportPosition?: ViewportPosition
  navigationRequest?: NavigationRequest
  loadLocks: Partial<Record<'around' | 'up' | 'down', LoadConvoHistoryLock>>
  selectedCmids: Set<Message.Cmid>
  selectionAnchorCmid?: Message.Cmid
}

export function createConvoSession(anchorCmid: Message.Cmid | 0 = 0): ConvoSession {
  return reactive({
    anchorCmid,
    loadLocks: {},
    selectedCmids: new Set<Message.Cmid>()
  })
}

export type TypingUser = {
  peerId: Peer.Id
  type: 'text' | 'voice' | 'photo' | 'video' | 'file' | 'videomessage'
  cancelTypingTimeoutId: number
}

type Convos = {
  convos: Map<Peer.Id, Convo.Convo>
  lists: Lists.Lists
  connection: {
    status: 'init' | 'initFailed' | 'connected' | 'syncing' | 'syncFailed' | 'disconnected'
  }
  convoSessions: Map<Peer.Id, ConvoSession>
  /** These listeners are called synchronously after updating the state, before rendering begins */
  historyLoadCompleteListeners: Map<Peer.Id, Set<() => void>>
  sendMessageLock: Set<Peer.Id>
  typings: Map<Peer.Id, TypingUser[]>
} & PersistedState

type PersistedState = {
  convoDrafts: Map<Peer.Id, ConvoDraft.ConvoDraft>
  hiddenPinnedMessages: Map<Peer.Id, Message.Cmid>
  recentSearches: Peer.Id[]
}

const getDefaultPersistedState = (): PersistedState => ({
  convoDrafts: new Map<Peer.Id, ConvoDraft.ConvoDraft>(),
  hiddenPinnedMessages: new Map<Peer.Id, Message.Cmid>(),
  recentSearches: []
})

export const useConvosStore = defineStore('convos', {
  state: (): Convos => ({
    convos: new Map(),
    lists: Lists.defaults(),
    connection: {
      status: 'init'
    },
    convoSessions: new Map(),
    historyLoadCompleteListeners: new Map(),
    sendMessageLock: new Set(),
    typings: new Map(),
    ...getDefaultPersistedState()
  }),

  actions: {
    getDefaultSession(peerId: Peer.Id, initialAnchor: Message.Cmid | 0): ConvoSession {
      return getMapValueOrCompute(this.convoSessions, peerId, () => (
        createConvoSession(initialAnchor)
      ))
    },

    requestNavigation(peerId: Peer.Id, request: NavigationRequest) {
      const cmid = request.kind === 'Bottom' ? 0 : request.cmid
      this.getDefaultSession(peerId, cmid).navigationRequest = request
    },

    stopTyping(convoId: Peer.Id, typingPeerId: Peer.Id) {
      const typingPeers = this.typings.get(convoId)
      if (!typingPeers) {
        return
      }

      const typingPeer = typingPeers.find(({ peerId }) => typingPeerId === peerId)
      if (!typingPeer) {
        return
      }

      window.clearTimeout(typingPeer.cancelTypingTimeoutId)
      typingPeers.splice(typingPeers.indexOf(typingPeer), 1)
    }
  }
})

export function init() {
  const { viewer } = useViewerStore()
  if (!viewer) return

  const store = useConvosStore()
  const storage = new JsonStorage(
    new LocalStorageBackend(`convos-${viewer.id}`),
    getDefaultPersistedState
  )

  Object.assign(store, storage.getState())

  watch(() => store.convoDrafts, (convoDrafts) => {
    const draftsToSave = new Map<Peer.Id, ConvoDraft.ConvoDraft>()

    for (const [peerId, convoDraft] of convoDrafts) {
      if (!ConvoDraft.isEmpty(convoDraft)) {
        // Мы не можем сохранять незагруженные вложения в localStorage
        const strippedDraft = {
          ...convoDraft,
          uploadingAttaches: []
        }
        if (strippedDraft.editing) {
          strippedDraft.editing = {
            ...strippedDraft.editing,
            previousDraft: {
              ...strippedDraft.editing.previousDraft,
              uploadingAttaches: []
            }
          }
        }
        draftsToSave.set(peerId, strippedDraft)
      }
    }

    storage.set('convoDrafts', draftsToSave)
  }, { deep: true })

  watch(() => store.hiddenPinnedMessages, (hiddenPinnedMessages) => {
    storage.set('hiddenPinnedMessages', hiddenPinnedMessages)
  }, { deep: true })

  watch(() => store.recentSearches, (recentSearches) => {
    storage.set('recentSearches', recentSearches)
  })
}

// defineStore оборачивает стейт в UnwrapRef, заставляя IDE показывать полный бред.
// Добавляем стейт в исключение, считая, что его значение не является рефом
declare module '@vue/reactivity' {
  interface RefUnwrapBailTypes {
    Convos: Convos
  }
}
