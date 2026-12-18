import { computed, defineComponent } from 'vue'
import * as Attach from 'model/Attach'
import { usePixelDensity } from 'hooks'
import './AttachSticker.css'

type Props = {
  sticker: Attach.Sticker
}

export const AttachSticker = defineComponent<Props>((props) => {
  const pixelDensity = usePixelDensity()
  const url = computed(() => {
    const image = Attach.selectImage(
      props.sticker.imagesWithBackground ?? [],
      128 * pixelDensity.value
    )

    const fallbackWidth = pixelDensity.value > 1 ? 256 : 128
    return image?.url ?? `https://vk.com/sticker/1-${props.sticker.id}-${fallbackWidth}b`
  })

  return () => (
    <img class="AttachSticker" src={url.value} />
  )
}, {
  props: ['sticker']
})
