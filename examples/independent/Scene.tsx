import { useEffect, useRef, useState } from 'react'
import {
  WebGLRenderer,
  Scene,
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
} from 'three'

export default function Model() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [red, setRed] = useState(false)
  useEffect(() => {
    const renderer = new WebGLRenderer({ canvas: ref.current!, preserveDrawingBuffer: true })
    const world = new Scene()
    const camera = new PerspectiveCamera(50, 2, 0.1, 20)
    camera.position.z = 4
    const box = new Mesh(
      new BoxGeometry(2, 2, 2),
      new MeshBasicMaterial({ color: red ? 0xff0000 : 0x0000ff }),
    )
    box.rotation.set(0.25, 0.45, 0)
    world.add(box)
    renderer.setSize(240, 120)
    renderer.render(world, camera)
    return () => {
      box.geometry.dispose()
      box.material.dispose()
      renderer.dispose()
    }
  }, [red])
  return (
    <>
      <canvas ref={ref} />
      <button onClick={() => setRed(!red)}>Switch material</button>
    </>
  )
}
