import { BaseImage } from 'services/contracts/api/objects/BaseImage'
import { DocsDoc } from 'services/contracts/api/objects/DocsDoc'
import { GroupsGroup } from 'services/contracts/api/objects/GroupsGroup'
import { PhotosPhoto } from 'services/contracts/api/objects/PhotosPhoto'
import { UsersUser } from 'services/contracts/api/objects/UsersUser'
import { VideoVideo, VideoVideoFull } from 'services/contracts/api/objects/VideoVideo'

export type MessagesMessageAttachment = {
  type: MessagesMessageAttachmentType
  photo?: PhotosPhoto
  audio?: unknown
  video?: VideoVideo | VideoVideoFull
  video_playlist?: unknown
  video_message?: unknown
  doc?: DocsDoc
  link?: MessagesMessageAttachmentLink
  market?: unknown
  gift?: unknown
  sticker?: MessagesMessageAttachmentsSticker
  wall?: MessagesMessageAttachmentWall
  wall_reply?: MessagesMessageAttachmentWallComment
  money_transfer?: unknown
  money_request?: unknown
  story?: unknown
  article?: unknown
  poll?: unknown
  audio_playlist?: unknown
  podcast?: unknown
  group?: unknown
  curator?: unknown
  widget?: unknown
  link_curator?: unknown
  vkpay?: unknown
  ugc_sticker?: unknown
  album?: unknown
  market_album?: unknown
  call?: unknown
  graffiti?: unknown
  audio_message?: MessagesMessageAttachmentAudioMessage
  artist?: unknown
  event?: unknown
  mini_app?: unknown
  group_call_in_progress?: unknown
  donut_link?: unknown
  narrative?: unknown
  app_action?: unknown
  question?: unknown
  sticker_pack_preview?: unknown
}

export type MessagesMessageAttachmentType =
  | 'photo'
  | 'audio'
  | 'video'
  | 'video_playlist'
  | 'video_message'
  | 'doc'
  | 'link'
  | 'market'
  | 'gift'
  | 'sticker'
  | 'wall'
  | 'wall_reply'
  | 'money_transfer'
  | 'money_request'
  | 'story'
  | 'article'
  | 'poll'
  | 'audio_playlist'
  | 'podcast'
  | 'group'
  | 'curator'
  | 'widget'
  | 'link_curator'
  | 'vkpay'
  | 'ugc_sticker'
  | 'album'
  | 'market_album'
  | 'call'
  | 'graffiti'
  | 'audio_message'
  | 'artist'
  | 'event'
  | 'mini_app'
  | 'group_call_in_progress'
  | 'donut_link'
  | 'narrative'
  | 'app_action'
  | 'question'
  | 'sticker_pack_preview'

export type MessagesMessageAttachmentGeo = {
  coordinates?: {
    latitude: number
    longitude: number
  }
  place?: {
    address?: string
    checkins?: number
    city?: string
    country?: string
    created?: number
    icon?: string
    id?: number
    latitude?: number
    longitude?: number
    title?: string
    type?: string
  }
  showmap?: number
  type?: string
}

type MessagesMessageAttachmentsSticker = {
  inner_type: 'base_sticker_new'
  sticker_id?: number
  product_id?: number
  images?: BaseImage[]
  images_with_background?: BaseImage[]
  animation_url?: string
  animations?: Array<{
    type?: 'light' | 'dark'
    url?: string
  }>
  is_allowed?: boolean
  render?: {
    id?: string
    images: BaseImage[]
    is_stub?: boolean
    is_rendering?: boolean
  }
  vmoji?: {
    character_id: string
  }
  image_config_context?: {
    config_id?: number
    version?: number
  }
}

type MessagesMessageAttachmentLink = {
  url: string
  title?: string
  description?: string
  caption?: string
  photo?: PhotosPhoto
}

type MessagesMessageAttachmentAudioMessage = {
  id: number
  owner_id: number
  access_key: string
  link_mp3: string
  link_ogg: string
  duration: number
  waveform: number[]
  transcript?: string
  /** Absent when the transcription generation haven't started */
  transcript_state?: 'in_progress' | 'done' | 'error'
}

export type MessagesMessageAttachmentWall = {
  inner_type: 'wall_wallpost'
  id?: number
  /** Айди автора стены, иногда может не приходить */
  owner_id?: number
  /** Айди автора стены, если не пришел owner_id */
  to_id?: number
  /** Айди автора поста, может отличаться от автора стены */
  from_id?: number
  from?: UsersUser | GroupsGroup
  access_key?: string
  date?: number
  text?: string
  attachments?: MessagesMessageAttachment[]
  copy_history?: MessagesMessageAttachmentWall[]
  poster?: unknown
  views?: { count: number }
  is_deleted?: boolean
  deleted_reason?: string
  deleted_details?: string
  donut?: {
    is_donut: boolean
    placeholder?: { text: string }
  }
}

export type MessagesMessageAttachmentWallComment = {
  id: number
  from_id: number
  can_edit?: 0 | 1
  can_delete?: 0 | 1
  post_id?: number
  owner_id?: number
  parents_stack?: number[]
  photo_id?: number
  video_id?: number
  date: number
  text: string
  reactions?: unknown
  attachments?: MessagesMessageAttachment[]
  attachments_meta?: unknown
  content_layout?: unknown
  donut?: {
    is_don?: boolean
    placeholder?: {
      text: string
      button: unknown
    }
  }
  likes?: unknown
  real_offset?: number
  reply_to_user?: number
  reply_to_comment?: number
  thread?: unknown
  is_from_post_author?: boolean
  deleted?: boolean
  pid?: number
  badge_id?: number
  badge_info?: unknown
  donut_badge_info?: unknown
  is_negative?: boolean
}
