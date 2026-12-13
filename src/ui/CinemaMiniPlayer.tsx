import { useTheater } from '../store'
import { MediaControls } from './MediaControls'

export function CinemaMiniPlayer() {
  const movie = useTheater((s) => s.movie)
  const panelOpen = useTheater((s) => s.panelOpen)
  const setPanelOpen = useTheater((s) => s.setPanelOpen)

  // Show only if a movie is active and the big venue panel is closed
  if (!movie || panelOpen) return null

  const title = movie.title || (movie.kind === 'file' ? 'Vídeo Local' : 'Filme em exibição')

  return (
    <div className="cinema-mini-player" role="region" aria-label="Controles rápidos do telão">
      <div className="mini-player-header">
        <span className="mini-player-indicator">● AO VIVO NO TELÃO</span>
        <span className="mini-player-title" title={title}>
          {title}
        </span>
        <button
          type="button"
          className="mini-player-expand-btn"
          onClick={() => setPanelOpen(true)}
          title="Abrir painel de filmes e salas"
          aria-label="Abrir painel lateral"
        >
          Painel ◂
        </button>
      </div>
      <MediaControls movie={movie} compact />
    </div>
  )
}
