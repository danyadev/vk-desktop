import { defineComponent, Transition } from 'vue'
import { useServices } from 'services'
import { useConvosStore } from 'store/convos'
import { ButtonText } from 'ui/ui/ButtonText/ButtonText'
import './SyncStatus.css'

type Props = {
  edge: 'top' | 'bottom'
  show?: boolean
}

export const SyncStatus = defineComponent<Props>((props) => {
  const { lang, engine } = useServices()
  const { connection } = useConvosStore()

  const onClick = () => {
    if (connection.status === 'syncFailed') {
      engine.retry()
    } else if (connection.status === 'disconnected') {
      location.reload()
    }
  }

  return () => (
    <Transition name="SyncStatus">
      {(
        connection.status === 'syncing' ||
        connection.status === 'syncFailed' ||
        connection.status === 'disconnected'
      ) && (
        <div
          class={[
            'SyncStatus',
            props.edge === 'bottom' && 'SyncStatus--bottom',
            connection.status !== 'syncing' && 'SyncStatus--failed'
          ]}
          hidden={props.show === false}
        >
          {connection.status !== 'syncing' ? (
            <>
              {connection.status === 'syncFailed'
                ? lang.use('me_sync_failed')
                : lang.use('me_sync_disconnected')}
              {' '}
              <ButtonText onClick={onClick} underlineOnFocus>
                {connection.status === 'syncFailed'
                  ? lang.use('retry_loading')
                  : lang.use('me_sync_reload_app')}
              </ButtonText>
            </>
          ) : lang.use('me_syncing')}
        </div>
      )}
    </Transition>
  )
}, {
  props: ['edge', 'show']
})
