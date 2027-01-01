import {
  apiFetchParallel,
  chatId,
  createApiUser,
  createDiffContentResponse,
  createMessage,
  createPhoto,
  expectDiffContent,
  seedConvo,
  timestamp,
  userId,
  viewerId
} from './testUtils'
import { describe, expect, test } from 'vitest'
import { MessagesConversation } from 'services/contracts/api/objects/MessagesConversation'
import { MessagesMessage } from 'services/contracts/api/objects/MessagesMessage'
import { MessagesMessageAttachment } from 'services/contracts/api/objects/MessagesMessageAttachment.ts'
import * as Attach from 'model/Attach'
import * as Convo from 'model/Convo'
import * as History from 'model/History'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { useConvosStore } from 'store/convos'
import { usePeersStore } from 'store/peers'
import { handleEngineUpdates } from 'actions'
import { PEER_FIELDS } from 'misc/constants'

describe('10004 - New message - Conversation handling', () => {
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

    apiFetchParallel.mockResolvedValueOnce([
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

    expect(apiFetchParallel).toHaveBeenCalledExactlyOnceWith([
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

    apiFetchParallel.mockResolvedValueOnce([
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

    expect(apiFetchParallel).toHaveBeenCalledExactlyOnceWith([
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

describe('10004 — New message — Message data sufficiency', () => {
  function seedLoadedConvo(peerId: Peer.Id, props: Partial<Convo.BaseConvo> = {}) {
    const previous = createMessage(peerId, 10, viewerId)

    usePeersStore().peers.set(userId, Peer.mock(userId))

    return seedConvo(peerId, {
      history: [History.toItem(previous.cmid, previous)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100,
      ...props
    })
  }

  function mockDiffContent(peerId: Peer.Id, props: Partial<MessagesMessage>) {
    apiFetchParallel.mockResolvedValueOnce(
      createDiffContentResponse(peerId, 11, userId, props)
    )
  }

  test('receiving a sticker inlined in an update', async () => {
    const convo = seedLoadedConvo(userId)

    const images: Attach.ImageList = [{
      url: 'https://example.com/sticker',
      width: 128,
      height: 128
    }]
    const imagesWithBackground: Attach.ImageList = [{
      url: 'https://example.com/sticker-background',
      width: 128,
      height: 128
    }]

    await handleEngineUpdates([
      [10004, 11, 33, 101, userId, timestamp + 11, '', {}, {
        attach1: '95114',
        attach1_product_id: '2035',
        attach1_type: 'sticker',
        attachments_count: '1',
        attachments: JSON.stringify([{
          type: 'sticker',
          sticker: {
            sticker_id: 95114,
            product_id: 2035,
            images,
            images_with_background: imagesWithBackground
          }
        }])
      }, 0, 101, 0]
    ])
    await handleEngineUpdates([
      [80, 3, 3, 0, 0, 2, 2, 5, 1, 1],
      [507, [14, 7, 6]]
    ])

    expect(Convo.lastMessage(convo)).toEqual(createMessage(userId, 11, userId, {
      text: '',
      attaches: {
        sticker: {
          kind: 'Sticker',
          id: 95114,
          packId: 2035,
          images,
          imagesWithBackground
        }
      }
    }))
  })

  test('receiving a voice message inlined in an update', async () => {
    const convo = seedLoadedConvo(userId)
    const waveform = [7, 8, 0, 22, 31, 10]

    await handleEngineUpdates([
      [10004, 11, 33, 101, userId, timestamp + 11, '', {}, {
        attach1: `${userId}_1`,
        attach1_type: 'doc',
        attach1_kind: 'audiomsg',
        attachments_count: '1',
        attachments: JSON.stringify([{
          type: 'audio_message',
          audio_message: {
            id: 1,
            owner_id: userId,
            access_key: 'key',
            duration: 3,
            waveform,
            link_mp3: 'https://example.com/voice.mp3',
            link_ogg: 'https://example.com/voice.ogg',
            locale: '',
            is_recognized: 0
          }
        }])
      }, 0, 101, 0]
    ])

    expect(Convo.lastMessage(convo)).toEqual(createMessage(userId, 11, userId, {
      text: '',
      attaches: {
        voice: {
          kind: 'Voice',
          id: 1,
          ownerId: userId,
          accessKey: 'key',
          duration: 3,
          waveform,
          linkMp3: 'https://example.com/voice.mp3',
          linkOgg: 'https://example.com/voice.ogg',
          wasListened: false,
          transcript: '',
          transcriptState: 'not_started'
        }
      }
    }))
  })

  test('sending a sticker reaction to a story', async () => {
    const convo = seedLoadedConvo(userId)

    const sticker = {
      sticker_id: 57183,
      product_id: 1168
    }

    const apiStory: MessagesMessageAttachment = {
      type: 'story',
      story: {
        id: 456311229,
        owner_id: userId,
        type: 'video'
      }
    }

    mockDiffContent(userId, {
      from_id: viewerId,
      out: 1,
      attachments: [
        {
          type: 'sticker',
          sticker: {
            ...sticker,
            inner_type: 'base_sticker_new',
            is_allowed: false
          }
        },
        apiStory
      ]
    })

    await handleEngineUpdates([
      [10004, 11, 3, 101, userId, timestamp + 11, '', {}, {
        attach1: String(sticker.sticker_id),
        attach1_product_id: String(sticker.product_id),
        attach1_type: 'sticker',
        attach2: `${userId}_456311229`,
        attach2_type: 'story',
        attachments_count: '2',
        attachments: JSON.stringify([{
          type: 'sticker',
          sticker: {
            ...sticker,
            images: [{
              url: 'https://example.com/sticker',
              width: 128,
              height: 128
            }],
            images_with_background: [{
              url: 'https://example.com/sticker-background',
              width: 128,
              height: 128
            }]
          }
        }])
      }, 0, 101, 0]
    ])

    expectDiffContent(userId, 11)

    expect(Convo.lastMessage(convo)).toEqual(createMessage(userId, 11, viewerId, {
      text: '',
      attaches: {
        sticker: {
          kind: 'Sticker',
          id: sticker.sticker_id,
          packId: sticker.product_id
        },
        unknown: [{
          kind: 'Unknown',
          type: 'story',
          raw: apiStory
        }]
      }
    }))
  })

  test('receiving a photo', async () => {
    const convo = seedLoadedConvo(userId)
    const photo = createPhoto(1)

    mockDiffContent(userId, { attachments: [photo.api] })

    await handleEngineUpdates([
      [10004, 11, 33, 101, userId, timestamp + 11, '', {},
        { attach1_type: 'photo', attach1: `${userId}_1` }, 0, 101, 0]
    ])

    expectDiffContent(userId, 11)
    expect(Convo.lastMessage(convo)).toEqual(createMessage(userId, 11, userId, {
      text: '',
      attaches: {
        media: [photo.model]
      }
    }))
  })

  test('receiving a reply to a cached message', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const convo = seedLoadedConvo(chatId, {
      history: [
        History.toGap(1, 9),
        History.toItem(previous.cmid, previous)
      ]
    })

    await handleEngineUpdates([
      [12, chatId, 17408],
      [10004, 11, 2629633, 101, chatId, timestamp + 11, 'Message 11',
        { from: String(userId), marked_users: [[1, [viewerId]]] },
        { fwd: '0_0', reply: '{"conversation_message_id":10}' }, 0, 101, 0]
    ])
    await handleEngineUpdates([
      [80, 3, 3, 0, 0, 2, 2, 5, 1, 1],
      [507, [13, 1, 1], [14, 9, 8]]
    ])

    expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, userId, {
      replyMessage: {
        ...Message.toForeign(previous),
        rootCmid: Message.resolveCmid(11)
      },
      hasMentioned: true
    }))
  })

  test('receiving a reply to an uncached message', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const convo = seedLoadedConvo(chatId, {
      history: [
        History.toGap(1, 9),
        History.toItem(previous.cmid, previous)
      ]
    })

    mockDiffContent(chatId, {
      text: 'Message 11',
      reply_message: {
        conversation_message_id: 5,
        peer_id: chatId,
        from_id: viewerId,
        date: timestamp + 5,
        text: 'Message 5'
      }
    })

    await handleEngineUpdates([
      [10004, 11, 2629633, 101, chatId, timestamp + 11, 'Message 11',
        { from: String(userId), marked_users: [[1, [viewerId]]] },
        { fwd: '0_0', reply: '{"conversation_message_id":5}' }, 0, 101, 0]
    ])

    expectDiffContent(chatId, 11)
    expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, userId, {
      replyMessage: {
        ...Message.toForeign(createMessage(chatId, 5, viewerId)),
        rootCmid: Message.resolveCmid(11)
      },
      hasMentioned: true
    }))
  })

  test('receiving a reply to a cached message with a photo attached', async () => {
    const previous = createMessage(chatId, 10, userId)
    const photo = createPhoto(1)

    const convo = seedLoadedConvo(chatId, {
      history: [History.toItem(previous.cmid, previous)]
    })

    mockDiffContent(chatId, {
      attachments: [photo.api],
      reply_message: {
        conversation_message_id: 10,
        peer_id: chatId,
        from_id: userId,
        date: timestamp + 10,
        text: 'Message 10'
      }
    })

    await handleEngineUpdates([
      [10004, 11, 2629633, 101, chatId, timestamp + 11, '', { from: String(userId) }, {
        attach1: `${userId}_1`,
        attach1_type: 'photo',
        fwd: '0_0',
        reply: '{"conversation_message_id":10}'
      }, 0, 101, 0]
    ])

    expectDiffContent(chatId, 11)
    expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, userId, {
      text: '',
      attaches: {
        media: [photo.model]
      },
      replyMessage: {
        ...Message.toForeign(previous),
        rootCmid: Message.resolveCmid(11)
      }
    }))
  })

  test('receiving a forwarded message', async () => {
    const convo = seedLoadedConvo(chatId)

    mockDiffContent(chatId, {
      fwd_messages: [{
        conversation_message_id: 5,
        peer_id: chatId,
        from_id: viewerId,
        date: timestamp + 5,
        text: 'Message 5'
      }]
    })

    await handleEngineUpdates([
      [10004, 11, 532481, 101, chatId, timestamp + 11, '',
        { from: String(userId) }, { fwd: '0_0' }, 123, 101, 0]
    ])

    expectDiffContent(chatId, 11)
    expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, userId, {
      text: '',
      forwardedMessages: [{
        ...Message.toForeign(createMessage(chatId, 5, viewerId)),
        rootCmid: Message.resolveCmid(11)
      }]
    }))
  })

  test('replying to a cached reply', async () => {
    const original = createMessage(chatId, 5, viewerId)
    const previous = createMessage(chatId, 10, viewerId, {
      replyMessage: Message.toForeign(original, Message.resolveCmid(10))
    })

    const convo = seedLoadedConvo(chatId, {
      history: [
        History.toGap(1, 9),
        History.toItem(previous.cmid, previous)
      ]
    })

    await handleEngineUpdates([
      [10004, 11, 2105379, 101, chatId, timestamp + 11, 'Message 11', { from: String(viewerId) },
        { fwd: '0_0', reply: '{"conversation_message_id":10}' }, 0, 101, 0]
    ])

    const message = Convo.lastMessage(convo) as Message.Normal
    expect(message).toEqual(createMessage(chatId, 11, viewerId, {
      replyMessage: {
        ...Message.toForeign(previous, Message.resolveCmid(11)),
        replyMessage: Message.toForeign(original, Message.resolveCmid(11))
      }
    }))
    expect(message.replyMessage?.cmid).toBe(10)
    expect(message.replyMessage?.rootCmid).toBe(11)
    expect(message.replyMessage?.replyMessage?.cmid).toBe(5)
    expect(message.replyMessage?.replyMessage?.rootCmid).toBe(11)
  })

  test('replying to a cached forwarded message', async () => {
    const original = createMessage(chatId, 9, viewerId)
    const previous = createMessage(chatId, 10, viewerId, {
      forwardedMessages: [Message.toForeign(original, Message.resolveCmid(10))]
    })

    const convo = seedLoadedConvo(chatId, {
      history: [
        History.toItem(original.cmid, original),
        History.toItem(previous.cmid, previous)
      ]
    })

    await handleEngineUpdates([
      [10004, 11, 2105379, 101, chatId, timestamp + 11, 'Message 11',
        { from: String(viewerId) },
        { fwd: '0_0', reply: '{"conversation_message_id":10}' }, 0, 101, 0]
    ])

    const message = Convo.lastMessage(convo) as Message.Normal
    expect(message).toEqual(createMessage(chatId, 11, viewerId, {
      replyMessage: {
        ...Message.toForeign(previous, Message.resolveCmid(11)),
        forwardedMessages: [Message.toForeign(original, Message.resolveCmid(11))]
      }
    }))
    expect(message.replyMessage?.cmid).toBe(10)
    expect(message.replyMessage?.rootCmid).toBe(11)
    expect(message.replyMessage?.forwardedMessages?.[0]?.cmid).toBe(9)
    expect(message.replyMessage?.forwardedMessages?.[0]?.rootCmid).toBe(11)
  })
})

describe('10005 — Message edited', () => {
  test('editing a message', async () => {
    const message = createMessage(chatId, 11, viewerId, { text: '1', randomId: 123 })
    const convo = seedConvo(chatId, {
      history: [History.toItem(message.cmid, message)],
      inReadBy: message.cmid,
      outReadBy: Message.resolveCmid(10),
      minorSortId: 101
    })

    await handleEngineUpdates([
      [10005, 11, 8227, chatId, timestamp + 11, '2',
        { from: String(viewerId) }, {}, 123, 101, timestamp + 22]
    ])

    expect(convo.history).toEqual([
      History.toItem(message.cmid, {
        ...message,
        text: '2',
        editedAt: (timestamp + 22) * 1000
      })
    ])
    expect(convo.inReadBy).toBe(11)
    expect(convo.outReadBy).toBe(10)
    expect(convo.unreadCount).toBe(0)
    expect(convo.minorSortId).toBe(101)
  })

  test('editing an uncached message', async () => {
    const previous = createMessage(viewerId, 10, viewerId)
    const convo = seedConvo(viewerId, {
      history: [History.toGap(1, 9), History.toItem(previous.cmid, previous)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })

    // Editing an old message in favorites with a photo attached
    await handleEngineUpdates([
      [10005, 5, 0, viewerId, timestamp + 5, 'oh', {},
        { attach1: `${viewerId}_1`, attach1_type: 'photo' }, 0, 95, timestamp + 20]
    ])

    expect(convo.history).toEqual([
      History.toGap(1, 9),
      History.toItem(previous.cmid, previous)
    ])
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(10)
    expect(convo.unreadCount).toBe(0)
    expect(convo.minorSortId).toBe(100)
  })

  test('adding an attachment to a message', async () => {
    const message = createMessage(chatId, 11, viewerId, {
      text: '2',
      randomId: 123,
      editedAt: (timestamp + 22) * 1000
    })
    const convo = seedConvo(chatId, {
      history: [History.toItem(message.cmid, message)],
      inReadBy: message.cmid,
      outReadBy: Message.resolveCmid(10),
      minorSortId: 101
    })
    const photo = createPhoto(1, viewerId)

    apiFetchParallel.mockResolvedValueOnce(
      createDiffContentResponse(chatId, 11, viewerId, {
        text: '2',
        random_id: 123,
        update_time: timestamp + 39,
        attachments: [photo.api]
      })
    )

    await handleEngineUpdates([
      [10005, 11, 8227, chatId, timestamp + 11, '2', { from: String(viewerId) },
        { attach1: `${viewerId}_1`, attach1_type: 'photo' }, 123, 101, timestamp + 39]
    ])

    expectDiffContent(chatId, message.cmid)
    expect(convo.history).toEqual([
      History.toItem(message.cmid, {
        ...message,
        editedAt: (timestamp + 39) * 1000,
        attaches: { media: [photo.model] }
      })
    ])
    expect(convo.inReadBy).toBe(11)
    expect(convo.outReadBy).toBe(10)
    expect(convo.unreadCount).toBe(0)
    expect(convo.minorSortId).toBe(101)
  })

  test('editing a message with a cached reply', async () => {
    const previous = createMessage(chatId, 10, viewerId, { text: 'whats up' })
    const message = createMessage(chatId, 11, viewerId, {
      text: 'hi',
      randomId: -123,
      replyMessage: Message.toForeign(previous, Message.resolveCmid(11))
    })
    const convo = seedConvo(chatId, {
      history: [
        History.toItem(previous.cmid, previous),
        History.toItem(message.cmid, message)
      ],
      inReadBy: message.cmid,
      outReadBy: previous.cmid,
      minorSortId: 101
    })

    apiFetchParallel.mockResolvedValueOnce(
      createDiffContentResponse(chatId, 11, viewerId, {
        text: 'not hi',
        random_id: -123,
        update_time: timestamp + 86,
        reply_message: {
          conversation_message_id: 10,
          peer_id: chatId,
          from_id: viewerId,
          date: timestamp + 10,
          text: 'whats up'
        }
      })
    )

    // Unlike 10004, the edit event contains fwd but lacks the reply CMID,
    // so we still have to make an api request
    await handleEngineUpdates([
      [10005, 11, 2105379, chatId, timestamp + 11, 'not hi',
        { from: String(viewerId) }, { fwd: '0_0' }, -123, 101, timestamp + 86]
    ])

    expectDiffContent(chatId, message.cmid)
    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(message.cmid, {
        ...message,
        text: 'not hi',
        editedAt: (timestamp + 86) * 1000
      })
    ])
    expect(convo.inReadBy).toBe(11)
    expect(convo.outReadBy).toBe(10)
    expect(convo.unreadCount).toBe(0)
    expect(convo.minorSortId).toBe(101)
  })

  test('adding and removing an unread mention', async () => {
    usePeersStore().peers.set(userId, Peer.mock(userId))

    const previous = createMessage(chatId, 10, viewerId)
    const convo = seedConvo(chatId, {
      history: [History.toItem(previous.cmid, previous)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })
    const mentionText = `[id${viewerId}|@tsx]`
    const message = createMessage(chatId, 11, userId, {
      text: mentionText,
      randomId: 123,
      hasMentioned: true
    })

    // Receiving a message with a mention
    await handleEngineUpdates([
      [12, chatId, 17408],
      [10004, 11, 532481, 101, chatId, timestamp + 11, mentionText,
        { from: String(userId), marked_users: [[1, [viewerId]]] }, {}, 123, 101, 0]
    ])
    await handleEngineUpdates([
      [80, 6, 5, 0, 0, 6, 2, 5, 1, 1],
      [507, [14, 6, 5], [13, 1, 1]]
    ])

    expect(Convo.lastMessage(convo)).toEqual(message)
    expect(convo.mentionedCmids).toEqual(new Set([11]))

    // Removing the mention
    await handleEngineUpdates([
      [10, chatId, 17408],
      [10005, 11, 532481, chatId, timestamp + 11, 'huh',
        { from: String(userId) }, {}, 123, 101, timestamp + 18]
    ])

    expect(Convo.lastMessage(convo)).toEqual({
      ...message,
      text: 'huh',
      editedAt: (timestamp + 18) * 1000,
      hasMentioned: false
    })
    expect(convo.mentionedCmids.size).toBe(0)
    expect(convo.unreadCount).toBe(1)

    // Adding the mention back
    await handleEngineUpdates([
      [12, chatId, 17408],
      [10005, 11, 532481, chatId, timestamp + 11, mentionText,
        { from: String(userId), marked_users: [[1, [viewerId]]] }, {}, 123, 101, timestamp + 24]
    ])

    expect(convo.history).toEqual([
      History.toItem(previous.cmid, previous),
      History.toItem(message.cmid, {
        ...message,
        editedAt: (timestamp + 24) * 1000
      })
    ])
    expect(convo.mentionedCmids).toEqual(new Set([11]))
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(11)
    expect(convo.unreadCount).toBe(1)
    expect(convo.minorSortId).toBe(101)
  })

  test('adding and removing an unread mention through a reply', async () => {
    usePeersStore().peers.set(userId, Peer.mock(userId))

    const previous = createMessage(chatId, 10, viewerId, { text: 'previous' })
    const convo = seedConvo(chatId, {
      history: [History.toGap(1, 10)],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })

    apiFetchParallel.mockResolvedValueOnce(
      createDiffContentResponse(chatId, 11, userId, {
        text: 'hi',
        is_mentioned_user: false,
        reply_message: {
          conversation_message_id: 10,
          peer_id: chatId,
          from_id: viewerId,
          date: timestamp + 10,
          text: 'previous'
        }
      })
    )

    // Receiving a reply to an uncached message. Engine marks a mention, while API doesn't
    await handleEngineUpdates([
      [12, chatId, 17408],
      [10004, 11, 2629633, 101, chatId, timestamp + 11, 'hi',
        { from: String(userId), marked_users: [[1, [viewerId]]] },
        { fwd: '0_0', reply: '{"conversation_message_id":10}' }, 123, 101, 0]
    ])

    expectDiffContent(chatId, 11)
    expect(Convo.lastMessage(convo)).toEqual(createMessage(chatId, 11, userId, {
      text: 'hi',
      replyMessage: Message.toForeign(previous, Message.resolveCmid(11)),
      hasMentioned: true
    }))
    expect(convo.mentionedCmids).toEqual(new Set([11]))

    // Removing the reply
    await handleEngineUpdates([
      [10, chatId, 17408],
      [10005, 11, 2629633, chatId, timestamp + 11, 'hi',
        { from: String(userId) }, {}, 123, 101, timestamp + 82]
    ])

    expect(convo.history).toEqual([
      History.toGap(1, 10),
      History.toItem(11, createMessage(chatId, 11, userId, {
        text: 'hi',
        randomId: 123,
        editedAt: (timestamp + 82) * 1000
      }))
    ])
    expect(convo.mentionedCmids.size).toBe(0)
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(11)
    expect(convo.unreadCount).toBe(1)
    expect(convo.minorSortId).toBe(101)
  })

  test('adding and removing an unread mention in an uncached message', async () => {
    usePeersStore().peers.set(userId, Peer.mock(userId))

    const last = createMessage(chatId, 14, userId, { text: '3' })
    const convo = seedConvo(chatId, {
      history: [History.toGap(1, 13), History.toItem(last.cmid, last)],
      inReadBy: Message.resolveCmid(10),
      outReadBy: last.cmid,
      unreadCount: 4,
      minorSortId: 104
    })

    // Adding a mention
    await handleEngineUpdates([
      [12, chatId, 17408],
      [10005, 12, 532481, chatId, timestamp + 12, `1 [id${viewerId}|@tsx]`,
        { from: String(userId), marked_users: [[1, [viewerId]]] },
        {}, -123, 102, timestamp + 51]
    ])

    expect(convo.mentionedCmids).toEqual(new Set([12]))

    // Removing the mention
    await handleEngineUpdates([
      [10, chatId, 17408],
      [10005, 12, 532481, chatId, timestamp + 12, '1',
        { from: String(userId) }, {}, -123, 102, timestamp + 62]
    ])

    expect(convo.mentionedCmids.size).toBe(0)
    expect(convo.history).toEqual([
      History.toGap(1, 13),
      History.toItem(last.cmid, last)
    ])
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(14)
    expect(convo.unreadCount).toBe(4)
    expect(convo.minorSortId).toBe(104)
  })
})

describe('Incomplete message updates', () => {
  test('sending, updating, editing and deleting a message while disconnected', async () => {
    const previous = createMessage(chatId, 10, viewerId)
    const convo = seedConvo(chatId, {
      history: [
        History.toGap(1, 9),
        History.toItem(previous.cmid, previous)
      ],
      inReadBy: previous.cmid,
      outReadBy: previous.cmid,
      minorSortId: 100
    })

    const apiConvo: MessagesConversation = {
      peer: { id: chatId, type: 'chat' },
      sort_id: { major_id: 0, minor_id: 100 },
      last_message_id: 100,
      last_conversation_message_id: 10,
      in_read: 100,
      out_read: 100,
      in_read_cmid: 10,
      out_read_cmid: 10,
      can_write: { allowed: true },
      version: 1,
      chat_settings: {
        title: 'Test Chat',
        owner_id: viewerId,
        state: 'in',
        acl: {
          can_change_info: true,
          can_change_invite_link: true,
          can_change_pin: true,
          can_invite: true,
          can_promote_users: true,
          can_see_invite_link: true,
          can_moderate: true,
          can_copy_chat: false,
          can_call: true,
          can_use_mass_mentions: true,
          can_forward_messages: true
        }
      }
    }

    const apiMessage: MessagesMessage = {
      id: 100,
      conversation_message_id: 10,
      peer_id: chatId,
      from_id: viewerId,
      date: timestamp + 10,
      text: 'Message 10',
      out: 1,
      random_id: 0,
      is_mentioned_user: false,
      version: 1
    }

    apiFetchParallel.mockResolvedValueOnce([
      null,
      {
        count: 1,
        items: [apiConvo],
        last_messages: [apiMessage],
        profiles: [createApiUser(viewerId)]
      },
      null,
      null
    ])

    await handleEngineUpdates([
      [10004, 11, 8227, 101, chatId],
      [10018, 11, 8227, chatId],
      [10005, 11, 8227, chatId],
      [10002, 11, 131200, chatId, 101],
      [21, chatId, 100],
      [602, chatId, 0]
    ])

    expect(apiFetchParallel).toHaveBeenCalledExactlyOnceWith([
      0,
      ['messages.getConversationsById', {
        peer_ids: String(chatId),
        with_last_messages: 1,
        extended: 1,
        fields: PEER_FIELDS
      }],
      0,
      0
    ], { retries: Infinity })

    expect(convo.history).toEqual([
      History.toGap(1, 9),
      History.toItem(previous.cmid, previous)
    ])
    expect(convo.inReadBy).toBe(10)
    expect(convo.outReadBy).toBe(10)
    expect(convo.unreadCount).toBe(0)
    expect(convo.minorSortId).toBe(100)
  })
})
