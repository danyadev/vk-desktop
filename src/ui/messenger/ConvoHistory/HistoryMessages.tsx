import { computed, defineComponent } from 'vue'
import { useServices } from 'services'
import * as Convo from 'model/Convo'
import * as Message from 'model/Message'
import { NonEmptyArray } from 'misc/utils'
import { isPreviousDay, isSameDay } from 'misc/dateTime'
import { MessagesStack } from 'ui/messenger/MessagesStack/MessagesStack'
import './HistoryMessages.css'

type HistoryMessagesProps = {
  convo?: Convo.Convo
  messages: Array<Message.Message | Message.Foreign>
  precedingCmid?: number
}

type HistoryBlock =
  | { kind: 'Date', date: number }
  | { kind: 'Stack', key: symbol, stack: NonEmptyArray<Message.Message | Message.Foreign> }
  | { kind: 'Unread', inReadBy: Message.Cmid | 0 }

export const HistoryMessages = defineComponent<HistoryMessagesProps>((props) => {
  const { lang } = useServices()

  const blocks = computed<HistoryBlock[]>((previousBlocks) => {
    const blocks = props.messages.reduce((blocks, message, index) => {
      const prevMessage = props.messages[index - 1]

      // It's important to not render the Unread block when we're not sure if it's the unread start.
      // Otherwise, we'll have a risk of scrolling to a wrong unread block via an anchor
      if (
        !message.isOut &&
        props.convo &&
        Message.isUnread(message, props.convo) &&
        (prevMessage?.cmid ?? props.precedingCmid ?? 0) <= props.convo.inReadBy
      ) {
        blocks.push({ kind: 'Unread', inReadBy: props.convo.inReadBy })
      }

      const prevBlock = blocks.at(-1)

      if (
        !prevBlock ||
        !prevMessage ||
        !isSameDay(new Date(prevMessage.sentAt), new Date(message.sentAt))
      ) {
        blocks.push({ kind: 'Date', date: message.sentAt })
        blocks.push({ kind: 'Stack', key: Symbol(), stack: [message] })
        return blocks
      }

      if (
        prevBlock.kind !== 'Stack' ||
        prevMessage.kind !== message.kind ||
        prevMessage.authorId !== message.authorId
      ) {
        blocks.push({ kind: 'Stack', key: Symbol(), stack: [message] })
        return blocks
      }

      prevBlock.stack.push(message)
      return blocks
    }, new Array<HistoryBlock>())

    // Preserve stack identities across changes to the rendered history window
    const previousKeys = new Map(
      previousBlocks?.flatMap((block) => (
        block.kind === 'Stack'
          ? block.stack.map((message) => [getMessageIdentity(message), block.key] as const)
          : []
      ))
    )

    const reusedKeys = new Set<symbol>()

    for (const block of blocks) {
      if (block.kind !== 'Stack') continue

      for (const message of block.stack) {
        const key = previousKeys.get(getMessageIdentity(message))

        // Each previous stack can retain its identity only once,
        // as it may have been split into multiple stacks.
        if (key && !reusedKeys.has(key)) {
          block.key = key
          reusedKeys.add(key)
          break
        }
      }
    }

    return blocks
  })

  return () => blocks.value.map((block) => {
    switch (block.kind) {
      case 'Stack':
        return <MessagesStack key={block.key} convo={props.convo} messages={block.stack} />

      case 'Date': {
        const blockDate = new Date(block.date)
        const nowDate = new Date()
        let date: string

        if (isSameDay(nowDate, blockDate)) {
          date = lang.use('date_today')
        } else if (isPreviousDay(nowDate, blockDate)) {
          date = lang.use('date_yesterday')
        } else {
          const isSameYear = nowDate.getFullYear() === blockDate.getFullYear()
          date = lang.dateTimeFormatter({
            day: 'numeric',
            month: 'long',
            year: isSameYear ? undefined : 'numeric'
          }).format(block.date)
        }

        return <div class="HistoryMessages__dateBlock" key={`date-${block.date}`}>{date}</div>
      }

      case 'Unread':
        return (
          <div class="HistoryMessages__unreadBlock" key={`unread-${block.inReadBy}`}>
            {lang.use('me_convo_unread_messages')}
          </div>
        )
    }
  })
}, {
  props: ['convo', 'messages', 'precedingCmid']
})

function getMessageIdentity(message: Message.Message | Message.Foreign) {
  switch (message.kind) {
    case 'Foreign':
      return message
    case 'Pending':
      return `pending-${message.randomId}`
    default:
      return message.cmid
  }
}
