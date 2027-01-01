import { MessagesKeyboard } from 'services/contracts/api/objects/MessagesKeyboard'
import { MessagesMessageAction } from 'services/contracts/api/objects/MessagesMessage'
import { MessagesMessageAttachmentType } from 'services/contracts/api/objects/MessagesMessageAttachment'

export const VERSION = 21

export enum FailReason {
  RETRIEVE_KEY_ERROR,
  SYNC_ERROR,
  INVALIDATE_CACHE,
  OTHER
}

export class ResyncInvalidateCacheError {}

export type Response =
  | { ts: number, pts: number, updates: Update[] }
  // ts слишком маленький (отстал на 256+ событий) или слишком большой
  | { failed: 1, ts: number }
  // Протух key, нужно получить новый через messages.getLongPollServer
  | { failed: 2, error: string }
  // Указана неверная версия движка
  | { failed: 4, min_version: number, max_version: number }

export type Update =
  | Update10002
  | Update10003
  | Update10004
  | Update10005
  | Update10006
  | Update10007
  | Update10
  | Update12
  | Update10013
  | Update10018
  | Update10019
  | Update20
  | Update21
  | Update52
  | Update63
  | Update64
  | Update65
  | Update66
  | Update67
  | Update68
  | Update80
  | Update114
  | Update507
  | Update602
  | IncompleteUpdate

type IncompleteUpdate =
  | IncompleteUpdate10004
  | IncompleteUpdate10005
  | IncompleteUpdate10018

export type MessageUpdate =
  | Update10003Restore
  | Update10004
  | Update10005
  | Update10018

// Изменение флагов сообщения
export type Update10002 = [
  type: 10002,
  cmid: number,
  flags: number,
  peerId: number,
  messageId: number
]

// Сброс флагов сообщения
type Update10003 = [
  type: 10003,
  cmid: number,
  flags: number,
  // По неведомой причине айди беседы может не прийти при восстановлении старых сообщений
  peerId?: number,
  messageId?: number
] | Update10003Restore

// Сброс флагов удаления сообщения
type Update10003Restore = [
  type: 10003,
  cmid: Update10004[1],
  flags: Update10004[2],
  peerId: Update10004[4],
  timestamp: Update10004[5],
  text: Update10004[6],
  additional: Update10004[7],
  attachments: Update10004[8],
  randomId: Update10004[9],
  messageId: Update10004[10],
  updateTimestampInSeconds: number
]

// Новое сообщение
type Update10004 = [
  type: 10004,
  cmid: number,
  flags: number,
  minorId: number,
  peerId: number,
  timestamp: number,
  text: string,
  additional: {
    from?: string
    title?: string
    client_platform_info?: string
    marked_users?: Array<
      // Список упомянутых пиров, включая ответ на сообщение
      | [1, number[]]
      // @online и список пиров, которые были онлайн в момент меншена
      | [1, 'online', number[]]
      // @all
      | [1, 'all']
      // Исчезающее сообщение в обычном чате
      | [2, 'all']
    >
    source_act?: MessagesMessageAction['type']
    source_mid?: string
    source_text?: string
    source_old_text?: string
    source_style?: string
    source_chat_local_id?: string
    source_message?: string
    // Приходит только при редактировании сообщения
    fwd_count?: string
    /**
     * Note: при закреплении сообщения приходит 10018 событие с этим полем, но при откреплении
     * сообщения событие на снятие этого поля не приходит (как и не сбрасывается поле в апи объекте)
     */
    pinned_at?: string
    expire_ttl?: string
    ttl?: number
    is_expired?: '1'
    is_silent?: '1'
    is_translated?: '1'
    keyboard?: MessagesKeyboard
    has_template?: '1'
    payload?: string
  },
  attachments: {
    attachments?: string
    attachments_count?: string
    attach1_kind?: string
    attach1_type?: MessagesMessageAttachmentType
    attach1?: string
    attach1_product_id?: string
    attach2_type?: MessagesMessageAttachmentType
    attach2?: string
    // JSON-строка с объектом ReplyMessageId. Не приходит при редактировании сообщения
    reply?: string
    // Обозначает наличие пересланных или ответа на сообщение
    fwd?: '0_0'
    geo?: string
  },
  randomId: number,
  messageId: number,
  updateTimestamp: 0
]

export type ReplyMessageId = {
  conversation_message_id: number
}

type IncompleteUpdate10004 = [
  type: 10004,
  cmid: Update10004[1],
  flags: Update10004[2],
  minorSortId: Update10004[3],
  peerId: Update10004[4]
]

// Редактирование сообщения
type Update10005 = [
  type: 10005,
  cmid: Update10004[1],
  flags: Update10004[2],
  peerId: Update10004[4],
  timestamp: Update10004[5],
  text: Update10004[6],
  additional: Update10004[7],
  attachments: Update10004[8],
  randomId: Update10004[9],
  messageId: Update10004[10],
  updateTimestampInSeconds: number
]

type IncompleteUpdate10005 = [
  type: 10005,
  cmid: Update10005[1],
  flags: Update10005[2],
  peerId: Update10005[3]
]

// Прочтение входящих сообщений
type Update10006 = [
  type: 10006,
  peerId: number,
  lastCmid: number,
  inUnreadCount: number,
  lastMessageId: number
]

// Прочтение исходящих сообщений
type Update10007 = [
  type: 10007,
  peerId: number,
  lastCmid: number,
  outUnreadCount: number,
  lastMessageId: number
]

// Удаление указанных флагов беседы
type Update10 = [
  type: 10,
  peerId: number,
  flags: number
]

// Добавление указанных флагов беседы
type Update12 = [
  type: 12,
  peerId: number,
  flags: number
]

// Удаление истории чата
type Update10013 = [
  type: 10013,
  peerId: number,
  lastCmid: number,
  resetMinorId: 0 | 1,
  lastMessageId: number
]

// Обновление сообщения
type Update10018 = [
  type: 10018,
  cmid: Update10004[1],
  flags: Update10004[2],
  peerId: Update10004[4],
  timestamp: Update10004[5],
  text: Update10004[6],
  additional: Update10004[7],
  attachments: Update10004[8],
  randomId: Update10004[9],
  messageId: Update10004[10],
  updateTimestampInSeconds: number
]

type IncompleteUpdate10018 = [
  type: 10018,
  cmid: Update10018[1],
  flags: Update10018[2],
  peerId: Update10018[3]
]

// Инвалидация кеша сообщения
type Update10019 = [
  type: 10019,
  conversationMessageId: number,
  peerId: number,
  messageId: number
]

// Изменился majorId
type Update20 = [
  type: 20,
  peerId: number,
  majorId: number,
  reserved: 0
]

// Изменился minorId
type Update21 = [
  type: 21,
  peerId: number,
  minorId: number
]

// Изменение состояния беседы
type Update52 = [
  type: 52,
  updateType: 3 | 4 | 5 | 6 | 7 | 8 | 9 | 33 | 35,
  peerId: number,
  extra: number
]

// Тайпинг ввода текста
type Update63 = [
  type: 63,
  peerId: number,
  typingPeerIds: number[],
  totalCount: number,
  timestamp: number
]

// Тайпинг записи голосового
type Update64 = [
  type: 64,
  peerId: number,
  typingPeerIds: number[],
  totalCount: number,
  timestamp: number
]

// Тайпинг загрузки фото
type Update65 = [
  type: 65,
  peerId: number,
  typingPeerIds: number[],
  totalCount: number,
  timestamp: number
]

// Тайпинг загрузки видео
type Update66 = [
  type: 66,
  peerId: number,
  typingPeerIds: number[],
  totalCount: number,
  timestamp: number
]

// Тайпинг загрузки файла
type Update67 = [
  type: 67,
  peerId: number,
  typingPeerIds: number[],
  totalCount: number,
  timestamp: number
]

// Тайпинг записи видеосообщения
type Update68 = [
  type: 68,
  peerId: number,
  typingPeerIds: number[],
  totalCount: number,
  timestamp: number
]

// Изменение количества непрочитанных бесед
type Update80 = [
  type: 80,
  unreadCount: number,
  unreadUnmutedCount: number,
  showOnlyUnmuted: 0 | 1,
  businessNotifyUnreadCount: number,
  headerUnreadCount: number,
  headerUnreadUnmutedCount: number,
  archiveUnreadCount: number,
  archiveUnreadUnmutedCount: number,
  archiveMentionsCount: number
]

// Изменение настроек пуш-уведомлений в беседе
type Update114 = [
  type: 114,
  data: {
    peer_id: number
    sound: 0 | 1
    disabled_until: number | null
  }
]

// Изменение количества непрочитанных бесед в папках
type Update507 = [
  type: 507,
  ...foldersCounters: Array<[
    folderId: number,
    unreadCount: number,
    unreadUnmutedCount: number
  ]>
]

// Изменение непрочитанных реакций в беседе
type Update602 = [
  type: 602,
  peerId: number,
  messagesCount: number,
  ...cmids: number[]
]

export function isIncompleteUpdate(update: Update): update is IncompleteUpdate {
  switch (update[0]) {
    case 10004:
      return update.length !== 12
    case 10005:
    case 10018:
      return update.length !== 11
    default:
      return false
  }
}
