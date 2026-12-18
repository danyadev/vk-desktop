import { computed, shallowRef } from 'vue'
import { createSingletonHook } from 'misc/utils'

export const useColumnsLayout = createSingletonHook(() => {
  const oneColumnQuery = window.matchMedia('(width < 500px)')
  const compactTwoColumnQuery = window.matchMedia('(width <= 700px)')

  const isOneColumn = shallowRef(oneColumnQuery.matches)
  const isCompactTwoColumn = shallowRef(compactTwoColumnQuery.matches)

  oneColumnQuery.addEventListener('change', ({ matches }) => {
    isOneColumn.value = matches
  })

  compactTwoColumnQuery.addEventListener('change', ({ matches }) => {
    isCompactTwoColumn.value = matches
  })

  return computed(() => {
    if (isOneColumn.value) {
      return 'single'
    }
    if (isCompactTwoColumn.value) {
      return 'compact'
    }
    return 'dual'
  })
})
