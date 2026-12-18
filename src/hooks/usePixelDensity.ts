import { shallowRef } from 'vue'
import { createSingletonHook } from 'misc/utils'

export const usePixelDensity = createSingletonHook(() => {
  const pixelDensity = shallowRef(window.devicePixelRatio)

  const observe = () => {
    const mediaQuery = window.matchMedia(`(resolution: ${pixelDensity.value}dppx)`)

    mediaQuery.addEventListener('change', () => {
      pixelDensity.value = window.devicePixelRatio
      observe()
    }, { once: true })
  }

  observe()
  return pixelDensity
})
