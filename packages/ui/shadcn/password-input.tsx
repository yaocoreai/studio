import { useTranslation } from '@studio/sdk/react'
import { useState } from 'react'
import { GlyphEye as Eye, GlyphEyeOff as EyeOff } from '../glyphs'

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from './input-group'

export function PasswordInput({
  className,
  disabled,
  ...props
}: Omit<React.ComponentProps<'input'>, 'type'>) {
  const t = useTranslation()
  const [visible, setVisible] = useState(false)

  return (
    <InputGroup className={className} data-disabled={disabled ? true : undefined}>
      <InputGroupInput {...props} type={visible ? 'text' : 'password'} disabled={disabled} />
      <InputGroupAddon align="inline-end" className="pl-0">
        <InputGroupButton
          aria-label={visible ? t("Hide password") : t("Show password")}
          type="button"
          variant="ghost"
          size="icon-sm"
          className="h-full w-9 px-0 hover:bg-transparent"
          disabled={disabled}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? (
            <EyeOff className="size-4 text-muted-foreground" />
          ) : (
            <Eye className="size-4 text-muted-foreground" />
          )}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
