import { defineComponent } from 'vue'
import { useServices } from 'services'
import * as Attach from 'model/Attach'
import * as Peer from 'model/Peer'
import { usePeersStore } from 'store/peers'
import { useFormatDate, useGlobalModal } from 'hooks'
import { Attaches } from 'ui/messenger/attaches/Attaches'
import { Avatar } from 'ui/ui/Avatar/Avatar'
import { Button } from 'ui/ui/Button/Button'
import { ButtonBase } from 'ui/ui/ButtonBase/ButtonBase'
import { ButtonText } from 'ui/ui/ButtonText/ButtonText'
import { Icon16Repost, Icon28DeleteOutline, Icon32DonutCircleFillYellow } from 'assets/icons'
import './WallReplyMessage.css'

type Props = {
  wallReply: Attach.WallReply
}

export const WallReplyMessage = defineComponent<Props>((props) => {
  const { lang } = useServices()
  const { peers } = usePeersStore()
  const { peerInfoModal } = useGlobalModal()
  const formatDate = useFormatDate()

  return () => {
    const author = Peer.safeGet(peers, props.wallReply.authorId)
    const hasAttaches = Attach.kindsCount(props.wallReply.attaches) > 0
    const commentLink =
      `https://vk.com/wall${props.wallReply.ownerId}_${props.wallReply.postId}?comment=${props.wallReply.id}`

    return (
      <div class="WallReplyMessage">
        <div class="WallReplyMessage__caption">
          {lang.use('me_wall_reply_caption')}
        </div>

        <div class="WallReplyMessage__header">
          <Icon16Repost
            class="WallReplyMessage__icon"
            color="var(--vkui--color_icon_secondary_alpha)"
          />
          <ButtonBase
            class="WallReplyMessage__avatar"
            onClick={() => peerInfoModal.open({ peerId: author.id })}
            focusStyle="none"
            tabindex={-1}
          >
            <Avatar peer={author} size={32} />
          </ButtonBase>

          <ButtonText
            class="WallReplyMessage__name"
            onClick={() => peerInfoModal.open({ peerId: author.id })}
            underlineOnFocus
          >
            {Peer.name(author)}
          </ButtonText>
          <ButtonText class="WallReplyMessage__date" href={commentLink} underlineOnFocus>
            {formatDate(props.wallReply.createdAt)}
          </ButtonText>
        </div>

        {props.wallReply.text && !props.wallReply.isDeleted && (
          <span class="WallReplyMessage__text">
            {props.wallReply.text}
          </span>
        )}
        {hasAttaches && (
          <Attaches class="WallReplyMessage__attaches" attaches={props.wallReply.attaches} />
        )}

        {props.wallReply.donutPlaceholder && (
          <div class="WallReplyMessage__placeholder">
            <Icon32DonutCircleFillYellow />
            {props.wallReply.donutPlaceholder}
          </div>
        )}

        {props.wallReply.isDeleted && (
          <div class="WallReplyMessage__placeholder">
            <Icon28DeleteOutline color="var(--vkui--color_icon_secondary)" />
            {props.wallReply.text}
          </div>
        )}

        <Button
          class="WallReplyMessage__openButton"
          href={commentLink}
          size="small"
          mode="outline"
        >
          {lang.use('me_wall_reply_open_button')}
        </Button>
      </div>
    )
  }
}, {
  props: ['wallReply']
})
