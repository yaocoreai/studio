import { downloadFile } from '@studio/ui'
import { PDF } from './pdf'
import { WebDocument } from './web'
import { Slider } from '@studio/ui'
import { FileDetails, FileSummary, PreviewFallback, UnsupportedFile } from './file-summary'
import { Archive } from './archive'
import { sourceEditor, EditSourceButton, FileFrame, SourceView } from './file-frame'
import { PreviewControls, PreviewSlots } from './preview-slots'
import { GlyphCamera as Camera, GlyphRepeat as Repeat, GlyphGauge as Gauge, GlyphDownload as Download } from '@studio/ui'
import { useEffect, useRef, useState } from 'react'
import { readStream, useStudio, useData, Slot, type Item } from '@studio/sdk/react'
import {
  Button,
  IconButton,
  Input,
  MoreMenu,
  EmptyState,
  LoadingState,
  ErrorState,
} from '@studio/ui'
import { Office } from './office'
import { Drawing, Model } from './graphics'

export const formats = [
  ['image', "Images", 'png jpg jpeg gif webp bmp svg avif ico'],
  ['audio', "Audio", 'mp3 wav ogg m4a aac flac'],
  ['video', "Video", 'mp4 webm mov m4v ogv'],
  ['font', "Font", 'ttf otf woff woff2'],
  ['pdf', 'PDF', 'pdf'],
  ['office', "Office document", 'docx pptx xlsx'],
  ['zip', "Archive", 'zip'],
  ['psd', 'Photoshop', 'psd'],
  ['dxf', "Drawing", 'dxf'],
  ['model', "3D model", 'obj stl ply'],
  ['web', "Web page", 'html htm'],
]

function Media({ src, video }: { src: string; video: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [loop, set] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [failed, fail] = useState(false)
  if (failed) return <UnsupportedFile />
  return (
    <div className="column justify-center items-center gap-4 p-4">
      <video
        ref={ref}
        onError={() => fail(true)}
        onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
        controls
        loop={loop}
        className="w-full max-h-[72vh]"
        style={{ height: video ? 'auto' : 64 }}
        src={src}
      />
      <PreviewControls
        status={speed + '×' + (loop ? " · Loop" : '')}
        tools={
          <>
            <MoreMenu
              trigger={
                <IconButton label={"Playback speed"}>
                  <Gauge />
                </IconButton>
              }
              items={[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => ({
                title: rate + '×',
                run: () => {
                  if (ref.current) ref.current.playbackRate = rate
                },
              }))}
            />
            <IconButton
              label={"Loop"}
              aria-pressed={loop}
              className="aria-pressed:bg-accent"
              onClick={() => set(!loop)}
            >
              <Repeat />
            </IconButton>
            {video && (
              <IconButton
                label={"Capture frame"}
                onClick={() => {
                  const v = ref.current!,
                    canvas = document.createElement('canvas')
                  if (!v.videoWidth) return
                  canvas.width = v.videoWidth
                  canvas.height = v.videoHeight
                  canvas.getContext('2d')!.drawImage(v, 0, 0)
                  downloadFile(canvas.toDataURL(), 'frame.png')
                }}
              >
                <Camera />
              </IconButton>
            )}
          </>
        }
      />
    </div>
  )
}
function FontSample({ bytes }: { bytes: Uint8Array }) {
  const [sample, type] = useState("Studio · Font sample Aa 0123456789")
  const { data, error } = useData(
    () =>
      new FontFace('Studio' + crypto.randomUUID().replaceAll('-', ''), bytes.slice().buffer).load(),
    [bytes],
  )
  useEffect(() => {
    if (data) {
      document.fonts.add(data)
      return () => {
        document.fonts.delete(data)
      }
    }
  }, [data])
  if (error) return <UnsupportedFile />
  return (
    <div className="scroll p-5">
      <PreviewControls
        tools={
          <IconButton
            label={"Export sample as PNG"}
            disabled={!data}
            onClick={() => {
              if (!data) return
              const c = document.createElement('canvas')
              c.width = 1600
              c.height = 560
              const ctx = c.getContext('2d')!
              ctx.fillStyle = '#fff'
              ctx.fillRect(0, 0, c.width, c.height)
              ctx.fillStyle = '#171819'
              ;[16, 24, 36, 48, 72].forEach((size, i) => {
                ctx.font = size + 'px ' + data.family
                ctx.fillText(sample, 30, 75 + 100 * i, 1540)
              })
              downloadFile(c.toDataURL(), 'sample.png')
            }}
          >
            <Download />
          </IconButton>
        }
      />
      <Input value={sample} onChange={(e) => type(e.target.value)} />
      {!data ? (
        <LoadingState>Reading…</LoadingState>
      ) : (
        [16, 24, 36, 48, 72].map((size) => (
          <p key={size} className="my-6" style={{ fontFamily: data?.family, fontSize: size }}>
            {sample}
          </p>
        ))
      )}
    </div>
  )
}
function PSD({ bytes }: { bytes: Uint8Array }) {
  const { data, error } = useData(async () => {
    const { readPsd } = await import('ag-psd')
    const header = new DataView(bytes.buffer as ArrayBuffer)
    if (header.getUint32(14) * header.getUint32(18) > 16000000) throw Error("Image dimensions exceed the limit")
    const psd = readPsd(bytes, {
      skipLayerImageData: bytes.byteLength > 16 * 1024 * 1024,
      skipThumbnail: true,
    })
    const layers: import('ag-psd').Layer[] = []
    function visit(children: import('ag-psd').Layer[] = [], prefix = '') {
      for (const child of children) {
        const name = prefix + (child.name || "Untitled")
        layers.push({ ...child, name })
        if (child.children) visit(child.children, name + ' / ')
      }
    }
    visit(psd.children)
    return { src: psd.canvas?.toDataURL(), layers }
  }, [bytes])
  if (error) return <UnsupportedFile />
  return (
    <div className="scroll p-4">
      {!data ? (
        <LoadingState>Reading…</LoadingState>
      ) : (
        <>
          <img src={data?.src} alt="PSD" />
          {data?.layers?.map((layer, i) => (
            <div className="setting flex-wrap gap-2" key={i}>
              <b className="min-w-0 wrap-anywhere">{layer.name}</b>
              {layer.canvas && (
                <Button
                  variant="outline" wrap
                  onClick={() => {
                    downloadFile(layer.canvas!.toDataURL(), (layer.name || 'layer') + '.png')
                  }}
                >
                  Export layer as PNG
                </Button>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
const previewLimit = 256 * 1024 * 1024

async function previewData(item: Item, kind: string, signal: AbortSignal) {
  const source = item.sourceBlob
  const download = source ? undefined : await readStream(item.path, { signal })
  const size = source?.size ?? download!.size
  if (size > previewLimit) {
    await download?.stream.cancel()
    throw Error("Preview limited to 256 MB")
  }
  const media = ['image', 'video', 'audio'].includes(kind)
  // Keep media out of the JS heap. A protected Blob never goes back to a path API.
  if (media) {
    const blob = source ?? (await new Response(download!.stream).blob())
    const ext = item.ext.slice(1)
    const subtype =
      (
        {
          jpg: 'jpeg',
          svg: 'svg+xml',
          m4a: 'mp4',
          mp3: 'mpeg',
          mov: 'quicktime',
        } as Record<string, string>
      )[ext] ?? ext
    const editable =
      ext === 'svg' && size <= 4194304 && !new Uint8Array(await blob.arrayBuffer()).includes(0)
    return { size, media: blob.slice(0, size, kind + '/' + subtype), editable }
  }
  const body = source ?? new Response(download!.stream)
  const bytes = new Uint8Array(await body.arrayBuffer())
  return { size, bytes }
}

function Preview({ item, kind }: { item: Item; kind: string }) {
  const s = useStudio()
  const [invalid, markInvalid] = useState(false)
  const [src, set] = useState(''),
    [code, edit] = useState(false),
    [dimensions, measure] = useState(''),
    [zoom, scale] = useState(1)
  const { data, error } = useData(
    async (signal) => {
      if (code) return undefined
      if (s.config['preview.' + kind] === false) return null
      const load = () => previewData(item, kind, signal)
      // Don't queue open HTTP streams behind a lock. Acquire it before requesting bytes.
      return navigator.locks
        ? navigator.locks.request('studio.preview.read', { signal }, load)
        : load()
    },
    [item.path, item.sourceBlob, kind, s.config['preview.' + kind], code],
  )
  useEffect(() => {
    if (!data?.media) return
    const url = URL.createObjectURL(data.media)
    set(url)
    return () => {
      URL.revokeObjectURL(url)
      set('')
    }
  }, [data?.media])
  const bytes = data?.bytes
  const sourceFormat = kind === 'web' || ['.svg', '.obj', '.ply', '.stl', '.dxf'].includes(item.ext)
  const hasText =
    data?.editable || (sourceFormat && bytes && bytes.length <= 4194304 && !bytes.includes(0))
  const editor = sourceEditor(s,item)
  if (!code && data === null)
    return sourceFormat && editor ? (
      <Slot
        name="resource.views"
        select={editor.id}
        selectOwner={editor.owner}
        item={{ ...item, viewer: editor.id, viewerOwner: editor.owner }}
      />
    ) : (
      <EmptyState>Preview is disabled for this format</EmptyState>
    )
  if (invalid || error === "Preview limited to 256 MB") return <FileSummary item={item} />
  if (!code && (error || !data))
    return error ? <ErrorState>{error}</ErrorState> : <LoadingState>Reading…</LoadingState>
  if (code) return <SourceView item={item} back={() => edit(false)} />
  return (
    <PreviewSlots>
      <FileFrame
        status={kind === 'image' && <span>{dimensions} · {Math.round(zoom*100)}%</span>}
        item={item}
        kind={kind}
        bytes={data?.size}
        tools={
          <>
            {hasText && (
              <EditSourceButton
                item={item}
                disabled={!!s.state['dirty:' + item.path]}
                onClick={() => edit(true)}
              />
            )}
            {kind === 'image' && (
              <Slider
                label={"Zoom"}
                className="max-w-32 min-w-16"
                min={0.1}
                max={4}
                step={0.1}
                value={[zoom]}
                onValueChange={([value]) => scale(value)}
              />
            )}
          </>
        }
      >
        {data && (
          <PreviewFallback.Provider value={<FileDetails item={item} size={data.size} />}>
            {kind === 'image' && src && (
              <div className="scroll p-3">
                <img
                  onLoad={({currentTarget:img})=>measure(img.naturalWidth+" × "+img.naturalHeight)}
                  onError={() => markInvalid(true)}
                  className="mx-auto"
                  style={{ width: zoom * 100 + '%', maxWidth: 'none' }}
                  src={src}
                  alt={item.name}
                />
              </div>
            )}
            {(kind === 'video' || kind === 'audio') && src && (
              <Media src={src} video={kind === 'video'} />
            )}
            {bytes && kind === 'font' && <FontSample bytes={bytes} />}
            {bytes && kind === 'pdf' && <PDF bytes={bytes} />}
            {bytes && kind === 'psd' && <PSD bytes={bytes} />}
            {bytes && kind === 'dxf' && <Drawing bytes={bytes} />}
            {bytes && kind === 'model' && <Model bytes={bytes} name={item.name} />}
            {bytes && kind === 'office' && <Office bytes={bytes} item={item} />}
            {bytes && kind === 'web' && (
              <WebDocument item={item} bytes={bytes} />
            )}
          </PreviewFallback.Provider>
        )}
      </FileFrame>
    </PreviewSlots>
  )
}
export default formats.flatMap(([kind, title, extensions]) => [
  {
    slot: 'settings.fields',
    category: 'files',
    id: 'preview.' + kind,
    title,
    default: true,
  },
  {
    slot: 'resource.views',
    role: 'primary',
    viewerCapabilities: { preview: true, edit: ['web', 'dxf', 'model'].includes(kind) },
    inlineToolbar: true,
    order: -5,
    id: 'preview-' + kind,
    title,
    match: {
      dir: false,
      extensions: extensions.split(' ').map((x) => '.' + x),
    },
    view: ({ item }: { item: Item }) =>
      kind === 'zip' ? (
        <Archive key={item.path} item={item} />
      ) : (
        <Preview key={item.path} item={item} kind={kind} />
      ),
  },
])
