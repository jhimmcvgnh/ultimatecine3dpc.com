/**
 * Servidor de Áudio e Streaming de Mídia do Cinema 3D
 * Extraído do Cine 3D v1
 * 
 * Funcionalidades:
 * - Leitura e probe de faixas de áudio embutidas (Dual Áudio / Multi-áudio / MKV / MP4)
 * - Transcodificação ao vivo de faixas de áudio para WebM Opus 5.1 Surround via FFmpeg
 * - Streaming otimizado de vídeo para renderização na tela 3D
 */

const express = require('express');
const cors = require('cors');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;
const path = require('path');
const fs = require('fs');

if (ffmpegPath) ffmpeg.setFfmpegPath(ffmpegPath);
if (ffprobePath) ffmpeg.setFfprobePath(ffprobePath);

const app = express();
app.use(cors());
app.use(express.json());

const MOVIES_DIR = path.join(__dirname, '..', 'movies');
if (!fs.existsSync(MOVIES_DIR)) {
  fs.mkdirSync(MOVIES_DIR, { recursive: true });
}

// 1. Obter Metadados (Listar todas as faixas de áudio e legendas do arquivo)
app.get('/api/metadata/:filename', (req, res) => {
  const file = path.join(MOVIES_DIR, req.params.filename);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Arquivo não encontrado' });
  
  ffmpeg.ffprobe(file, (err, metadata) => {
    if (err) {
      console.error('[FFprobe Error]:', err);
      return res.status(500).json({ error: 'Falha ao analisar arquivo com FFprobe' });
    }
    
    const audioTracks = [];
    const subtitleTracks = [];
    
    if (metadata && metadata.streams) {
      metadata.streams.forEach(stream => {
        if (stream.codec_type === 'audio') {
          audioTracks.push({
            index: stream.index,
            language: stream.tags?.language || stream.tags?.LANGUAGE || 'Desconhecido',
            title: stream.tags?.title || stream.tags?.TITLE || `Faixa de Áudio ${audioTracks.length + 1}`,
            codec: stream.codec_name,
            channels: stream.channels
          });
        } else if (stream.codec_type === 'subtitle') {
          subtitleTracks.push({
            index: stream.index,
            language: stream.tags?.language || stream.tags?.LANGUAGE || 'Desconhecido',
            title: stream.tags?.title || stream.tags?.TITLE || `Legenda ${subtitleTracks.length + 1}`,
            codec: stream.codec_name
          });
        }
      });
    }
    
    res.json({ audioTracks, subtitleTracks });
  });
});

// 2. Extrair Faixa de Áudio em Tempo Real (Transcode ao vivo para WebM Opus com 6 canais)
app.get('/audio/:filename/:trackIndex', (req, res) => {
  const file = path.join(MOVIES_DIR, req.params.filename);
  const trackIndex = parseInt(req.params.trackIndex);
  const start = parseFloat(req.query.start) || 0;
  
  if (!fs.existsSync(file)) return res.status(404).send('Arquivo não encontrado');
  
  res.setHeader('Content-Type', 'audio/webm');
  res.setHeader('Access-Control-Allow-Origin', '*');
  
  const command = ffmpeg(file)
    .setStartTime(start)
    .outputOptions([
      `-map 0:${trackIndex}`,
      '-c:a libopus',
      '-b:a 320k',
      '-ac 6', // 6 canais para 5.1 Surround
      '-f webm'
    ])
    .on('error', () => {
      // Normal quando o cliente interrompe a conexão ou pula trecho
    });
    
  command.pipe(res);
  
  req.on('close', () => {
    try { command.kill('SIGKILL'); } catch {}
  });
});

// 3. Streaming de Vídeo Local com suporte a Range Requests e CORS
app.get('/stream/:filename', (req, res) => {
  const file = path.join(MOVIES_DIR, req.params.filename);
  if (!fs.existsSync(file)) return res.status(404).send('Não encontrado');

  const stat = fs.statSync(file);
  const fileSize = stat.size;
  const range = req.headers.range;

  const ext = path.extname(req.params.filename).toLowerCase();
  let contentType = 'video/mp4';
  if (ext === '.mkv') contentType = 'video/x-matroska';
  else if (ext === '.webm') contentType = 'video/webm';

  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    let end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (end >= fileSize) end = fileSize - 1;

    const chunksize = (end - start) + 1;
    const fileStream = fs.createReadStream(file, { start, end, highWaterMark: 1024 * 1024 });

    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    };
    res.writeHead(206, head);
    fileStream.pipe(res);
  } else {
    const head = {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*'
    };
    res.writeHead(200, head);
    fs.createReadStream(file, { highWaterMark: 1024 * 512 }).pipe(res);
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`🍿 Servidor de Áudio Espacial ativo na porta ${PORT}`);
  console.log(`🎬 Coloque seus filmes na pasta: ${MOVIES_DIR}`);
});

