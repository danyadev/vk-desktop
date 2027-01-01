import { useServices } from 'services'
import { MessagesForward } from 'services/contracts/api/objects/MessagesForward'
import * as Attach from 'model/Attach'
import * as Convo from 'model/Convo'
import * as Message from 'model/Message'
import * as Peer from 'model/Peer'
import { useConvosStore } from 'store/convos'
import { useViewer } from 'hooks'
import { NonEmptyArray, random } from 'misc/utils'
import { INTEGER_BOUNDARY } from 'misc/constants'

export function sendMessage(
  peerId: Peer.Id,
  text: string,
  attaches: Attach.Attaches,
  replyMessage?: Message.Foreign,
  forwardedMessages?: NonEmptyArray<Message.Foreign>
) {
  const { convos } = useConvosStore()
  const convo = convos.get(peerId)
  if (!convo) {
    throw new Error('[sendMessage] convo is missing')
  }

  const pendingMessage = toPendingMessage(convo, text, attaches, replyMessage, forwardedMessages)
  convo.pendingMessages.push(pendingMessage)
  sendNextPendingMessage(convo)
}

export function retryPendingMessage(convo: Convo.Convo, message: Message.Pending) {
  message.isFailed = false
  sendNextPendingMessage(convo)
}

export function retryAllPendingMessages(convo: Convo.Convo) {
  for (const message of convo.pendingMessages) {
    message.isFailed = false
  }
  sendNextPendingMessage(convo)
}

async function sendNextPendingMessage(convo: Convo.Convo) {
  const { api } = useServices()
  const { sendMessageLock } = useConvosStore()

  if (sendMessageLock.has(convo.id)) {
    return
  }

  const pending = convo.pendingMessages.find((pending) => !pending.isFailed && !pending.cmid)
  if (!pending) {
    return
  }

  sendMessageLock.add(convo.id)

  try {
    let forward: MessagesForward | undefined

    if (pending.replyMessage) {
      forward = {
        peer_id: pending.peerId,
        cmids: [pending.replyMessage.rootCmid],
        is_reply: true
      }
    } else if (pending.forwardedMessages) {
      forward = {
        peer_id: pending.forwardedMessages[0].rootPeerId,
        cmids: pending.forwardedMessages.map((message) => message.rootCmid),
        is_reply: false
      }
    }

    const { cmid } = await api.fetch('messages.send', {
      peer_id: pending.peerId,
      random_id: pending.randomId,
      message: pending.text,
      attachment: Attach.ids(pending.attaches),
      forward: forward && JSON.stringify(forward)
    })
    pending.cmid = Message.resolveCmid(cmid)
  } catch (err) {
    console.warn('[sendMessage] failed', err)
    pending.isFailed = true
  }

  sendMessageLock.delete(convo.id)
  sendNextPendingMessage(convo)
}

function toPendingMessage(
  convo: Convo.Convo,
  text: string,
  attaches: Attach.Attaches,
  replyMessage: Message.Foreign | undefined,
  forwardedMessages: NonEmptyArray<Message.Foreign> | undefined
): Message.Pending {
  const viewer = useViewer()

  let randomId: number
  do {
    randomId = random(-INTEGER_BOUNDARY, INTEGER_BOUNDARY)
  } while (convo.pendingMessages.some((message) => message.randomId === randomId))

  return {
    kind: 'Pending',
    peerId: convo.id,
    cmid: undefined,
    randomId,
    authorId: viewer.id,
    isOut: true,
    sentAt: Date.now(),
    editedAt: undefined,
    text,
    attaches,
    replyMessage,
    forwardedMessages,
    isFailed: false
  }
}
