import { useState } from 'react'
import { useStudio } from '@studio/sdk'
import { SiteneraLogo } from '@studio/ui'

export type BrandTheme = 'light' | 'dark'

export function useBrandIcon(theme?: BrandTheme) {
  const { config, configure } = useStudio()
  const key = (theme ?? config.theme) === 'dark' ? 'brandIconDark' : 'brandIconLight'
  return {
    src: config[key] ?? config.brandIcon,
    setIcon: (value: string) => configure(key, value),
  }
}

export function BrandIcon({ theme }: { theme?: BrandTheme }) {
  const { src } = useBrandIcon(theme)
  const [failed, setFailed] = useState('')
  if (typeof src !== 'string' || !src.startsWith('data:image/png;base64,') || failed === src)
    return <SiteneraLogo />
  return (
    <img
      alt=""
      className="size-8 shrink-0 object-contain"
      src={src}
      onError={() => setFailed(src)}
    />
  )
}

// Keep the shared configuration small and store only decoded pixels, including for SVG uploads.
export async function readBrandIcon(file: File) {
  if (file.size > 2 * 1024 * 1024 || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type))
    throw Error()
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height) throw Error()
    const scale = 128 / Math.max(width, height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error()
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
