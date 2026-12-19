import { defineComponent, ImgHTMLAttributes, shallowRef, watch } from 'vue'
import { ClassName } from 'misc/utils'
import { ButtonIcon } from 'ui/ui/ButtonIcon/ButtonIcon'
import { Icon24DownloadOutline } from 'assets/icons'
import './Image.css'

type ImageProps = Omit<ImgHTMLAttributes, 'class'> & {
  src: string
  previewSrc?: string
  width: number
  height: number
  fit?: 'scale-down' | 'contain' | 'cover'
  withoutPreviewBlur?: boolean
  withoutBorder?: boolean
  withoutRetry?: boolean
  class?: ClassName
}

/**
 * Rich компонент картинки, улучшающий и облегчающий отрисовку
 *
 * — Добавляет прозрачный плейсхолдер, поддерживающий размер и форму картинки, пока сама картинка
 * еще загружается, не мешая видеть постепенную загрузку картинки. Это предотвращает всевозможные
 * скачки при загрузке
 *
 * — Рисует заблюренную фотографию в минимальном разрешении, выступая в качестве превью
 * пока основная более тяжелая фотография загружается. Основная картинка будет постепенно
 * рисоваться поверх заблюренной фотографии
 *
 * — Обрабатывает ошибку загрузки картинки и позволяет повторить загрузку
 */
export const Image = defineComponent<ImageProps>((props, { attrs }) => {
  const $img = shallowRef<HTMLImageElement>()
  const placeholderUrl = generateSvgPlaceholderUrl(props.width, props.height)
  const isLoaded = shallowRef(false)
  const isFailed = shallowRef(false)
  const isPreviewFailed = shallowRef(false)

  watch(() => props.src, () => {
    isLoaded.value = false
    isFailed.value = false
    isPreviewFailed.value = false
  })

  return () => (
    <div
      class={[
        'Image',
        !isLoaded.value && 'Image--loading',
        isFailed.value && !props.withoutRetry && 'Image--retryable',
        props.fit && `Image--fit-${props.fit}`,
        props.withoutPreviewBlur && 'Image--withoutPreviewBlur',
        props.withoutBorder && 'Image--withoutBorder',
        props.class
      ]}
      style={{ aspectRatio: props.width / props.height }}
      onClick={(event) => {
        if (isFailed.value && !props.withoutRetry) {
          event.stopPropagation()
          isFailed.value = false
          isPreviewFailed.value = false
        }
      }}
    >
      {!isLoaded.value && <img class="Image__placeholderImg" src={placeholderUrl} />}

      {props.previewSrc &&
        props.previewSrc !== props.src &&
        !isLoaded.value &&
        !isPreviewFailed.value && (
        <img
          class="Image__previewImg"
          src={props.previewSrc}
          // Симулируем поведение object-fit: scale-down, но с заданным нами размером
          style={props.fit === 'contain' || props.fit === 'cover'
            ? undefined
            : { maxWidth: props.width + 'px', maxHeight: props.height + 'px' }}
          loading="lazy"
          decoding="async"
          onError={() => (isPreviewFailed.value = true)}
        />
      )}

      {!isFailed.value && (
        <img
          ref={$img}
          src={props.src}
          class="Image__img"
          loading="lazy"
          decoding="async"
          onLoad={() => (isLoaded.value = true)}
          onError={() => (isFailed.value = true)}
          {...attrs}
        />
      )}

      {isFailed.value && !props.withoutRetry && (
        <ButtonIcon
          class="Image__reloadButton"
          icon={<Icon24DownloadOutline width={20} height={20} />}
        />
      )}
    </div>
  )
}, {
  props: ['src', 'previewSrc', 'width', 'height', 'fit', 'withoutPreviewBlur', 'withoutBorder', 'withoutRetry', 'class'],
  inheritAttrs: false
})

const generateSvgPlaceholderUrl = (width: number, height: number) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" />`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
