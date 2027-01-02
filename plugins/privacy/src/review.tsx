import { currentText } from '@studio/sdk/react'
import { InlineMessage, Slider } from '@studio/ui'
import { useModels } from './ai'
import { Disclosure, Shadcn as UiKit } from '@studio/ui'
import { tracker, boxes, type Region } from './motion'
import { useEffect, useRef, useState } from 'react'
import { Button, Input } from '@studio/ui'
import { useData } from '@studio/sdk/react'

type Props = {
  token: string
  detect: (image: string, model: string, endpoint: string, prompt: string) => Promise<string>
  blob: Blob
  name: string
  save: (file: Blob, name: string) => void
}
function useObjectUrl(blob?: Blob) {
  const [src, set] = useState('')
  useEffect(() => {
    if (!blob) {
      set('')
      return
    }
    const url = URL.createObjectURL(blob)
    set(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return src
}
function masks(ctx: CanvasRenderingContext2D, regions: Region[]) {
  ctx.fillStyle = '#000'
  for (const r of regions)
    ctx.fillRect(
      Math.floor(r.x * ctx.canvas.width),
      Math.floor(r.y * ctx.canvas.height),
      Math.ceil((r.x + r.w) * ctx.canvas.width) - Math.floor(r.x * ctx.canvas.width),
      Math.ceil((r.y + r.h) * ctx.canvas.height) - Math.floor(r.y * ctx.canvas.height),
    )
}
function toPNG(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((v) => (v ? resolve(v) : reject(Error("Image export failed")))),
  )
}
export function Review({ blob, name, save, detect, token }: Props) {
  const { options, error: modelError } = useModels(token)
  const video = /\.(mov|mp4|webm|m4v)$/i.test(name)
  const audio = /\.(mp3|wav|ogg|m4a|flac)$/i.test(name)
  const [tracking, track] = useState(false),
    [model, setModel] = useState('')
  async function scan() {
    if (!options?.aiEnabled) return
    wait(true)
    fail('')
    try {
      const source = video ? media.current! : image.current!
      if (video) media.current!.pause()
      const canvas = document.createElement('canvas')
      const width = video ? media.current!.videoWidth : image.current!.naturalWidth
      const height = video ? media.current!.videoHeight : image.current!.naturalHeight
      if (!width || !height) throw Error("Wait for the frame to load")
      const scale = Math.min(1, 640 / Math.max(width, height))
      canvas.width = Math.max(1, width * scale)
      canvas.height = Math.max(1, height * scale)
      canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height)
      const found = boxes(
        await detect(
          canvas.toDataURL('image/jpeg', 0.8).split(',')[1],
          options.visionModel || model.trim(),
          options.visionTarget,
          options.visionPrompt,
        ),
      )
      set([...regions, ...found])
      fail("Added " + found.length + " candidate regions. Check for missed and incorrect matches.")
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const [regions, set] = useState<Region[]>([]),
    [from, start] = useState(0),
    [to, end] = useState(0),
    [running, wait] = useState(false)
  const [out, show] = useState<Blob>(),
    [message, fail] = useState('')
  const media = useRef<HTMLVideoElement>(null),
    image = useRef<HTMLImageElement>(null)
  const anchor = useRef<{ x: number; y: number } | null>(null)
  const original = useObjectUrl(blob),
    result = useObjectUrl(out)
  useEffect(() => {
    show(undefined)
  }, [regions, from, to, tracking])
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  async function process() {
    wait(true)
    fail('')
    show(undefined)
    try {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      if (!video && !audio) {
        const img = image.current!
        await img.decode()
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        if (canvas.width * canvas.height > 24000000) throw Error("Image dimensions exceed the limit")
        ctx.drawImage(img, 0, 0)
        masks(ctx, regions)
        show(await toPNG(canvas))
        return
      }
      const v = media.current!
      if (
        ![from, to, v.duration].every(Number.isFinite) ||
        to <= from ||
        from < 0 ||
        to > v.duration
      )
        throw Error("Check the time range")
      if (audio) {
        const ac = new AudioContext()
        try {
          const buffer = await ac.decodeAudioData(await blob.arrayBuffer())
          const n = buffer.numberOfChannels,
            rate = buffer.sampleRate
          if (buffer.length * n > 64000000) throw Error("Audio too long")
          const bytes = new ArrayBuffer(44 + buffer.length * n * 2),
            dv = new DataView(bytes)
          function tag(pos: number, t: string) {
            for (let i = 0; i < t.length; i++) dv.setUint8(pos + i, t.charCodeAt(i))
          }
          tag(0, 'RIFF')
          dv.setUint32(4, bytes.byteLength - 8, true)
          tag(8, 'WAVEfmt ')
          dv.setUint32(16, 16, true)
          dv.setUint16(20, 1, true)
          dv.setUint16(22, n, true)
          dv.setUint32(24, rate, true)
          dv.setUint32(28, rate * n * 2, true)
          dv.setUint16(32, n * 2, true)
          dv.setUint16(34, 16, true)
          tag(36, 'data')
          dv.setUint32(40, bytes.byteLength - 44, true)
          for (let ch = 0; ch < n; ch++) {
            const samples = buffer.getChannelData(ch)
            for (let i = 0; i < samples.length; i++)
              if (i < Math.floor(rate * from) || i >= Math.ceil(rate * to))
                dv.setInt16(
                  44 + (i * n + ch) * 2,
                  Math.max(-1, Math.min(1, samples[i])) * 32767,
                  true,
                )
          }
          show(new Blob([bytes], { type: 'audio/wav' }))
        } finally {
          await ac.close()
        }
        return
      }
      if (!v.videoWidth || !regions.length) throw Error("Select an area to mask first")
      const controller = new AbortController()
      abort.current = controller
      const target = v.cloneNode(false) as HTMLVideoElement
      target.muted = true
      target.src = original
      canvas.width = v.videoWidth
      canvas.height = v.videoHeight
      if (tracking && regions.length > 8) throw Error("Track up to eight regions at once")
      const follow = tracking ? tracker(regions) : undefined
      const stream = canvas.captureStream(30)
      try {
        const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
        const chunks: Blob[] = []
        const recording = new Promise<Blob>((resolve, reject) => {
          const stop = () => {
            if (recorder.state !== 'inactive') recorder.stop()
          }
          controller.signal.onabort = () => {
            stop()
            reject(Error("Canceled"))
          }
          recorder.ondataavailable = (e) => chunks.push(e.data)
          let masked = false
          recorder.onstop = () => {
            const output = new Blob(chunks, { type: 'video/webm' })
            if (!masked || !output.size) reject(Error("Video recording failed"))
            else resolve(output)
          }
          recorder.onerror = () => reject(Error("Video recording failed"))
          target.onerror = () => reject(Error("Cannot read video"))
          target.onended = stop
          function frame(_: number, meta: VideoFrameCallbackMetadata) {
            if (controller.signal.aborted || target.ended) return
            try {
              draw(meta)
              target.requestVideoFrameCallback(frame)
            } catch {
              stop()
              reject(Error("Video recording failed"))
            }
          }
          function draw(meta: VideoFrameCallbackMetadata) {
            ctx.drawImage(target, 0, 0)
            if (meta.mediaTime >= from - 0.1 && meta.mediaTime <= to + 0.1) {
              masked = true
              const current = follow ? follow(target) : regions
              if (current) masks(ctx, current)
              else {
                ctx.fillStyle = '#000'
                ctx.fillRect(0, 0, canvas.width, canvas.height)
                fail("Tracking lost. The rest of the selected interval is fully masked. Review the export.")
              }
            }
          }
          target.requestVideoFrameCallback(frame)
          recorder.start(1000)
          target.play().catch(reject)
        })
        show(await recording)
      } finally {
        target.pause()
        stream.getTracks().forEach((t) => t.stop())
        abort.current = null
      }
    } catch (e: any) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  function point(e: React.PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    }
  }
  return (
    <div className="grid gap-3">
      <b>{name}</b>
      <div className="relative">
        {audio || video ? (
          <video
            className="w-full"
            ref={media}
            src={original}
            controls={audio}
            onLoadedMetadata={(e) => end(e.currentTarget.duration)}
          />
        ) : (
          <img className="w-full" src={original} ref={image} alt={"Original"} />
        )}
        {!audio && (
          <div
            className="absolute inset-0 cursor-crosshair touch-none"
            onPointerDown={(e) => {
              if (running) return
              anchor.current = point(e)
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerUp={(e) => {
              const p = anchor.current
              if (!p) return
              anchor.current = null
              const b = point(e)
              if (Math.abs(b.x - p.x) > 0.002 && Math.abs(b.y - p.y) > 0.002)
                set([
                  ...regions,
                  {
                    x: Math.min(p.x, b.x),
                    y: Math.min(p.y, b.y),
                    w: Math.abs(b.x - p.x),
                    h: Math.abs(b.y - p.y),
                  },
                ])
            }}
          >
            {regions.map((r, i) => (
              <span
                key={i}
                style={{
                  position: 'absolute',
                  background: '#000',
                  left: r.x * 100 + '%',
                  top: r.y * 100 + '%',
                  width: r.w * 100 + '%',
                  height: r.h * 100 + '%',
                }}
              />
            ))}
          </div>
        )}
      </div>
      {video && (
        <Button
          variant="outline" wrap
          onClick={() => {
            const v = media.current!
            if (v.paused) void v.play()
            else v.pause()
          }}
        >
          Play or pause original
        </Button>
      )}
      {video && (
        <Slider
          label={"Video position"}
          className="max-w-32 min-w-16"
          min={0}
          max={media.current?.duration || 1}
          step={0.1}
          onValueChange={([value]) => {
            media.current!.currentTime = value
          }}
        />
      )}
      {(video || audio) && (
        <div className="flex gap-2">
          <label>
            Start (seconds)
            <Input
              disabled={running}
              type="number"
              min={0}
              value={Number.isFinite(from) ? from : ''}
              step={0.1}
              onChange={(e) => start(e.target.valueAsNumber)}
            />
          </label>
          <label>
            End (seconds)
            <Input
              disabled={running}
              type="number"
              min={0}
              value={Number.isFinite(to) ? to : ''}
              step="any"
              onChange={(e) => end(e.target.valueAsNumber)}
            />
          </label>
        </div>
      )}
      {!audio && (
        <>
          {options?.aiEnabled && (
            <Disclosure title={"Visual detection"}>
              <Input
                placeholder={"Ollama vision model name"}
                value={options?.visionModel || model}
                readOnly={!!options?.visionModel}
                onChange={(e) => setModel(e.target.value)}
              />
              <small>
                {modelError ||
                  currentText("After confirmation a thumbnail of the current frame will be sent to {target}. Review the results.").replace(
                    '{target}',
                    () => options?.visionTarget || '…',
                  )}
              </small>
              <p className="whitespace-pre-wrap">{options?.visionPrompt}</p>
              <Button
                variant="outline" wrap
                disabled={running || !options || !(options.visionModel || model.trim())}
                onClick={scan}
              >
                Confirm and send current frame for detection
              </Button>
            </Disclosure>
          )}
          {video && (
            <label>
              <UiKit.Checkbox
                disabled={running}
                checked={tracking}
                onCheckedChange={(checked) => track(checked === true)}
              />{' '}
              Track movement (select on the first frame. Fast motion may interrupt tracking. Check every frame before export.)
            </label>
          )}
          <small>
            Drag to mask an area.
            {video ? "The entire video copy is muted. Keep this page visible during real-time processing." : ''}
          </small>
          <Button variant="outline" wrap disabled={running || !regions.length} onClick={() => set(regions.slice(0, -1))}>
            Undo mask
          </Button>
        </>
      )}
      <Button variant="primary" wrap disabled={running || (!audio && !regions.length)} onClick={process}>
        {audio ? "Generate copy with interval muted" : "Generate masked copy"}
      </Button>
      {running && video && <Button variant="outline" wrap onClick={() => abort.current?.abort()}>Cancel generation</Button>}
      {message && <InlineMessage as="p" kind="alert">{message}</InlineMessage>}
      {out && result && (
        <>
          {video || audio ? (
            <video src={result} className="w-full" controls />
          ) : (
            <img alt={"Review copy"} src={result} />
          )}
          <Button variant="outline" wrap onClick={() => save(out, 'review.' + (audio ? 'wav' : video ? 'webm' : 'png'))}>
            Download reviewed copy
          </Button>
        </>
      )}
    </div>
  )
}
