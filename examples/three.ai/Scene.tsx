import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { EdgesGeometry } from 'three'
import './scene.css'

export default function Scene() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [warm, setWarm] = useState(false)
  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({
      canvas: canvas.current!,
      antialias: true,
      preserveDrawingBuffer: true,
    })
    renderer.setSize(400, 240, false)
    renderer.setClearColor(0x101922)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 400 / 240, 0.1, 50)
    camera.position.z = 4
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.7, 1.7),
      new THREE.MeshBasicMaterial({ color: warm ? 0xff793f : 0x24c8ef }),
    )
    const edges = new THREE.LineSegments(
      new EdgesGeometry(cube.geometry),
      new THREE.LineBasicMaterial({ color: 0xffffff }),
    )
    cube.add(edges)
    cube.rotation.x = 0.4
    cube.rotation.y = 0.6
    scene.add(cube)
    renderer.setAnimationLoop((time) => {
      cube.rotation.y = time / 1600
      renderer.render(scene, camera)
    })
    return () => {
      renderer.setAnimationLoop(null)
      for (const object of [cube, edges]) {
        object.geometry.dispose()
        object.material.dispose()
      }
      renderer.dispose()
    }
  }, [warm])
  return (
    <div className="scene">
      <canvas ref={canvas} />
      <button onClick={() => setWarm((value) => !value)}>
        {warm ? 'Switch to blue' : 'Switch to orange'}
      </button>
    </div>
  )
}
