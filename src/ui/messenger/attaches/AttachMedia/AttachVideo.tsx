import { defineComponent } from 'vue'
import { useServices } from 'services'
import * as Attach from 'model/Attach'
import { useModal } from 'hooks'
import { Modal } from 'ui/modals/parts'
import { Button } from 'ui/ui/Button/Button'
import { ButtonBase } from 'ui/ui/ButtonBase/ButtonBase'
import { Image } from 'ui/ui/Image/Image'
import {
  Icon20BlockOutline,
  Icon20LockOutline,
  Icon20RecentOutline,
  Icon24HideOutline,
  Icon24Info,
  Icon24Play,
  Icon28DeleteOutline
} from 'assets/icons'
import './AttachVideo.css'

type Props = {
  video: Attach.Video
  imageUrl?: string
  previewUrl?: string
  width: number
  height: number
  isOnlyMedia: boolean
}

export const AttachVideo = defineComponent<Props>((props) => {
  return () => {
    const { video, imageUrl, previewUrl, width, height, isOnlyMedia } = props
    const { restriction } = video
    const url = `https://vk.com/video${video.ownerId}_${video.id}` +
      (video.accessKey ? `?list=${video.accessKey}` : '')

    const image = imageUrl && (
      <Image
        class={['AttachMedia__content', restriction?.blur && 'AttachMedia__blurredImage']}
        src={imageUrl}
        previewSrc={previewUrl}
        width={width}
        height={height}
        withoutBorder
        withoutRetry
      />
    )

    if (restriction) {
      return (
        <div class="AttachMedia__item AttachVideo AttachVideo--restricted">
          {image}
          <AttachVideoRestriction
            restriction={restriction}
            url={url}
            hasImage={!!imageUrl}
            isOnlyMedia={isOnlyMedia}
          />
        </div>
      )
    }

    return (
      <ButtonBase class="AttachMedia__item AttachVideo" href={url}>
        {image}
        <span class="AttachMedia__play"><Icon24Play /></span>
        {video.duration > 0 && (
          <span class="AttachMedia__meta">
            {formatDuration(video.duration)}
          </span>
        )}
      </ButtonBase>
    )
  }
}, {
  props: ['video', 'width', 'height', 'imageUrl', 'previewUrl', 'isOnlyMedia']
})

type RestrictionProps = {
  restriction: NonNullable<Attach.Video['restriction']>
  url: string
  hasImage: boolean
  isOnlyMedia: boolean
}

const AttachVideoRestriction = defineComponent<RestrictionProps>((props) => {
  const { lang } = useServices()
  const modal = useModal()

  return () => {
    const { restriction, url, hasImage, isOnlyMedia } = props
    const Icon = getRestrictionIcon(restriction.iconName)
    const Container = isOnlyMedia ? 'div' : ButtonBase
    const playButtonTitle = restriction.canPlay
      ? restriction.playButtonTitle
      : undefined

    return (
      <>
        <Container
          class={[
            'AttachVideo__restriction',
            hasImage && 'AttachVideo__restriction--withImage'
          ]}
          onClick={isOnlyMedia ? undefined : modal.open}
        >
          <Icon width={24} height={24} />
          <span class="AttachVideo__restrictionTitle">
            {restriction.title}
          </span>
          {isOnlyMedia && restriction.text && restriction.text !== restriction.title && (
            <span class="AttachVideo__restrictionText">{restriction.text}</span>
          )}
          {isOnlyMedia && playButtonTitle && (
            <Button size="small" href={url}>{playButtonTitle}</Button>
          )}
        </Container>

        {!isOnlyMedia && (
          <Modal
            opened={modal.opened}
            onClose={modal.close}
            title={restriction.title}
            buttons={playButtonTitle
              ? [
                  <Button mode="secondary" onClick={modal.close}>
                    {lang.use('modal_cancel_label')}
                  </Button>,
                  <Button href={url} onClick={modal.close}>
                    {playButtonTitle}
                  </Button>
                ]
              : undefined}
            dialog
          >
            {restriction.text}
          </Modal>
        )}
      </>
    )
  }
}, {
  props: ['restriction', 'url', 'hasImage', 'isOnlyMedia']
})

function getRestrictionIcon(name?: string) {
  switch (name) {
    case 'lock_outline':
      return Icon20LockOutline
    case 'hide_outline':
      return Icon24HideOutline
    case 'recent_outline':
      return Icon20RecentOutline
    case 'delete_outline':
      return Icon28DeleteOutline
    case 'info_outline':
      return Icon24Info
    default:
      return Icon20BlockOutline
  }
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remaining = String(seconds % 60).padStart(2, '0')

  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remaining}`
    : `${minutes}:${remaining}`
}
