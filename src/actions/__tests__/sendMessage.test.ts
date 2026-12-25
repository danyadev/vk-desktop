import {
  apiFetch,
  apiFetchParallel,
  chatId,
  createDiffContentResponse,
  createMessage,
  createPhoto,
  expectDiffContent,
  seedLoadedConvo,
  timestamp,
  viewerId
} from './testUtils'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { MessagesSendResponse } from 'services/contracts/api/methods/Messages.ts'
import * as Convo from 'model/Convo'
import * as History from 'model/History'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { handleEngineUpdates, retryPendingMessage, sendMessage } from 'actions'
import * as Utils from 'misc/utils'

beforeEach(() => {
  vi.spyOn(Utils, 'random')
    .mockReturnValueOnce(123)
    .mockReturnValueOnce(-456)
    .mockReturnValueOnce(789)
})

afterEach(() => {
  vi.restoreAllMocks()
})

function deferred<T>() {
  let resolve!: (value: T) => void

  const promise = new Promise<T>((res) => {
    resolve = res
  })

  return {
    promise,
    resolve: async (value: T) => {
      resolve(value)
      await promise
    }
  }
}

function deferSend() {
  const response = deferred<MessagesSendResponse>()
  apiFetch.mockReturnValueOnce(response.promise)
  return response.resolve
}

describe('Message lifecycle', () => {
  test('sending a message', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const outgoing = createMessage(chatId, 11, viewerId, {
      text: 'hi',
      randomId: 123
    })
    const convo = seedLoadedConvo(chatId, previous)

    const resolveSend = deferSend()
    sendMessage(chatId, 'hi', {})

    expect(convo.pendingMessages).toEqual([{
      kind: 'Pending',
      peerId: chatId,
      cmid: undefined,
      randomId: 123,
      authorId: viewerId,
      isOut: true,
      sentAt: expect.any(Number) as number,
      editedAt: undefined,
      text: 'hi',
      attaches: {},
      replyMessage: undefined,
      forwardedMessages: undefined,
      isFailed: false
    }])

    await resolveSend({ cmid: 11, message_id: 101 })

    expect(convo.pendingMessages).toMatchObject([{ cmid: 11, randomId: 123 }])
    expect(Convo.lastMessage(convo)).toEqual(previous)

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, 'hi',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: 'hi',
      attachment: '',
      forward: undefined
    })
    expect(convo.pendingMessages).toEqual([])
    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(outgoing.cmid, outgoing)
    ])
  })

  test('sending multiple messages sequentially', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const first = createMessage(chatId, 11, viewerId, { text: '1', randomId: 123 })
    const second = createMessage(chatId, 12, viewerId, {
      text: '2',
      randomId: -456,
      sentAt: (timestamp + 13) * 1000
    })
    const third = createMessage(chatId, 13, viewerId, { text: '3', randomId: 789 })
    const convo = seedLoadedConvo(chatId, previous)

    const resolveFirstSend = deferSend()
    const resolveSecondSend = deferSend()
    const resolveThirdSend = deferSend()

    // Queueing three messages while the first request is in progress
    sendMessage(chatId, '1', {})
    sendMessage(chatId, '2', {})
    sendMessage(chatId, '3', {})

    expect(apiFetch).toHaveBeenCalledTimes(1)
    expect(convo.pendingMessages.map((message) => message.randomId))
      .toEqual([123, -456, 789])

    // The first engine event confirms the message, but does not advance the send queue
    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '1',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])

    expect(apiFetch).toHaveBeenCalledTimes(1)
    expect(convo.pendingMessages.map((message) => message.randomId)).toEqual([-456, 789])

    // The API responses advance the queue
    await resolveFirstSend({ cmid: 11, message_id: 101 })

    expect(apiFetch).toHaveBeenCalledTimes(2)

    await resolveSecondSend({ cmid: 12, message_id: 102 })

    expect(apiFetch).toHaveBeenCalledTimes(3)
    expect(convo.pendingMessages).toMatchObject([
      { randomId: -456, cmid: 12 },
      { randomId: 789, cmid: undefined }
    ])

    // Receiving the remaining messages before the last request completes
    await handleEngineUpdates([
      [10004, 12, 8227, 102, chatId, timestamp + 13, '2',
        { from: String(viewerId) }, {}, -456, 102, 0]
    ])
    await handleEngineUpdates([
      [10004, 13, 8227, 103, chatId, timestamp + 13, '3',
        { from: String(viewerId) }, {}, 789, 103, 0]
    ])

    expect(convo.pendingMessages).toEqual([])

    await resolveThirdSend({ cmid: 13, message_id: 103 })

    expect(apiFetch.mock.calls).toMatchObject([
      ['messages.send', { peer_id: chatId, random_id: 123, message: '1' }],
      ['messages.send', { peer_id: chatId, random_id: -456, message: '2' }],
      ['messages.send', { peer_id: chatId, random_id: 789, message: '3' }]
    ])
    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(first.cmid, first),
      History.toItem(second.cmid, second),
      History.toItem(third.cmid, third)
    ])
  })

  test('sending messages in different convos concurrently', async () => {
    const anotherChatId = Peer.resolveRealId(2, 'Chat')

    const first = createMessage(chatId, 11, viewerId, {
      text: '1',
      randomId: 123
    })
    const second = createMessage(anotherChatId, 11, viewerId, {
      text: '2',
      randomId: -456,
      sentAt: (timestamp + 13) * 1000
    })

    const firstConvo = seedLoadedConvo(chatId)
    const secondConvo = seedLoadedConvo(anotherChatId)

    const resolveFirstSend = deferSend()
    const resolveSecondSend = deferSend()

    // Sending a message in the first convo
    sendMessage(chatId, '1', {})

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '1',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])

    // Sending in another convo before the first API response arrives
    sendMessage(anotherChatId, '2', {})

    expect(apiFetch).toHaveBeenCalledTimes(2)

    await resolveFirstSend({ cmid: 11, message_id: 101 })

    await handleEngineUpdates([
      [10004, 11, 8195, 102, anotherChatId, timestamp + 13, '2',
        { from: String(viewerId) }, {}, -456, 102, 0]
    ])

    await resolveSecondSend({ cmid: 11, message_id: 102 })

    expect(apiFetch.mock.calls).toMatchObject([
      ['messages.send', { peer_id: chatId, random_id: 123, message: '1' }],
      ['messages.send', { peer_id: anotherChatId, random_id: -456, message: '2' }]
    ])
    expect(firstConvo.pendingMessages).toEqual([])
    expect(secondConvo.pendingMessages).toEqual([])
    expect(Convo.lastMessage(firstConvo)).toEqual(first)
    expect(Convo.lastMessage(secondConvo)).toEqual(second)
  })

  test('retrying a failed message', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const outgoing = createMessage(chatId, 11, viewerId, {
      text: '1',
      randomId: 123
    })
    const convo = seedLoadedConvo(chatId, previous)

    vi.spyOn(console, 'warn').mockImplementation(() => { /* noop */ })

    const failedResponse = Promise.reject({
      kind: 'NetworkError',
      reason: 'TypeError: Failed to fetch'
    })
    apiFetch.mockReturnValueOnce(failedResponse)

    // Sending a message while disconnected
    sendMessage(chatId, '1', {})
    await failedResponse.catch(() => undefined)

    expect(convo.pendingMessages).toMatchObject([{
      cmid: undefined,
      randomId: 123,
      isFailed: true
    }])
    expect(Convo.lastMessage(convo)).toEqual(previous)

    const resolveSend = deferSend()

    // Retrying the same pending message
    retryPendingMessage(convo, convo.pendingMessages[0]!)

    expect(convo.pendingMessages).toMatchObject([{ randomId: 123, isFailed: false }])

    await resolveSend({ cmid: 11, message_id: 101 })

    expect(convo.pendingMessages).toMatchObject([{
      cmid: 11,
      randomId: 123,
      isFailed: false
    }])

    await handleEngineUpdates([
      [10004, 11, 8195, 101, chatId, timestamp + 11, '1',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])

    const request = ['messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: '1',
      attachment: '',
      forward: undefined
    }]

    expect(apiFetch.mock.calls).toEqual([request, request])
    expect(convo.pendingMessages).toEqual([])
    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(outgoing.cmid, outgoing)
    ])
  })
})

describe('Message content', () => {
  test('sending a photo', async () => {
    const photo = createPhoto(1, viewerId)
    const outgoing = createMessage(chatId, 11, viewerId, {
      text: '',
      randomId: 123,
      attaches: {
        media: [photo.model]
      }
    })
    const convo = seedLoadedConvo(chatId)

    const resolveSend = deferSend()

    sendMessage(chatId, '', { media: [photo.model] })

    expect(convo.pendingMessages).toMatchObject([{ attaches: outgoing.attaches }])

    await resolveSend({ cmid: 11, message_id: 101 })

    apiFetchParallel.mockResolvedValueOnce(createDiffContentResponse(chatId, 11, viewerId, {
      random_id: 123,
      attachments: [photo.api]
    }))

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '', { from: String(viewerId) },
        { attach1: `${viewerId}_1`, attach1_type: 'photo' }, 123, 101, 0]
    ])

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: '',
      attachment: `photo${viewerId}_1_key`,
      forward: undefined
    })
    expectDiffContent(chatId, 11)
    expect(convo.pendingMessages).toEqual([])
    expect(Convo.lastMessage(convo)).toEqual(outgoing)
  })

  test('replying to a message with a photo', async () => {
    const photo = createPhoto(1, viewerId)
    const previous = createMessage(chatId, 10, viewerId, {
      text: '',
      attaches: {
        media: [photo.model]
      }
    })
    const outgoing = createMessage(chatId, 11, viewerId, {
      text: 'hi',
      randomId: 123,
      replyMessage: Message.toForeign(previous, Message.resolveCmid(11))
    })
    const convo = seedLoadedConvo(chatId, previous)

    const resolveSend = deferSend()

    const reply = Message.toForeign(previous)

    sendMessage(chatId, 'hi', {}, reply)

    expect(convo.pendingMessages).toMatchObject([{ replyMessage: reply }])

    await resolveSend({ cmid: 11, message_id: 101 })

    await handleEngineUpdates([
      [10004, 11, 2105379, 101, chatId, timestamp + 11, 'hi', { from: String(viewerId) },
        { fwd: '0_0', reply: '{"conversation_message_id":10}' }, 123, 101, 0]
    ])

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: 'hi',
      attachment: '',
      forward: JSON.stringify({ peer_id: chatId, cmids: [10], is_reply: true })
    })
    expect(convo.pendingMessages).toEqual([])
    expect(Convo.lastMessage(convo)).toEqual(outgoing)
  })

  test('sending a reply with a photo attached', async () => {
    const photo = createPhoto(1, viewerId)
    const previous = createMessage(chatId, 10, viewerId, { text: '3' })
    const outgoing = createMessage(chatId, 11, viewerId, {
      text: 'hi',
      randomId: 123,
      attaches: {
        media: [photo.model]
      },
      replyMessage: Message.toForeign(previous, Message.resolveCmid(11))
    })
    const convo = seedLoadedConvo(chatId, previous)

    const resolveSend = deferSend()
    const diffContent = deferred<unknown[]>()
    apiFetchParallel.mockReturnValueOnce(diffContent.promise)

    const reply = Message.toForeign(previous)

    // Sending a reply with an attachment
    sendMessage(chatId, 'hi', { media: [photo.model] }, reply)

    expect(convo.pendingMessages).toMatchObject([{
      attaches: outgoing.attaches,
      replyMessage: reply
    }])

    // The engine event arrives before messages.send completes
    const processingUpdate = handleEngineUpdates([
      [10004, 11, 2105379, 101, chatId, timestamp + 11, 'hi', { from: String(viewerId) }, {
        attach1: `${viewerId}_1`,
        attach1_type: 'photo',
        fwd: '0_0',
        reply: '{"conversation_message_id":10}'
      }, 123, 101, 0]
    ])

    expectDiffContent(chatId, 11)

    // The send request completes while the message content is still being fetched
    await resolveSend({ cmid: 11, message_id: 101 })

    expect(convo.pendingMessages).toMatchObject([{ cmid: 11, randomId: 123 }])
    expect(Convo.lastMessage(convo)).toEqual(previous)

    await diffContent.resolve(createDiffContentResponse(chatId, 11, viewerId, {
      text: 'hi',
      random_id: 123,
      attachments: [photo.api],
      reply_message: {
        conversation_message_id: 10,
        peer_id: chatId,
        from_id: viewerId,
        date: timestamp + 10,
        text: '3'
      }
    }))

    await processingUpdate

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: 'hi',
      attachment: `photo${viewerId}_1_key`,
      forward: JSON.stringify({ peer_id: chatId, cmids: [10], is_reply: true })
    })
    expect(convo.pendingMessages).toEqual([])
    expect(Convo.lastMessage(convo)).toEqual(outgoing)
  })

  test('forwarding a message', async () => {
    const photo = createPhoto(1, viewerId)
    const previous = createMessage(chatId, 10, viewerId, {
      text: '',
      attaches: {
        media: [photo.model]
      }
    })
    const outgoing = createMessage(chatId, 11, viewerId, {
      text: '',
      randomId: 123,
      forwardedMessages: [Message.toForeign(previous, Message.resolveCmid(11))]
    })
    const convo = seedLoadedConvo(chatId, previous)

    const resolveSend = deferSend()

    const forwarded = Message.toForeign(previous)

    sendMessage(chatId, '', {}, undefined, [forwarded])

    expect(convo.pendingMessages).toMatchObject([{ forwardedMessages: [forwarded] }])

    await resolveSend({ cmid: 11, message_id: 101 })

    apiFetchParallel.mockResolvedValueOnce(createDiffContentResponse(chatId, 11, viewerId, {
      random_id: 123,
      fwd_messages: [{
        conversation_message_id: 10,
        peer_id: chatId,
        from_id: viewerId,
        date: timestamp + 10,
        text: '',
        attachments: [photo.api]
      }]
    }))

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '', { from: String(viewerId) },
        { fwd: '0_0' }, 123, 101, 0]
    ])

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: '',
      attachment: '',
      forward: JSON.stringify({ peer_id: chatId, cmids: [10], is_reply: false })
    })
    expectDiffContent(chatId, 11)
    expect(convo.pendingMessages).toEqual([])
    expect(Convo.lastMessage(convo)).toEqual(outgoing)
  })
})
