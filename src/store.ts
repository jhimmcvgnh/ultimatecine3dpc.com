import { create } from 'zustand'
import { buildTheater, type Seat, type TheaterLayout } from './layout'
import { DEFAULT_VENUE, VENUES } from './venues'
import { createLocalMovie, requestScreenShare, type Movie } from './movie'
import type { SeatState, Show } from './backend/booking'

type Mode = 'overview' | 'pov'

export interface LocalMediaItem {
  id: string
  title: string
  url: string
  size: number
  date: number
  file?: File
}

// Presets de iluminação da sala, como em um cinema real: cada puxada avança para o próximo nível.
export const LIGHT_PRESETS = [
  { name: 'Filme', level: 0.1 },
  { name: 'Penumbra', level: 0.4 },
  { name: 'Claro', level: 0.7 },
  { name: 'Total', level: 1 },
] as const

export function lightPresetName(level: number) {
  let best: (typeof LIGHT_PRESETS)[number] = LIGHT_PRESETS[0]
  for (const p of LIGHT_PRESETS) if (Math.abs(p.level - level) < Math.abs(best.level - level)) best = p
  return best.name
}

type TheaterState = {
  theater: TheaterLayout
  hovered: Seat | null
  focused: Seat | null // the seat the camera is on (or about to fly to)
  selected: Seat | null // the seat the user confirmed with "Select"
  mode: Mode
  lightLevel: number // 0 = pitch dark, 1 = house lights fully up
  movie: Movie | null
  moviePlaying: boolean
  movieMuted: boolean
  movieVolume: number // 0 to 1
  movieDuration: number // total seconds
  movieCurrentTime: number // current playback position in seconds
  movieBuffering: boolean // true when buffering / decoding
  movieLoop: boolean // loop playback
  moviePlaybackRate: number // 1.0, 1.25, 1.5, etc.
  movieError: string | null
  movieQuality: string | null // e.g. "4K UHD (3840×2160)", "1080p", for streams we draw ourselves
  localMediaList: LocalMediaItem[]
  activeVideoElement: HTMLVideoElement | null
  // Booking (Phase 4). Empty when the app runs without Supabase keys.
  shows: Show[]
  showId: string | null
  seatStates: Record<string, SeatState> // keyed by seat id; free seats are missing
  bookingBusy: boolean
  bookingMessage: string | null
  setShow: (id: string) => void
  panelOpen: boolean // the theater + movie panel on the left
  hudHidden: boolean // hide all HUD overlays for unobstructed cinema viewing
  sceneReady: boolean // true once the 3D room has drawn its first real frame
  setSceneReady: () => void
  setPanelOpen: (open: boolean) => void
  setHudHidden: (hidden: boolean) => void
  toggleHud: () => void
  setVenue: (id: string) => void
  setHovered: (seat: Seat | null) => void
  focus: (seat: Seat | null) => void
  sit: (seat: Seat) => void // focus a seat and fly into its point of view
  moveSeat: (dRow: number, dNumber: number) => void
  select: () => void
  enterPov: () => void
  exitPov: () => void
  setLightLevel: (level: number) => void
  cycleLight: () => void
  setMovie: (movie: Movie | null) => void
  startScreenShare: () => Promise<void>
  setMoviePlaying: (playing: boolean) => void
  setMovieMuted: (muted: boolean) => void
  setMovieVolume: (volume: number) => void
  setMovieProgress: (currentTime: number, duration: number) => void
  setMovieBuffering: (buffering: boolean) => void
  setMovieLoop: (loop: boolean) => void
  setMoviePlaybackRate: (rate: number) => void
  setMovieError: (error: string | null) => void
  setMovieQuality: (quality: string | null) => void
  setActiveVideoElement: (el: HTMLVideoElement | null) => void
  addLocalMedia: (file: File) => Movie
  removeLocalMedia: (id: string) => void
  seekMovie: (seconds: number) => void
  jumpMovie: (delta: number) => void
}

export const useTheater = create<TheaterState>((set, get) => ({
  theater: buildTheater(DEFAULT_VENUE),
  hovered: null,
  focused: null,
  selected: null,
  mode: 'overview',
  lightLevel: 0.7,
  movie: null,
  moviePlaying: false,
  movieMuted: true,
  movieVolume: 1.0,
  movieDuration: 0,
  movieCurrentTime: 0,
  movieBuffering: false,
  movieLoop: true,
  moviePlaybackRate: 1.0,
  movieError: null,
  movieQuality: null,
  localMediaList: [],
  activeVideoElement: null,
  shows: [],
  showId: null,
  seatStates: {},
  bookingBusy: false,
  bookingMessage: null,
  panelOpen: typeof window === 'undefined' || (window.innerWidth >= 1100 && window.innerHeight >= 700),
  hudHidden: false,
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setHudHidden: (hudHidden) => set({ hudHidden }),
  toggleHud: () => set((s) => ({ hudHidden: !s.hudHidden })),
  sceneReady: false,
  setSceneReady: () => set({ sceneReady: true }),
  setShow: (showId) => set({ showId, seatStates: {}, bookingMessage: null }),
  setVenue: (id) => {
    const venue = VENUES.find((v) => v.id === id) ?? DEFAULT_VENUE
    set({
      theater: buildTheater(venue),
      hovered: null,
      focused: null,
      selected: null,
      mode: 'overview',
      shows: [],
      showId: null,
      seatStates: {},
      bookingMessage: null,
    })
  },
  setHovered: (hovered) => set({ hovered }),
  focus: (focused) => set({ focused }),
  sit: (seat) => set({ focused: seat, mode: 'pov' }),
  moveSeat: (dRow, dNumber) => {
    const { focused, theater } = get()
    if (!focused) return
    const next = theater.seats.find(
      (s) => s.rowIndex === focused.rowIndex + dRow && s.number === focused.number + dNumber,
    )
    if (next) set({ focused: next })
  },
  select: () => set({ selected: get().focused }),
  enterPov: () => get().focused && set({ mode: 'pov' }),
  exitPov: () => set({ mode: 'overview' }),
  setLightLevel: (level) => set({ lightLevel: Math.min(1, Math.max(0, level)) }),
  cycleLight: () => {
    const current = get().lightLevel
    const next = LIGHT_PRESETS.find((p) => p.level > current + 0.01) ?? LIGHT_PRESETS[0]
    set({ lightLevel: next.level })
  },
  setMovie: (movie) => {
    const current = get().movie
    if (current?.kind === 'screenshare' && current.stream !== (movie?.kind === 'screenshare' ? movie.stream : null)) {
      current.stream.getTracks().forEach((t) => t.stop())
    }
    set({
      movie,
      moviePlaying: true,
      movieMuted: get().movieMuted,
      movieError: null,
      movieQuality: movie?.kind === 'screenshare' ? 'Ao Vivo (Tela)' : null,
      movieDuration: 0,
      movieCurrentTime: 0,
      movieBuffering: false,
    })
  },
  startScreenShare: async () => {
    try {
      const stream = await requestScreenShare()
      const movie: Movie = {
        kind: 'screenshare',
        stream,
        title: 'Transmissão de Tela (Ao Vivo)',
      }
      stream.getVideoTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          if (get().movie?.kind === 'screenshare') {
            get().setMovie(null)
          }
        })
      })
      get().setMovie(movie)
      get().setMovieMuted(false)
      get().setMovieVolume(1.0)
    } catch (err) {
      if ((err as Error).name !== 'NotAllowedError') {
        get().setMovieError('Não foi possível iniciar o compartilhamento de tela.')
      }
    }
  },
  setMoviePlaying: (moviePlaying) => set({ moviePlaying }),
  setMovieMuted: (movieMuted) => set({ movieMuted }),
  setMovieVolume: (movieVolume) => {
    const vol = Math.max(0, Math.min(1, movieVolume))
    set({ movieVolume: vol, movieMuted: vol === 0 })
  },
  setMovieProgress: (movieCurrentTime, movieDuration) =>
    set({
      movieCurrentTime,
      movieDuration: movieDuration > 0 ? movieDuration : get().movieDuration,
    }),
  setMovieBuffering: (movieBuffering) => set({ movieBuffering }),
  setMovieLoop: (movieLoop) => {
    const video = get().activeVideoElement
    if (video) video.loop = movieLoop
    set({ movieLoop })
  },
  setMoviePlaybackRate: (moviePlaybackRate) => {
    const video = get().activeVideoElement
    if (video) video.playbackRate = moviePlaybackRate
    set({ moviePlaybackRate })
  },
  setMovieError: (movieError) => set({ movieError, movieBuffering: false }),
  setMovieQuality: (movieQuality) => set({ movieQuality }),
  setActiveVideoElement: (activeVideoElement) => {
    set({ activeVideoElement })
    if (typeof window !== 'undefined') {
      ;(window as unknown as { __theaterVideoElement: HTMLVideoElement | null }).__theaterVideoElement =
        activeVideoElement
    }
  },
  addLocalMedia: (file: File) => {
    const movie = createLocalMovie(file)
    const item: LocalMediaItem = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: file.name,
      url: movie.url,
      size: file.size,
      date: Date.now(),
      file,
    }
    set((state) => ({
      localMediaList: [item, ...state.localMediaList.filter((m) => m.title !== file.name)],
      movie,
      moviePlaying: true,
      movieMuted: false,
      movieError: null,
      movieQuality: null,
      movieCurrentTime: 0,
      movieDuration: 0,
    }))
    return movie
  },
  removeLocalMedia: (id: string) => {
    const item = get().localMediaList.find((m) => m.id === id)
    if (item && item.url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(item.url)
      } catch {
        // ignore
      }
    }
    const filtered = get().localMediaList.filter((m) => m.id !== id)
    set({ localMediaList: filtered })
    if (get().movie?.url === item?.url) {
      set({ movie: null, moviePlaying: false })
    }
  },
  seekMovie: (seconds: number) => {
    const { activeVideoElement, movieDuration } = get()
    const target = Math.max(0, movieDuration > 0 ? Math.min(seconds, movieDuration) : seconds)
    if (activeVideoElement) {
      if ('fastSeek' in activeVideoElement && typeof activeVideoElement.fastSeek === 'function') {
        try {
          activeVideoElement.fastSeek(target)
        } catch {
          activeVideoElement.currentTime = target
        }
      } else {
        activeVideoElement.currentTime = target
      }
    }
    set({ movieCurrentTime: target })
  },
  jumpMovie: (delta: number) => {
    const { movieCurrentTime, seekMovie } = get()
    seekMovie(movieCurrentTime + delta)
  },
}))

// Handy for debugging in the browser console during development.
if (import.meta.env.DEV) (window as unknown as { __theater: typeof useTheater }).__theater = useTheater

