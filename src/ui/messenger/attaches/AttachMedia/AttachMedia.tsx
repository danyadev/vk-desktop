import { computed, defineComponent } from 'vue'
import * as Attach from 'model/Attach'
import { useGlobalModal, usePixelDensity } from 'hooks'
import { NonEmptyArray } from 'misc/utils'
import { AttachGif } from './AttachGif'
import { generateMediaLayout, MediaLayoutItem } from './generateMediaLayout'
import { Image } from 'ui/ui/Image/Image'
import { Icon24Play } from 'assets/icons'
import './AttachMedia.css'

type Props = {
  media: NonEmptyArray<Attach.Media>
}

const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  const remaining = String(seconds % 60).padStart(2, '0')
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remaining}`
    : `${minutes}:${remaining}`
}

export const AttachMedia = defineComponent<Props>((props) => {
  const pixelDensity = usePixelDensity()
  const layout = computed(() => generateMediaLayout(props.media, pixelDensity.value))
  const { photoViewerModal } = useGlobalModal()

  const renderItem = ({
    media,
    width,
    height,
    preferredWidth,
    estimatedSize
  }: MediaLayoutItem) => {
    const fit = media.kind === 'Video' ? 'cover' : 'contain'
    const image = Attach.selectMediaImage(media, estimatedSize, fit)
    const preview = Attach.selectMediaImage(media, { width: 75, height: 75 }, fit)

    const style = {
      width: `${preferredWidth}px`,
      aspectRatio: width / height,
      flexGrow: preferredWidth
    }

    switch (media.kind) {
      case 'Photo':
        return (
          <div
            key={Attach.id(media)}
            class="AttachMedia__item"
            style={style}
          >
            <Image
              class="AttachMedia__image"
              src={image?.url ?? media.image.url}
              previewSrc={preview?.url}
              width={width}
              height={height}
              onClick={() => photoViewerModal.open({ url: media.image.url })}
            />
          </div>
        )

      case 'Video':
        return (
          <a
            key={Attach.id(media)}
            class="AttachMedia__item AttachMedia__video"
            style={style}
            href={media.playerUrl ?? `https://vk.com/video${media.ownerId}_${media.id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {image && (
              <Image
                class="AttachMedia__image"
                src={image.url}
                previewSrc={preview?.url}
                width={width}
                height={height}
              />
            )}
            <span class="AttachMedia__play"><Icon24Play /></span>
            {media.duration > 0 && (
              <span class="AttachMedia__meta">{formatDuration(media.duration)}</span>
            )}
          </a>
        )

      case 'Gif':
        return (
          <AttachGif
            key={Attach.id(media)}
            gif={media}
            width={width}
            height={height}
            poster={image?.url}
            previewSrc={preview?.url}
            isOnlyMedia={props.media.length === 1}
            style={style}
          />
        )
    }
  }

  return () => (
    <div class="AttachMedia">
      {layout.value.map((row) => (
        <span class="AttachMedia__row">
          {row.map(renderItem)}
        </span>
      ))}
    </div>
  )
}, {
  props: ['media']
})
