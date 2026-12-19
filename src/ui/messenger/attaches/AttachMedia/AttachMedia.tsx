import { computed, defineComponent } from 'vue'
import * as Attach from 'model/Attach'
import { useGlobalModal, usePixelDensity } from 'hooks'
import { NonEmptyArray } from 'misc/utils'
import { AttachGif } from './AttachGif'
import { generateMediaLayout, MediaLayoutItem } from './generateMediaLayout'
import { AttachVideo } from 'ui/messenger/attaches/AttachMedia/AttachVideo'
import { Image } from 'ui/ui/Image/Image'
import './AttachMedia.css'

type Props = {
  media: NonEmptyArray<Attach.Media>
}

export const AttachMedia = defineComponent<Props>((props) => {
  const pixelDensity = usePixelDensity()
  const { photoViewerModal } = useGlobalModal()
  const layout = computed(() => generateMediaLayout(props.media, pixelDensity.value))

  const renderItem = ({
    media,
    width,
    height,
    preferredWidth,
    estimatedSize
  }: MediaLayoutItem) => {
    const image = Attach.selectMediaImage(media, estimatedSize)
    const preview = Attach.selectMediaImage(media, { width: 75, height: 75 })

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
            class="AttachMedia__item AttachMedia__photo"
            style={style}
            onClick={() => photoViewerModal.open({ url: media.image.url })}
          >
            <Image
              class="AttachMedia__content"
              src={image?.url ?? media.image.url}
              previewSrc={preview?.url}
              width={width}
              height={height}
              withoutBorder
            />
          </div>
        )

      case 'Video':
        return (
          <AttachVideo
            key={Attach.id(media)}
            video={media}
            imageUrl={image?.url}
            previewUrl={preview?.url}
            width={width}
            height={height}
            isOnlyMedia={props.media.length === 1}
            style={style}
          />
        )

      case 'Gif':
        return (
          <AttachGif
            key={Attach.id(media)}
            gif={media}
            imageUrl={image?.url}
            previewUrl={preview?.url}
            width={width}
            height={height}
            isOnlyMedia={props.media.length === 1}
            style={style}
          />
        )
    }
  }

  return () => (
    <div class="AttachMedia">
      {layout.value.map(({ items, maxHeight }) => (
        <div class="AttachMedia__row" style={{ maxHeight: `${maxHeight}px` }}>
          {items.map(renderItem)}
        </div>
      ))}
    </div>
  )
}, {
  props: ['media']
})
