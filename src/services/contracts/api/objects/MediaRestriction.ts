export type MediaRestriction = {
  title: string
  text?: string
  blur?: 0 | 1
  can_play?: 0 | 1
  can_preview?: 0 | 1
  icon_name?: string
  button?: {
    action?: 'play'
    title?: string
  }
}
