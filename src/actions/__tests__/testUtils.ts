import { beforeEach, expect, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { MessagesMessage } from 'services/contracts/api/objects/MessagesMessage'
import { MessagesMessageAttachment } from 'services/contracts/api/objects/MessagesMessageAttachment'
import { UsersUser } from 'services/contracts/api/objects/UsersUser'
import * as Attach from 'model/Attach'
import * as Convo from 'model/Convo'
import * as History from 'model/History'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { useConvosStore } from 'store/convos'
import { usePeersStore } from 'store/peers'
import { useViewerStore } from 'store/viewer'
import { PEER_FIELDS } from 'misc/constants'

const mocks = vi.hoisted(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => { /* noop */ }
  })

  return {
    apiFetch: vi.fn<(method: string, params: object) => Promise<unknown>>(),
    apiFetchParallel: vi.fn<
      (methods: unknown[], options: { retries: number }) => Promise<unknown[]>
    >()
  }
})

export const { apiFetch, apiFetchParallel } = mocks

vi.mock('services', () => ({
  useServices: () => ({
    api: {
      fetch: mocks.apiFetch,
      buildMethod: (method: string, params: object) => [method, params],
      fetchParallel: (methods: unknown[], options: { retries: number }) => {
        if (!methods.some(Boolean)) {
          return Promise.resolve(methods.map(() => null))
        }

        return mocks.apiFetchParallel(methods, options)
      }
    },
    engine: {
      retryOnFailure: <T>(fn: () => T) => fn()
    }
  })
}))

export const viewerId = Peer.resolveRealId(1, 'User')
export const userId = Peer.resolveRealId(2, 'User')
export const chatId = Peer.resolveRealId(1, 'Chat')
export const timestamp = 1700000000

beforeEach(() => {
  setActivePinia(createPinia())

  const viewer = useViewerStore()
  viewer.id = viewerId
  viewer.accounts.set(viewerId, {
    ...Peer.mock(viewerId),
    accessToken: '',
    messengerToken: '',
    messengerExchangeToken: ''
  })

  usePeersStore().peers.set(viewerId, Peer.mock(viewerId))

  apiFetch.mockReset()
  apiFetch.mockImplementation((method, params) => {
    throw new Error('Unexpected API request: ' + JSON.stringify([method, params]))
  })

  apiFetchParallel.mockReset()
  apiFetchParallel.mockImplementation((methods) => {
    throw new Error('Unexpected API request: ' + JSON.stringify(methods))
  })
})

export function createDiffContentResponse(
  peerId: Peer.Id,
  cmid: number,
  authorId: Peer.UserId,
  props: Partial<MessagesMessage>
) {
  const message: MessagesMessage = {
    id: cmid + 90,
    conversation_message_id: cmid,
    peer_id: peerId,
    from_id: authorId,
    date: timestamp + cmid,
    text: '',
    out: authorId === viewerId ? 1 : 0,
    random_id: 0,
    is_mentioned_user: false,
    version: 1,
    ...props
  }

  return [
    {
      items: [{
        peer_id: peerId,
        requested_messages: [message]
      }],
      profiles: [createApiUser(authorId)]
    },
    null, null, null
  ]
}

export function expectDiffContent(
  peerId: Peer.Id,
  cmid: number,
  invocation = 1
) {
  expect(apiFetchParallel).toHaveBeenCalledTimes(invocation)
  expect(apiFetchParallel).toHaveBeenNthCalledWith(invocation, [
    ['messages.getDiffContent', {
      conversation_messages: JSON.stringify([{
        peer_id: peerId,
        updated_cmids: [cmid]
      }]),
      extended: 1,
      fields: PEER_FIELDS
    }],
    0, 0, 0
  ], { retries: Infinity })
}

export function createMessage(
  peerId: Peer.Id,
  cmid: number,
  authorId: Peer.OwnerId,
  props: Partial<Message.Normal> = {}
): Message.Normal {
  return {
    kind: 'Normal',
    peerId,
    cmid: Message.resolveCmid(cmid),
    authorId,
    isOut: authorId === viewerId,
    sentAt: (timestamp + cmid) * 1000,
    editedAt: undefined,
    randomId: 0,
    text: 'Message ' + cmid,
    attaches: {},
    replyMessage: undefined,
    forwardedMessages: undefined,
    hasMentioned: false,
    ...props
  }
}

export function seedConvo(peerId: Peer.ChatId, props: Partial<Convo.BaseConvo>): Convo.ChatConvo
export function seedConvo(peerId: Peer.Id, props: Partial<Convo.BaseConvo>): Convo.Convo
export function seedConvo(peerId: Peer.Id, props: Partial<Convo.BaseConvo> = {}): Convo.Convo {
  const { convos } = useConvosStore()

  usePeersStore().peers.set(peerId, Peer.mock(peerId))
  convos.set(peerId, {
    ...Convo.mock(peerId),
    canWrite: { allowed: true, reason: undefined },
    ...props
  })

  return convos.get(peerId)!
}

export function seedLoadedConvo(
  peerId: Peer.Id,
  previous = createMessage(peerId, 10, viewerId)
) {
  return seedConvo(peerId, {
    history: [History.toItem(previous.cmid, previous)],
    inReadBy: previous.cmid,
    outReadBy: previous.cmid,
    minorSortId: 100
  })
}

export function createApiUser(id: Peer.UserId): UsersUser {
  return {
    id,
    first_name: 'Test',
    first_name_acc: 'Test',
    last_name: 'User',
    last_name_acc: 'User',
    is_closed: false,
    can_access_closed: true,
    sex: 0
  }
}

export function createPhoto(id: number, ownerId: Peer.OwnerId = userId) {
  const image = {
    type: 'base' as const,
    url: `https://example.com/photo${id}`,
    width: 640,
    height: 480
  }

  const api: MessagesMessageAttachment = {
    type: 'photo',
    photo: {
      id,
      owner_id: ownerId,
      album_id: -3,
      date: timestamp,
      has_tags: false,
      access_key: 'key',
      orig_photo: image,
      sizes: [image]
    }
  }

  const model: Attach.Photo = {
    kind: 'Photo',
    id,
    ownerId,
    accessKey: 'key',
    image,
    sizes: new Map([['base', image]])
  }

  return { api, model }
}
