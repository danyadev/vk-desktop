import * as Attach from 'model/Attach'

const MAX_ROW_WIDTH = 580
const MAX_ITEM_HEIGHT = 500
const MIN_ITEM_SIZE = 50
const ITEM_GAP = 3

type LayoutItem = {
  media: Attach.Media
  width: number
  height: number
}

export type MediaLayoutItem = LayoutItem & {
  preferredWidth: number
  estimatedSize: { width: number, height: number }
}

export function generateMediaLayout(
  media: Attach.Media[],
  pixelDensity: number
): MediaLayoutItem[][] {
  const layoutItems = media.map<LayoutItem>((item) => {
    const dimensions = item.kind === 'Photo' ? item.image : item

    return {
      media: item,
      width: dimensions.width || 320,
      height: dimensions.height || 320
    }
  })

  return groupMediaIntoRows(layoutItems).map((row) => {
    const totalRatio = row.reduce(
      (sum, item) => sum + item.width / item.height,
      0
    )

    const availableWidth = MAX_ROW_WIDTH - (row.length - 1) * ITEM_GAP

    const estimatedHeight = Math.min(
      MAX_ITEM_HEIGHT,
      availableWidth / totalRatio
    )

    const preferredHeight = Math.min(
      MAX_ITEM_HEIGHT,
      row.reduce((sum, item) => sum + item.width, 0) / totalRatio
    )

    return row.map((item) => {
      const ratio = item.width / item.height

      return {
        ...item,
        preferredWidth: preferredHeight * ratio,
        estimatedSize: {
          width: Math.ceil(Math.max(MIN_ITEM_SIZE, estimatedHeight * ratio) * pixelDensity),
          height: Math.ceil(Math.max(MIN_ITEM_SIZE, estimatedHeight) * pixelDensity)
        }
      }
    })
  })
}

function groupMediaIntoRows(layoutItems: LayoutItem[]) {
  const count = layoutItems.length
  const preferVerticalPositioning = layoutItems.reduce(
    (ratio, item) => ratio + item.width / item.height,
    0
  ) / count > 1.2

  // [[1], ([2]), ([3])]
  // or
  // [[1, (2), (3)]]
  if (count <= 3) {
    return preferVerticalPositioning
      ? layoutItems.map((item) => [item])
      : [layoutItems]
  }

  // [[1, 2], [3, 4]]
  if (count === 4) {
    return [layoutItems.slice(0, 2), layoutItems.slice(2)]
  }

  // [[1], [2, 3], [4, 5]]
  // or
  // [[1, 2], [3, 4, 5]]
  if (count === 5) {
    return preferVerticalPositioning
      ? [layoutItems.slice(0, 1), layoutItems.slice(1, 3), layoutItems.slice(3)]
      : [layoutItems.slice(0, 2), layoutItems.slice(2)]
  }

  // [[1, 2], [3, 4], [5, 6]]
  // or
  // [[1, 2, 3], [4, 5, 6]]
  if (count === 6) {
    return preferVerticalPositioning
      ? [layoutItems.slice(0, 2), layoutItems.slice(2, 4), layoutItems.slice(4)]
      : [layoutItems.slice(0, 3), layoutItems.slice(3)]
  }

  // [[1, 2], [3, 4], [5, 6, 7]]
  if (count === 7) {
    return [layoutItems.slice(0, 2), layoutItems.slice(2, 4), layoutItems.slice(4)]
  }

  // [[1, 2], [3, 4, 5], [6, 7, 8]
  if (count === 8) {
    return [layoutItems.slice(0, 2), layoutItems.slice(2, 5), layoutItems.slice(5)]
  }

  // [[1, 2, 3], [4, 5, 6], [7, 8, 9, (10)]]
  return [layoutItems.slice(0, 3), layoutItems.slice(3, 6), layoutItems.slice(6)]
}
