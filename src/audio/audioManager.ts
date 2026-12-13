import * as THREE from 'three'
import type { TheaterLayout } from '../layout'

export interface SpeakerNodes {
  frontLeft: THREE.PositionalAudio
  frontRight: THREE.PositionalAudio
  center: THREE.PositionalAudio
  subwoofer: THREE.PositionalAudio
  surroundLeft: THREE.PositionalAudio
  surroundRight: THREE.PositionalAudio
}

/**
 * Cria impulse response sintética quente de sala de cinema (3.2s)
 * com reflexões iniciais discretas das paredes laterais e do teto.
 */
export function createImpulseResponse(duration: number, decay: number, ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate
  const length = Math.floor(sampleRate * duration)
  const impulse = ctx.createBuffer(2, length, sampleRate)
  const left = impulse.getChannelData(0)
  const right = impulse.getChannelData(1)

  // Reflexões iniciais discretas (paredes laterais, teto, parede traseira)
  const earlyReflections: Array<{ time: number; gainL: number; gainR: number }> = [
    { time: 0.014, gainL: 0.42, gainR: 0.24 }, // parede esquerda
    { time: 0.019, gainL: 0.22, gainR: 0.40 }, // parede direita
    { time: 0.027, gainL: 0.34, gainR: 0.34 }, // teto frontal
    { time: 0.038, gainL: 0.26, gainR: 0.18 }, // reflexão lateral secundária
    { time: 0.049, gainL: 0.18, gainR: 0.25 }, // reflexão lateral oposta
    { time: 0.068, gainL: 0.22, gainR: 0.22 }, // teto / fundo
  ]

  for (const r of earlyReflections) {
    const idx = Math.floor(r.time * sampleRate)
    if (idx < length) {
      left[idx] += r.gainL
      right[idx] += r.gainR
    }
  }

  // Cauda difusa quente (suavizada com filtro de 1 polo para soar como sala acústica tratada)
  let lpL = 0
  let lpR = 0
  const alpha = 0.28
  for (let i = 0; i < length; i++) {
    const progress = i / length
    const env = Math.pow(1 - progress, decay)
    const whiteL = Math.random() * 2 - 1
    const whiteR = Math.random() * 2 - 1
    lpL += alpha * (whiteL - lpL)
    lpR += alpha * (whiteR - lpR)
    // Atraso de 12ms antes do preenchimento difuso para preservar nitidez inicial
    const tailScale = i > sampleRate * 0.012 ? 0.55 : 0.12
    left[i] += lpL * env * tailScale
    right[i] += lpR * env * tailScale
  }

  return impulse
}

export class Spatial51AudioManager {
  private listener: THREE.AudioListener | null = null
  private ctx: AudioContext | null = null
  private splitter: ChannelSplitterNode | null = null
  private directBus: GainNode | null = null
  private directHighFilter: BiquadFilterNode | null = null
  private reverbGain: GainNode | null = null
  private echoGain: GainNode | null = null
  private masterCompressor: DynamicsCompressorNode | null = null
  private masterGain: GainNode | null = null
  private convolver: ConvolverNode | null = null
  private speakers: SpeakerNodes | null = null
  private connectedVideos = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>()
  private currentVideo: HTMLMediaElement | null = null
  private isMuted = true
  private volume = 1.0
  private initialized = false
  private tempCamPos = new THREE.Vector3()

  /**
   * Inicializa o AudioListener na câmera e monta o grafo 5.1 na cena
   */
  public init(camera: THREE.Camera, scene: THREE.Scene, layout: TheaterLayout): THREE.AudioListener {
    if (!this.listener) {
      this.listener = new THREE.AudioListener()
      camera.add(this.listener)
      this.ctx = this.listener.context

      // Compressor Master para evitar clipping quando os 6 canais + reverb + eco somarem
      this.masterCompressor = this.ctx.createDynamicsCompressor()
      this.masterCompressor.threshold.value = -6
      this.masterCompressor.knee.value = 15
      this.masterCompressor.ratio.value = 3
      this.masterCompressor.attack.value = 0.005
      this.masterCompressor.release.value = 0.1

      // Ganho Master para controle de volume e Mute limpo
      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = this.isMuted ? 0.0 : this.volume

      this.listener.gain.disconnect()
      this.listener.gain.connect(this.masterGain)
      this.masterGain.connect(this.masterCompressor)
      this.masterCompressor.connect(this.ctx.destination)

      // Barramento de som direto com absorção atmosférica de agudos por distância
      this.directHighFilter = this.ctx.createBiquadFilter()
      this.directHighFilter.type = 'lowpass'
      this.directHighFilter.frequency.value = 14000

      this.directBus = this.ctx.createGain()
      this.directBus.gain.value = 1.0

      // Channel Splitter de 6 canais para 5.1 Surround (L, R, C, LFE, SL, SR)
      this.splitter = this.ctx.createChannelSplitter(6)
      this.directHighFilter.connect(this.directBus)
      this.directBus.connect(this.splitter)

      // Mix estéreo para alimentar Reverb e Eco da sala
      const roomSend = this.ctx.createGain()
      roomSend.gain.value = 0.5
      this.splitter.connect(roomSend, 0)
      this.splitter.connect(roomSend, 1)

      // Reverb Convolver Acústico de Cinema (3.2s + passa-baixas 4.2 kHz)
      this.convolver = this.ctx.createConvolver()
      this.convolver.buffer = createImpulseResponse(3.2, 3.6, this.ctx)
      const reverbFilter = this.ctx.createBiquadFilter()
      reverbFilter.type = 'lowpass'
      reverbFilter.frequency.value = 4200
      this.reverbGain = this.ctx.createGain()
      this.reverbGain.gain.value = 0.32

      roomSend.connect(this.convolver)
      this.convolver.connect(reverbFilter)
      reverbFilter.connect(this.reverbGain)
      this.reverbGain.connect(this.listener.getInput())

      // Eco suave de parede traseira (95ms, feedback 0.22, passa-baixas 2.6 kHz)
      const echoDelay = this.ctx.createDelay(0.5)
      echoDelay.delayTime.value = 0.095
      const echoFilter = this.ctx.createBiquadFilter()
      echoFilter.type = 'lowpass'
      echoFilter.frequency.value = 2600
      const echoFeedback = this.ctx.createGain()
      echoFeedback.gain.value = 0.22
      this.echoGain = this.ctx.createGain()
      this.echoGain.gain.value = 0.16

      roomSend.connect(echoDelay)
      echoDelay.connect(echoFilter)
      echoFilter.connect(echoFeedback)
      echoFeedback.connect(echoDelay)
      echoFilter.connect(this.echoGain)
      this.echoGain.connect(this.listener.getInput())

      // Monta os 6 alto-falantes virtuais 3D (5.1 HRTF)
      this.speakers = this.createSpeakers(scene, layout)
      this.initialized = true
    } else {
      this.updatePositions(layout)
    }

    return this.listener
  }

  private createSpeakers(scene: THREE.Scene, layout: TheaterLayout): SpeakerNodes {
    if (!this.listener || !this.ctx || !this.splitter) throw new Error('Áudio não inicializado')
    const ctx = this.ctx
    const splitter = this.splitter
    const listener = this.listener

    const makeSpeaker = (x: number, y: number, z: number) => {
      const sp = new THREE.PositionalAudio(listener)
      const panner = sp.getOutput() as PannerNode
      panner.panningModel = 'HRTF'
      sp.setDistanceModel('inverse')
      sp.setRefDistance(5.5)
      sp.setRolloffFactor(1.25)
      sp.position.set(x, y, z)
      scene.add(sp)
      return sp
    }

    const { screen, room } = layout

    // 1. Front Left (Canal 0)
    const fl = makeSpeaker(screen.center.x - screen.width / 2 - 1.5, screen.center.y, screen.center.z)
    const flGain = ctx.createGain()
    flGain.gain.value = 0.85
    splitter.connect(flGain, 0)
    fl.setNodeSource(flGain)

    // 2. Front Right (Canal 1)
    const fr = makeSpeaker(screen.center.x + screen.width / 2 + 1.5, screen.center.y, screen.center.z)
    const frGain = ctx.createGain()
    frGain.gain.value = 0.85
    splitter.connect(frGain, 1)
    fr.setNodeSource(frGain)

    // 3. Center (Canal 2 + reforço mono L+R para diálogos em faixas estéreo)
    const center = makeSpeaker(screen.center.x, screen.center.y, screen.center.z)
    const cGain = ctx.createGain()
    cGain.gain.value = 1.2
    splitter.connect(cGain, 2)
    const monoDialogue = ctx.createGain()
    monoDialogue.gain.value = 0.35
    splitter.connect(monoDialogue, 0)
    splitter.connect(monoDialogue, 1)
    monoDialogue.connect(cGain)
    center.setNodeSource(cGain)

    // 4. Subwoofer (Canal 3 - LFE + crossover 120 Hz de L e R)
    const sub = makeSpeaker(screen.center.x, 0.5, screen.center.z + 1.5)
    const subFilter = ctx.createBiquadFilter()
    subFilter.type = 'lowpass'
    subFilter.frequency.value = 120
    const subGain = ctx.createGain()
    subGain.gain.value = 1.05
    splitter.connect(subGain, 3)
    const bassMix = ctx.createGain()
    bassMix.gain.value = 0.5
    splitter.connect(bassMix, 0)
    splitter.connect(bassMix, 1)
    bassMix.connect(subFilter)
    subFilter.connect(subGain)
    sub.setNodeSource(subGain)

    // 5. Surround Left (Canal 4 + delay de 45ms para faixas estéreo)
    const surrLeft = makeSpeaker(-room.width / 2 + 0.8, room.height * 0.7, room.depth * 0.45)
    const slGain = ctx.createGain()
    slGain.gain.value = 0.75
    splitter.connect(slGain, 4)
    const slDelay = ctx.createDelay()
    slDelay.delayTime.value = 0.045
    const slBleed = ctx.createGain()
    slBleed.gain.value = 0.2
    splitter.connect(slDelay, 0)
    slDelay.connect(slBleed)
    slBleed.connect(slGain)
    surrLeft.setNodeSource(slGain)

    // 6. Surround Right (Canal 5 + delay de 45ms para faixas estéreo)
    const surrRight = makeSpeaker(room.width / 2 - 0.8, room.height * 0.7, room.depth * 0.45)
    const srGain = ctx.createGain()
    srGain.gain.value = 0.75
    splitter.connect(srGain, 5)
    const srDelay = ctx.createDelay()
    srDelay.delayTime.value = 0.045
    const srBleed = ctx.createGain()
    srBleed.gain.value = 0.2
    splitter.connect(srDelay, 1)
    srDelay.connect(srBleed)
    srBleed.connect(srGain)
    surrRight.setNodeSource(srGain)

    return {
      frontLeft: fl,
      frontRight: fr,
      center,
      subwoofer: sub,
      surroundLeft: surrLeft,
      surroundRight: surrRight,
    }
  }

  /**
   * Atualiza as posições dos alto-falantes se a sala ou tela mudar
   */
  public updatePositions(layout: TheaterLayout) {
    if (!this.speakers) return
    const { screen, room } = layout
    this.speakers.frontLeft.position.set(screen.center.x - screen.width / 2 - 1.5, screen.center.y, screen.center.z)
    this.speakers.frontRight.position.set(screen.center.x + screen.width / 2 + 1.5, screen.center.y, screen.center.z)
    this.speakers.center.position.set(screen.center.x, screen.center.y, screen.center.z)
    this.speakers.subwoofer.position.set(screen.center.x, 0.5, screen.center.z + 1.5)
    this.speakers.surroundLeft.position.set(-room.width / 2 + 0.8, room.height * 0.7, room.depth * 0.45)
    this.speakers.surroundRight.position.set(room.width / 2 - 0.8, room.height * 0.7, room.depth * 0.45)
  }

  /**
   * Acústica dinâmica por distância do assento até o centro da tela:
   * - Fileiras da frente (~4m): som direto mais alto (1.35x), agudos abertos (19 kHz), reverb contido (0.24), eco discreto (0.12)
   * - Fundo da sala / visão geral: som direto mais baixo (0.45x), absorção atmosférica (8.5 kHz), reverb amplo (0.46), eco perceptível (0.24)
   */
  public updateSeatAcoustics(camera: THREE.Camera, layout: TheaterLayout) {
    if (!this.initialized || !this.ctx || !this.listener || !this.directBus || !this.directHighFilter || !this.reverbGain || !this.echoGain) {
      return
    }

    camera.updateMatrixWorld()
    this.listener.updateMatrixWorld(true)

    camera.getWorldPosition(this.tempCamPos)
    const dist = this.tempCamPos.distanceTo(layout.screen.center)

    const minDist = 4.0
    const maxDist = Math.max(16.0, layout.room.depth * 1.05)
    const t = Math.max(0, Math.min(1, (dist - minDist) / (maxDist - minDist)))

    const directLevel = THREE.MathUtils.lerp(1.35, 0.45, t)
    const highCutoff = THREE.MathUtils.lerp(19000, 8500, t)
    const reverbLevel = THREE.MathUtils.lerp(0.24, 0.46, t)
    const echoLevel = THREE.MathUtils.lerp(0.12, 0.24, t)

    const now = this.ctx.currentTime
    this.directBus.gain.setTargetAtTime(directLevel, now, 0.08)
    this.directHighFilter.frequency.setTargetAtTime(highCutoff, now, 0.08)
    this.reverbGain.gain.setTargetAtTime(reverbLevel, now, 0.08)
    this.echoGain.gain.setTargetAtTime(echoLevel, now, 0.08)
  }

  /**
   * Conecta um elemento HTMLVideoElement no pipeline 5.1
   */
  public attachVideo(video: HTMLMediaElement) {
    this.currentVideo = video
    if (!this.ctx || !this.directHighFilter) return

    // Mantém volume nativo em 1.0 e desmutado para evitar atenuação dupla na Web Audio API
    video.muted = false
    video.volume = 1.0

    let source = this.connectedVideos.get(video)
    if (!source) {
      try {
        source = this.ctx.createMediaElementSource(video)
        this.connectedVideos.set(video, source)
        source.connect(this.directHighFilter)
      } catch (err) {
        console.warn('[AudioManager] Fonte já conectada ou erro:', err)
      }
    }

    this.updateGain()
    this.resume()
  }

  public detachVideo(video: HTMLMediaElement) {
    if (this.currentVideo === video) {
      this.currentVideo = null
    }
  }

  public isVideoAttached(video: HTMLMediaElement): boolean {
    return this.connectedVideos.has(video)
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted
    this.updateGain()
    if (!muted) {
      this.resume()
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol))
    this.updateGain()
  }

  private updateGain() {
    if (!this.masterGain || !this.ctx) return
    const target = this.isMuted ? 0 : this.volume
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02)
  }

  public resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
  }

  public isReady(): boolean {
    return this.initialized
  }
}

export const audioManager = new Spatial51AudioManager()
