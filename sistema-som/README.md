# 🔊 Sistema de Som Espacial 5.1 Surround & Acústica de Cinema 3D

Este módulo traz o sistema completo de **áudio espacial 5.1 surround** e **acústica física de cinema** extraído do projeto **Cine 3D v1** para o **Cine 3D v2**.

---

## 🎧 Visão Geral da Arquitetura de Som

O sistema utiliza a **Web Audio API** integrada ao **Three.js** (`THREE.AudioListener` e `THREE.PositionalAudio`) para simular uma sala de cinema real:

```
[ Vídeo HTML5 / Faixa Externa ]
             │
             ▼
    [ MediaElementSource ]
             │
             ▼
   [ ChannelSplitter(6) ]  ───► 6 Canais Surround (5.1)
    │   │   │   │   │   │
    │   │   │   │   │   └── Canal 5: Surround Direito (Parede lateral R + Delay)
    │   │   │   │   └────── Canal 4: Surround Esquerdo (Parede lateral L + Delay)
    │   │   │   └────────── Canal 3: Subwoofer LFE (Crossover passa-baixas 120Hz)
    │   │   └────────────── Canal 2: Caixa Central (Diálogos e Vozes com ganho 1.2x)
    │   └────────────────── Canal 1: Frontal Direito (Ao lado direito da tela)
    └────────────────────── Canal 0: Frontal Esquerdo (Ao lado esquerdo da tela)
             │
             ├──► [ Convolver Reverb (Impulse Response de Sala de Cinema 3.5s) ]
             │
             ▼
    [ Master Dynamics Compressor (-6dB threshold, previne distorção / clipping) ]
             │
             ▼
    [ Ouvinte 3D (Câmera / Head / Assento onde o usuário sentou) ]
```

---

## 🏛️ Posicionamento Físico das Caixas de Som na Sala 3D

1. **Frontal Esquerda (`frontLeft` - Canal 0)**:
   - Localizada à esquerda da tela (`x = screenCenter.x - screenWidth/2 - 1.5`, `y = screenCenter.y`, `z = screenCenter.z`).
   - Ganho: `0.8` (Equilibrado para efeitos sonoros e trilha).

2. **Frontal Direita (`frontRight` - Canal 1)**:
   - Localizada à direita da tela (`x = screenCenter.x + screenWidth/2 + 1.5`, `y = screenCenter.y`, `z = screenCenter.z`).
   - Ganho: `0.8`.

3. **Central (`center` - Canal 2)**:
   - Focada exclusivamente em diálogos e vozes com clareza cristalina.
   - Posicionada no centro exato da tela (`screenCenter.x`, `screenCenter.y`, `screenCenter.z`).
   - Ganho calibrado: `1.2` (Vozes nítidas e destacadas sem ofuscar a trilha sonora).

4. **Subwoofer LFE + Bass Management (`subwoofer` - Canal 3)**:
   - Localizado abaixo da tela no chão (`y = 0.5`).
   - Possui filtro `BiquadFilter` passa-baixas com corte em **120 Hz**.
   - Recebe o canal LFE dedicado mais o cruzamento de graves dos canais L e R, garantindo graves profundos mesmo em vídeos com apenas áudio estéreo.

5. **Surround Esquerdo (`surroundLeft` - Canal 4)**:
   - Posicionado na parede lateral esquerda da plateia (`-roomWidth / 2 + 0.8`, altura `roomHeight * 0.7`).
   - Possui linha de delay de `45ms` e ganho de dispersão para envolver o espectador sentado.

6. **Surround Direito (`surroundRight` - Canal 5)**:
   - Posicionado na parede lateral direita da plateia (`roomWidth / 2 - 0.8`, altura `roomHeight * 0.7`).
   - Linha de delay de `45ms` e dispersão.

---

## 📁 Arquivos Incluídos nesta Pasta

| Arquivo | Descrição |
|---|---|
| `audioManager.ts` | Versão moderna em TypeScript com suporte a React Three Fiber e layouts dinâmicos de cinema |
| `audioManager.js` | Versão JavaScript pura diretamente herdada e adaptada do Cine 3D v1 |
| `audioServer.js` | Servidor Node.js Express + FFmpeg para extrair e transcodificar faixas de áudio em tempo real (Multi-áudio / Dual áudio) |
| `README.md` | Guia completo de uso e arquitetura |

---

## 🚀 Como Usar no Cine 3D v2

### 1. No React Three Fiber (R3F)

O `audioManager.ts` já está preparado como singleton ou classe instanciável:

```tsx
import { audioManager } from './audioManager';

// Ao inicializar a cena 3D (ex: dentro de um componente R3F):
const { camera, scene } = useThree();
const theater = useTheater((s) => s.theater);

useEffect(() => {
  audioManager.init(camera, scene, {
    screenWidth: theater.screen.width,
    screenHeight: theater.screen.height,
    screenCenter: theater.screen.center,
    roomWidth: theater.room.width,
    roomHeight: theater.room.height,
    roomDepth: theater.room.depth,
  });
}, [camera, scene, theater]);

// Ao reproduzir um vídeo HTML5:
useEffect(() => {
  if (videoElement) {
    audioManager.attachVideo(videoElement);
  }
  return () => {
    if (videoElement) audioManager.detachVideo(videoElement);
  };
}, [videoElement]);

// Controle de Mute / Desmuta:
audioManager.setMuted(false); // Ativa o som espacial
```

### 2. Com o Servidor de Áudio FFmpeg (`audioServer.js`)

Se você quiser carregar filmes locais (`.mkv`, `.mp4`) com múltiplas faixas de dublagem e idiomas:

1. Instale as dependências:
   ```bash
   npm install express cors fluent-ffmpeg ffmpeg-static ffprobe-static
   ```
2. Inicie o servidor:
   ```bash
   node audioServer.js
   ```
3. O servidor extrai em tempo real qualquer faixa de áudio selecionada e transmite em stream WebM Opus de alta qualidade com 6 canais 5.1!
