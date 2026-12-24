import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { MessagesConversation } from 'services/contracts/api/objects/MessagesConversation'
import { MessagesMessage } from 'services/contracts/api/objects/MessagesMessage'
import { UsersUser } from 'services/contracts/api/objects/UsersUser'
import * as Convo from 'model/Convo'
import * as History from 'model/History'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { useConvosStore } from 'store/convos'
import { usePeersStore } from 'store/peers'
import { useViewerStore } from 'store/viewer'
import { handleEngineUpdates } from 'actions'
import { PEER_FIELDS } from 'misc/constants'

vi.hoisted(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => { /* noop */ }
  })
})

const fetchParallel = vi.hoisted(
  () => vi.fn<(methods: unknown[], options: { retries: number }) => Promise<unknown[]>>()
)

vi.mock('services', () => ({
  useServices: () => ({
    api: {
      buildMethod: (method: string, params: object) => [method, params],
      fetchParallel: (methods: unknown[], options: { retries: number }) => {
        if (!methods.some(Boolean)) {
          return Promise.resolve(methods.map(() => null))
        }

        return fetchParallel(methods, options)
      }
    },
    engine: {
      retryOnFailure: <T>(fn: () => T) => fn()
    }
  })
}))

const viewerId = Peer.resolveRealId(1, 'User')
const userId = Peer.resolveRealId(2, 'User')
const chatId = Peer.resolveRealId(1, 'Chat')
const timestamp = 1700000000

beforeEach(() => {
  setActivePinia(createPinia())

  useViewerStore().id = viewerId
  usePeersStore().peers.set(viewerId, Peer.mock(viewerId))

  fetchParallel.mockReset()
  fetchParallel.mockImplementation((methods) => {
    throw new Error('Unexpected API request: ' + JSON.stringify(methods))
  })
})

function createMessage(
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

function seedConvo(peerId: Peer.Id, props: Partial<Convo.BaseConvo> = {}) {
  const { convos } = useConvosStore()

  usePeersStore().peers.set(peerId, Peer.mock(peerId))
  convos.set(peerId, {
    ...Convo.mock(peerId),
    canWrite: { allowed: true, reason: undefined },
    ...props
  })

  return convos.get(peerId)!
}

function createApiUser(id: Peer.UserId): UsersUser {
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

describe('10004 — New message', () => {
  test('receiving and sending messages in a user convo', async () => {
    const previous = createMessage(userId, 10, viewerId)
    const incoming = createMessage(userId, 11, userId, { randomId: 123 })
    const outgoing = createMessage(userId, 12, viewerId, { randomId: 456 })

    const convo = seedConvo(userId, {
      history: [History.toItem(previous.cmid, previous)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })

    // Receiving a message
    await handleEngineUpdates([
      [10004, 11, 33, 101, userId, timestamp + 11, 'Message 11', {}, {}, 123, 101, 0]
    ])
    await handleEngineUpdates([
      [80, 2, 2, 0, 0, 3, 1, 5, 1, 1],
      [507, [14, 8, 4]]
    ])

    expect(convo.minorSortId).toBe(101)
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(11)
    expect(convo.unreadCount).toBe(1)

    // Sending a message in an unread chat
    await handleEngineUpdates([
      [10006, userId, 11, 0, 101],
      [10004, 12, 35, 102, userId, timestamp + 12, 'Message 12', {}, {}, 456, 102, 0]
    ])
    await handleEngineUpdates([
      [10003, 11, 1, userId, 101],
      [80, 2, 1, 0, 0, 3, 0, 5, 1, 1]
    ])

    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(incoming.cmid, incoming),
      History.toItem(outgoing.cmid, outgoing)
    ])
    expect(convo.minorSortId).toBe(102)
    expect(convo.inReadBy).toBe(12)
    expect(convo.outReadBy).toBe(11)
    expect(convo.unreadCount).toBe(0)
  })

  test('receiving and sending messages in a chat convo', async () => {
    usePeersStore().peers.set(userId, Peer.mock(userId))

    const previous = createMessage(chatId, 10, viewerId)
    const incoming = createMessage(chatId, 11, userId, { randomId: 123 })
    const outgoing = createMessage(chatId, 12, viewerId, {
      randomId: -456,
      sentAt: (timestamp + 14) * 1000
    })

    const convo = seedConvo(chatId, {
      history: [History.toItem(previous.cmid, previous)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })

    // Receiving a message
    await handleEngineUpdates([
      [10004, 11, 532481, 101, chatId, timestamp + 11, 'Message 11',
        { from: String(userId) }, {}, 123, 101, 0]
    ])
    await handleEngineUpdates([
      [80, 3, 3, 0, 0, 2, 2, 5, 1, 1],
      [507, [13, 1, 1], [14, 5, 4]]
    ])

    expect(convo.minorSortId).toBe(101)
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(11)
    expect(convo.unreadCount).toBe(1)

    // Sending a message in an unread chat
    await handleEngineUpdates([
      [10006, chatId, 11, 0, 101],
      [10004, 12, 8227, 102, chatId, timestamp + 14, 'Message 12',
        { from: String(viewerId) }, {}, -456, 102, 0]
    ])
    await handleEngineUpdates([
      [10003, 11, 1, chatId, 101],
      [80, 2, 2, 0, 0, 1, 1, 5, 1, 1],
      [507, [13, 0, 0]]
    ])

    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(incoming.cmid, incoming),
      History.toItem(outgoing.cmid, outgoing)
    ])
    expect(convo.minorSortId).toBe(102)
    expect(convo.inReadBy).toBe(12)
    expect(convo.outReadBy).toBe(11)
    expect(convo.unreadCount).toBe(0)
  })

  test('sending a message in favorites', async () => {
    const previous = createMessage(viewerId, 10, viewerId)
    const message = createMessage(viewerId, 11, viewerId, { randomId: 123 })
    const convo = seedConvo(viewerId, {
      history: [History.toGap(1, 9), History.toItem(previous.cmid, previous)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })

    // Sending a message and receiving it automatic read
    await handleEngineUpdates([
      [10004, 11, 1, 103, viewerId, timestamp + 11, 'Message 11', {}, {}, 123, 103, 0],
      [10006, viewerId, 11, 0, 103]
    ])

    expect(convo.history).toEqual([
      History.toGap(1, 9),
      History.toItem(previous.cmid, previous),
      History.toItem(message.cmid, message)
    ])
    expect(convo.minorSortId).toBe(103)
    expect(convo.inReadBy).toBe(11)
    expect(convo.outReadBy).toBe(11)
    expect(convo.unreadCount).toBe(0)
  })

  test('receiving a message in an uncached convo', async () => {
    const { convos } = useConvosStore()
    const { peers } = usePeersStore()

    const user = createApiUser(userId)
    const apiConvo: MessagesConversation = {
      peer: { id: userId, type: 'user' },
      sort_id: { major_id: 0, minor_id: 103 },
      last_message_id: 103,
      last_conversation_message_id: 11,
      in_read: 0,
      out_read: 103,
      in_read_cmid: 0,
      out_read_cmid: 11,
      unread_count: 1,
      can_write: { allowed: true },
      version: 1
    }
    const apiMessage: MessagesMessage = {
      id: 103,
      conversation_message_id: 11,
      peer_id: userId,
      from_id: userId,
      date: timestamp + 11,
      text: 'Message 11',
      out: 0,
      random_id: 0,
      is_mentioned_user: false,
      version: 1
    }

    fetchParallel.mockResolvedValueOnce([
      null,
      { count: 1, items: [apiConvo], last_messages: [apiMessage], profiles: [user] },
      null,
      null
    ])

    expect(convos.get(userId)).toBeUndefined()
    expect(peers.get(userId)).toBeUndefined()

    // Receiving a message and fetching the conversation
    await handleEngineUpdates([
      [10004, 11, 33, 103, userId, timestamp + 11, 'Message 11', {}, {}, 123, 103, 0]
    ])

    expect(fetchParallel).toHaveBeenCalledExactlyOnceWith([
      0,
      ['messages.getConversationsById', {
        peer_ids: String(userId),
        with_last_messages: 1,
        extended: 1,
        fields: PEER_FIELDS
      }],
      0,
      0
    ], { retries: Infinity })

    const message = createMessage(userId, 11, userId)
    const convo = convos.get(userId)!

    expect(peers.get(userId)!.id).toBe(userId)
    expect(convo.kind).toBe('UserConvo')
    expect(convo.history).toEqual([
      History.toGap(1, 10),
      History.toItem(message.cmid, message)
    ])
    expect(convo.unreadCount).toBe(1)
    expect(convo.minorSortId).toBe(103)
    expect(convo.inReadBy).toBe(0)
    expect(convo.outReadBy).toBe(11)
  })

  test('receiving a message from an uncached chat participant', async () => {
    const { peers } = usePeersStore()

    const previous = createMessage(chatId, 10, viewerId)
    const incoming = createMessage(chatId, 11, userId, { randomId: 123 })

    const convo = seedConvo(chatId, {
      history: [History.toItem(previous.cmid, previous)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })

    fetchParallel.mockResolvedValueOnce([
      null, null, [createApiUser(userId)], null
    ])

    expect(peers.get(userId)).toBeUndefined()

    // Receiving a message and fetching its author
    await handleEngineUpdates([
      [10004, 11, 532481, 103, chatId, timestamp + 11, 'Message 11',
        { from: String(userId) }, {}, 123, 103, 0]
    ])
    await handleEngineUpdates([
      [80, 3, 3, 0, 0, 2, 2, 5, 1, 1],
      [507, [13, 1, 1], [14, 4, 3]]
    ])

    expect(fetchParallel).toHaveBeenCalledExactlyOnceWith([
      0,
      0,
      ['users.get', { user_ids: String(userId), fields: PEER_FIELDS }],
      0
    ], { retries: Infinity })

    expect(peers.get(userId)!.id).toBe(userId)
    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(incoming.cmid, incoming)
    ])
    expect(convo.unreadCount).toBe(1)
    expect(convo.minorSortId).toBe(103)
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(11)
  })
})
