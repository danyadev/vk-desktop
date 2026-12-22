import { BaseImage } from 'services/contracts/api/objects/BaseImage'
import { DocsDoc } from 'services/contracts/api/objects/DocsDoc'
import {
  MessagesMessageAttachment,
  MessagesMessageAttachmentWall,
  MessagesMessageAttachmentWallComment
} from 'services/contracts/api/objects/MessagesMessageAttachment'
import { PhotosPhoto } from 'services/contracts/api/objects/PhotosPhoto'
import { PhotosPhotoSize } from 'services/contracts/api/objects/PhotosPhotoSize'
import { VideoVideo } from 'services/contracts/api/objects/VideoVideo'
import * as Attach from 'model/Attach'
import * as Peer from 'model/Peer'
import { insertPeers } from 'actions'
import { isNonEmptyArray } from 'misc/utils'

export function fromApiAttaches(
  apiAttaches: MessagesMessageAttachment[],
  wasVoiceMessageListened: boolean
): Attach.Attaches {
  const attaches: Attach.Attaches = {}

  const addUnknown = (attach: MessagesMessageAttachment) => {
    const unknown = {
      kind: 'Unknown' as const,
      type: attach.type,
      raw: attach
    }
    attaches.unknown = [...(attaches.unknown ?? []), unknown]
  }

  for (const apiAttach of apiAttaches) {
    switch (apiAttach.type) {
      case 'sticker': {
        if (!apiAttach.sticker?.sticker_id || !apiAttach.sticker.product_id) {
          addUnknown(apiAttach)
          break
        }

        attaches.sticker = {
          kind: 'Sticker',
          id: apiAttach.sticker.sticker_id,
          packId: apiAttach.sticker.product_id,
          images: fromApiImageList(apiAttach.sticker.images ?? []),
          imagesWithBackground: fromApiImageList(apiAttach.sticker.images_with_background ?? [])
        }
        break
      }

      case 'audio_message': {
        if (!apiAttach.audio_message) {
          addUnknown(apiAttach)
          break
        }

        attaches.voice = {
          kind: 'Voice',
          id: apiAttach.audio_message.id,
          ownerId: Peer.resolveOwnerId(apiAttach.audio_message.owner_id),
          accessKey: apiAttach.audio_message.access_key,
          linkMp3: apiAttach.audio_message.link_mp3,
          linkOgg: apiAttach.audio_message.link_ogg,
          duration: apiAttach.audio_message.duration,
          waveform: apiAttach.audio_message.waveform,
          wasListened: wasVoiceMessageListened,
          transcript: apiAttach.audio_message.transcript?.trim() ?? '',
          transcriptState: apiAttach.audio_message.transcript_state ?? 'not_started'
        }
        break
      }

      case 'photo': {
        const photo = apiAttach.photo && fromApiAttachPhoto(apiAttach.photo)
        if (!photo) {
          addUnknown(apiAttach)
          break
        }

        attaches.media = [...(attaches.media ?? []), photo]
        break
      }

      case 'video': {
        const video = apiAttach.video && fromApiAttachVideo(apiAttach.video)
        if (!video) {
          addUnknown(apiAttach)
          break
        }

        attaches.media = [...(attaches.media ?? []), video]
        break
      }

      case 'doc': {
        const gif = apiAttach.doc && fromApiAttachGif(apiAttach.doc)
        if (!gif) {
          addUnknown(apiAttach)
          break
        }

        attaches.media = [...(attaches.media ?? []), gif]
        break
      }

      case 'link': {
        if (!apiAttach.link) {
          addUnknown(apiAttach)
          break
        }

        const link: Attach.Link = {
          kind: 'Link',
          url: apiAttach.link.url,
          title: apiAttach.link.title || apiAttach.link.description || '',
          caption: apiAttach.link.caption || apiAttach.link.url,
          imageSizes: apiAttach.link.photo?.sizes
            ? fromApiImageSizes(apiAttach.link.photo.sizes)
            : undefined
        }

        attaches.links = [...(attaches.links ?? []), link]
        break
      }

      case 'wall': {
        const wall = apiAttach.wall && fromApiAttachWall(apiAttach.wall)
        if (!wall) {
          addUnknown(apiAttach)
          break
        }

        attaches.wall = wall
        break
      }

      case 'wall_reply': {
        const wallReply = apiAttach.wall_reply && fromApiAttachWallReply(apiAttach.wall_reply)
        if (!wallReply) {
          addUnknown(apiAttach)
          break
        }

        attaches.wallReply = wallReply
        break
      }

      default: {
        addUnknown(apiAttach)
        break
      }
    }
  }

  return attaches
}

function fromApiAttachWall(apiWall: MessagesMessageAttachmentWall): Attach.Wall | undefined {
  const rawOwnerId = apiWall.owner_id ?? apiWall.to_id

  if (!apiWall.id || !rawOwnerId || !apiWall.from_id) {
    return
  }

  if (apiWall.from) {
    insertPeers(
      'first_name' in apiWall.from
        ? { profiles: [apiWall.from] }
        : { groups: [apiWall.from] }
    )
  }

  return {
    kind: 'Wall',
    id: apiWall.id,
    ownerId: Peer.resolveOwnerId(rawOwnerId),
    authorId: Peer.resolveOwnerId(apiWall.from_id),
    accessKey: apiWall.access_key,
    createdAt: (apiWall.date ?? 0) * 1000,
    text: apiWall.text ?? '',
    attaches: fromApiAttaches(apiWall.attachments ?? [], true),
    isDeleted: !!apiWall.is_deleted,
    donutPlaceholder: apiWall.donut?.placeholder?.text,
    repost: apiWall.copy_history?.[0]
      ? fromApiAttachWall(apiWall.copy_history[0])
      : undefined
  }
}

function fromApiAttachWallReply(
  apiWallReply: MessagesMessageAttachmentWallComment
): Attach.WallReply | undefined {
  const { id, from_id: authorId, owner_id: wallOwnerId, post_id: wallPostId } = apiWallReply

  if (!id || !authorId || !wallOwnerId || !wallPostId) {
    return
  }

  return {
    kind: 'WallReply',
    id,
    ownerId: Peer.resolveOwnerId(wallOwnerId),
    postId: wallPostId,
    authorId: Peer.resolveOwnerId(authorId),
    createdAt: apiWallReply.date * 1000,
    text: apiWallReply.text ?? '',
    attaches: fromApiAttaches(apiWallReply.attachments ?? [], true),
    isDeleted: !!apiWallReply.deleted,
    donutPlaceholder: apiWallReply.donut?.placeholder?.text
  }
}

export function fromApiAttachPhoto(apiPhoto: PhotosPhoto): Attach.Photo | undefined {
  const sizes = fromApiImageSizes(apiPhoto.sizes ?? [])
  const image =
    apiPhoto.orig_photo ??
    Attach.largestImage(Attach.imagesByType(sizes, Attach.PHOTO_PROPORTIONAL_SIZES)) ??
    Attach.largestImage([...sizes.values()])

  if (!image) {
    return
  }

  return {
    kind: 'Photo',
    id: apiPhoto.id,
    ownerId: Peer.resolveOwnerId(apiPhoto.owner_id),
    accessKey: apiPhoto.access_key,
    image,
    sizes
  }
}

function fromApiAttachVideo(apiVideo: VideoVideo): Attach.Video | undefined {
  if (!apiVideo.id || !apiVideo.owner_id) {
    return
  }

  const { restriction } = apiVideo
  const canShowPreview =
    !restriction ||
    restriction.can_preview === 1 ||
    restriction.blur === 1

  const images = (canShowPreview ? apiVideo.image ?? [] : []).map((image) => ({
    url: image.url,
    width: image.width,
    height: image.height,
    isPadded: image.with_padding === 1
  }))

  const firstFrame = canShowPreview
    ? fromApiImageList(apiVideo.first_frame ?? [])
    : undefined

  const dimensions =
    Attach.largestImage(images.filter((image) => !image.isPadded)) ??
    Attach.largestImage(images) ??
    Attach.largestImage(firstFrame ?? []) ??
    (apiVideo.width && apiVideo.height
      ? { width: apiVideo.width, height: apiVideo.height }
      : undefined)

  return {
    kind: 'Video',
    id: apiVideo.id,
    ownerId: Peer.resolveOwnerId(apiVideo.owner_id),
    accessKey: apiVideo.access_key,
    title: apiVideo.title ?? restriction?.title ?? '',
    duration: apiVideo.duration ?? 0,
    cover: isNonEmptyArray(images) ? images : undefined,
    firstFrame,
    width: dimensions?.width ?? 640,
    height: dimensions?.height ?? 360,
    playerUrl: apiVideo.player,
    restriction: restriction && {
      title: restriction.title,
      text: restriction.text,
      canPlay: restriction.can_play === 1,
      canPreview: restriction.can_preview === 1,
      blur: restriction.blur === 1,
      iconName: restriction.icon_name,
      playButtonTitle: restriction.button?.action === 'play'
        ? restriction.button.title
        : undefined
    }
  }
}

function fromApiAttachGif(apiDoc: DocsDoc): Attach.Gif | undefined {
  if (apiDoc.type !== 3) {
    return
  }

  const previewSizes = fromApiImageSizes(
    apiDoc.preview?.photo?.sizes?.map(({ type, src, width, height }) => ({
      type,
      url: src,
      width,
      height
    })) ?? []
  )

  const video = apiDoc.preview?.video
  if (!video?.src && !apiDoc.url) {
    return
  }

  const dimensions =
    video ??
    Attach.largestImage(Attach.imagesByType(previewSizes, Attach.DOC_PROPORTIONAL_SIZES)) ??
    Attach.largestImage([...previewSizes.values()])

  return {
    kind: 'Gif',
    id: apiDoc.id,
    ownerId: Peer.resolveOwnerId(apiDoc.owner_id, true),
    accessKey: apiDoc.access_key,
    title: apiDoc.title,
    size: apiDoc.size,
    url: apiDoc.url,
    videoUrl: video?.src,
    previewSizes,
    width: dimensions?.width ?? 320,
    height: dimensions?.height ?? 240
  }
}

function fromApiImageList(apiImages: BaseImage[]): Attach.ImageList | undefined {
  const images = apiImages.map((image) => ({
    url: image.url,
    width: image.width,
    height: image.height
  }))

  if (!isNonEmptyArray(images)) {
    return undefined
  }

  return images
}

function fromApiImageSizes(apiImageSizes: PhotosPhotoSize[]): Attach.ImageSizes {
  const sizes: Attach.ImageSizes = new Map()

  for (const size of apiImageSizes) {
    sizes.set(size.type as Attach.ImageSize, size)
  }

  return sizes
}
