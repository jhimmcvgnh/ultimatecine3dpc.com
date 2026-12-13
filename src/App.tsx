import { useEffect, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import { Theater } from './scene/Theater'
import { Seats } from './scene/Seats'
import { CameraRig } from './scene/CameraRig'
import { Sightline } from './scene/Sightline'
import { Lighting } from './scene/Lighting'
import { SpatialAudio } from './scene/SpatialAudio'
import { Hud } from './ui/Hud'
import { LightCord } from './ui/LightCord'
import { useTheater } from './store'
import { useBookingSync } from './backend/booking'

// Compila todos os shaders em segundo plano enquanto a tela de carregamento está visível
// e aguarda dois frames reais antes de liberar a sala.
function SceneReady() {
  const { gl, scene, camera, invalidate } = useThree()
  useEffect(() => {
    let live = true
    const done = () => {
      invalidate()
      requestAnimationFrame(() => requestAnimationFrame(() => live && useTheater.getState().setSceneReady()))
    }
    const hidden: { visible: boolean }[] = []
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o)
        o.visible = true
      }
    })
    const restore = () => hidden.forEach((o) => (o.visible = false))
    gl.compileAsync(scene, camera).then(
      () => (restore(), done()),
      () => (restore(), done()),
    )
    return () => {
      live = false
    }
  }, [gl, scene, camera, invalidate])
  return null
}

// Mesma identidade visual da tela de carregamento no index.html para transição contínua.
function LoadingScreen() {
  const ready = useTheater((s) => s.sceneReady)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => setGone(true), 600)
    return () => window.clearTimeout(timer)
  }, [ready])
  if (gone) return null
  return (
    <div className={ready ? 'boot boot-done' : 'boot'} role="status" aria-live="polite">
      <div className="boot-card">
        <img className="boot-icon" src="./app-icon.png" alt="Cine Ultimate 3D" width={84} height={84} />
        <div className="boot-title">
          CINE ULTIMATE <span className="boot-accent">3D</span>
        </div>
        <small>Preparando a sala de cinema…</small>
        <span className="boot-bar" />
      </div>
    </div>
  )
}

export default function App() {
  const venueId = useTheater((s) => s.theater.venue.id)
  const hudHidden = useTheater((s) => s.hudHidden)
  useBookingSync()
  const start = useTheater.getState().theater.overview.position
  return (
    <div className="app">
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: 50, near: 0.05, far: 400, position: start.toArray() }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={(state) => {
          if (import.meta.env.DEV) (window as unknown as { __r3f: typeof state }).__r3f = state
        }}
      >
        <color attach="background" args={['#000']} />
        <fog attach="fog" args={['#000', 18, 55]} />
        <Lighting />
        <Theater />
        <Seats key={venueId} />
        <Sightline />
        <CameraRig />
        <SpatialAudio />
        <SceneReady />
        <EffectComposer multisampling={4}>
          <Bloom luminanceThreshold={0.9} intensity={0.9} mipmapBlur />
          <Vignette offset={0.25} darkness={0.75} />
        </EffectComposer>
      </Canvas>
      <Hud />
      {!hudHidden && <LightCord />}
      <LoadingScreen />
    </div>
  )
}
