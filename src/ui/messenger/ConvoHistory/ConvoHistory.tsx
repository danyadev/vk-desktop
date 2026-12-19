import {
  computed,
  defineComponent,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  Transition,
  watch
} from 'vue'
import { useServices } from 'services'
import * as Convo from 'model/Convo'
import * as History from 'model/History'
import * as Message from 'model/Message'
import { LoadConvoHistoryLock, useConvosStore } from 'store/convos'
import { loadConvoHistory } from 'actions'
import { useConvoSession, useIsMounted } from 'hooks'
import { getMapValueOrCompute, isNonEmptyArray, throttle } from 'misc/utils'
import { HistoryMessages } from 'ui/messenger/ConvoHistory/HistoryMessages'
import { useConvoHistoryViewport } from 'ui/messenger/ConvoHistory/useConvoHistoryViewport'
import { ConvoTyping } from 'ui/messenger/ConvoTyping/ConvoTyping'
import { ButtonIcon } from 'ui/ui/ButtonIcon/ButtonIcon'
import { Counter } from 'ui/ui/Counter/Counter'
import { IntersectionWrapper } from 'ui/ui/IntersectionWrapper/IntersectionWrapper'
import { LoadError } from 'ui/ui/LoadError/LoadError'
import { Spinner } from 'ui/ui/Spinner/Spinner'
import { Icon24ChevronDown } from 'assets/icons'
import './ConvoHistory.css'

type Props = {
  convo: Convo.Convo
}

const SHOW_HOP_NAVIGATION_THRESHOLD = 200
// Равен высоте футера чата, так как только при ее видимости браузер будет сохранять ее во вьюпорте
const PINNED_TO_BOTTOM_THRESHOLD = 32

export const ConvoHistory = defineComponent<Props>((props) => {
  const { lang } = useServices()
  const { typings, historyLoadCompleteListeners } = useConvosStore()
  const session = useConvoSession()
  const isMounted = useIsMounted()
  const { convo } = props

  const historySlice = computed(() => History.around(
    convo.history,
    session.anchorCmid,
    // При явной навигации не предпочитаем соседний слайс на границе гэпа:
    // ux будет лучше если мы покажем лоадер на весь экран вместо отображения соседних сообщений
    !session.navigationRequest
  ))

  const windowSlice = computed(() => {
    const { fromIndex, toIndex, aroundIndex } = historySlice.value
    if (aroundIndex === -1) {
      return {
        items: [],
        windowStart: undefined,
        windowEnd: undefined,
        cmidBeforeWindow: undefined,
        cmidAfterWindow: undefined
      }
    }

    const from = Math.max(fromIndex, aroundIndex - messagesWindowWingSize.value)
    const to = Math.min(toIndex, aroundIndex + messagesWindowWingSize.value + 1)
    const items = convo.history.slice(from, to) as Array<History.Item<Message.Confirmed>>
    const prevNode = convo.history[from - 1]
    const nextNode = convo.history[to]

    return {
      items,
      windowStart: items[0],
      windowEnd: items[items.length - 1],
      cmidBeforeWindow: prevNode?.kind === 'Item' ? prevNode.item.cmid : undefined,
      cmidAfterWindow: nextNode?.kind === 'Item' ? nextNode.item.cmid : undefined
    }
  })

  const $historyElement = shallowRef<HTMLElement | null>(null)
  const pinnedToBottom = shallowRef(false)
  const showHopNavigation = shallowRef(false)

  const {
    messagesWindowWingSize,
    advanceNavigationRequest,
    scrollToInitialPosition,
    findVisibleMessageRange,
    preserveMessagePosition,
    captureViewportPosition,
    restoreViewportPosition
  } = useConvoHistoryViewport(
    convo,
    session,
    $historyElement,
    computed(() => !!historySlice.value.gapAround),
    pinnedToBottom
  )

  const moveWindowSlice = (anchorCmid: Message.Cmid) => {
    session.anchorCmid = anchorCmid
    preserveMessagePosition(anchorCmid)
  }

  onMounted(() => {
    getMapValueOrCompute(historyLoadCompleteListeners, convo.id, () => new Set())
      .add(onHistoryLoadComplete)

    if (session.navigationRequest) {
      advanceNavigationRequest(true)
      return
    }

    if (session.viewportPosition) {
      restoreViewportPosition(session.viewportPosition)
    } else {
      scrollToInitialPosition(session.anchorCmid, true)
    }

    updateScrollState()
  })

  onBeforeUnmount(() => {
    historyLoadCompleteListeners.get(convo.id)?.delete(onHistoryLoadComplete)
    session.viewportPosition = captureViewportPosition()
  })

  watch(
    [() => session.navigationRequest, historySlice],
    ([request, slice], [prevRequest, prevSlice]) => {
      if (request) {
        // Выставляем instantScroll если это не шаг навигации,
        // то есть нам пришлось загрузить историю или перепрыгнуть на другой ее слайс,
        // и больше нет изначальной позиции, откуда можно применить анимацию
        advanceNavigationRequest(request === prevRequest)
        return
      }

      if (prevSlice.gapAround && !slice.gapAround) {
        // Position the viewport once history around the anchor becomes available,
        // either on initial opening or after history invalidation
        scrollToInitialPosition(session.anchorCmid, true)
      }
      if (prevRequest) {
        // In case navigation did not change scroll position, but still navigated to another slice
        updateScrollState()
      }
    },
    { flush: 'post' }
  )

  // Maintain the window around the bottom while pinned to bottom
  watch(() => !!windowSlice.value.cmidAfterWindow, () => {
    if (session.navigationRequest) {
      return
    }
    const { cmidAfterWindow, windowEnd } = windowSlice.value
    if (cmidAfterWindow && windowEnd && pinnedToBottom.value) {
      session.anchorCmid = windowEnd.item.cmid
    }
  }, { flush: 'pre' })

  const updateScrollState = () => {
    const historyElement = $historyElement.value
    if (!historyElement) return

    const distanceFromBottom =
      historyElement.scrollHeight - historyElement.scrollTop - historyElement.offsetHeight

    showHopNavigation.value = distanceFromBottom > SHOW_HOP_NAVIGATION_THRESHOLD
    pinnedToBottom.value =
      !historySlice.value.gapAfter &&
      !windowSlice.value.cmidAfterWindow &&
      distanceFromBottom < PINNED_TO_BOTTOM_THRESHOLD
  }

  const onScroll = throttle(updateScrollState, 50)

  const handleHopNavigation = () => {
    const [, lastVisibleCmid] = findVisibleMessageRange()

    if (convo.inReadBy && lastVisibleCmid && convo.inReadBy > lastVisibleCmid) {
      session.navigationRequest = { kind: 'Unread', cmid: convo.inReadBy }
    } else {
      session.navigationRequest = { kind: 'Bottom' }
    }
  }

  const loadHistory = (direction: 'around' | 'up' | 'down', startId: number, gap: History.Gap) => {
    loadConvoHistory({
      convo,
      session,
      startCmid: Message.resolveCmid(startId),
      gap,
      direction
    })
  }

  const onHistoryLoadComplete = () => {
    if (session.navigationRequest) {
      return
    }

    const [topMessageCmid] = findVisibleMessageRange()
    if (topMessageCmid) {
      // History loading doesn't change anchor itself, but we still need to update it in order to
      // move the window boundary
      session.anchorCmid = topMessageCmid
      preserveMessagePosition(topMessageCmid)
    }
  }

  return () => {
    const { effectiveAroundId, gapBefore, gapAround, gapAfter } = historySlice.value
    const { items, windowStart, windowEnd, cmidBeforeWindow, cmidAfterWindow } =
      windowSlice.value
    const messages = [
      ...items.map(({ item }) => item),
      ...(!gapAfter && !cmidAfterWindow ? convo.pendingMessages : [])
    ]

    if (gapAround) {
      return (
        <div class="ConvoHistory__placeholder">
          <HistoryBoundary
            key={effectiveAroundId}
            lock={session.loadLocks.around}
            startId={effectiveAroundId}
            onReach={() => loadHistory('around', effectiveAroundId, gapAround)}
          />
        </div>
      )
    }

    if (messages.length === 0) {
      return (
        <div class="ConvoHistory__placeholder">
          {lang.use('me_convo_empty_placeholder')}
        </div>
      )
    }

    const typingUsers = typings.get(convo.id)

    return (
      <div class="ConvoHistory">
        <div class="ConvoHistory__scroll" ref={$historyElement} onScrollPassive={onScroll}>
          <div
            class={[
              'ConvoHistory__content',
              pinnedToBottom.value && 'ConvoHistory__content--pinnedToBottom'
            ]}
          >
            <div class="ConvoHistory__topFiller" />

            {windowStart && cmidBeforeWindow ? (
              <WindowBoundary
                key={windowStart.id}
                onReach={() => moveWindowSlice(windowStart.item.cmid)}
              />
            ) : gapBefore ? (
              <HistoryBoundary
                key={gapBefore.toId}
                lock={session.loadLocks.up}
                startId={gapBefore.toId}
                onReach={() => loadHistory('up', gapBefore.toId, gapBefore)}
              />
            ) : null}

            <HistoryMessages
              convo={convo}
              messages={messages}
              precedingCmid={cmidBeforeWindow ?? gapBefore?.toId}
            />

            {windowEnd && cmidAfterWindow ? (
              <WindowBoundary
                key={windowEnd.id}
                onReach={() => moveWindowSlice(windowEnd.item.cmid)}
              />
            ) : gapAfter ? (
              <HistoryBoundary
                key={gapAfter.fromId}
                lock={session.loadLocks.down}
                startId={gapAfter.fromId}
                onReach={() => loadHistory('down', gapAfter.fromId, gapAfter)}
              />
            ) : null}

            <div class="ConvoHistory__footer">
              {!gapAfter && !cmidAfterWindow && typingUsers && isNonEmptyArray(typingUsers) && (
                <ConvoTyping
                  typingUsers={typingUsers}
                  namesLimit={convo.kind === 'ChatConvo' ? undefined : 0}
                />
              )}
            </div>
          </div>
        </div>

        {isMounted.value && (
          <Transition name="ConvoHistory__hopNavigation-">
            {(showHopNavigation.value || !!gapAfter || cmidAfterWindow) && (
              <div class="ConvoHistory__hopNavigation">
                <ButtonIcon
                  class="ConvoHistory__hopNavigationButton"
                  shiftOnClick
                  icon={<Icon24ChevronDown />}
                  onClick={handleHopNavigation}
                  overlay={
                    <Counter
                      class="ConvoHistory__hopNavigationCounter"
                      count={convo.unreadCount}
                      mode={convo.notifications.enabled ? 'primary' : 'secondary'}
                    />
                  }
                />
              </div>
            )}
          </Transition>
        )}
      </div>
    )
  }
}, {
  props: ['convo']
})

type HistoryBoundaryProps = {
  lock: LoadConvoHistoryLock | undefined
  startId: number
  onReach: () => void
}

const HistoryBoundary = defineComponent<HistoryBoundaryProps>((props) => {
  return () => {
    if (props.lock?.status === 'error' && props.lock.startCmid === props.startId) {
      return <LoadError onRetry={props.onReach} />
    }

    return (
      <IntersectionWrapper onIntersect={props.onReach}>
        <Spinner size="regular" class="ConvoHistory__spinner" />
      </IntersectionWrapper>
    )
  }
}, {
  props: ['lock', 'startId', 'onReach']
})

type WindowBoundaryProps = {
  onReach: () => void
}

const WindowBoundary = defineComponent<WindowBoundaryProps>((props) => {
  return () => (
    <IntersectionWrapper onIntersect={props.onReach}>
      <div />
    </IntersectionWrapper>
  )
}, {
  props: ['onReach']
})
