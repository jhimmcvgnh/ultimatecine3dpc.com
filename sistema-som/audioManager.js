import * as THREE from 'three';

/**
 * Sistema de Áudio Espacial 5.1 Surround com Reverb de Cinema
 * Extraído do Cine 3D v1
 */

let initialized = false;
let audioListener = null;
let currentExternalAudio = null;
let currentSourceNode = null;
let videoSourceNode = null;
let videoGainNode = null;
let audioSplitter = null;
let audioCtx = null;
let mainVideo = null;
let currentExternalStartTime = 0;
let speakers = [];

// Gera synthetic impulse response para o reverb acústico de sala de cinema
function createImpulseResponse(duration, decay, ctx) {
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

/**
 * Inicializa o sistema de som espacial 5.1
 * @param {THREE.Camera} camera - Câmera da cena (onde o AudioListener será acoplado)
 * @param {THREE.Scene} scene - Cena Three.js (onde os alto-falantes virtuais serão adicionados)
 * @param {HTMLMediaElement} video - Elemento de vídeo
 * @param {Object} [config] - Dimensões opcionais da sala e tela
 */
export function initAudio(camera, scene, video, config = {}) {
  const ROOM_W = config.ROOM_W ?? 28;
  const ROOM_H = config.ROOM_H ?? 10;
  const SCR_W = config.SCR_W ?? 18;
  const SCR_Z = config.SCR_Z ?? -14;
  const SCR_Y = config.SCR_Y ?? 5.5;

  if (initialized && audioListener) {
    if (video && video !== mainVideo) {
      connectVideoElement(video);
    }
    return;
  }
  
  // 1. Cria o ouvinte (ouvidos do usuário) e acopla à câmera
  audioListener = new THREE.AudioListener();
  camera.add(audioListener);
  
  const ctx = audioListener.context;
  audioCtx = ctx;
  
  // Compressor Master para evitar clipping e distorção ao somar os canais
  const masterCompressor = ctx.createDynamicsCompressor();
  masterCompressor.threshold.value = -6;
  masterCompressor.knee.value = 15;
  masterCompressor.ratio.value = 3;
  masterCompressor.attack.value = 0.005;
  masterCompressor.release.value = 0.1;
  
  audioListener.gain.disconnect();
  audioListener.gain.connect(masterCompressor);
  masterCompressor.connect(ctx.destination);
  
  // Garante que o AudioContext seja retomado
  if (ctx.state === 'suspended') {
    ctx.resume();
  }

  // Divisor de canais: 6 canais (L, R, C, LFE, SL, SR) para Surround 5.1
  audioSplitter = ctx.createChannelSplitter(6);

  // 2. Convolver Reverb Global do Cinema
  const convolver = ctx.createConvolver();
  convolver.buffer = createImpulseResponse(3.5, 4.0, ctx);
  const reverbGain = ctx.createGain();
  reverbGain.gain.value = 0.08; // Reverb suave e realista
  convolver.connect(reverbGain);
  reverbGain.connect(audioListener.getInput());
  
  // Alimenta canais L e R no reverb para não embaçar os diálogos centrais
  const reverbMix = ctx.createGain();
  audioSplitter.connect(reverbMix, 0);
  audioSplitter.connect(reverbMix, 1);
  reverbMix.connect(convolver);

  // Helper para criar caixas de som físicas 3D
  function createSpeaker(x, y, z, refDist = 12) {
    const speaker = new THREE.PositionalAudio(audioListener);
    speaker.setRefDistance(refDist);
    speaker.setRolloffFactor(1);
    speaker.setDistanceModel('exponential');
    speaker.position.set(x, y, z);
    scene.add(speaker);
    speakers.push(speaker);
    return speaker;
  }

  // 3. Front Left (Canal 0)
  const frontLeft = createSpeaker(-SCR_W/2 - 2, SCR_Y, SCR_Z);
  const flGain = ctx.createGain(); flGain.gain.value = 0.8;
  audioSplitter.connect(flGain, 0);
  frontLeft.setNodeSource(flGain);

  // 4. Front Right (Canal 1)
  const frontRight = createSpeaker(SCR_W/2 + 2, SCR_Y, SCR_Z);
  const frGain = ctx.createGain(); frGain.gain.value = 0.8;
  audioSplitter.connect(frGain, 1);
  frontRight.setNodeSource(frGain);

  // 5. Center Speaker (Canal 2 - Diálogos / Vozes)
  const center = createSpeaker(0, SCR_Y, SCR_Z);
  const centerGain = ctx.createGain(); centerGain.gain.value = 1.2; 
  audioSplitter.connect(centerGain, 2);
  center.setNodeSource(centerGain);

  // 6. Subwoofer (Canal 3 LFE + Bass Management de L e R)
  const sub = createSpeaker(0, 0.5, SCR_Z + 2);
  const subFilter = ctx.createBiquadFilter();
  subFilter.type = 'lowpass';
  subFilter.frequency.value = 120; // Corte a 120Hz para graves pesados
  
  const subGain = ctx.createGain(); subGain.gain.value = 1.0;
  audioSplitter.connect(subGain, 3); // Canal LFE puro
  
  const bassMix = ctx.createGain(); bassMix.gain.value = 0.5;
  audioSplitter.connect(bassMix, 0);
  audioSplitter.connect(bassMix, 1);
  bassMix.connect(subFilter);
  subFilter.connect(subGain);
  
  sub.setNodeSource(subGain);

  // 7. Surround Left (Canal 4 Surround Real + atraso de bleed para estéreo)
  const surrLeft = createSpeaker(-ROOM_W/2 + 1, ROOM_H * 0.7, 5, 8);
  const slGain = ctx.createGain(); slGain.gain.value = 0.7;
  audioSplitter.connect(slGain, 4);
  
  const slDelay = ctx.createDelay(); slDelay.delayTime.value = 0.045;
  const slBleed = ctx.createGain(); slBleed.gain.value = 0.15;
  audioSplitter.connect(slDelay, 0); slDelay.connect(slBleed); slBleed.connect(slGain);
  
  surrLeft.setNodeSource(slGain);

  // 8. Surround Right (Canal 5 Surround Real + atraso de bleed para estéreo)
  const surrRight = createSpeaker(ROOM_W/2 - 1, ROOM_H * 0.7, 5, 8);
  const srGain = ctx.createGain(); srGain.gain.value = 0.7;
  audioSplitter.connect(srGain, 5);
  
  const srDelay = ctx.createDelay(); srDelay.delayTime.value = 0.045;
  const srBleed = ctx.createGain(); srBleed.gain.value = 0.15;
  audioSplitter.connect(srDelay, 1); srDelay.connect(srBleed); srBleed.connect(srGain);
  
  surrRight.setNodeSource(srGain);

  if (video) {
    connectVideoElement(video);
  }

  initialized = true;
}

function connectVideoElement(video) {
  if (!audioCtx || !audioSplitter) return;
  mainVideo = video;
  video.muted = false;

  try {
    videoSourceNode = audioCtx.createMediaElementSource(video);
    videoGainNode = audioCtx.createGain();
    videoGainNode.gain.value = 1.0;
    videoSourceNode.connect(videoGainNode);
    videoGainNode.connect(audioSplitter);
  } catch (err) {
    console.warn('[AudioManager] video source already connected:', err);
  }

  // Sincronização com faixas de áudio externas
  video.addEventListener('play', () => { if (currentExternalAudio) currentExternalAudio.play(); });
  video.addEventListener('pause', () => { if (currentExternalAudio) currentExternalAudio.pause(); });
  video.addEventListener('seeking', () => {
    if (currentExternalAudio) currentExternalAudio.pause();
  });
  video.addEventListener('seeked', () => {
    if (currentExternalAudio && currentExternalAudio.dataset.rawUrl) {
      switchAudioTrack(currentExternalAudio.dataset.rawUrl);
    }
  });
}

export function resumeAudio() {
  if (audioListener && audioListener.context.state === 'suspended') {
    audioListener.context.resume();
  }
}

export function setMasterVolume(val) {
  if (videoGainNode) {
    videoGainNode.gain.value = Math.max(0, Math.min(1, val));
  }
}

export function switchAudioTrack(url) {
  if (!url) {
    if (currentExternalAudio) {
      currentExternalAudio.pause();
      currentExternalAudio.removeAttribute('src');
      currentExternalAudio.load();
    }
    if (videoGainNode) videoGainNode.gain.value = 1.0;
    return;
  }

  currentExternalStartTime = mainVideo ? mainVideo.currentTime : 0;
  
  if (!currentExternalAudio) {
    currentExternalAudio = new Audio();
    currentExternalAudio.crossOrigin = 'anonymous';
    currentSourceNode = audioCtx.createMediaElementSource(currentExternalAudio);
    currentSourceNode.connect(audioSplitter);
  } else {
    currentExternalAudio.pause();
    currentExternalAudio.removeAttribute('src');
    currentExternalAudio.load();
  }
  
  if (videoGainNode) videoGainNode.gain.value = 0.0;
  
  currentExternalAudio.dataset.rawUrl = url;
  currentExternalAudio.src = `${url}?start=${currentExternalStartTime}`;
  currentExternalAudio.onerror = (e) => {
    console.error('[AudioManager] Erro ao carregar faixa de áudio externa:', e);
  };
  
  if (mainVideo && !mainVideo.paused) {
    currentExternalAudio.play().catch(err => console.error('Audio play failed:', err));
  }
}

export function resetAudioToNative() {
  switchAudioTrack(null);
}
