import { defineComponent } from 'vue'
import { useServices } from 'services'
import { Button } from 'ui/ui/Button/Button'
import { Icon16Repost } from 'assets/icons'
import './WallReplyMessage.css'

export const WallReplyMessage = defineComponent(() => {
  const { lang } = useServices()

  return () => (
    <div class="WallReplyMessage">
      <div class="WallReplyMessage__caption">
        {lang.use('me_wall_reply_caption')}
      </div>

      <div class="WallReplyMessage__header">
        <Icon16Repost
          class="WallReplyMessage__icon"
          color="var(--vkui--color_icon_secondary_alpha)"
        />
        <div class="WallReplyMessage__avatar" />
        <div class="WallReplyMessage__name">Имя Фамилия</div>
        <div class="WallReplyMessage__date">вчера в 11:21</div>
      </div>

      <span class="WallReplyMessage__text">Текст прикрепленного комментария к записи.</span>

      <Button class="WallReplyMessage__openButton" size="small" mode="outline">
        {lang.use('me_wall_reply_open_button')}
      </Button>
    </div>
  )
})
