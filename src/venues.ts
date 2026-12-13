// Salas de cinema reais que podem ser reconstruídas em 3D.
// Dimensões de tela baseadas em especificações publicadas; profundidade,
// inclinação e fileiras são derivadas de padrões acústicos e visuais THX/SMPTE.

export type Venue = {
  id: string
  name: string
  city: string
  format: string
  screen: {
    width: number // metros
    height: number // metros
    aspect: string
    curveRatio: number // largura : profundidade da curva. 0 = plana.
    curveNote: string
  }
  screenBottom: number // metros acima do piso da primeira fileira
  rows: number
  blocks: number
  seatsPerBlock: number
  rowDepth: number
  seatWidth: number
  cValue: number
  maxVerticalAngle: number
  seatsNote: string
}

export const VENUES: Venue[] = [
  {
    id: 'multiplex',
    name: 'Multiplex Padrão',
    city: 'Auditório DCI Scope típico',
    format: 'DCI Scope',
    screen: { width: 14, height: 5.86, aspect: '2.39:1', curveRatio: 0, curveNote: 'Plana' },
    screenBottom: 1.0,
    rows: 12,
    blocks: 2,
    seatsPerBlock: 9,
    rowDepth: 1.1,
    seatWidth: 0.58,
    cValue: 0.12,
    maxVerticalAngle: 35,
    seatsNote: 'cerca de 200 assentos',
  },
  {
    id: 'dolby',
    name: 'Dolby Cinema',
    city: 'Sala premium de grande formato',
    format: 'Dolby Vision Laser',
    screen: {
      width: 22.86,
      height: 12.34,
      aspect: '1.85:1',
      curveRatio: 20,
      curveNote: 'Curva (20:1, de parede a parede)',
    },
    screenBottom: 0.9,
    rows: 10,
    blocks: 2,
    seatsPerBlock: 10,
    rowDepth: 1.6,
    seatWidth: 0.78,
    cValue: 0.15,
    maxVerticalAngle: 40,
    seatsNote: 'poltronas reclináveis, cerca de 200 assentos',
  },
  {
    id: 'bfi',
    name: 'BFI IMAX',
    city: 'Londres, Reino Unido',
    format: 'IMAX 70mm + Laser',
    screen: { width: 25.9, height: 19.8, aspect: '1.43:1 (aprox.)', curveRatio: 60, curveNote: 'Quase plana' },
    screenBottom: 0.6,
    rows: 16,
    blocks: 3,
    seatsPerBlock: 10,
    rowDepth: 1.0,
    seatWidth: 0.55,
    cValue: 0.15,
    maxVerticalAngle: 55,
    seatsNote: 'cerca de 480 assentos (layout aproximado)',
  },
  {
    id: 'tcl',
    name: 'TCL Chinese Theatre IMAX',
    city: 'Hollywood, EUA',
    format: 'IMAX Laser',
    screen: { width: 28.65, height: 14.02, aspect: '2.04:1', curveRatio: 25, curveNote: 'Curva, mascarável' },
    screenBottom: 0.9,
    rows: 21,
    blocks: 3,
    seatsPerBlock: 15,
    rowDepth: 1.0,
    seatWidth: 0.55,
    cValue: 0.12,
    maxVerticalAngle: 40,
    seatsNote: '932 assentos, maior IMAX em capacidade',
  },
  {
    id: 'melbourne',
    name: 'IMAX Melbourne',
    city: 'Melbourne, Austrália',
    format: 'IMAX 1.43:1',
    screen: { width: 32, height: 23, aspect: '1.43:1', curveRatio: 60, curveNote: 'Quase plana' },
    screenBottom: 0.6,
    rows: 18,
    blocks: 3,
    seatsPerBlock: 12,
    rowDepth: 1.0,
    seatWidth: 0.55,
    cValue: 0.15,
    maxVerticalAngle: 55,
    seatsNote: 'layout aproximado',
  },
  {
    id: 'leonberg',
    name: 'Traumpalast IMAX',
    city: 'Leonberg, Alemanha',
    format: 'IMAX Laser',
    screen: {
      width: 38.8,
      height: 21.0,
      aspect: '1.85:1',
      curveRatio: 40,
      curveNote: 'Levemente curva (estimada)',
    },
    screenBottom: 0.8,
    rows: 20,
    blocks: 3,
    seatsPerBlock: 14,
    rowDepth: 1.05,
    seatWidth: 0.56,
    cValue: 0.15,
    maxVerticalAngle: 50,
    seatsNote: 'maior tela do mundo, layout aproximado',
  },
]

export const DEFAULT_VENUE = VENUES[0]
