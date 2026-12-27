/** Campi comuni: id stabile e updatedAt servono a unire i dati di due telefoni. */
export interface Rec {
  id: string
  updatedAt: number
  deletedAt?: number
  /** Dato di esempio, eliminabile in blocco dalle impostazioni. */
  demo?: boolean
}

export type ISODate = string // AAAA-MM-GG, sempre in ora locale
export type PersonId = 'a' | 'b'

export interface Person {
  id: PersonId
  name: string
}

// ---- Casa -----------------------------------------------------------------
export type RoomKind =
  | 'cucina' | 'soggiorno' | 'camera' | 'bagno' | 'corridoio' | 'studio' | 'ripostiglio' | 'esterno'

/** Rettangolo in metri: x verso destra, z verso il basso della pianta. */
export interface Room extends Rec {
  name: string
  kind: RoomKind
  x: number
  z: number
  w: number
  d: number
}

export type FixtureKind =
  // oggetti che aprono una funzione
  | 'frigo' | 'fornelli' | 'borsa' | 'contatore' | 'scrivania' | 'bombola'
  | 'lavatrice' | 'attrezzi' | 'lavagna' | 'hub'
  // solo arredo
  | 'letto' | 'divano' | 'tavolo' | 'wc' | 'doccia' | 'pianta' | 'armadio'

export interface Fixture extends Rec {
  kind: FixtureKind
  x: number
  z: number
  /** Rotazione in quarti di giro. */
  rot: 0 | 1 | 2 | 3
}

// ---- Domotica ---------------------------------------------------------------
export type DeviceKind =
  | 'luce' | 'presa' | 'clima' | 'tapparella' | 'serratura' | 'sensore' | 'media' | 'robot'

export interface Device extends Rec {
  name: string
  kind: DeviceKind
  x: number
  z: number
  source: 'demo' | 'ha'
  /** Per i dispositivi reali: entity_id di Home Assistant. */
  entityId?: string
  /** Stato simulato dei dispositivi di esempio. */
  sim?: { on: boolean; level?: number; target?: number; current?: number; text?: string }
}

// ---- Cucina -----------------------------------------------------------------
export type Unit = 'g' | 'kg' | 'ml' | 'l' | 'pz' | 'qb'
export type Aisle =
  | 'Ortofrutta' | 'Carne e pesce' | 'Latticini e uova' | 'Panetteria' | 'Dispensa'
  | 'Surgelati' | 'Bevande' | 'Casa e pulizia' | 'Altro'
export type Place = 'frigo' | 'freezer' | 'dispensa'

export interface Ingredient {
  name: string
  qty: number
  unit: Unit
}

export interface Recipe extends Rec {
  title: string
  /** Le dosi sono sempre per questo numero di persone. */
  servings: number
  minutes: number
  /** Serve alla varietà del menù: due piatti dello stesso gruppo si evitano. */
  group: string
  ingredients: Ingredient[]
  steps: string[]
  favorite?: boolean
  custom?: boolean
}

export interface PantryItem extends Rec {
  name: string
  qty: number
  unit: Unit
  place: Place
  expires?: ISODate
  /** Scorta minima: sotto questa soglia finisce nella lista della spesa. */
  min?: number
}

export interface Meal extends Rec {
  recipeId: string
  servings: number
  locked: boolean
  cookedAt?: ISODate
  order: number
}

export interface ShoppingItem extends Rec {
  name: string
  qty: number
  unit: Unit
  aisle: Aisle
  done: boolean
  source: 'menu' | 'manuale'
  /** In casa ce n'è già, ma in un'unità non confrontabile. */
  check?: boolean
}

export type Diet = 'vegetariano' | 'vegano' | 'senza glutine' | 'senza lattosio'

export interface MenuPrefs {
  count: number
  servings: number
  maxSteps: number
  maxMinutes: number
  diet: Diet[]
  avoid: string[]
  likes: string[]
}

// ---- Conti -----------------------------------------------------------------
export type BillCategory =
  | 'affitto' | 'luce' | 'gas' | 'bombola' | 'acqua' | 'internet' | 'rifiuti'
  | 'condominio' | 'spesa' | 'manutenzione' | 'altro' | 'conguaglio'

export type PayMethod = 'pagopa' | 'bonifico' | 'addebito' | 'contanti' | 'carta'

export interface Bill extends Rec {
  title: string
  category: BillCategory
  /** Centesimi. */
  amount: number
  /** L'importo è una stima ricavata dalle bollette precedenti. */
  estimated?: boolean
  due: ISODate
  /** 0 = una tantum. */
  everyMonths: number
  /** Giorno del mese originale, per non slittare dopo febbraio. */
  anchorDay?: number
  method: PayMethod
  /** Divisa a metà fra le due persone. */
  split: boolean
  paidAt?: ISODate
  paidBy?: PersonId
  noticeCode?: string
  creditorCf?: string
  iban?: string
  payee?: string
}

/** Un documento archiviato. Il contenuto sta in `files` con lo stesso id. */
export interface Doc extends Rec {
  name: string
  mime: string
  size: number
  date: ISODate
  category?: BillCategory
  /** Testo riconosciuto, per poter cercare dentro ai documenti. */
  text?: string
  billId?: string
}

export interface StoredFile {
  id: string
  mime: string
  data: ArrayBuffer
}

// ---- Da fare ----------------------------------------------------------------
export interface Chore extends Rec {
  title: string
  roomId?: string
  everyDays: number
  nextDue: ISODate
  assignee: PersonId
  /** Dopo ogni volta tocca all'altra persona. */
  rotate: boolean
  minutes: number
}

export interface ChoreLog extends Rec {
  choreId: string
  by: PersonId
  date: ISODate
  minutes: number
}

export interface Quote {
  id: string
  supplier: string
  amount: number
  accepted: boolean
}

export type JobStatus = 'da fare' | 'preventivo' | 'programmato' | 'fatto'

export interface Job extends Rec {
  title: string
  roomId?: string
  priority: 'alta' | 'media' | 'bassa'
  status: JobStatus
  due?: ISODate
  /** Per i controlli periodici (caldaia, filtri...). 0 = una volta sola. */
  everyMonths: number
  /** Costo previsto, in centesimi, finché non c'è un preventivo accettato. */
  budget: number
  quotes: Quote[]
  finalCost?: number
  doneAt?: ISODate
  notes?: string
}

export interface Checklist extends Rec {
  title: string
  items: { id: string; text: string; done: boolean }[]
}

// ---- Impostazioni -------------------------------------------------------------
export interface Settings extends Rec {
  id: 'main'
  people: [Person, Person]
  prefs: MenuPrefs
}

/** Come la scansione LiDAR si appoggia sulla pianta. Vale solo su questo dispositivo. */
export interface ScanSettings {
  id: 'scan'
  name: string
  /** Centro della scansione nella pianta, in metri. */
  x: number
  z: number
  /** Rotazione in gradi. */
  turn: number
  /** Altezza a cui si taglia la casa per guardarci dentro, in metri. */
  cut: number
  show: boolean
}

/** Resta su questo dispositivo: non entra mai nel backup. */
export interface LocalSecret {
  id: 'ha'
  mode: 'oauth' | 'token'
  url: string
  token?: string
  oauth?: unknown
}
