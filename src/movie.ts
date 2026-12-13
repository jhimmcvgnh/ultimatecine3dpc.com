// What is playing on the big screen.
// - youtube: shown with YouTube's own player in 3D (CSS3D).
// - vimeo: shown with Vimeo's player in 3D (CSS3D).
// - twitch: shown with Twitch's live/VOD player in 3D (CSS3D).
// - iframe: general iframe embeds (Google Drive preview, Dailymotion, Loom, etc.) in 3D (CSS3D).
// - screenshare: real-time local display/window/tab capture rendered as WebGL texture with live cinema lighting.
// - file: direct .mp4 / .webm link or local file, drawn as a real WebGL video texture (needs CORS if remote).
// - stream: an HLS (.m3u8) adaptive stream, also a real WebGL texture.
export type Movie =
  | { kind: 'youtube'; id: string; start: number; url: string; title?: string }
  | { kind: 'vimeo'; id: string; url: string; title?: string }
  | { kind: 'twitch'; channel?: string; videoId?: string; url: string; title?: string }
  | { kind: 'screenshare'; stream: MediaStream; title: string; url?: string }
  | { kind: 'iframe'; url: string; embedUrl: string; title?: string; provider: string }
  | {
    kind: 'file'
    url: string
    title?: string
    size?: number
    isLocal?: boolean
    file?: File
  }
  | { kind: 'stream'; url: string; title?: string }

// A short, stable key so two Movie objects for the same video compare equal.
export function movieKey(movie: Movie | null) {
  if (!movie) return null
  if (movie.kind === 'youtube') return `youtube:${movie.id}`
  if (movie.kind === 'vimeo') return `vimeo:${movie.id}`
  if (movie.kind === 'twitch') return `twitch:${movie.videoId ?? movie.channel}`
  if (movie.kind === 'screenshare') return `screenshare:${movie.stream.id}`
  if (movie.kind === 'iframe') return `iframe:${movie.embedUrl}`
  return `${movie.kind}:${movie.url}`
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00'
  const s = Math.floor(seconds)
  const sec = s % 60
  const min = Math.floor(s / 60) % 60
  const hr = Math.floor(s / 3600)
  if (hr > 0) {
    return `${hr}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const YOUTUBE_ID = /^[\w-]{11}$/

function parseStart(t: string | null) {
  if (!t) return 0
  if (/^\d+$/.test(t)) return Number(t)
  const m = t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/)
  if (!m) return 0
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
}

// Turns whatever the user pasted into a Movie, or null if we can't play it.
export function parseMovieUrl(input: string): Movie | null {
  const text = input.trim()
  if (!text) return null
  if (YOUTUBE_ID.test(text)) return { kind: 'youtube', id: text, start: 0, url: text, title: 'YouTube' }

  let url: URL
  try {
    url = new URL(text.startsWith('http') || text.startsWith('blob:') ? text : `https://${text}`)
  } catch {
    return null
  }

  if (url.protocol === 'blob:') {
    return { kind: 'file', url: url.href, isLocal: true, title: 'Arquivo local' }
  }

  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '').toLowerCase()
  const start = parseStart(url.searchParams.get('t') ?? url.searchParams.get('start'))

  // 1. YouTube
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1, 12)
    return YOUTUBE_ID.test(id) ? { kind: 'youtube', id, start, url: text, title: 'YouTube' } : null
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const fromQuery = url.searchParams.get('v')
    const fromPath = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/)?.[1]
    const id = fromQuery ?? fromPath
    return id && YOUTUBE_ID.test(id) ? { kind: 'youtube', id, start, url: text, title: 'YouTube' } : null
  }

  // 2. Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = url.pathname.match(/(\d{6,12})/)
    if (m) {
      return { kind: 'vimeo', id: m[1], url: text, title: `Vimeo #${m[1]}` }
    }
  }

  // 3. Twitch
  if (host === 'twitch.tv') {
    const videoMatch = url.pathname.match(/\/videos\/(\d+)/)
    if (videoMatch) {
      return { kind: 'twitch', videoId: videoMatch[1], url: text, title: `Twitch VOD (${videoMatch[1]})` }
    }
    const channel = url.pathname.replace(/^\/+/, '').split('/')[0]
    if (channel && !['directory', 'p', 'downloads', 'jobs', 'settings'].includes(channel.toLowerCase())) {
      return { kind: 'twitch', channel, url: text, title: `Twitch: ${channel}` }
    }
  }

  // 4. Google Drive
  if (host === 'drive.google.com') {
    const match = url.pathname.match(/\/file\/d\/([\w-]+)/) || url.searchParams.get('id')
    const fileId = typeof match === 'string' ? match : match?.[1]
    if (fileId) {
      return {
        kind: 'iframe',
        provider: 'Google Drive',
        url: text,
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
        title: 'Google Drive Vídeo',
      }
    }
  }

  // 5. Dropbox (Convert download/share link to direct raw streaming link)
  if (host === 'dropbox.com') {
    const rawUrl = new URL(url.href)
    rawUrl.searchParams.set('raw', '1')
    return {
      kind: 'file',
      url: rawUrl.href,
      title: 'Dropbox Vídeo',
    }
  }

  // 6. Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    let id = ''
    if (host === 'dai.ly') {
      id = url.pathname.slice(1).split('?')[0]
    } else {
      const match = url.pathname.match(/\/video\/([\w-]+)/)
      id = match?.[1] ?? ''
    }
    if (id) {
      return {
        kind: 'iframe',
        provider: 'Dailymotion',
        url: text,
        embedUrl: `https://www.dailymotion.com/embed/video/${id}?autoplay=1&mute=1&controls=0`,
        title: `Dailymotion (${id})`,
      }
    }
  }

  // 7. Loom
  if (host === 'loom.com') {
    const match = url.pathname.match(/\/(?:share|embed)\/([\w-]+)/)
    if (match?.[1]) {
      return {
        kind: 'iframe',
        provider: 'Loom',
        url: text,
        embedUrl: `https://www.loom.com/embed/${match[1]}?autoplay=1&hide_owner=true&hide_share=true&hide_title=true`,
        title: 'Loom Vídeo',
      }
    }
  }

  // 8. Pornhub
  if (host.includes('pornhub.com')) {
    const viewkey = url.searchParams.get('viewkey') || url.pathname.match(/\/embed\/([\w-]+)/)?.[1]
    if (viewkey) {
      return {
        kind: 'iframe',
        provider: 'Pornhub',
        url: text,
        embedUrl: `https://www.pornhub.com/embed/${viewkey}`,
        title: 'Pornhub Vídeo',
      }
    }
  }

  // 9. XVideos
  if (host.includes('xvideos.com')) {
    const match = url.pathname.match(/\/video\.?([\w-]+)/) || url.pathname.match(/\/embedframe\/(\d+)/)
    const id = match?.[1]
    if (id) {
      return {
        kind: 'iframe',
        provider: 'XVideos',
        url: text,
        embedUrl: `https://www.xvideos.com/embedframe/${id}`,
        title: 'XVideos Vídeo',
      }
    }
  }

  // 10. HLS Adaptive Streams (.m3u8)
  if (/\.m3u8/i.test(url.pathname) || /\.m3u8/i.test(url.search)) {
    return { kind: 'stream', url: url.href, title: 'HLS Live Stream' }
  }

  // 9. Direct Video Files (.mp4, .webm, .m4v, .mov, .ogv, .mkv)
  if (
    /\.(mp4|webm|m4v|mov|ogv|mkv)(\?|$)/i.test(url.pathname) ||
    /\.(mp4|webm|m4v|mov|ogv|mkv)/i.test(url.search)
  ) {
    const name = url.pathname.split('/').pop()?.split('?')[0]
    return { kind: 'file', url: url.href, title: name || 'Vídeo Web' }
  }

  // 10. Fallback: Any valid HTTP/HTTPS URL will attempt direct HTML5 / WebGL video play
  if (url.protocol === 'http:' || url.protocol === 'https:') {
    const name = url.pathname.split('/').filter(Boolean).pop() || url.hostname
    return {
      kind: 'file',
      url: url.href,
      title: name,
    }
  }

  return null
}

export function createLocalMovie(file: File): Extract<Movie, { kind: 'file' }> {
  const url = URL.createObjectURL(file)
  return {
    kind: 'file',
    url,
    title: file.name,
    size: file.size,
    isLocal: true,
    file,
  }
}

export async function requestScreenShare(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Seu navegador não suporta compartilhamento de tela.')
  }
  return await navigator.mediaDevices.getDisplayMedia({
    video: {
      displaySurface: 'browser',
    },
    audio: {
      // Silencia a aba de origem no navegador para o som sair APENAS no cinema (evita eco/duplicação)
      suppressLocalAudioPlayback: true,
    } as MediaTrackConstraints,
    selfBrowserSurface: 'exclude',
    systemAudio: 'include',
  } as DisplayMediaStreamOptions)
}

export function youtubeEmbedUrl(movie: Extract<Movie, { kind: 'youtube' }>) {
  const params = new URLSearchParams({
    autoplay: '1',
    mute: '1', // browsers only allow autoplay when muted; the Sound button unmutes
    controls: '0',
    playsinline: '1',
    loop: '1',
    playlist: movie.id, // needed for loop to work on a single video
    rel: '0',
    modestbranding: '1',
    iv_load_policy: '3', // no video annotations
    disablekb: '1', // keys belong to the theater (arrows move seats), not the player
    fs: '0', // no full-screen button
    enablejsapi: '1',
    start: String(movie.start),
    origin: typeof window !== 'undefined' ? window.location.origin : '',
  })
  return `https://www.youtube-nocookie.com/embed/${movie.id}?${params}`
}

// Sends a command to the YouTube player inside the iframe (IFrame Player API over postMessage).
export function youtubeCommand(iframe: HTMLIFrameElement | null, func: string, args: unknown[] = []) {
  iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
}

export function vimeoEmbedUrl(id: string) {
  return `https://player.vimeo.com/video/${id}?autoplay=1&muted=1&controls=0&loop=1&api=1`
}

export function vimeoCommand(iframe: HTMLIFrameElement | null, method: string, value?: unknown) {
  iframe?.contentWindow?.postMessage(JSON.stringify({ method, value }), '*')
}

export function twitchEmbedUrl(movie: Extract<Movie, { kind: 'twitch' }>) {
  const host = typeof window !== 'undefined' ? window.location.hostname || 'localhost' : 'localhost'
  const target = movie.videoId ? `video=${movie.videoId}` : `channel=${movie.channel}`
  return `https://player.twitch.tv/?${target}&parent=${host}&autoplay=true&muted=true`
}
