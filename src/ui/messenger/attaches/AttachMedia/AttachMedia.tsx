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
          <AttachVideo
            key={Attach.id(media)}
            video={media}
            width={width}
            height={height}
            poster={image?.url}
            previewSrc={preview?.url}
            isOnlyMedia={props.media.length === 1}
            style={style}
          />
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
