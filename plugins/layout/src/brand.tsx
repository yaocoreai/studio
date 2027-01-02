import { useState } from 'react'
import { useStudio } from '@studio/sdk/react'
import { ProductLogo } from '@studio/ui'

const logo='data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMjI0IDEwNjQiIHJvbGU9ImltZyIgYXJpYS1sYWJlbD0iU2l0ZW5lcmEgbG9nbyI+Cjx0aXRsZT5TaXRlbmVyYSBsb2dvPC90aXRsZT4KPGRlZnM+CiAgPHBhdGggaWQ9ImJyb3ciIGQ9Ik02MTIgNzIgQzUxMCA3MiA0MjcgMTAzIDM0MiAxNDEgQzI4MiAxNjggMjMwIDE1MSAxNzcgMTE3IEMxMzUgOTAgOTQgMTE3IDk0IDE2MiBDOTQgMjIwIDE2MiAyOTQgMjYwIDI5NCBMMzY5IDI5NCBDNDUzIDI5NCA1MTUgMzMwIDU1NSAzOTEgQzU3MiA0MTcgNTkyIDQyOCA2MTIgNDI4IFoiLz4KICA8cGF0aCBpZD0iZmFjZSIgZD0iTTE2NCAzMjAgQzE2NiAzMTcgMTY4IDMxNyAxNzIgMzE5IEMxOTAgMzI3IDIxMSAzMzMgMjI5IDMzNiBDMjQ1IDMzOSAyNTEgMzU0IDIzOCAzNjcgQzE5MSA0MDAgMTY4IDQ1MyAxNjggNTExIEMxNjggNjMyIDI2MiA3MjQgMzc5IDcyNCBDNDMwIDcyNCA0NzEgNzA2IDUwNSA2ODIgQzUxOSA2NzIgNTMyIDY3NCA1MzkgNjkxIEM1NTIgNzI1IDU3NiA3NzEgNjEyIDc3MSBMNjEyIDk5MSBMNDQ3IDk5MSBDMjEzIDk5MSA3MyA4MzcgNzMgNjEzIEM3MyA1MDIgMTA0IDQxNSAxNjAgMzIzIEMxNjEgMzIxIDE2MiAzMjAgMTY0IDMyMCBaIi8+CjwvZGVmcz4KPHN0eWxlPmcgeyBmaWxsOiAjMDAwMDAwOyB9PC9zdHlsZT4KPGc+CiAgPHVzZSBocmVmPSIjYnJvdyIvPjx1c2UgaHJlZj0iI2Jyb3ciIHRyYW5zZm9ybT0idHJhbnNsYXRlKDEyMjQgMCkgc2NhbGUoLTEgMSkiLz4KICA8dXNlIGhyZWY9IiNmYWNlIi8+PHVzZSBocmVmPSIjZmFjZSIgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMTIyNCAwKSBzY2FsZSgtMSAxKSIvPgogIDxjaXJjbGUgY3g9IjM3OC41IiBjeT0iNTEwLjUiIHI9Ijk1Ii8+PGNpcmNsZSBjeD0iODQ1LjUiIGN5PSI1MTAuNSIgcj0iOTUiLz4KICA8cGF0aCBkPSJNNTgwIDU1NSBINjQ0IEM2NTUgNTU1IDY2MSA1NjQgNjU1IDU3NSBMNjIzIDYzMiBDNjE4IDY0MSA2MDYgNjQxIDYwMSA2MzIgTDU2OSA1NzUgQzU2MyA1NjQgNTY5IDU1NSA1ODAgNTU1IFoiLz4KPC9nPgo8L3N2Zz4K'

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
    return <ProductLogo src={logo} />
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
