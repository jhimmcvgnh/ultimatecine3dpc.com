import * as THREE from 'three';

export interface AudioRoomConfig {
  roomWidth: number;
  roomHeight: number;
  roomDepth: number;
  screenWidth: number;
  screenHeight: number;
  screenCenter: { x: number; y: number; z: number };
}

export interface SpeakerNodes {
  frontLeft: THREE.PositionalAudio;
  frontRight: THREE.PositionalAudio;
  center: THREE.PositionalAudio;
  subwoofer: THREE.PositionalAudio;
  surroundLeft: THREE.PositionalAudio;
  surroundRight: THREE.PositionalAudio;
}

/**
 * Cria synthetic impulse response para o reverb da sala de cinema
 */
export function createImpulseResponse(duration: number, decay: number, ctx: AudioContext): AudioBuffer {
  const length = ctx.sampleRate * duration;
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);
  for (let i = 0; i < length; i++) {
    left[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    right[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
  }
  return impulse;
}

export class Spatial51AudioManager {
  private listener: THREE.AudioListener | null = null;
  private ctx: AudioContext | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private speakers: SpeakerNodes | null = null;
  private connectedVideos = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private currentVideo: HTMLMediaElement | null = null;
  private currentExternalAudio: HTMLAudioElement | null = null;
  private currentExternalSource: MediaElementAudioSourceNode | null = null;
  private isMuted = true;
  private volume = 1.0;

  /**
   * Inicializa o AudioListener na câmera e monta o grafo 5.1 na cena
   */
  public init(camera: THREE.Camera, scene: THREE.Scene, config: AudioRoomConfig): THREE.AudioListener {
    if (!this.listener) {
      this.listener = new THREE.AudioListener();
      camera.add(this.listener);
      this.ctx = this.listener.context;

      // Compressor Master contra distorções e picos de soma
      this.masterCompressor = this.ctx.createDynamicsCompressor();
      this.masterCompressor.threshold.value = -6;
      this.masterCompressor.knee.value = 15;
      this.masterCompressor.ratio.value = 3;
      this.masterCompressor.attack.value = 0.005;
      this.masterCompressor.release.value = 0.1;

      // Ganho Master para controle de volume e Mute limpo
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0.0 : this.volume;

      this.listener.gain.disconnect();
      this.listener.gain.connect(this.masterGain);
      this.masterGain.connect(this.masterCompressor);
      this.masterCompressor.connect(this.ctx.destination);

      // Channel Splitter de 6 canais para 5.1 Surround (L, R, C, LFE, SL, SR)
      this.splitter = this.ctx.createChannelSplitter(6);

      // Reverb Convolver Acústico de Cinema
      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = createImpulseResponse(3.5, 4.0, this.ctx);
      const reverbGain = this.ctx.createGain();
      reverbGain.gain.value = 0.08;
      this.convolver.connect(reverbGain);
      reverbGain.connect(this.listener.getInput());

      // Alimenta L e R no Reverb
      const reverbMix = this.ctx.createGain();
      this.splitter.connect(reverbMix, 0);
      this.splitter.connect(reverbMix, 1);
      reverbMix.connect(this.convolver);

      // Monta os 6 alto-falantes virtuais 3D
      this.speakers = this.createSpeakers(scene, config);
    } else {
      this.updatePositions(config);
    }

    return this.listener;
  }

  private createSpeakers(scene: THREE.Scene, config: AudioRoomConfig): SpeakerNodes {
    if (!this.listener || !this.ctx || !this.splitter) throw new Error('Audio não inicializado');
    const ctx = this.ctx;
    const splitter = this.splitter;
    const listener = this.listener;

    const makeSpeaker = (x: number, y: number, z: number, refDist = 12) => {
      const sp = new THREE.PositionalAudio(listener);
      sp.setRefDistance(refDist);
      sp.setRolloffFactor(1);
      sp.setDistanceModel('exponential');
      sp.position.set(x, y, z);
      scene.add(sp);
      return sp;
    };

    const { screenWidth, screenCenter, roomWidth, roomHeight, roomDepth } = config;

    // 1. Front Left (Canal 0)
    const fl = makeSpeaker(screenCenter.x - screenWidth / 2 - 1.5, screenCenter.y, screenCenter.z);
    const flGain = ctx.createGain(); flGain.gain.value = 0.8;
    splitter.connect(flGain, 0);
    fl.setNodeSource(flGain);

    // 2. Front Right (Canal 1)
    const fr = makeSpeaker(screenCenter.x + screenWidth / 2 + 1.5, screenCenter.y, screenCenter.z);
    const frGain = ctx.createGain(); frGain.gain.value = 0.8;
    splitter.connect(frGain, 1);
    fr.setNodeSource(frGain);

    // 3. Center (Canal 2 - Diálogos)
    const center = makeSpeaker(screenCenter.x, screenCenter.y, screenCenter.z);
    const cGain = ctx.createGain(); cGain.gain.value = 1.2;
    splitter.connect(cGain, 2);
    center.setNodeSource(cGain);

    // 4. Subwoofer (Canal 3 - LFE + Baixas frequências de L e R)
    const sub = makeSpeaker(screenCenter.x, 0.5, screenCenter.z + 1.5);
    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.value = 120; // 120 Hz crossover
    const subGain = ctx.createGain(); subGain.gain.value = 1.0;
    splitter.connect(subGain, 3);
    const bassMix = ctx.createGain(); bassMix.gain.value = 0.5;
    splitter.connect(bassMix, 0);
    splitter.connect(bassMix, 1);
    bassMix.connect(subFilter);
    subFilter.connect(subGain);
    sub.setNodeSource(subGain);

    // 5. Surround Left (Canal 4 + Delay e Bleed para faixas estéreo)
    const surrLeft = makeSpeaker(-roomWidth / 2 + 0.8, roomHeight * 0.7, roomDepth * 0.45, 8);
    const slGain = ctx.createGain(); slGain.gain.value = 0.7;
    splitter.connect(slGain, 4);
    const slDelay = ctx.createDelay(); slDelay.delayTime.value = 0.045;
    const slBleed = ctx.createGain(); slBleed.gain.value = 0.15;
    splitter.connect(slDelay, 0); slDelay.connect(slBleed); slBleed.connect(slGain);
    surrLeft.setNodeSource(slGain);

    // 6. Surround Right (Canal 5 + Delay e Bleed para faixas estéreo)
    const surrRight = makeSpeaker(roomWidth / 2 - 0.8, roomHeight * 0.7, roomDepth * 0.45, 8);
    const srGain = ctx.createGain(); srGain.gain.value = 0.7;
    splitter.connect(srGain, 5);
    const srDelay = ctx.createDelay(); srDelay.delayTime.value = 0.045;
    const srBleed = ctx.createGain(); srBleed.gain.value = 0.15;
    splitter.connect(srDelay, 1); srDelay.connect(srBleed); srBleed.connect(srGain);
    surrRight.setNodeSource(srGain);

    return {
      frontLeft: fl,
      frontRight: fr,
      center,
      subwoofer: sub,
      surroundLeft: surrLeft,
      surroundRight: surrRight,
    };
  }

  /**
   * Atualiza as posições dos alto-falantes se a sala ou tela mudar
   */
  public updatePositions(config: AudioRoomConfig) {
    if (!this.speakers) return;
    const { screenWidth, screenCenter, roomWidth, roomHeight, roomDepth } = config;
    this.speakers.frontLeft.position.set(screenCenter.x - screenWidth / 2 - 1.5, screenCenter.y, screenCenter.z);
    this.speakers.frontRight.position.set(screenCenter.x + screenWidth / 2 + 1.5, screenCenter.y, screenCenter.z);
    this.speakers.center.position.set(screenCenter.x, screenCenter.y, screenCenter.z);
    this.speakers.subwoofer.position.set(screenCenter.x, 0.5, screenCenter.z + 1.5);
    this.speakers.surroundLeft.position.set(-roomWidth / 2 + 0.8, roomHeight * 0.7, roomDepth * 0.45);
    this.speakers.surroundRight.position.set(roomWidth / 2 - 0.8, roomHeight * 0.7, roomDepth * 0.45);
  }

  /**
   * Conecta um elemento HTMLVideoElement no pipeline 5.1
   */
  public attachVideo(video: HTMLMediaElement) {
    if (!this.ctx || !this.splitter) return;
    this.currentVideo = video;

    // Desmuta o elemento nativo para que as amostras PCM cheguem ao Web Audio
    video.muted = false;

    let source = this.connectedVideos.get(video);
    if (!source) {
      try {
        source = this.ctx.createMediaElementSource(video);
        this.connectedVideos.set(video, source);
        source.connect(this.splitter);
      } catch (err) {
        console.warn('[AudioManager] Source already connected or error:', err);
      }
    }

    this.updateGain();
    this.resume();
  }

  public detachVideo(video: HTMLMediaElement) {
    if (this.currentVideo === video) {
      this.currentVideo = null;
    }
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    this.updateGain();
    if (!muted) {
      this.resume();
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    this.updateGain();
  }

  private updateGain() {
    if (!this.masterGain || !this.ctx) return;
    const target = this.isMuted ? 0 : this.volume;
    this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
  }

  public resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public switchAudioTrack(url: string | null) {
    if (!url) {
      if (this.currentExternalAudio) {
        this.currentExternalAudio.pause();
        this.currentExternalAudio.removeAttribute('src');
        this.currentExternalAudio.load();
      }
      this.setMuted(this.isMuted);
      return;
    }

    if (!this.ctx || !this.splitter) return;

    if (!this.currentExternalAudio) {
      this.currentExternalAudio = new Audio();
      this.currentExternalAudio.crossOrigin = 'anonymous';
      this.currentExternalSource = this.ctx.createMediaElementSource(this.currentExternalAudio);
      this.currentExternalSource.connect(this.splitter);
    } else {
      this.currentExternalAudio.pause();
      this.currentExternalAudio.removeAttribute('src');
      this.currentExternalAudio.load();
    }

    const start = this.currentVideo ? this.currentVideo.currentTime : 0;
    this.currentExternalAudio.src = `${url}?start=${start}`;
    if (this.currentVideo && !this.currentVideo.paused) {
      this.currentExternalAudio.play().catch(() => {});
    }
  }
}

export const audioManager = new Spatial51AudioManager();
