import { UnsupportedFile } from './file-summary'
import { useRef, useEffect, useState } from 'react'
import { useData } from '@studio/sdk/react'
import { PreviewControls } from './preview-slots'
import { GlyphRotateCcw as RotateCcw, GlyphBox as Box, GlyphRuler as Ruler } from '@studio/ui'
import { IconButton, LoadingState } from '@studio/ui'
export function Model({ bytes, name }: { bytes: Uint8Array; name: string }) {
  const mount = useRef<HTMLDivElement>(null)
  const commands = useRef({ reset: () => {}, wire: () => {} })
  const [stats, describe] = useState('')
  const [failure, fail] = useState('')
  useEffect(() => {
    let stopped = false,
      release = () => {}
    async function open() {
      const T = await import('three')
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js')
      const mesh = /\.ply$/i.test(name)
        ? new T.Mesh(
            new (await import('three/examples/jsm/loaders/PLYLoader.js')).PLYLoader().parse(
              bytes.slice().buffer,
            ),
            new T.MeshNormalMaterial(),
          )
        : /\.obj$/i.test(name)
          ? new (await import('three/examples/jsm/loaders/OBJLoader.js')).OBJLoader().parse(
              new TextDecoder().decode(bytes),
            )
          : new T.Mesh(
              new (await import('three/examples/jsm/loaders/STLLoader.js')).STLLoader().parse(
                bytes.slice().buffer,
              ),
              new T.MeshNormalMaterial(),
            )
      if (stopped || !mount.current) return
      let triangles = 0
      mesh.traverse((n: any) => {
        if (n.isMesh) {
          if (!n.geometry.attributes.normal) n.geometry.computeVertexNormals()
          triangles += (n.geometry.index?.count ?? n.geometry.attributes.position.count) / 3
        }
      })
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
      const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(45, 1, 0.01, 200)
      const bounds = new T.Box3().setFromObject(mesh),
        size = bounds.getSize(new T.Vector3()).length()
      if (!Number.isFinite(size) || size <= 0) {
        renderer.dispose()
        throw Error("Invalid model dimensions")
      }
      describe(
        Math.floor(triangles).toLocaleString() +
          " triangles · " +
          bounds
            .getSize(new T.Vector3())
            .toArray()
            .map((v) => Number(v.toPrecision(5)))
            .join(' × '),
      )
      mesh.position.sub(bounds.getCenter(new T.Vector3()))
      const group = new T.Group()
      group.add(mesh)
      group.scale.setScalar(3 / (size || 1))
      const light = new T.DirectionalLight(0xffffff, 2)
      light.position.set(4, 6, 3)
      scene.add(group, light, new T.HemisphereLight(0xffffff, 0x8899aa, 1.5))
      camera.position.set(2, 2, 4)
      const el = mount.current
      el.appendChild(renderer.domElement)
      const controls = new OrbitControls(camera, renderer.domElement)
      const draw = () => renderer.render(scene, camera)
      commands.current = {
        reset: () => {
          controls.reset()
          draw()
        },
        wire: () => {
          mesh.traverse((n: any) => {
            if (n.isMesh) for (const m of [n.material].flat()) if (m) m.wireframe = !m.wireframe
          })
          draw()
        },
      }
      controls.addEventListener('change', draw)
      const resize = new ResizeObserver(() => {
        if (!el.clientHeight) return
        renderer.setSize(el.clientWidth, el.clientHeight)
        camera.aspect = el.clientWidth / el.clientHeight
        camera.updateProjectionMatrix()
        draw()
      })
      resize.observe(el)
      release = () => {
        resize.disconnect()
        controls.dispose()
        mesh.traverse((n: any) => {
          n.geometry?.dispose()
          ;[n.material].flat().forEach((m) => m?.dispose())
        })
        renderer.dispose()
        renderer.domElement.remove()
      }
    }
    open().catch((e) => fail(e.message))
    return () => {
      stopped = true
      release()
    }
  }, [bytes, name])
  if (failure) return <UnsupportedFile />
  return (
    <>
      <PreviewControls
        status={stats}
        tools={
          <>
            <IconButton label={"Reset view"} disabled={!stats} onClick={() => commands.current.reset()}>
              <RotateCcw />
            </IconButton>
            <IconButton label={"Toggle wireframe"} disabled={!stats} onClick={() => commands.current.wire()}>
              <Box />
            </IconButton>
          </>
        }
      />
      <div className="flex-1 min-h-0 overflow-hidden" ref={mount} />
    </>
  )
}
type Point = { x: number; y: number }
export function Drawing({ bytes }: { bytes: Uint8Array }) {
  const [points, set] = useState<Point[]>([])
  const { data, error } = useData(async () => {
    const Parser = (await import('dxf-parser')).default
    const drawing = new Parser().parseSync(new TextDecoder().decode(bytes))
    const vertices: Point[] = []
    const shapes = drawing?.entities.map((e: any, i) => {
      if (e.type === 'TEXT' || e.type === 'MTEXT') {
        const p = e.startPoint || e.position
        if (!p) return null
        vertices.push(p)
        return (
          <text
            key={i}
            transform="scale(1,-1)"
            x={p.x}
            y={-p.y}
            fill="currentColor"
            stroke="none"
            fontSize={e.textHeight || e.height || 1}
          >
            {e.text}
          </text>
        )
      }
      if (e.type === 'ARC' || e.type === 'ELLIPSE') {
        const axis = e.majorAxisEndPoint
        const a = axis ? Math.hypot(axis.x, axis.y) : e.radius,
          b = axis ? a * e.axisRatio : a
        const angle = axis ? Math.atan2(axis.y, axis.x) : 0
        const begin = e.startAngle ?? 0,
          finish = e.endAngle ?? 2 * Math.PI
        const points = Array.from({ length: 97 }, (_, j) => {
          const t = begin + ((finish - begin + (finish <= begin ? 2 * Math.PI : 0)) * j) / 96
          const x = a * Math.cos(t),
            y = b * Math.sin(t)
          return {
            x: e.center.x + x * Math.cos(angle) - y * Math.sin(angle),
            y: e.center.y + x * Math.sin(angle) + y * Math.cos(angle),
          }
        })
        vertices.push(...points)
        return <polyline key={i} points={points.map((p) => p.x + ',' + p.y).join(' ')} />
      }
      if (e.type === 'CIRCLE') {
        const { x, y } = e.center,
          r = e.radius
        vertices.push({ x: x - r, y: y - r }, { x: x + r, y: y + r })
        return <circle key={i} cx={x} cy={y} r={r} />
      }
      if (!Array.isArray(e.vertices)) return null
      e.vertices.forEach((p: Point) => vertices.push(p))
      if (e.shape)
        return <polygon key={i} points={e.vertices.map((v: Point) => v.x + ',' + v.y).join(' ')} />
      return <polyline key={i} points={e.vertices.map((v: Point) => v.x + ',' + v.y).join(' ')} />
    })
    if (!vertices.length) throw Error("No lines or circles to display")
    const bounds = vertices.reduce(
      (a, p) => [
        Math.min(a[0], p.x),
        Math.min(a[1], p.y),
        Math.max(a[2], p.x),
        Math.max(a[3], p.y),
      ],
      [Infinity, Infinity, -Infinity, -Infinity],
    )
    const [x, y, r, b] = bounds,
      unit = Math.max(r - x, b - y, 1) / 600
    return {
      shapes,
      unit,
      view: [x - 10 * unit, -b - 10 * unit, r - x + 20 * unit, b - y + 20 * unit].join(' '),
    }
  }, [bytes])
  if (!data)
    return error ? <UnsupportedFile /> : <LoadingState>Reading…</LoadingState>
  return (
    <>
      <PreviewControls
        tools={
          <IconButton label={"Clear measurement"} disabled={!points.length} onClick={() => set([])}>
            <Ruler />
          </IconButton>
        }
        status={
          points.length === 2
            ? "Distance " + Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y).toFixed(3)
            : points.length
              ? "Select a second point"
              : "Select two points to measure distance"
        }
      />
      <svg
        className="flex-1 min-h-0 w-full cursor-crosshair"
        viewBox={data.view}
        onClick={(e) => {
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            e.currentTarget.getScreenCTM()!.inverse(),
          )
          set(points.length >= 2 ? [p] : [...points, p])
        }}
      >
        <g transform="scale(1,-1)" stroke="currentColor" fill="none" strokeWidth={data.unit}>
          {data.shapes}
        </g>
        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={data.unit * 4} fill="var(--link)" />
        ))}
      </svg>
    </>
  )
}
