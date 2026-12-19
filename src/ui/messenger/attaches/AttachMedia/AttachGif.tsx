import { computed, defineComponent, shallowRef, watch } from 'vue'
import { useServices } from 'services'
import * as Attach from 'model/Attach'
import { useInView, useViewer } from 'hooks'
import { ButtonIcon } from 'ui/ui/ButtonIcon/ButtonIcon'
import { Image } from 'ui/ui/Image/Image'
import { Spinner } from 'ui/ui/Spinner/Spinner'
import { Icon24AddCircleOutline, Icon24CheckOutline, Icon24DownloadOutline, Icon24Play } from 'assets/icons'
import './AttachGif.css'

type Props = {
  gif: Attach.Gif
  imageUrl?: string
  previewUrl?: string
  width: number
  height: number
  isOnlyMedia: boolean
}

type PlaybackState = 'paused' | 'loading' | 'playing' | 'failed'

export const AttachGif = defineComponent<Props>((props) => {
  const { api, lang } = useServices()
  const viewer = useViewer()
  const { ref, inView } = useInView(0.25)
  const playbackState = shallowRef<PlaybackState>('paused')
  const useGifFile = shallowRef(false)
  const isSaving = shallowRef(false)
  const savedId = shallowRef<number>()

  const isPlaybackActive = computed(() => (
    playbackState.value === 'loading' || playbackState.value === 'playing'
  ))

  const togglePlayback = () => {
    if (playbackState.value === 'failed') {
      useGifFile.value = false
    }
    playbackState.value = isPlaybackActive.value ? 'paused' : 'loading'
  }

  const updatePlaybackState = (state: PlaybackState) => {
    if (isPlaybackActive.value) {
      playbackState.value = state
    }
  }

  const handleVideoError = () => {
    if (props.gif.url) {
      useGifFile.value = true
      playbackState.value = 'loading'
    } else {
      playbackState.value = 'failed'
    }
  }

  watch([inView, () => props.isOnlyMedia], ([visible, isOnlyMedia]) => {
    if (playbackState.value === 'failed') return

    if (visible && isOnlyMedia) {
      if (!isPlaybackActive.value) {
        playbackState.value = 'loading'
      }
    } else {
      playbackState.value = 'paused'
    }
  })

  const toggleSave = async (event: MouseEvent) => {
    event.stopPropagation()
    if (isSaving.value) return

    isSaving.value = true

    try {
      if (savedId.value !== undefined) {
        await api.fetch('docs.delete', {
          owner_id: viewer.id,
          doc_id: savedId.value
        })
        savedId.value = undefined
      } else {
        savedId.value = await api.fetch('docs.add', {
          owner_id: props.gif.ownerId,
          doc_id: props.gif.id,
          access_key: props.gif.accessKey
        })
      }
    } catch (error) {
      console.error('[AttachGif] Failed to update saved GIF', error)
    } finally {
      isSaving.value = false
    }
  }

  return () => {
    const { gif } = props
    const videoUrl = useGifFile.value ? undefined : gif.videoUrl
    const imageUrl = (isPlaybackActive.value && !videoUrl && gif.url) || props.imageUrl

    return (
      <div
        ref={ref}
        class={['AttachMedia__item AttachGif', {
          'AttachGif--playing': playbackState.value === 'playing'
        }]}
        onClick={togglePlayback}
      >
        {isPlaybackActive.value && videoUrl ? (
          <video
            class="AttachMedia__content"
            src={videoUrl}
            poster={props.imageUrl}
            muted
            autoplay
            loop
            onPlaying={() => updatePlaybackState('playing')}
            onWaiting={() => updatePlaybackState('loading')}
            onError={handleVideoError}
          />
        ) : imageUrl && (
          <Image
            class="AttachMedia__content"
            src={imageUrl}
            previewSrc={(isPlaybackActive.value && props.imageUrl) || props.previewUrl}
            width={props.width}
            height={props.height}
            fit="contain"
            withoutPreviewBlur={isPlaybackActive.value && !!props.imageUrl}
            withoutBorder
            withoutRetry
            onLoad={isPlaybackActive.value ? () => updatePlaybackState('playing') : undefined}
            onError={isPlaybackActive.value ? () => updatePlaybackState('failed') : undefined}
          />
        )}

        {playbackState.value !== 'playing' && (
          <span class="AttachMedia__play">
            {playbackState.value === 'loading'
              ? <Spinner size="regular" color="inherit" />
              : playbackState.value === 'failed'
                ? <Icon24DownloadOutline />
                : <Icon24Play />}
          </span>
        )}

        <span class="AttachMedia__meta">
          {[
            lang.usePlural('me_message_attach_gif', 1),
            formatFileSize(gif.size, lang.getLocale())
          ].join(' · ')}
        </span>

        {props.isOnlyMedia && gif.ownerId !== viewer.id && (
          <ButtonIcon
            class="AttachGif__save"
            loading={isSaving.value}
            icon={savedId.value !== undefined
              ? <Icon24CheckOutline width={20} height={20} />
              : <Icon24AddCircleOutline width={20} height={20} />}
            onClick={toggleSave}
          />
        )}
      </div>
    )
  }
}, {
  props: ['gif', 'imageUrl', 'previewUrl', 'width', 'height', 'isOnlyMedia']
})

function formatFileSize(size: number, locale: string) {
  const [value, unit] = size < 1024
    ? [size, 'byte']
    : size < 1024 ** 2
      ? [size / 1024, 'kilobyte']
      : [size / 1024 ** 2, 'megabyte']

  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    maximumFractionDigits: 1
  }).format(value).toLocaleUpperCase(locale)
}
