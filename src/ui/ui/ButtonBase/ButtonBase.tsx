import { AnchorHTMLAttributes, ButtonHTMLAttributes, defineComponent } from 'vue'
import { useFocusVisible } from 'hooks'
import { FocusVisible } from 'ui/ui/FocusVisible/FocusVisible'
import './ButtonBase.css'

type InheritedProps = ButtonHTMLAttributes | AnchorHTMLAttributes
export type ButtonBaseProps = InheritedProps & {
  Component?: 'button' | 'a' | 'div' | 'span'
  focusStyle?: 'inside' | 'outside' | 'none'
}

export const ButtonBase = defineComponent<ButtonBaseProps>((props, { slots, attrs }) => {
  const { isFocused, onBlur, onFocus } = useFocusVisible()

  return () => {
    const restProps = attrs as InheritedProps
    const Component = props.Component ?? ('href' in restProps ? 'a' : 'button')

    return (
      <Component
        class="ButtonBase"
        type={Component === 'button' ? 'button' : undefined}
        target={Component === 'a' ? '_blank' : undefined}
        tabindex={'disabled' in restProps && restProps.disabled ? -1 : undefined}
        onBlur={onBlur}
        onFocus={onFocus}
      >
        {slots.default?.()}
        {props.focusStyle !== 'none' && (
          <FocusVisible isFocused={isFocused.value} outside={props.focusStyle === 'outside'} />
        )}
      </Component>
    )
  }
}, {
  props: ['Component', 'focusStyle']
})
