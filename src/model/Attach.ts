import { MessagesMessageAttachmentType } from 'services/contracts/api/objects/MessagesMessageAttachment'
import * as ILang from 'services/contracts/ILang'
import * as Peer from 'model/Peer'
import { Flatten, isObject, NonEmptyArray, typeguard } from 'misc/utils'

export type Attaches = {
  sticker?: Sticker
  media?: NonEmptyArray<Media>
  links?: NonEmptyArray<Link>
  voice?: Voice
  wall?: Wall
  wallReply?: WallReply
  unknown?: NonEmptyArray<Unknown>
}

type Attach = NonNullable<Attaches[keyof Attaches]>
export type SingleAttach = Flatten<Attach>

export type Sticker = {
  kind: 'Sticker'
  id: number
  packId: number
  images?: ImageList
  imagesWithBackground?: ImageList
}

export type Photo = {
  kind: 'Photo'
  id: number
  ownerId: Peer.OwnerId
  accessKey?: string
  image: Image
  sizes: ImageSizes
}

export type Media = Photo | Video | Gif

export type Video = {
  kind: 'Video'
  id: number
  ownerId: Peer.OwnerId
  accessKey?: string
  title: string
  duration: number
  cover: VideoImageList | undefined
  firstFrame: ImageList | undefined
  width: number
  height: number
  playerUrl?: string
  restriction?: {
    title: string
    text?: string
    canPlay: boolean
    canPreview: boolean
    blur: boolean
    iconName?: string
    playButtonTitle?: string
  }
}

export type Gif = {
  kind: 'Gif'
  id: number
  ownerId: Peer.OwnerId | Peer.FakeOwnerId
  accessKey?: string
  title: string
  size: number
  url?: string
  videoUrl?: string
  previewSizes: ImageSizes
  width: number
  height: number
}

export type Link = {
  kind: 'Link'
  url: string
  title: string
  caption: string
  imageSizes?: ImageSizes
}

export type Voice = {
  kind: 'Voice'
  id: number
  ownerId: Peer.OwnerId
  accessKey: string
  linkMp3: string
  linkOgg: string
  duration: number
  waveform: number[]
  wasListened: boolean
  transcript: string
  transcriptState: 'not_started' | 'in_progress' | 'done' | 'error'
}

export type Wall = {
  kind: 'Wall'
  id: number
  ownerId: Peer.OwnerId
  authorId: Peer.OwnerId
  accessKey?: string
  createdAt: number
  text: string
  attaches: Attaches
  isDeleted: boolean
  donutPlaceholder?: string
  repost?: Wall
}

export type WallReply = {
  kind: 'WallReply'
  id: number
  ownerId: Peer.OwnerId
  postId: number
  authorId: Peer.OwnerId
  createdAt: number
  text: string
  attaches: Attaches
  isDeleted: boolean
  donutPlaceholder?: string
}

type Unknown = {
  kind: 'Unknown'
  type: MessagesMessageAttachmentType
  raw: unknown
}

type Image = {
  url: string
  width: number
  height: number
}

export type VideoImage = Image & {
  isPadded?: boolean
}

export type ImageList = NonEmptyArray<Image>
export type VideoImageList = NonEmptyArray<VideoImage>

export type PhotoImageSize =
  | 's' // вписывается в 75x75px
  | 'm' // вписывается в 130x130px
  | 'x' // вписывается в 604x604px
  | 'y' // вписывается в 807x807px
  | 'z' // вписывается в 1280x1080px
  | 'w' // вписывается в 2560x2160px
  | 'base' // максимальный размер
  | 'o' // кроп шириной до 130px
  | 'p' // кроп шириной до 200px
  | 'q' // кроп шириной до 320px
  | 'r' // кроп шириной до 510px
  | 'k' // превью ссылки 1074x480px
  | 'l' // превью ссылки 537x240px

export type DocImageSize =
  | 'd' // вписывается в 192x192px
  | 'i' // вписывается в 288x288px
  | 'x' // вписывается в 604x604px
  | 'y' // вписывается в 807x807px
  | 'z' // вписывается в 1280x1280px
  | 'o' // исходный размер превью
  | 's' // вписывается в 100x75px с возможным кропом
  | 'm' // вписывается в 130x100px с возможным кропом

export type ImageSize = PhotoImageSize | DocImageSize
export type ImageSizes = Map<ImageSize, Image>

export function kindsCount(attaches: Attaches): number {
  return Object.keys(attaches).length
}

export function count(attaches: Attaches): number {
  return Object.values(attaches).reduce((count, attach) => {
    const attachItemsLength = Array.isArray(attach) ? attach.length : 1

    return count + attachItemsLength
  }, 0)
}

export function ids(attaches: Attaches): string {
  return Object.values(attaches).flat().map(id).filter(Boolean).join(',')
}

export function id(attach: SingleAttach): string {
  const optionalAccessKey = (key?: string) => (key ? `_${key}` : '')

  switch (attach.kind) {
    case 'Photo':
      return `photo${attach.ownerId}_${attach.id}` + optionalAccessKey(attach.accessKey)
    case 'Video':
      return `video${attach.ownerId}_${attach.id}` + optionalAccessKey(attach.accessKey)
    case 'Gif':
      return `doc${attach.ownerId}_${attach.id}` + optionalAccessKey(attach.accessKey)
    case 'Wall':
      return `wall${attach.ownerId}_${attach.id}` + optionalAccessKey(attach.accessKey)
    case 'WallReply':
      return `wall_reply${attach.ownerId}_${attach.id}`
    case 'Voice':
      return `doc${attach.ownerId}_${attach.id}_${attach.accessKey}`
    case 'Link':
      return attach.url
    case 'Sticker':
      // Отправляется отдельным полем sticker_id
      break
    case 'Unknown':
      return idUnknown(attach)
  }

  return ''
}

function idUnknown({ type, raw }: Unknown): string {
  if (!isObject(raw)) return ''

  const data = (raw as Record<string, Record<string, unknown>>)[type]
  if (!isObject(data)) return ''

  const withOwner = (prefix: string) => {
    if (typeof data.owner_id !== 'number' || typeof data.id !== 'number') return ''

    const accessKey = typeof data.access_key === 'string' && data.access_key
      ? `_${data.access_key}`
      : ''

    return `${prefix}${data.owner_id}_${data.id}${accessKey}`
  }

  switch (type) {
    case 'audio':
    case 'video':
    case 'doc':
    case 'podcast':
    case 'market':
    case 'market_album':
    case 'wall_reply':
    case 'poll':
    case 'story':
    case 'narrative':
    case 'album':
    case 'question':
    case 'audio_playlist':
    case 'ugc_sticker':
    case 'article':
      return withOwner(type)

    case 'graffiti':
      return withOwner('doc')

    case 'artist':
    case 'curator':
      return (typeof data.id === 'number' || typeof data.id === 'string') && data.id !== ''
        ? `${type}${data.id}`
        : ''

    case 'event':
      return typeof data.id === 'number' ? `event${Math.abs(data.id)}` : ''

    case 'donut_link':
      return typeof data.owner_id === 'number' ? `donut_link${data.owner_id}` : ''

    case 'mini_app': {
      const { app } = data
      return isObject(app) && 'id' in app && typeof app.id === 'number'
        ? `mini_app${app.id}`
        : ''
    }

    case 'widget':
      return typeof data.id === 'number' ? `widget${data.id}` : ''

    default:
      return ''
  }
}

export function preview(attach: Attach, lang: ILang.Lang): string {
  if (Array.isArray(attach)) {
    const [firstAttach] = attach

    switch (firstAttach.kind) {
      case 'Photo':
      case 'Video':
      case 'Gif': {
        if (attach.some((item) => item.kind !== firstAttach.kind)) {
          return lang.usePlural('me_message_attach_media', attach.length)
        }

        const lowerCaseName = firstAttach.kind.toLowerCase() as Lowercase<typeof firstAttach.kind>
        return lang.usePlural(`me_message_attach_${lowerCaseName}`, attach.length)
      }

      case 'Link': {
        const lowerCaseName = firstAttach.kind.toLowerCase() as Lowercase<typeof firstAttach.kind>
        return lang.usePlural(`me_message_attach_${lowerCaseName}`, attach.length)
      }

      case 'Unknown':
        return previewUnknown(attach as NonEmptyArray<Unknown>, lang)
    }
  }

  switch (attach.kind) {
    case 'WallReply':
      return lang.use('me_message_attach_wall_reply')

    case 'Sticker':
    case 'Wall':
    case 'Voice': {
      const lowerCaseName = attach.kind.toLowerCase() as Lowercase<typeof attach.kind>
      return lang.use(`me_message_attach_${lowerCaseName}`)
    }
  }
}

function previewUnknown(unknown: NonNullable<Attaches['unknown']>, lang: ILang.Lang) {
  const firstType = unknown[0].type

  switch (firstType) {
    case 'photo':
    case 'video':
    case 'audio':
    case 'doc':
    case 'link':
      return lang.usePlural(
        `me_message_attach_${firstType}`,
        unknown.filter(({ type }) => type === firstType).length
      )

    case 'audio_message':
      return lang.use('me_message_attach_voice')

    case 'gift':
    case 'sticker':
    case 'ugc_sticker':
    case 'wall':
    case 'wall_reply':
    case 'event':
    case 'audio_playlist':
    case 'artist':
    case 'curator':
    case 'article':
    case 'poll':
    case 'story':
    case 'narrative':
    case 'graffiti':
    case 'market':
    case 'podcast':
    case 'money_request':
    case 'money_transfer':
    case 'call':
    case 'group_call_in_progress':
    case 'mini_app':
    case 'app_action':
    case 'video_message':
    case 'widget':
    case 'question':
    case 'donut_link':
      return lang.use(`me_message_attach_${firstType}`)

    case 'video_playlist':
    case 'group':
    case 'link_curator':
    case 'vkpay':
    case 'album':
    case 'market_album':
    case 'sticker_pack_preview':
      return lang.use('me_unknown_attach')

    default:
      typeguard(firstType)
      return lang.use('me_unknown_attach')
  }
}

/** Поверхностное копирование объекта вложений */
export function copy(attaches: Attaches): Attaches {
  return Object.fromEntries(
    Object.entries(attaches).map(([key, value]) => [
      key,
      Array.isArray(value) ? [...value] : value
    ])
  )
}

export function add(attaches: Attaches, attach: SingleAttach) {
  switch (attach.kind) {
    case 'Photo':
    case 'Video':
    case 'Gif':
      if (attaches.media) {
        attaches.media.push(attach)
      } else {
        attaches.media = [attach]
      }
      break

    case 'Link':
      if (attaches.links) {
        attaches.links.push(attach)
      } else {
        attaches.links = [attach]
      }
      break

    case 'Unknown':
      if (attaches.unknown) {
        attaches.unknown.push(attach)
      } else {
        attaches.unknown = [attach]
      }
      break

    case 'Sticker':
      attaches.sticker = attach
      break

    case 'Voice':
      attaches.voice = attach
      break

    case 'Wall':
      attaches.wall = attach
      break

    case 'WallReply':
      attaches.wallReply = attach
      break
  }
}

export function remove(attaches: Attaches, attach: SingleAttach) {
  switch (attach.kind) {
    case 'Photo':
    case 'Video':
    case 'Gif': {
      if (!attaches.media) {
        break
      }

      const index = attaches.media.indexOf(attach)
      if (index === -1) {
        break
      }

      if (attaches.media.length === 1) {
        delete attaches.media
      } else {
        attaches.media.splice(index, 1)
      }
      break
    }

    case 'Link': {
      if (!attaches.links) {
        break
      }

      const index = attaches.links.indexOf(attach)
      if (index === -1) {
        break
      }

      if (attaches.links.length === 1) {
        delete attaches.links
      } else {
        attaches.links.splice(index, 1)
      }
      break
    }

    case 'Unknown': {
      if (!attaches.unknown) {
        break
      }

      const index = attaches.unknown.indexOf(attach)
      if (index === -1) {
        break
      }

      if (attaches.unknown.length === 1) {
        delete attaches.unknown
      } else {
        attaches.unknown.splice(index, 1)
      }
      break
    }

    case 'WallReply': {
      if (attaches.wallReply === attach) {
        delete attaches.wallReply
      }
      break
    }

    case 'Sticker':
    case 'Voice':
    case 'Wall': {
      const name = attach.kind.toLowerCase() as Lowercase<typeof attach.kind>
      if (attaches[name] === attach) {
        delete attaches[name]
      }
      break
    }
  }
}

export const PHOTO_PROPORTIONAL_SIZES: PhotoImageSize[] = [
  'base',
  'w',
  'z',
  'y',
  'x',
  'm',
  's'
]

export const DOC_PROPORTIONAL_SIZES: DocImageSize[] = [
  'o',
  'z',
  'y',
  'x',
  'i',
  'd'
]

type ImageTargetSize =
  | number
  | { width: number, height?: number }
  | { width?: number, height: number }

export function selectImage(
  images: Image[],
  size: ImageTargetSize,
  fit: 'contain' | 'cover' = 'contain'
): Image | undefined {
  const { width = 0, height = 0 } = typeof size === 'number'
    ? { width: size, height: size }
    : size
  const candidates = images
    .filter((image) => image.width > 0 && image.height > 0)
    .map((image) => {
      const widthScale = width / image.width
      const heightScale = height / image.height
      const scale = fit === 'contain' && width && height
        ? Math.min(widthScale, heightScale)
        : Math.max(widthScale, heightScale)

      return { image, scale }
    })
    .sort((a, b) => b.scale - a.scale)

  return (
    candidates.find(({ scale }) => scale <= 1)?.image ??
    candidates.at(-1)?.image ??
    images[0]
  )
}

export function selectMediaImage(
  media: Media,
  size: ImageTargetSize,
  fit: 'contain' | 'cover' = 'contain'
): Image | undefined {
  const groups = mediaImageGroups(media)

  for (const images of groups) {
    const image = selectImage(images, size, fit)
    if (image && image.width > 0 && image.height > 0) return image
  }

  return groups.flat().find((image) => image.url)
}

function mediaImageGroups(media: Media): Image[][] {
  switch (media.kind) {
    case 'Photo':
      return [
        imagesByType(media.sizes, PHOTO_PROPORTIONAL_SIZES),
        [...media.sizes.values()]
      ]

    case 'Gif':
      return [
        imagesByType(media.previewSizes, DOC_PROPORTIONAL_SIZES),
        [...media.previewSizes.values()]
      ]

    case 'Video':
      return [
        media.cover?.filter((image) => !image.isPadded) ?? [],
        media.cover ?? [],
        media.firstFrame ?? []
      ]
  }
}

export function imagesByType(
  sizes: ImageSizes,
  sizeTypes: ImageSize[]
): Image[] {
  return sizeTypes
    .map((type) => sizes.get(type))
    .filter((image): image is Image => image !== undefined)
}

export function largestImage(images: Image[]): Image | undefined {
  return images.sort((a, b) => b.width * b.height - a.width * a.height)[0]
}
