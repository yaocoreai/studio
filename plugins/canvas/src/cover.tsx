import { useRef } from 'react'
import { Button, Input, ProjectCover } from '@studio/ui'

async function thumbnail(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error("Choose a PNG, JPEG or WebP image up to 10 MB")
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 960 / image.width, 640 / image.height)
    canvas.width = Math.max(1, Math.round(image.width * ratio))
    canvas.height = Math.max(1, Math.round(image.height * ratio))
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp', 0.84)
  } finally {
    image.close()
  }
}

export function CoverField({
  value,
  update,
  busy,
  wait,
  fail,
}: {
  value: string
  update: (src: string) => void
  busy: boolean
  wait: (busy: boolean) => void
  fail: (message: string) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <span className="grow">Cover</span>
        <Input
          ref={picker}
          className="hidden"
          type="file"
          aria-label={"Project image"}
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            wait(true)
            fail('')
            try {
              update(await thumbnail(file))
            } catch (err) {
              fail(err instanceof DOMException ? "Cannot read image" : (err as Error).message)
            } finally {
              wait(false)
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          Upload image
        </Button>
        {value && (
          <Button variant="outline" type="button" disabled={busy} onClick={() => update('')}>
            Reset cover
          </Button>
        )}
      </div>
      <ProjectCover src={value} className="h-32 w-full rounded-md" />
    </div>
  )
}
