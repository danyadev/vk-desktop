import {
  apiFetch,
  chatId,
  createMessage,
  createPhoto,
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
import { handleEngineUpdates, retryAllPendingMessages, retryPendingMessage, sendMessage } from 'actions'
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

describe('Message sending lifecycle', () => {
  test('sending a message (api first)', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const outgoing = createMessage(chatId, 11, viewerId, { text: 'hi', randomId: 123 })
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

  test('sending a message (engine first)', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const outgoing = createMessage(chatId, 11, viewerId, { text: '1', randomId: 123 })
    const convo = seedLoadedConvo(chatId, previous)

    const resolveSend = deferSend()
    sendMessage(chatId, '1', {})

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '1',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])

    expect(convo.pendingMessages).toEqual([])
    expect(Convo.lastMessage(convo)).toEqual(outgoing)

    await resolveSend({ cmid: 11, message_id: 101 })

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: '1',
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
    const second = createMessage(chatId, 12, viewerId, { text: '2', randomId: -456 })
    const convo = seedLoadedConvo(chatId, previous)

    const resolveFirstSend = deferSend()
    const resolveSecondSend = deferSend()

    sendMessage(chatId, '1', {})
    sendMessage(chatId, '2', {})

    expect(apiFetch).toHaveBeenCalledTimes(1)
    expect(convo.pendingMessages.map((message) => message.randomId))
      .toEqual([123, -456])

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '1',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])

    // Confirming the first message doesn't advance the send queue
    expect(apiFetch).toHaveBeenCalledTimes(1)
    expect(convo.pendingMessages.map((message) => message.randomId))
      .toEqual([-456])

    // Completing the first request starts the second
    await resolveFirstSend({ cmid: 11, message_id: 101 })
    expect(apiFetch).toHaveBeenCalledTimes(2)

    await handleEngineUpdates([
      [10004, 12, 8227, 102, chatId, timestamp + 12, '2',
        { from: String(viewerId) }, {}, -456, 102, 0]
    ])
    await resolveSecondSend({ cmid: 12, message_id: 102 })

    expect(apiFetch.mock.calls).toMatchObject([
      ['messages.send', { peer_id: chatId, random_id: 123, message: '1' }],
      ['messages.send', { peer_id: chatId, random_id: -456, message: '2' }]
    ])
    expect(convo.pendingMessages).toEqual([])
    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(first.cmid, first),
      History.toItem(second.cmid, second)
    ])
  })

  test('sending messages in different convos concurrently', async () => {
    const anotherChatId = Peer.resolveRealId(2, 'Chat')
    const first = createMessage(chatId, 11, viewerId, { text: '1', randomId: 123 })
    const second = createMessage(anotherChatId, 11, viewerId, { text: '2', randomId: -456 })
    const firstConvo = seedLoadedConvo(chatId)
    const secondConvo = seedLoadedConvo(anotherChatId)

    const resolveFirstSend = deferSend()
    const resolveSecondSend = deferSend()

    sendMessage(chatId, '1', {})
    sendMessage(anotherChatId, '2', {})

    // Both requests start without waiting for each other
    expect(apiFetch).toHaveBeenCalledTimes(2)

    await Promise.all([
      resolveFirstSend({ cmid: 11, message_id: 101 }),
      resolveSecondSend({ cmid: 11, message_id: 102 })
    ])

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '1',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])
    await handleEngineUpdates([
      [10004, 11, 8195, 102, anotherChatId, timestamp + 11, '2',
        { from: String(viewerId) }, {}, -456, 102, 0]
    ])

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
    const outgoing = createMessage(chatId, 11, viewerId, { text: '1', randomId: 123 })
    const convo = seedLoadedConvo(chatId, previous)

    vi.spyOn(console, 'warn').mockImplementation(() => { /* noop */ })

    const failedResponse = Promise.reject({
      kind: 'NetworkError',
      reason: 'TypeError: Failed to fetch'
    })
    apiFetch.mockReturnValueOnce(failedResponse)

    sendMessage(chatId, '1', {})
    await failedResponse.catch(() => undefined)

    expect(convo.pendingMessages).toMatchObject([{
      cmid: undefined,
      randomId: 123,
      isFailed: true
    }])

    const resolveSend = deferSend()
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

  test('retrying multiple failed messages', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const first = createMessage(chatId, 11, viewerId, { text: '1', randomId: 123 })
    const second = createMessage(chatId, 12, viewerId, { text: '2', randomId: -456 })
    const convo = seedLoadedConvo(chatId, previous)

    vi.spyOn(console, 'warn').mockImplementation(() => { /* noop */ })

    const error = {
      kind: 'NetworkError',
      reason: 'TypeError: Failed to fetch'
    }

    const firstFailure = Promise.reject(error)
    apiFetch.mockReturnValueOnce(firstFailure)
    sendMessage(chatId, '1', {})
    await firstFailure.catch(() => undefined)

    const secondFailure = Promise.reject(error)
    apiFetch.mockReturnValueOnce(secondFailure)
    sendMessage(chatId, '2', {})
    await secondFailure.catch(() => undefined)

    expect(convo.pendingMessages).toMatchObject([
      { cmid: undefined, randomId: 123, isFailed: true },
      { cmid: undefined, randomId: -456, isFailed: true }
    ])

    const resolveFirstSend = deferSend()
    const resolveSecondSend = deferSend()
    retryAllPendingMessages(convo)

    expect(convo.pendingMessages).toMatchObject([
      { randomId: 123, isFailed: false },
      { randomId: -456, isFailed: false }
    ])
    expect(apiFetch).toHaveBeenCalledTimes(3)
    await resolveFirstSend({ cmid: 11, message_id: 101 })
    expect(apiFetch).toHaveBeenCalledTimes(4)
    await resolveSecondSend({ cmid: 12, message_id: 102 })

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId, timestamp + 11, '1',
        { from: String(viewerId) }, {}, 123, 101, 0]
    ])
    await handleEngineUpdates([
      [10004, 12, 8227, 102, chatId, timestamp + 12, '2',
        { from: String(viewerId) }, {}, -456, 102, 0]
    ])

    expect(apiFetch.mock.calls).toMatchObject([
      ['messages.send', { peer_id: chatId, random_id: 123, message: '1' }],
      ['messages.send', { peer_id: chatId, random_id: -456, message: '2' }],
      ['messages.send', { peer_id: chatId, random_id: 123, message: '1' }],
      ['messages.send', { peer_id: chatId, random_id: -456, message: '2' }]
    ])
    expect(convo.pendingMessages).toEqual([])
    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(first.cmid, first),
      History.toItem(second.cmid, second)
    ])
  })
})

describe('Message content', () => {
  test('sending a reply with an attachment', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const convo = seedLoadedConvo(chatId, previous)

    const photo = createPhoto(1, viewerId)
    const reply = Message.toForeign(previous)

    const resolveSend = deferSend()
    sendMessage(chatId, 'hi', { media: [photo.model] }, reply)

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: 'hi',
      attachment: `photo${viewerId}_1_key`,
      forward: JSON.stringify({
        peer_id: chatId,
        cmids: [10],
        is_reply: true
      })
    })

    expect(convo.pendingMessages).toMatchObject([{
      attaches: { media: [photo.model] },
      replyMessage: reply
    }])

    await resolveSend({ cmid: 11, message_id: 101 })
  })

  test('forwarding a message', async () => {
    const sourceChatId = Peer.resolveRealId(2, 'Chat')
    const original = createMessage(sourceChatId, 10, viewerId)
    const forwarded = Message.toForeign(original)
    const convo = seedLoadedConvo(chatId)

    const resolveSend = deferSend()
    sendMessage(chatId, '', {}, undefined, [forwarded])

    expect(apiFetch).toHaveBeenCalledExactlyOnceWith('messages.send', {
      peer_id: chatId,
      random_id: 123,
      message: '',
      attachment: '',
      forward: JSON.stringify({
        peer_id: sourceChatId,
        cmids: [10],
        is_reply: false
      })
    })

    expect(convo.pendingMessages).toMatchObject([{
      forwardedMessages: [forwarded]
    }])

    await resolveSend({ cmid: 11, message_id: 101 })
  })
})
