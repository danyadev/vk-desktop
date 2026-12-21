import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, test, vi } from 'vitest'
import * as Convo from 'model/Convo'
import * as History from 'model/History'
import * as Lists from 'model/Lists'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { useConvosStore } from 'store/convos'
import { usePeersStore } from 'store/peers'
import { useViewerStore } from 'store/viewer'
import { handleEngineUpdates } from 'actions'

vi.hoisted(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => { /* noop */ }
  })
})

vi.mock('services', () => ({
  useServices: () => ({
    api: {
      buildMethod: (method: string) => {
        throw new Error(`Unexpected API request: ${method}`)
      },
      fetchParallel: (methods: unknown[]) => {
        expect(methods.every((method) => !method)).toBe(true)
        return Promise.resolve(methods.map(() => null))
      }
    },
    engine: {
      retryOnFailure: <T>(fn: () => T) => fn()
    }
  })
}))

beforeEach(() => {
  setActivePinia(createPinia())
})

test('sending and deleting a message in favorites', async () => {
  const { convos, lists } = useConvosStore()

  const peerId = Peer.resolveRealId(1, 'User')
  const previousCmid = Message.resolveCmid(10)
  const cmid = Message.resolveCmid(11)

  useViewerStore().id = peerId
  usePeersStore().peers.set(peerId, Peer.mock(peerId))

  const previousMessage: Message.Normal = {
    kind: 'Normal',
    peerId,
    cmid: previousCmid,
    authorId: peerId,
    isOut: true,
    sentAt: 1700000000000,
    editedAt: undefined,
    randomId: 0,
    text: 'Previous message',
    attaches: {},
    replyMessage: undefined,
    forwardedMessages: undefined,
    hasMentioned: false
  }

  convos.set(peerId, {
    ...Convo.mock(peerId),
    history: [
      History.toGap(1, 9),
      History.toItem(previousCmid, previousMessage)
    ],
    canWrite: { allowed: true, reason: undefined },
    inReadBy: previousCmid,
    outReadBy: previousCmid,
    majorSortId: 80,
    minorSortId: 100
  })

  const convo = convos.get(peerId)!
  const initialHistory = [...convo.history]

  lists.main.status = 'complete'
  lists.unread.status = 'complete'
  Lists.refresh(lists, convo)

  const message: Message.Normal = {
    ...previousMessage,
    cmid,
    sentAt: previousMessage.sentAt + 1000,
    randomId: 123,
    text: 'New message'
  }

  const expectReadState = () => {
    expect(convo.unreadCount).toBe(0)
    expect(convo.inReadBy).toBe(cmid)
    expect(convo.outReadBy).toBe(cmid)
    expect(lists.main.peerIds.has(peerId)).toBe(true)
    expect(lists.unread.peerIds.has(peerId)).toBe(false)
  }

  // Новое сообщение и его автоматическое прочтение
  await handleEngineUpdates([
    [10004, cmid, 1, 103, peerId, 1700000001, 'New message', {}, {}, 123, 103, 0],
    [10006, peerId, cmid, 0, 103]
  ])
  // Дополнительные события после прочтения сообщения приходящие сразу после
  await handleEngineUpdates([
    [80, 2, 1, 0, 0, 3, 0, 5, 1, 1],
    [507, [14, 31, 18], [13, 1, 0]],
    [10003, cmid, 1, peerId, 103],
    [80, 1, 1, 0, 0, 2, 0, 5, 1, 1],
    [507, [13, 0, 0]]
  ])

  expect(convo.history).toEqual([...initialHistory, History.toItem(cmid, message)])
  expect(Convo.lastMessage(convo)).toEqual(message)
  expect(convo.minorSortId).toBe(103)
  expect(convo.majorSortId).toBe(80)
  expect(Message.isUnread(message, convo)).toBe(false)
  expectReadState()

  // Удаление сообщения
  await handleEngineUpdates([
    [10002, cmid, 128, peerId, 103],
    [21, peerId, 100],
    [602, peerId, 0]
  ])

  expect(convo.history).toEqual(initialHistory)
  expect(Convo.findMessage(convo, cmid)).toBeUndefined()
  expect(Convo.lastMessage(convo)).toEqual(previousMessage)
  expect(convo.minorSortId).toBe(100)
  expect(convo.majorSortId).toBe(80)
  expectReadState()
})
