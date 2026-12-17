import { defineComponent } from 'vue'
import { useServices } from 'services'
import { useColumnsLayout } from 'hooks'
import { SyncStatus } from 'ui/messenger/SyncStatus/SyncStatus'
import './NoConvo.css'

export const NoConvo = defineComponent(() => {
  const { lang } = useServices()
  const columnsLayout = useColumnsLayout()

  return () => (
    <div class="NoConvo">
      {columnsLayout.value === 'compact' && <SyncStatus edge="bottom" />}
      <div class="NoConvo__content">
        {lang.use('me_choose_chat_to_write')}
      </div>
    </div>
  )
})
