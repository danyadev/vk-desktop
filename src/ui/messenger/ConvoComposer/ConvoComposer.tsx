import { ChangeEvent, computed, defineComponent, KeyboardEvent, onMounted, shallowRef, watch } from 'vue'
import { useServices } from 'services'
import * as Attach from 'model/Attach'
import * as Convo from 'model/Convo'
import * as ConvoDraft from 'model/ConvoDraft'
import { useConvosStore } from 'store/convos'
import { editMessage, sendMessage } from 'actions'
import { useConvoSession, useGlobalModal, useKeyboardZones, useModal, useViewer } from 'hooks'
import { isEventWithModifier } from 'misc/utils'
import { MAX_MESSAGE_ATTACHES } from 'misc/constants'
import { ComposerAttaches } from 'ui/messenger/ConvoComposer/ComposerAttaches/ComposerAttaches'
import { useComposerAttaches } from 'ui/messenger/ConvoComposer/useComposerAttaches'
import { DeleteMessageModal } from 'ui/messenger/DeleteMessageModal/DeleteMessageModal'
import { ReplyMessage } from 'ui/messenger/ReplyMessage/ReplyMessage'
import { Modal } from 'ui/modals/parts'
import { ActionMenu } from 'ui/ui/ActionMenu/ActionMenu'
import { ActionMenuItem } from 'ui/ui/ActionMenuItem/ActionMenuItem'
import { AutoHeightTransition } from 'ui/ui/AutoHeightTransition/AutoHeightTransition'
import { Button } from 'ui/ui/Button/Button'
import { ButtonIcon } from 'ui/ui/ButtonIcon/ButtonIcon'
import { Popper } from 'ui/ui/Popper/Popper'
import {
  Icon20PictureOutline,
  Icon20TrashOutline,
  Icon24AddCircleOutline,
  Icon24Cancel,
  Icon24CheckOutline,
  Icon24Send
} from 'assets/icons'
import './ConvoComposer.css'

type Props = {
  convo: Convo.Convo
}

export const ConvoComposer = defineComponent<Props>((props) => {
  const { lang } = useServices()
  const viewer = useViewer()
  const { convoDrafts } = useConvosStore()
  const { registerZoneHandler } = useKeyboardZones()
  const { messageViewerModal } = useGlobalModal()
  const session = useConvoSession()

  const $input = shallowRef<HTMLSpanElement | null>(null)
  const isSaving = shallowRef(false)
  const skipAnimation = shallowRef(false)
  const cancelEditModal = useModal()
  const deleteEditModal = useModal()
  const editErrorModal = useModal()

  const draft = ConvoDraft.safeGet(convoDrafts, props.convo.id)
  const initialDraftText = draft.text
  const {
    attachPreviews,
    removeAttachPreview,
    uploadAttach,
    retryUploadingAttach,
    abortUploadingAttach
  } = useComposerAttaches(props.convo, draft)

  const canSubmit = computed(() => (
    !isSaving.value &&
    draft.uploadingAttaches.length === 0 &&
    (!!draft.editing || ConvoDraft.hasContent(draft))
  ))

  const canAddAttach = computed(() => (
    Attach.count(draft.attaches) + draft.uploadingAttaches.length < MAX_MESSAGE_ATTACHES
  ))

  const isLoading = computed(() => (
    isSaving.value ||
    attachPreviews.value.some((preview) => (
      preview.kind === 'UploadingAttach' && !preview.attach.failed
    ))
  ))

  const isEmptyEditedMessage = computed(() => (
    !!draft.editing &&
    !ConvoDraft.hasContent(draft) &&
    !draft.replyMessage &&
    !draft.forwardedMessages &&
    draft.uploadingAttaches.length === 0
  ))

  const cancelEditing = () => {
    if (!draft.editing || isSaving.value) return

    if (!ConvoDraft.isEdited(draft, draft.editing.message)) {
      ConvoDraft.finishEditing(draft)
    } else {
      cancelEditModal.open()
    }
  }

  const syncInput = () => {
    const input = $input.value
    if (!input) return

    input.innerText = draft.text
    input.focus()

    const selection = window.getSelection()
    selection?.selectAllChildren(input)
    selection?.collapseToEnd()
  }

  onMounted(syncInput)
  watch(() => draft.editing?.message.cmid, syncInput, { flush: 'post' })

  watch(() => draft.replyMessage?.cmid, (cmid) => {
    if (cmid) {
      $input.value?.focus()
    }
  }, { flush: 'post' })

  watch(skipAnimation, () => (skipAnimation.value = false), { flush: 'post' })

  const onSubmit = async () => {
    if (!canSubmit.value) return

    if (isEmptyEditedMessage.value) {
      deleteEditModal.open()
      return
    }

    if (draft.editing) {
      if (!ConvoDraft.isEdited(draft, draft.editing.message)) {
        ConvoDraft.finishEditing(draft)
        return
      }

      isSaving.value = true
      try {
        await editMessage(
          props.convo.id,
          draft.editing.message.cmid,
          draft.text,
          draft.attaches,
          !!draft.replyMessage || !!draft.forwardedMessages
        )
        ConvoDraft.finishEditing(draft)
      } catch (error) {
        console.warn('[ConvoComposer] Failed to edit message', error)
        editErrorModal.open()
      } finally {
        isSaving.value = false
      }
      return
    }

    sendMessage(
      props.convo.id,
      draft.text,
      draft.attaches,
      draft.replyMessage,
      draft.forwardedMessages
    )
    skipAnimation.value = true
    ConvoDraft.reset(draft)
    if ($input.value) $input.value.innerText = ''
  }

  registerZoneHandler('convoView', (event) => {
    if (!$input.value) return

    if (event.key === 'Escape' && !isEventWithModifier(event) && draft.editing) {
      cancelEditing()
      return true
    }

    if (event.key === 'ArrowUp' && !isEventWithModifier(event) && ConvoDraft.isEmpty(draft)) {
      const message = Convo.lastEditableMessage(props.convo, viewer.id)
      if (message) {
        event.preventDefault()
        ConvoDraft.startEditing(draft, message)
        return true
      }
    }
  })

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.code === 'Enter' && !isEventWithModifier(event)) {
      // Предотвращаем перенос строки
      event.preventDefault()
      onSubmit()
    }
  }

  const onInput = (event: ChangeEvent<HTMLElement>) => {
    const text = event.currentTarget.innerText ?? ''
    if (draft.text !== text) {
      draft.text = text
      ConvoDraft.touch(draft)
    }
  }

  const onPaste = (event: ClipboardEvent) => {
    for (const file of event.clipboardData?.files ?? []) {
      if (['image/png', 'image/jpeg', 'image/gif'].includes(file.type)) {
        event.preventDefault()

        if (!canAddAttach.value) break
        uploadAttach('Photo', file)
      }
    }
  }

  const openPhotoPicker = async () => {
    const fileHandles = await showOpenFilePicker({
      excludeAcceptAllOption: true,
      multiple: true,
      types: [{
        accept: {
          'image/*': ['.png', '.jpg', '.jpeg', '.gif']
        }
      }]
    }).catch(() => [])

    for (const fileHandle of fileHandles) {
      if (!canAddAttach.value) break
      uploadAttach('Photo', await fileHandle.getFile())
    }
  }

  return () => (
    <AutoHeightTransition
      class="ConvoComposer"
      anchor="bottom"
      triggerKey={[
        !!draft.editing,
        !!draft.replyMessage,
        !!draft.forwardedMessages,
        attachPreviews.value.length > 0
      ].join('-')}
      disabled={skipAnimation.value}
    >
      {draft.editing && (
        <div class="ConvoComposer__messageBar">
          <ReplyMessage
            reply={draft.editing.message}
            customName={lang.use('me_convo_composer_editing')}
            onClick={() => {
              session.navigationRequest = {
                kind: 'Message',
                cmid: draft.editing!.message.cmid
              }
            }}
          />
          <ButtonIcon
            class="ConvoComposer__messageBarCancel"
            icon={<Icon24Cancel />}
            withHoverBackground
            disabled={isSaving.value}
            onClick={cancelEditing}
          />
        </div>
      )}

      {draft.replyMessage && (
        <div class="ConvoComposer__messageBar">
          <ReplyMessage
            reply={draft.replyMessage}
            onClick={() => {
              if (draft.replyMessage?.cmid) {
                session.navigationRequest = {
                  kind: 'Message',
                  cmid: draft.replyMessage.cmid
                }
              }
            }}
          />
          <ButtonIcon
            class="ConvoComposer__messageBarCancel"
            icon={<Icon24Cancel />}
            withHoverBackground
            disabled={isSaving.value}
            onClick={() => {
              draft.replyMessage = undefined
              ConvoDraft.touch(draft)
              $input.value?.focus()
            }}
          />
        </div>
      )}

      {draft.forwardedMessages && (
        <div class="ConvoComposer__messageBar">
          <ReplyMessage
            reply={ConvoDraft.toPreviewMessage({
              ...ConvoDraft.emptyDraft(),
              forwardedMessages: draft.forwardedMessages
            }, props.convo.id, viewer.id)}
            customName={lang.use('me_convo_composer_forwarded_messages')}
            onClick={() => messageViewerModal.open({ messages: draft.forwardedMessages! })}
          />
          <ButtonIcon
            class="ConvoComposer__messageBarCancel"
            icon={<Icon24Cancel />}
            withHoverBackground
            disabled={isSaving.value}
            onClick={() => {
              draft.forwardedMessages = undefined
              ConvoDraft.touch(draft)
              $input.value?.focus()
            }}
          />
        </div>
      )}

      {attachPreviews.value.length > 0 && (
        <ComposerAttaches
          previews={attachPreviews.value}
          disabled={isSaving.value}
          onRemove={removeAttachPreview}
          onRetry={retryUploadingAttach}
          onCancel={abortUploadingAttach}
        />
      )}

      <div class="ConvoComposer__inputRow">
        <Popper
          placement="top-start"
          offset={{
            // Отступ слева кнопки, чтобы начало меню совпадало с началом поля ввода
            crossAxis: -6,
            // Отступ сверху кнопки (4px) + дефолтный отступ от элемента у поппера (4px)
            mainAxis: 8
          }}
          closeOnContentClick
          content={
            <ActionMenu>
              <ActionMenuItem
                icon={<Icon20PictureOutline />}
                text={lang.use('me_convo_composer_menu_photo')}
                disabled={!canAddAttach.value}
                onClick={openPhotoPicker}
              />
            </ActionMenu>
          }
        >
          <ButtonIcon
            class="ConvoComposer__addAttaches"
            icon={<Icon24AddCircleOutline />}
            disabled={isSaving.value}
          />
        </Popper>

        <span
          class="ConvoComposer__input"
          contenteditable={isSaving.value ? 'false' : 'plaintext-only'}
          innerText={initialDraftText}
          role="textbox"
          placeholder={lang.use('me_convo_composer_placeholder')}
          ref={$input}
          onKeydown={onKeyDown}
          onInput={onInput}
          onPaste={onPaste}
        />

        <ButtonIcon
          class={[
            'ConvoComposer__send',
            isEmptyEditedMessage.value && 'ConvoComposer__send--delete'
          ]}
          disabled={!canSubmit.value}
          loading={isLoading.value}
          icon={isEmptyEditedMessage.value
            ? <Icon20TrashOutline />
            : draft.editing ? <Icon24CheckOutline /> : <Icon24Send />}
          onClick={onSubmit}
          // Предотвращаем сброс фокуса с поля ввода
          onMousedown={(event) => event.preventDefault()}
        />
      </div>

      {draft.editing && (
        <DeleteMessageModal
          opened={deleteEditModal.opened}
          onClose={deleteEditModal.close}
          convo={props.convo}
          messages={[draft.editing.message]}
          onDeleted={() => ConvoDraft.finishEditing(draft)}
        />
      )}

      <Modal
        opened={cancelEditModal.opened}
        onClose={cancelEditModal.close}
        title={lang.use('me_convo_composer_edit_cancel_title')}
        buttons={[
          <Button mode="secondary" onClick={cancelEditModal.close}>
            {lang.use('me_convo_composer_edit_cancel_dismiss')}
          </Button>,
          <Button
            mode="destructive"
            disabled={isSaving.value}
            onClick={() => {
              ConvoDraft.finishEditing(draft)
              cancelEditModal.close()
            }}
          >
            {lang.use('me_convo_composer_edit_cancel_submit')}
          </Button>
        ]}
      >
        {lang.use('me_convo_composer_edit_cancel_text')}
      </Modal>

      <Modal
        opened={editErrorModal.opened}
        onClose={editErrorModal.close}
        title={lang.use('me_convo_composer_edit_error_title')}
        buttons={<Button onClick={editErrorModal.close}>{lang.use('modal_close_label')}</Button>}
      >
        {lang.use('me_convo_composer_edit_error_text')}
      </Modal>
    </AutoHeightTransition>
  )
}, {
  props: ['convo']
})
