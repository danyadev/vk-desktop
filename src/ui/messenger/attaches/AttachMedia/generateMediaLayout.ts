import * as Attach from 'model/Attach'

const MAX_GRID_WIDTH = 580
const MAX_GRID_HEIGHT = 600
const MAX_ITEM_HEIGHT = 500
const TARGET_ROW_HEIGHT = 220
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

export type MediaLayoutRow = {
  items: MediaLayoutItem[]
  maxHeight: number
}

export function generateMediaLayout(
  media: Attach.Media[],
  pixelDensity: number
): MediaLayoutRow[] {
  const layoutItems = media.map<LayoutItem>((item) => {
    const dimensions = item.kind === 'Photo' ? item.image : item

    return {
      media: item,
      width: dimensions.width || 320,
      height: dimensions.height || 320
    }
  })

  const rows = groupMediaIntoRows(layoutItems).map((items) => ({
    items,
    totalRatio: items.reduce((sum, item) => sum + item.width / item.height, 0),
    gapWidth: (items.length - 1) * ITEM_GAP
  }))

  const availableHeight = MAX_GRID_HEIGHT - (rows.length - 1) * ITEM_GAP

  const preferredGridWidth = Math.min(
    MAX_GRID_WIDTH,
    (availableHeight + rows.reduce((sum, row) => sum + row.gapWidth / row.totalRatio, 0)) /
    rows.reduce((sum, row) => sum + 1 / row.totalRatio, 0)
  )

  return rows.map(({ items, totalRatio, gapWidth }) => {
    const preferredHeight = Math.min(
      MAX_ITEM_HEIGHT,
      items.reduce((sum, item) => sum + item.width, 0) / totalRatio
    )

    const maxHeight = Math.max(MIN_ITEM_SIZE, preferredHeight)
    const estimatedHeight = Math.min(maxHeight, (MAX_GRID_WIDTH - gapWidth) / totalRatio)
    const layoutHeight = Math.min(
      preferredHeight,
      Math.max(MIN_ITEM_SIZE, preferredGridWidth - gapWidth) / totalRatio
    )

    return {
      maxHeight,
      items: items.map((item) => {
        const ratio = item.width / item.height

        return {
          ...item,
          preferredWidth: layoutHeight * ratio,
          estimatedSize: {
            width: Math.ceil(Math.max(MIN_ITEM_SIZE, estimatedHeight * ratio) * pixelDensity),
            height: Math.ceil(Math.max(MIN_ITEM_SIZE, estimatedHeight) * pixelDensity)
          }
        }
      })
    }
  })
}

function groupMediaIntoRows(items: LayoutItem[]) {
  const count = items.length
  const maxItemsPerRow = Math.max(4, Math.ceil(count / 4))

  const layouts = [[items]]

  for (let i = 1; i < count; i++) {
    layouts.push([
      items.slice(0, i),
      items.slice(i)
    ])

    for (let j = i + 1; j < count; j++) {
      layouts.push([
        items.slice(0, i),
        items.slice(i, j),
        items.slice(j)
      ])

      for (let k = j + 1; k < count; k++) {
        layouts.push([
          items.slice(0, i),
          items.slice(i, j),
          items.slice(j, k),
          items.slice(k)
        ])
      }
    }
  }

  return layouts
    .filter((rows) => rows.every((row) => row.length <= maxItemsPerRow))
    .reduce((best, layout) => (
      scoreLayout(layout, count) < scoreLayout(best, count) ? layout : best
    ))
}

function scoreLayout(rows: LayoutItem[][], count: number) {
  let score = 0
  let totalHeight = (rows.length - 1) * ITEM_GAP

  const targetHeight = Math.min(
    Math.max(TARGET_ROW_HEIGHT, MAX_GRID_HEIGHT / count),
    (MAX_GRID_HEIGHT - (rows.length - 1) * ITEM_GAP) / rows.length
  )

  for (const row of rows) {
    const totalRatio = row.reduce(
      (sum, item) => sum + item.width / item.height,
      0
    )

    const availableWidth = MAX_GRID_WIDTH - (row.length - 1) * ITEM_GAP
    const height = availableWidth / totalRatio

    totalHeight += height
    score += (height - targetHeight) ** 2 * row.length
  }

  return score + Math.max(0, totalHeight - MAX_GRID_HEIGHT) ** 2
}
