import { useEffect, useRef, useState } from 'react'
import { useTheater } from '../store'
import { VENUES } from '../venues'
import { formatFileSize, parseMovieUrl } from '../movie'
import { hasBackend } from '../backend/supabase'
import { BOOKING_ENABLED } from '../config'
import { bookSeat, holdSeat, releaseHold } from '../backend/booking'
import type { Seat } from '../layout'
import { MediaControls } from './MediaControls'
import { DropzoneOverlay } from './DropzoneOverlay'

const ft = (m: number) => Math.round(m * 3.281)

function MoviePanel() {
  const movie = useTheater((s) => s.movie)
  const error = useTheater((s) => s.movieError)
  const localMediaList = useTheater((s) => s.localMediaList)
  const { setMovie, setMovieError, addLocalMedia, removeLocalMedia, startScreenShare } = useTheater.getState()
  const [link, setLink] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = (text: string) => {
    const parsed = parseMovieUrl(text)
    if (!parsed) {
      setMovieError('Insira um link válido do YouTube, Vimeo, Twitch, Google Drive, Dropbox, Loom, Dailymotion ou vídeo .mp4 / .webm / stream.')
      return
    }
    setMovie(parsed)
    setLink('')
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      addLocalMedia(file)
      // Clear file input so same file can be re-selected if desired
      e.target.value = ''
    }
  }

  return (
    <div className="movie" aria-label="Mídia em exibição">
      {/* Media Action Buttons: Local Video and Screen Share */}
      <div className="media-action-buttons">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/x-matroska,video/quicktime,.mp4,.webm,.mkv,.mov,.m4v"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
        <button
          type="button"
          className="local-upload-btn"
          onClick={() => fileInputRef.current?.click()}
          title="Escolha um arquivo MP4, WebM, MKV ou MOV do seu computador"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
            <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
          </svg>
          <span>Abrir Vídeo do PC</span>
        </button>

        <button
          type="button"
          className="screen-share-btn"
          onClick={() => startScreenShare()}
          title="Projete qualquer janela, jogo, aba do navegador ou streaming direto no telão 3D"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
            <path d="M20 18c1.1 0 1.99-.9 1.99-2L22 6c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2H0v2h24v-2h-4zM4 6h16v10H4V6z" />
          </svg>
          <span>Transmitir Tela</span>
        </button>
      </div>

      <div className="supported-sources-hint">
        <span>YouTube • Vimeo • Twitch • Drive • Dropbox • Loom • Tela</span>
      </div>

      {/* Local Files List (if any loaded) */}
      {localMediaList.length > 0 && (
        <div className="local-media-section">
          <p className="movie-film">Vídeos do Computador</p>
          <div className="local-media-items">
            {localMediaList.map((item) => {
              const isActive = movie?.kind === 'file' && movie.url === item.url
              return (
                <div key={item.id} className={`local-media-row ${isActive ? 'active' : ''}`}>
                  <button
                    type="button"
                    className="local-media-select"
                    onClick={() =>
                      setMovie({
                        kind: 'file',
                        url: item.url,
                        title: item.title,
                        size: item.size,
                        isLocal: true,
                        file: item.file,
                      })
                    }
                    title={item.title}
                  >
                    <span className="local-media-name">{item.title}</span>
                    <span className="local-media-size">{formatFileSize(item.size)}</span>
                  </button>
                  <button
                    type="button"
                    className="local-media-remove"
                    onClick={(e) => {
                      e.stopPropagation()
                      removeLocalMedia(item.id)
                    }}
                    title="Remover vídeo da lista"
                    aria-label={`Remover ${item.title}`}
                  >
                    ×
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <form
        className="movie-form"
        onSubmit={(e) => {
          e.preventDefault()
          load(link)
        }}
      >
        <input
          type="text"
          inputMode="url"
          placeholder="Cole link (YouTube, Vimeo, Twitch, Drive...)"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          aria-label="Link de mídia para o telão"
        />
        <button type="submit" className="primary">
          Tocar
        </button>
      </form>

      {error && <p className="movie-error">{error}</p>}

      {/* Modern Player Controls (Timeline, scrub, volume, 4K badges) */}
      {movie && <MediaControls movie={movie} />}
    </div>
  )
}

const timeFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', hour: 'numeric', minute: '2-digit' })

function ShowPicker() {
  const shows = useTheater((s) => s.shows)
  const showId = useTheater((s) => s.showId)
  const setShow = useTheater((s) => s.setShow)
  if (!hasBackend) return <p className="venue-city">Reservas desativadas no modo local.</p>
  if (!shows.length) return <p className="venue-city">Nenhuma sessão disponível para esta sala.</p>
  return (
    <select
      value={showId ?? ''}
      onChange={(e) => {
        setShow(e.target.value)
        e.target.blur()
      }}
      aria-label="Escolha uma sessão"
    >
      {shows.map((show) => (
        <option key={show.id} value={show.id}>
          {timeFormat.format(new Date(show.starts_at))} · {show.title}
        </option>
      ))}
    </select>
  )
}

function Countdown({ until }: { until: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.floor((Date.parse(until) - now) / 1000))
  return (
    <span className="countdown">
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
    </span>
  )
}

// The booking buttons for the seat you are looking at.
function BookingActions({ seat }: { seat: Seat }) {
  const booking = useTheater((s) => s.seatStates[seat.id])
  const busy = useTheater((s) => s.bookingBusy)
  const selected = useTheater((s) => s.selected)
  const select = useTheater((s) => s.select)

  if (!hasBackend || !BOOKING_ENABLED) {
    // Modo local: Selecionar salva o assento escolhido na sessão.
    return (
      <button className="primary" onClick={select} disabled={selected === seat}>
        {selected === seat ? 'Selecionado' : 'Selecionar'}
      </button>
    )
  }
  if (booking?.state === 'booked') {
    return <span className={booking.mine ? 'status mine' : 'status'}>{booking.mine ? 'Reservado ✓' : 'Ocupado'}</span>
  }
  if (booking?.state === 'held' && !booking.mine) {
    return <span className="status">Alguém está escolhendo este assento</span>
  }
  if (booking?.state === 'held' && booking.mine) {
    return (
      <>
        <span className="status held">
          Reservado temporariamente <Countdown until={booking.expiresAt!} />
        </span>
        <button className="primary" disabled={busy} onClick={() => bookSeat(seat.id)}>
          Confirmar assento
        </button>
        <button className="ghost" disabled={busy} onClick={() => releaseHold()}>
          Liberar
        </button>
      </>
    )
  }
  return (
    <button className="primary" disabled={busy} onClick={() => holdSeat(seat.id)}>
      {busy ? 'Reservando…' : 'Selecionar'}
    </button>
  )
}

function VenuePanel() {
  const theater = useTheater((s) => s.theater)
  const setVenue = useTheater((s) => s.setVenue)
  const { venue, screen, room, rows, seats } = theater
  const maxRiser = Math.max(...rows.slice(1).map((r, i) => r.floorY - rows[i].floorY), 0)
  const panelOpen = useTheater((s) => s.panelOpen)
  const setPanelOpen = useTheater((s) => s.setPanelOpen)

  if (!panelOpen) {
    return (
      <button className="venue-open" onClick={() => setPanelOpen(true)} aria-expanded="false">
        {venue.name} · Filmes <span aria-hidden>▸</span>
      </button>
    )
  }

  return (
    <section className="venue" aria-label="Sala de cinema">
      <div className="venue-header">
        <select
          className="venue-select"
          value={venue.id}
          onChange={(e) => {
            setVenue(e.target.value)
            e.target.blur() // so arrow keys move seats, not the dropdown
          }}
          aria-label="Escolha uma sala de cinema"
        >
          {VENUES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <button className="venue-close" onClick={() => setPanelOpen(false)} aria-label="Recolher painel" aria-expanded="true" title="Recolher painel">
          ◂
        </button>
      </div>
      <p className="venue-city">
        {venue.city} · {venue.format}
      </p>
      <dl className="venue-specs">
        <dt>Tela</dt>
        <dd>
          {screen.width.toFixed(1)} × {screen.height.toFixed(1)} m ({ft(screen.width)} × {ft(screen.height)} pés)
        </dd>
        <dt>Proporção</dt>
        <dd>{venue.screen.aspect}</dd>
        <dt>Formato</dt>
        <dd>{venue.screen.curveNote}</dd>
        <dt>Sala</dt>
        <dd>
          {room.width.toFixed(0)} L × {room.depth.toFixed(0)} P × {room.height.toFixed(0)} A m
        </dd>
        <dt>Assentos</dt>
        <dd>
          {rows.length} fileiras · {seats.length} assentos
        </dd>
        <dt>Inclinação</dt>
        <dd>
          elevação de {rows[rows.length - 1].floorY.toFixed(1)} m, degrau máx. {(maxRiser * 100).toFixed(0)} cm
        </dd>
      </dl>
      {BOOKING_ENABLED && (
        <>
          <h2 className="venue-heading">Sessão</h2>
          <ShowPicker />
        </>
      )}
      <h2 className="venue-heading">Mídia no Telão</h2>
      <MoviePanel />
    </section>
  )
}

export function Hud() {
  const focused = useTheater((s) => s.focused)
  const movie = useTheater((s) => s.movie)
  const mode = useTheater((s) => s.mode)
  const hudHidden = useTheater((s) => s.hudHidden)
  const bookingMessage = useTheater((s) => s.bookingMessage)
  const { enterPov, exitPov, focus, toggleHud } = useTheater.getState()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return
      const state = useTheater.getState()

      if (e.key === 'Escape') {
        if (state.mode === 'pov') state.exitPov()
        else state.focus(null)
        return
      }

      // Spacebar toggles video play/pause
      if (e.code === 'Space') {
        e.preventDefault()
        state.setMoviePlaying(!state.moviePlaying)
        return
      }

      // 'M' toggles mute
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault()
        state.setMovieMuted(!state.movieMuted)
        return
      }

      // '[' jumps back 10s, ']' jumps forward 10s
      if (e.key === '[') {
        e.preventDefault()
        state.jumpMovie(-10)
        return
      }
      if (e.key === ']') {
        e.preventDefault()
        state.jumpMovie(10)
        return
      }

      // 'L' cycles lighting presets
      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault()
        state.cycleLight()
        return
      }

      // 'H' toggles hiding/showing all HUD elements
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault()
        state.toggleHud()
        return
      }

      if (state.mode !== 'pov') return
      // Arrow keys hop to the neighbouring seat while you are sitting.
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
        ArrowUp: [-1, 0], // towards the screen
        ArrowDown: [1, 0],
      }
      const m = moves[e.key]
      if (m) {
        e.preventDefault()
        state.moveSeat(m[0], m[1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <DropzoneOverlay />

      {!hudHidden && (
        <>
          <header className="topbar">
            <span className="brand">Cine Ultimate 3D</span>
            <span className="hint">
              {mode === 'pov'
                ? 'Olhe ao redor · Espaço: Play/Pause · [ / ]: -10s/+10s · M: Som · H: HUD · F11: Tela Cheia · Esc: Sair'
                : 'Clique em um assento para sentar · Espaço: Play/Pause · M: Som · H: HUD · F11: Tela Cheia'}
            </span>
          </header>

          <VenuePanel />

          <footer className="legend">
            <span><i className="dot base" /> Disponível</span>
            <span><i className="dot hover" /> Focado</span>
            <span><i className="dot focus" /> Sua visão</span>
            <span><i className="dot selected" /> Seu assento</span>
            {hasBackend && BOOKING_ENABLED && <span><i className="dot taken" /> Ocupado</span>}
          </footer>

          {(focused || movie) && (
            <div className={`seatbar ${movie ? 'has-media' : ''}`} role="region" aria-label="Controles do cinema">
              {movie && (
                <div className="seatbar-media">
                  <MediaControls movie={movie} bar />
                </div>
              )}
              {movie && focused && <div className="seatbar-divider" aria-hidden />}
              {focused && (
                <div className="seatbar-actions">
                  {mode === 'pov' ? (
                    <button className="ghost" onClick={exitPov}>Sair da Visão</button>
                  ) : (
                    <button className="ghost" onClick={enterPov}>Ver do Assento</button>
                  )}
                  <BookingActions seat={focused} />
                  <button className="close" aria-label="Limpar assento" onClick={() => (mode === 'pov' ? exitPov() : focus(null))}>
                    ×
                  </button>
                </div>
              )}
            </div>
          )}
          {bookingMessage && (
            <p className="booking-message" role="status">
              {bookingMessage}
            </p>
          )}
        </>
      )}

      <button
        type="button"
        className={`hud-toggle ${hudHidden ? 'is-hidden' : ''}`}
        onClick={toggleHud}
        title={hudHidden ? 'Mostrar HUD (H)' : 'Ocultar HUD (H)'}
        aria-label={hudHidden ? 'Mostrar HUD' : 'Ocultar HUD'}
        aria-pressed={hudHidden}
      >
        {hudHidden ? (
          <>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
              <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
            </svg>
            <span>Mostrar HUD</span>
          </>
        ) : (
          <>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
              <path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.804 11.804 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z" />
            </svg>
            <span>Ocultar HUD</span>
          </>
        )}
      </button>
    </>
  )
}

