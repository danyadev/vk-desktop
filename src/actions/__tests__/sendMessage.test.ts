import {
  apiFetch,
  chatId,
  createMessage,
  createPhoto,
  expectDiffContent,
  apiFetchParallel,
  mockOutgoingDiffContent,
  seedLoadedConvo,
  timestamp,
  viewerId
} from './testUtils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { MessagesForward } from 'services/contracts/api/objects/MessagesForward'
import * as Convo from 'model/Convo'
import * as History from 'model/History'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { useConvosStore } from 'store/convos'
import { handleEngineUpdates, retryPendingMessage, sendMessage } from 'actions'
import { INTEGER_BOUNDARY } from 'misc/constants'

const additional = {
  from: String(viewerId)
}

beforeEach(() => {
  const random = vi.spyOn(Math, 'random')

  for (const randomId of [123, -456, 789]) {
    random.mockReturnValueOnce(
      (randomId + INTEGER_BOUNDARY + 0.5) / (INTEGER_BOUNDARY * 2 + 1)
    )
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

function deferred<T>() {
  let resolve!: (value: T) => void

  const promise = new Promise<T>((res) => {
    resolve = res
  })

  return { promise, resolve }
}

function mockSend(cmid: number, messageId: number) {
  const response = deferred<{ cmid: number, message_id: number }>()

  apiFetch.mockReturnValueOnce(response.promise)

  return async () => {
    response.resolve({ cmid, message_id: messageId })
    await response.promise
  }
}

function expectSend(
  invocation: number,
  peerId: Peer.Id,
  randomId: number,
  text: string,
  attachment = '',
  forward?: MessagesForward
) {
  expect(apiFetch).toHaveBeenCalledTimes(invocation)
  expect(apiFetch).toHaveBeenNthCalledWith(invocation, 'messages.send', {
    peer_id: peerId,
    random_id: randomId,
    message: text,
    attachment,
    forward: forward && JSON.stringify(forward)
  })
}

test('sending a message with the API response arriving first', async () => {
  const previous = createMessage(chatId, 10, viewerId)
  const convo = seedLoadedConvo(chatId, previous)
  const completeSend = mockSend(11, 101)

  sendMessage(chatId, 'hi', {})

  expectSend(1, chatId, 123, 'hi')

  const pending = convo.pendingMessages[0]!

  expect(pending).toMatchObject({
    kind: 'Pending',
    peerId: chatId,
    authorId: viewerId,
    randomId: 123,
    cmid: undefined,
    isOut: true,
    text: 'hi',
    attaches: {},
    isFailed: false
  })
  expect(useConvosStore().sendMessageLock.has(chatId)).toBe(true)

  // The API confirms the message, but it remains pending
  // until the corresponding engine event arrives.
  await completeSend()

  expect(convo.pendingMessages).toEqual([pending])
  expect(pending.cmid).toBe(11)
  expect(Convo.lastMessage(convo)).toEqual(previous)
  expect(useConvosStore().sendMessageLock.has(chatId)).toBe(false)

  await handleEngineUpdates([
    [10004, 11, 8227, 101, chatId, timestamp + 11, 'hi', additional, {}, 123, 101, 0]
  ])

  expect(convo.pendingMessages).toEqual([])
  expect(convo.history).toEqual([
    History.toItem(previous.cmid, previous),
    History.toItem(Message.resolveCmid(11), createMessage(chatId, 11, viewerId, {
      text: 'hi',
      randomId: 123
    }))
  ])
  expect(convo.inReadBy).toBe(11)
  expect(convo.outReadBy).toBe(10)
  expect(convo.minorSortId).toBe(101)
})

test('sending multiple messages sequentially', async () => {
  const previous = createMessage(chatId, 10, viewerId)
  const convo = seedLoadedConvo(chatId, previous)

  const completeFirst = mockSend(11, 101)
  const completeSecond = mockSend(12, 102)
  const completeThird = mockSend(13, 103)

  sendMessage(chatId, '1', {})
  sendMessage(chatId, '2', {})
  sendMessage(chatId, '3', {})

  expectSend(1, chatId, 123, '1')
  expect(convo.pendingMessages.map((message) => message.text)).toEqual([
    '1', '2', '3'
  ])

  // The first message arrives through the engine before the API response.
  await handleEngineUpdates([
    [10004, 11, 8227, 101, chatId, timestamp + 11, '1', additional, {}, 123, 101, 0]
  ])

  expect(convo.pendingMessages.map((message) => message.text)).toEqual(['2', '3'])
  expect(apiFetch).toHaveBeenCalledTimes(1)
  expect(useConvosStore().sendMessageLock.has(chatId)).toBe(true)

  // Only the API response allows the second request to start.
  await completeFirst()

  expectSend(2, chatId, -456, '2')

  // The second API response arrives before its engine event.
  await completeSecond()

  expectSend(3, chatId, 789, '3')
  expect(convo.pendingMessages[0]!.cmid).toBe(12)

  await handleEngineUpdates([
    [10004, 12, 8227, 102, chatId, timestamp + 13, '2', additional, {}, -456, 102, 0]
  ])

  await handleEngineUpdates([
    [10004, 13, 8227, 103, chatId, timestamp + 13, '3', additional, {}, 789, 103, 0]
  ])

  expect(convo.pendingMessages).toEqual([])
  expect(useConvosStore().sendMessageLock.has(chatId)).toBe(true)

  await completeThird()

  expect(useConvosStore().sendMessageLock.has(chatId)).toBe(false)
  expect(convo.history).toEqual([
    History.toItem(previous.cmid, previous),
    History.toItem(Message.resolveCmid(11), createMessage(chatId, 11, viewerId, {
      text: '1',
      randomId: 123
    })),
    History.toItem(Message.resolveCmid(12), createMessage(chatId, 12, viewerId, {
      text: '2',
      randomId: -456,
      sentAt: (timestamp + 13) * 1000
    })),
    History.toItem(Message.resolveCmid(13), createMessage(chatId, 13, viewerId, {
      text: '3',
      randomId: 789
    }))
  ])
  expect(convo.inReadBy).toBe(13)
  expect(convo.outReadBy).toBe(10)
  expect(convo.minorSortId).toBe(103)
})

test('sending messages in different convos concurrently', async () => {
  const anotherChatId = Peer.resolveRealId(2, 'Chat')

  const firstConvo = seedLoadedConvo(chatId)
  const secondConvo = seedLoadedConvo(anotherChatId)

  const completeFirst = mockSend(11, 101)
  const completeSecond = mockSend(11, 102)

  sendMessage(chatId, '1', {})

  expectSend(1, chatId, 123, '1')

  await handleEngineUpdates([
    [10004, 11, 8227, 101, chatId, timestamp + 11, '1', additional, {}, 123, 101, 0]
  ])

  // Start sending in another convo while the first API request is unresolved.
  sendMessage(anotherChatId, '2', {})

  expectSend(2, anotherChatId, -456, '2')
  expect(useConvosStore().sendMessageLock).toEqual(new Set([
    chatId, anotherChatId
  ]))

  await completeFirst()

  expect(useConvosStore().sendMessageLock).toEqual(new Set([anotherChatId]))

  await handleEngineUpdates([
    [10004, 11, 8195, 102, anotherChatId, timestamp + 13, '2', additional, {}, -456, 102, 0]
  ])

  await completeSecond()

  expect(useConvosStore().sendMessageLock.size).toBe(0)
  expect(firstConvo.pendingMessages).toEqual([])
  expect(secondConvo.pendingMessages).toEqual([])
  expect(Convo.lastMessage(firstConvo)).toEqual(createMessage(chatId, 11, viewerId, {
    text: '1',
    randomId: 123
  }))
  expect(Convo.lastMessage(secondConvo)).toEqual(createMessage(anotherChatId, 11, viewerId, {
    text: '2',
    randomId: -456,
    sentAt: (timestamp + 13) * 1000
  }))
})

test('retrying a failed message', async () => {
  const convo = seedLoadedConvo(chatId)

  vi.spyOn(console, 'warn').mockImplementation(() => { /* noop */ })

  apiFetch.mockRejectedValueOnce({
    kind: 'NetworkError',
    reason: 'TypeError: Failed to fetch'
  })

  sendMessage(chatId, '1', {})

  expectSend(1, chatId, 123, '1')

  await Promise.resolve()

  const pending = convo.pendingMessages[0]!

  expect(pending.isFailed).toBe(true)
  expect(pending.cmid).toBeUndefined()
  expect(useConvosStore().sendMessageLock.has(chatId)).toBe(false)

  const completeSend = mockSend(11, 101)

  retryPendingMessage(convo, pending)

  expectSend(2, chatId, 123, '1')
  expect(pending.isFailed).toBe(false)

  await completeSend()

  await handleEngineUpdates([
    [10004, 11, 8195, 101, chatId, timestamp + 11, '1', additional, {}, 123, 101, 0]
  ])

  expect(convo.pendingMessages).toEqual([])
  expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, viewerId, {
    text: '1',
    randomId: 123
  }))
})

test('sending a photo', async () => {
  const convo = seedLoadedConvo(chatId)
  const photo = createPhoto(1, viewerId)
  const completeSend = mockSend(11, 101)

  sendMessage(chatId, '', {
    media: [photo.model]
  })

  expectSend(1, chatId, 123, '', `photo${viewerId}_1_key`)
  expect(convo.pendingMessages[0]!.attaches).toEqual({
    media: [photo.model]
  })

  await completeSend()

  mockOutgoingDiffContent(chatId, 11, {
    random_id: 123,
    attachments: [photo.api]
  })

  await handleEngineUpdates([
    [10004, 11, 8227, 101, chatId, timestamp + 11, '', additional, {
      attach1: `${viewerId}_1`,
      attach1_type: 'photo'
    }, 123, 101, 0]
  ])

  expectDiffContent(chatId, 11)
  expect(convo.pendingMessages).toEqual([])
  expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, viewerId, {
    text: '',
    randomId: 123,
    attaches: {
      media: [photo.model]
    }
  }))
})

test('replying to a message with a photo', async () => {
  const photo = createPhoto(1, viewerId)
  const previous = createMessage(chatId, 10, viewerId, {
    text: '',
    attaches: {
      media: [photo.model]
    }
  })

  const convo = seedLoadedConvo(chatId, previous)
  const reply = Message.toForeign(previous)
  const completeSend = mockSend(11, 101)

  sendMessage(chatId, 'hi', {}, reply)

  expectSend(1, chatId, 123, 'hi', '', {
    peer_id: chatId,
    cmids: [10],
    is_reply: true
  })
  expect(convo.pendingMessages[0]!.replyMessage).toEqual(reply)

  await completeSend()

  await handleEngineUpdates([
    [10004, 11, 2105379, 101, chatId, timestamp + 11, 'hi', additional,
      { fwd: '0_0', reply: '{"conversation_message_id":10}' }, 123, 101, 0]
  ])

  expect(convo.pendingMessages).toEqual([])
  expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, viewerId, {
    text: 'hi',
    randomId: 123,
    replyMessage: Message.toForeign(previous, Message.resolveCmid(11))
  }))
})

test('sending a reply with a photo attached', async () => {
  const previous = createMessage(chatId, 10, viewerId, {
    text: '3'
  })

  const convo = seedLoadedConvo(chatId, previous)
  const photo = createPhoto(1, viewerId)
  const reply = Message.toForeign(previous)
  const completeSend = mockSend(11, 101)

  const diffContent = deferred<unknown[]>()

  apiFetchParallel.mockReturnValueOnce(diffContent.promise)

  sendMessage(chatId, 'hi', {
    media: [photo.model]
  }, reply)

  expectSend(1, chatId, 123, 'hi', `photo${viewerId}_1_key`, {
    peer_id: chatId,
    cmids: [10],
    is_reply: true
  })

  // The engine event arrives while messages.send is still unresolved.
  const processingUpdate = handleEngineUpdates([
    [10004, 11, 2105379, 101, chatId, timestamp + 11, 'hi', additional, {
      attach1: `${viewerId}_1`,
      attach1_type: 'photo',
      fwd: '0_0',
      reply: '{"conversation_message_id":10}'
    }, 123, 101, 0]
  ])

  expectDiffContent(chatId, 11)

  // messages.send completes before getDiffContent does.
  await completeSend()

  expect(convo.pendingMessages[0]!.cmid).toBe(11)

  diffContent.resolve([
    {
      items: [{
        peer_id: chatId,
        requested_messages: [{
          id: 101,
          conversation_message_id: 11,
          peer_id: chatId,
          from_id: viewerId,
          date: timestamp + 11,
          text: 'hi',
          out: 1,
          random_id: 123,
          is_mentioned_user: false,
          version: 1,
          attachments: [photo.api],
          reply_message: {
            conversation_message_id: 10,
            peer_id: chatId,
            date: timestamp + 10,
            from_id: viewerId,
            text: '3'
          }
        }]
      }]
    },
    null, null, null
  ])

  await processingUpdate

  expect(convo.pendingMessages).toEqual([])
  expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, viewerId, {
    text: 'hi',
    randomId: 123,
    attaches: {
      media: [photo.model]
    },
    replyMessage: Message.toForeign(previous, Message.resolveCmid(11))
  }))
})

test('forwarding a message', async () => {
  const photo = createPhoto(1, viewerId)
  const previous = createMessage(chatId, 10, viewerId, {
    text: '',
    attaches: {
      media: [photo.model]
    }
  })

  const convo = seedLoadedConvo(chatId, previous)
  const forwarded = Message.toForeign(previous)
  const completeSend = mockSend(11, 101)

  sendMessage(chatId, '', {}, undefined, [forwarded])

  expectSend(1, chatId, 123, '', '', {
    peer_id: chatId,
    cmids: [10],
    is_reply: false
  })
  expect(convo.pendingMessages[0]!.forwardedMessages).toEqual([forwarded])

  await completeSend()

  mockOutgoingDiffContent(chatId, 11, {
    random_id: 123,
    fwd_messages: [{
      conversation_message_id: 10,
      peer_id: chatId,
      date: timestamp + 10,
      from_id: viewerId,
      text: '',
      attachments: [photo.api]
    }]
  })

  await handleEngineUpdates([
    [10004, 11, 8227, 101, chatId, timestamp + 11, '', additional, { fwd: '0_0' }, 123, 101, 0]
  ])

  expectDiffContent(chatId, 11)
  expect(convo.pendingMessages).toEqual([])
  expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, viewerId, {
    text: '',
    randomId: 123,
    forwardedMessages: [
      Message.toForeign(previous, Message.resolveCmid(11))
    ]
  }))
})
