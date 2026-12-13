import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useTheater } from '../store'
import { audioManager } from '../audio/audioManager'

/**
 * Componente R3F responsável por acoplar o sistema de som espacial 5.1
 * aos olhos/ouvidos virtuais do usuário (câmera) e atualizar a acústica
 * dinâmica de acordo com a distância do assento até o telão.
 */
export function SpatialAudio() {
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const theater = useTheater((s) => s.theater)
  const muted = useTheater((s) => s.movieMuted)
  const volume = useTheater((s) => s.movieVolume)
  const playing = useTheater((s) => s.moviePlaying)

  useEffect(() => {
    audioManager.init(camera, scene, theater)
    audioManager.updateSeatAcoustics(camera, theater)
  }, [camera, scene, theater])

  useEffect(() => {
    audioManager.setMuted(muted)
  }, [muted])

  useEffect(() => {
    audioManager.setVolume(volume)
  }, [volume])

  useEffect(() => {
    if (playing) {
      audioManager.resume()
    }
  }, [playing])

  useFrame(() => {
    audioManager.updateSeatAcoustics(camera, theater)
  })

  // Desbloqueia AudioContext em gestos do usuário e ao voltar à janela/aba
  useEffect(() => {
    const handleGesture = () => {
      audioManager.resume()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        audioManager.resume()
      }
    }
    window.addEventListener('pointerdown', handleGesture)
    window.addEventListener('keydown', handleGesture)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('pointerdown', handleGesture)
      window.removeEventListener('keydown', handleGesture)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  return null
}
