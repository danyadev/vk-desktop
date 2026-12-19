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

type Props = {
  video: Attach.Video
  width: number
  height: number
  poster?: string
  previewSrc?: string
  isOnlyMedia: boolean
}

export const AttachVideo = defineComponent<Props>((props) => {
  const { lang } = useServices()
  const restrictionModal = useModal()

  return () => {
    const { video, poster, previewSrc, width, height } = props
    const { restriction } = video
    const url = video.playerUrl ?? `https://vk.com/video${video.ownerId}_${video.id}`

    const image = poster && (
      <Image
        class={['AttachMedia__image', restriction?.blur && 'AttachMedia__image--blurred']}
        src={poster}
        previewSrc={previewSrc}
        width={width}
        height={height}
      />
    )

    if (restriction) {
      const Icon = getRestrictionIcon(restriction.iconName)
      const playButtonTitle = restriction.canPlay
        ? restriction.playButtonTitle
        : undefined

      return (
        <div class="AttachMedia__item AttachMedia__video--restricted">
          {image}

          <ButtonBase
            class={['AttachMedia__restriction', poster && 'AttachMedia__restriction--withPreview']}
            onClick={props.isOnlyMedia ? undefined : restrictionModal.open}
            Component={props.isOnlyMedia ? 'span' : 'button'}
          >
            <Icon width={24} height={24} />
            <span class="AttachMedia__restrictionTitle">
              {restriction.title}
            </span>
            {props.isOnlyMedia && restriction.text && restriction.text !== restriction.title && (
              <span class="AttachMedia__restrictionText">
                {restriction.text}
              </span>
            )}
            {props.isOnlyMedia && playButtonTitle && (
              <Button size="small" href={url}>{playButtonTitle}</Button>
            )}
          </ButtonBase>

          <Modal
            opened={restrictionModal.opened}
            onClose={restrictionModal.close}
            title={restriction.title}
            buttons={playButtonTitle
              ? [
                  <Button mode="secondary" onClick={restrictionModal.close}>
                    {lang.use('modal_cancel_label')}
                  </Button>,
                  <Button href={url} onClick={restrictionModal.close}>
                    {playButtonTitle}
                  </Button>
                ]
              : undefined}
          >
            {restriction.text}
          </Modal>
        </div>
      )
    }

    return (
      <ButtonBase class="AttachMedia__item AttachMedia__video" href={url}>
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
  props: ['video', 'width', 'height', 'poster', 'previewSrc', 'isOnlyMedia']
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
