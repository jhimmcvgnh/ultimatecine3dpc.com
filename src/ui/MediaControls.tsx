import { useRef, useState } from 'react'
import { formatTime, type Movie } from '../movie'
import { useTheater } from '../store'

interface MediaControlsProps {
  movie: Movie | null
  compact?: boolean
  bar?: boolean
}

const PLAYBACK_RATES = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0]

export function MediaControls({ movie, compact = false, bar = false }: MediaControlsProps) {
  const playing = useTheater((s) => s.moviePlaying)
  const muted = useTheater((s) => s.movieMuted)
  const volume = useTheater((s) => s.movieVolume)
  const duration = useTheater((s) => s.movieDuration)
  const currentTime = useTheater((s) => s.movieCurrentTime)
  const buffering = useTheater((s) => s.movieBuffering)
  const loop = useTheater((s) => s.movieLoop)
  const playbackRate = useTheater((s) => s.moviePlaybackRate)
  const quality = useTheater((s) => s.movieQuality)

  const {
    setMoviePlaying,
    setMovieMuted,
    setMovieVolume,
    setMovieLoop,
    setMoviePlaybackRate,
    seekMovie,
    jumpMovie,
  } = useTheater.getState()

  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const progressRef = useRef<HTMLDivElement | null>(null)

  if (!movie) return null

  const isIframe = movie.kind === 'youtube' || movie.kind === 'vimeo' || movie.kind === 'twitch' || movie.kind === 'iframe'
  const isScreenShare = movie.kind === 'screenshare'
  const isLocal = movie.kind === 'file' && Boolean(movie.isLocal)
  const isDirectPlayable = !isIframe && !isScreenShare
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDirectPlayable) return
    if (!progressRef.current || duration <= 0) return
    const rect = progressRef.current.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const fraction = Math.max(0, Math.min(1, clickX / rect.width))
    seekMovie(fraction * duration)
  }

  const handleProgressMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDirectPlayable || !progressRef.current || duration <= 0) return
    const rect = progressRef.current.getBoundingClientRect()
    const hoverX = e.clientX - rect.left
    const fraction = Math.max(0, Math.min(1, hoverX / rect.width))
    setHoverTime(fraction * duration)
  }

  return (
    <div className={`media-controls ${compact ? 'compact' : ''} ${bar ? 'bar' : ''}`}>
      {/* Timeline scrubber bar (for local files & HTML5 streams) */}
      {isDirectPlayable && duration > 0 && (
        <div className="media-scrubber-row">
          <span className="media-time-current">{formatTime(currentTime)}</span>
          <div
            ref={progressRef}
            className="media-scrubber"
            onClick={handleSeekClick}
            onMouseMove={handleProgressMouseMove}
            onMouseLeave={() => setHoverTime(null)}
            role="slider"
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={currentTime}
            tabIndex={0}
            aria-label="Linha do tempo do vídeo"
          >
            <div className="media-scrubber-track">
              <div className="media-scrubber-fill" style={{ width: `${progressPercent}%` }} />
              <div className="media-scrubber-thumb" style={{ left: `${progressPercent}%` }} />
            </div>
            {hoverTime !== null && (
              <div
                className="media-scrubber-tooltip"
                style={{
                  left: `${(hoverTime / duration) * 100}%`,
                }}
              >
                {formatTime(hoverTime)}
              </div>
            )}
          </div>
          <span className="media-time-duration">{formatTime(duration)}</span>
        </div>
      )}

      {/* Main Action Buttons */}
      <div className="media-buttons-row">
        <div className="media-buttons-left">
          <button
            type="button"
            className="media-btn-primary"
            onClick={() => setMoviePlaying(!playing)}
            title={playing ? 'Pausar (Espaço)' : 'Reproduzir (Espaço)'}
            aria-label={playing ? 'Pausar' : 'Reproduzir'}
          >
            {buffering ? (
              <span className="spinner-icon" />
            ) : playing ? (
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>

          {isDirectPlayable && duration > 0 && (
            <>
              <button
                type="button"
                className="media-btn-icon"
                onClick={() => jumpMovie(-10)}
                title="Voltar 10s ([)"
                aria-label="Voltar 10 segundos"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                  <path d="M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.2 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z" />
                </svg>
                <span className="btn-label-sub">10</span>
              </button>

              <button
                type="button"
                className="media-btn-icon"
                onClick={() => jumpMovie(10)}
                title="Avançar 10s (])"
                aria-label="Avançar 10 segundos"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                  <path d="M11.5 8c2.65 0 5.05 1 6.9 2.6L22 7v9h-9l3.62-3.62c-1.39-1.2-3.16-1.88-5.12-1.88-3.54 0-6.55 2.31-7.6 5.5l-2.37-.78C2.92 11.03 6.85 8 11.5 8z" />
                </svg>
                <span className="btn-label-sub">10</span>
              </button>
            </>
          )}

        </div>

        <div className="media-buttons-right">
          {/* Loop Toggle */}
          {isDirectPlayable && (
            <button
              type="button"
              className={`media-btn-icon ${loop ? 'active' : ''}`}
              onClick={() => setMovieLoop(!loop)}
              title={loop ? 'Repetição ativada' : 'Repetir desativado'}
              aria-label="Alternar repetição"
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
              </svg>
            </button>
          )}

          {/* Speed Selector */}
          {isDirectPlayable && (
            <select
              className="media-speed-select"
              value={playbackRate}
              onChange={(e) => setMoviePlaybackRate(parseFloat(e.target.value))}
              title="Velocidade de reprodução"
              aria-label="Velocidade"
            >
              {PLAYBACK_RATES.map((r) => (
                <option key={r} value={r}>
                  {r === 1 ? '1.0x' : `${r}x`}
                </option>
              ))}
            </select>
          )}

          {/* Stop / Clear */}
          <button
            type="button"
            className="media-btn-icon media-btn-stop"
            onClick={() => useTheater.getState().setMovie(null)}
            title="Parar e descarregar mídia"
            aria-label="Parar vídeo"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
              <path d="M6 6h12v12H6z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Dedicated Volume Row */}
      <div className="media-volume-row">
        <button
          type="button"
          className={`media-btn-icon ${muted ? 'muted' : ''}`}
          onClick={() => setMovieMuted(!muted)}
          title={muted ? 'Desmutar (M)' : 'Mutar (M)'}
          aria-label={muted ? 'Desmutar som' : 'Mutar som'}
        >
          {muted || volume === 0 ? (
            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
              <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
              <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
            </svg>
          )}
        </button>

        <div className="media-volume-slider-box">
          <button
            type="button"
            className="media-volume-step"
            onClick={() => setMovieVolume(Math.max(0, volume - 0.1))}
            title="Diminuir volume (-10%)"
            aria-label="Diminuir volume"
          >
            −
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={muted ? 0 : volume}
            onChange={(e) => setMovieVolume(parseFloat(e.target.value))}
            title={`Volume: ${Math.round((muted ? 0 : volume) * 100)}%`}
            aria-label="Volume de áudio"
          />
          <button
            type="button"
            className="media-volume-step"
            onClick={() => setMovieVolume(Math.min(1, volume + 0.1))}
            title="Aumentar volume (+10%)"
            aria-label="Aumentar volume"
          >
            +
          </button>
          <span className="media-volume-pct">{Math.round((muted ? 0 : volume) * 100)}%</span>
        </div>
      </div>

      {/* Badges Info Bar */}
      {!bar && (
        <div className="media-badges-row">
          {isScreenShare && <span className="media-badge screenshare">🔴 Tela Ao Vivo</span>}
          {movie.kind === 'youtube' && <span className="media-badge youtube">▶ YouTube</span>}
          {movie.kind === 'vimeo' && <span className="media-badge vimeo">▶ Vimeo</span>}
          {movie.kind === 'twitch' && <span className="media-badge twitch">🟣 Twitch</span>}
          {movie.kind === 'iframe' && <span className="media-badge iframe">🌐 {movie.provider}</span>}
          {isLocal && <span className="media-badge local">⚡ Vídeo Local (Ultra-HD)</span>}
          {movie.kind === 'stream' && <span className="media-badge stream">📡 Stream HLS</span>}
          {movie.kind === 'file' && !isLocal && <span className="media-badge webvideo">🌐 Vídeo Web</span>}
          {quality && <span className="media-badge quality">{quality}</span>}
          {buffering && <span className="media-badge buffering">Carregando…</span>}
        </div>
      )}

      {!bar && isScreenShare && (
        <div className="screenshare-help-banner">
          <span>💡 Áudio da aba toca no cinema. Para avançar/retroceder na linha do tempo, use a aba onde o vídeo está aberto.</span>
        </div>
      )}
    </div>
  )
}
