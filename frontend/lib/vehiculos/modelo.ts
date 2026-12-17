/* --------- FORMULARIO DE VEHÍCULO (ingreso / parqueadero / salida) ---------
 * Mismo JSON que guarda VehiculosApp en public.formularios.data, para que la app,
 * el panel, el PDF, Google Sheets y los triggers lean igual lo que se registra
 * desde aquí. Las reglas (valores por defecto, firmas, salida a partir de un
 * ingreso) están copiadas de VehiculosApp/src/screens/FormVehiculo.tsx.
 * Este archivo no importa nada de servidor ni de navegador: lo usan los dos.
 */

export type FormularioTipo = 'ingreso' | 'ubicacion' | 'salida'

export type FirmaPersona = {
  empresa: string
  nombre: string
  cedula: string
  firma?: string
}

/** Quién registró el formulario desde el panel (cuenta con la que se inició sesión). */
export type RegistradoPor = {
  userId: string
  email: string | null
  nombre: string | null
  rol: string | null
}

export type FormularioVehiculo = {
  id: string
  numeroFormulario: number
  tipoFormulario: FormularioTipo
  esPrueba?: boolean
  emailDestino?: string

  ubicacionParqueadero?: string
  bodegaParqueadero?: string
  detalleUbicacion?: string
  fechaUbicacion?: string
  ingresoId?: string

  datosGenerales: {
    fechaIngreso: string
    fechaSalida?: string
    ciudad: string
    marca: string
    chasis: string
    kilometraje: number
    empresa: string
    vendedor: string
    cliente: string
    tipo: string
    fecha: string
  }
  interior: {
    millare: boolean
    guantera: boolean
    tablero: boolean
    asientoConductor: boolean
    asientoDelanteroDerecho: boolean
    asientosPasajeros: boolean
    luzCabina: boolean
    luzPasillo: boolean
    cinturones: number
    radioMarca: boolean
    parlantes: boolean
    parlantesPasillo: boolean
    ceniceros: boolean
    encendedor: boolean
    emblemas: boolean
    panelesPuertas: boolean
    espejoRetrovisor: boolean
    apoyaCabezas: boolean
    manijas: boolean
    pitoSirena: boolean
    espejoslaterales: boolean
    estucheManuales: boolean
    llavesEncendido: number
  }
  motor: {
    encendido: boolean
    varillaAceite: boolean
    tapaAceite: boolean
    combustible: Combustible
    bateria: { voltajeEntrada: number; voltajeSalida: number; cambiar: boolean }
  }
  equipoCarretera: {
    gato: boolean
    palancaGato: boolean
    crucetaLLavePernos: boolean
    herramientas: boolean
    banderolas: boolean
  }
  vidrios: {
    parabrisasDelantero: boolean
    ventanaDelDer: boolean
    ventanaDelIzq: boolean
    ventanaTraDer: boolean
    ventanaTraIzq: boolean
    parabrisasTrasero: boolean
    ventanasLaterales: boolean
  }
  carroceria: {
    luces: boolean
    direccionalesDel: boolean
    exploradoras: boolean
    cocuyos: boolean
    persiana: boolean
    bomperDel: boolean
    capot: boolean
    limpiabrisas: boolean
    stops: boolean
    tapaTanqueCombustible: boolean
    estribos: boolean
  }
  equipoExt: {
    aireAc: boolean
    vidriosElectricos: boolean
    bloqueoCentral: boolean
    espejosElectricos: boolean
    tapetes: boolean
    botiquin: boolean
    kitCarretera: boolean
    tapiceriaCuero: boolean
    tapiceriaMBTEX: boolean
    antena: boolean
    tv: boolean
    control: boolean
    panelesTecho: boolean
  }
  llantas: { repuesto: boolean; rinesCorrientes: boolean; rinesLujo: boolean; copas: boolean }
  accesorios: { acc1: string; acc2: string; acc3: string; acc4: string; acc5: string }
  fotos: string[]
  croquisUrl?: string
  videos?: string[]
  observaciones: string
  firmas: { entrega: FirmaPersona; recibe: FirmaPersona; verifica: FirmaPersona }

  /* --- Solo panel web (la app no los escribe) --- */
  registradoPor?: RegistradoPor
  origen?: 'panel-web'
  registradoEn?: string
}

export type Combustible = 'Gasolina' | 'ACPM' | 'Hibrido' | 'Eléctrico'

/* --------- CONSTANTES (iguales a la app) --------- */

export const EMPRESA_VERIFICA = 'Carrera Arango SAS'
export const EMAIL_DESTINO_ANA = 'ana.arango@carrera-arango.com'
export const VERIFICA_NOMBRE = 'Ana María Arango Arboleda'
export const VERIFICA_CEDULA = '52440640'
export const FIRMA_VERIFICA_PATH = 'firma_verifica.jpeg'
export const BUCKET_FOTOS = 'fotos'
export const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000
export const TEST_FORM_NUMBER_MIN = 900001

export const MAX_PHOTO_BYTES = 15 * 1024 * 1024
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024
export const MAX_VIDEO_SECONDS = 60

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const CIUDADES = [
  'Bogotá',
  'Medellín',
  'Cali',
  'Barranquilla',
  'Cartagena',
  'Bucaramanga',
  'Cúcuta',
  'Pereira',
  'Manizales',
  'Santa Marta',
  'Pasto',
  'Ibagué',
  'Villavicencio',
  'Neiva',
  'Montería',
  'Sincelejo',
  'Valledupar',
  'Armenia',
  'Tunja',
  'Popayán',
] as const

export const LOGISTICA_PERSONAS = [
  { nombre: 'VICTOR VILLANUEVA', cedula: '93088360' },
  { nombre: 'JHON CABEZAS', cedula: '80829013' },
] as const

export const COMBUSTIBLES: { valor: Combustible; label: string }[] = [
  { valor: 'Gasolina', label: 'Gasolina' },
  { valor: 'ACPM', label: 'ACPM' },
  { valor: 'Hibrido', label: 'Híbrido' },
  { valor: 'Eléctrico', label: 'Eléctrico' },
]

export const UBICACIONES_PARQUEADERO = [
  'Principal',
  'Bodega Semi',
  'Bodegas Nuevas',
  'Parqueadero',
  'En línea',
] as const
export type UbicacionParqueadero = (typeof UBICACIONES_PARQUEADERO)[number]

/** Etiquetas de cada casilla, en el mismo orden que la app. */
export const CHECKS = {
  interior: [
    ['millare', 'Millare'],
    ['guantera', 'Guantera'],
    ['tablero', 'Tablero'],
    ['asientoConductor', 'Asiento conductor'],
    ['asientoDelanteroDerecho', 'Asiento delantero derecho'],
    ['asientosPasajeros', 'Asientos pasajeros'],
    ['luzCabina', 'Luz cabina'],
    ['luzPasillo', 'Luz pasillo'],
    ['radioMarca', 'Radio/Marca'],
    ['parlantes', 'Parlantes'],
    ['parlantesPasillo', 'Parlantes pasillo'],
    ['ceniceros', 'Ceniceros'],
    ['encendedor', 'Encendedor'],
    ['emblemas', 'Emblemas'],
    ['panelesPuertas', 'Paneles puertas'],
    ['espejoRetrovisor', 'Espejo retrovisor'],
    ['apoyaCabezas', 'Apoya cabezas'],
    ['manijas', 'Manijas'],
    ['pitoSirena', 'Pito - Sirena'],
    ['espejoslaterales', 'Espejos laterales'],
    ['estucheManuales', 'Estuche de manuales'],
  ],
  motor: [
    ['encendido', 'Encendido'],
    ['varillaAceite', 'Varilla medidora de aceite'],
    ['tapaAceite', 'Tapa de acceso aceite'],
  ],
  equipoCarretera: [
    ['gato', 'Gato'],
    ['palancaGato', 'Palanca gato'],
    ['crucetaLLavePernos', 'Cruceta o llave de pernos'],
    ['herramientas', 'Herramientas'],
    ['banderolas', 'Banderolas'],
  ],
  vidrios: [
    ['parabrisasDelantero', 'Parabrisas delantero'],
    ['ventanaDelDer', 'Ventana delantera derecha'],
    ['ventanaDelIzq', 'Ventana delantera izquierda'],
    ['ventanaTraDer', 'Ventana trasera derecha'],
    ['ventanaTraIzq', 'Ventana trasera izquierda'],
    ['parabrisasTrasero', 'Parabrisas trasero'],
    ['ventanasLaterales', 'Ventanas laterales'],
  ],
  carroceria: [
    ['luces', 'Luces'],
    ['direccionalesDel', 'Direccionales delanteras'],
    ['exploradoras', 'Exploradoras'],
    ['cocuyos', 'Cocuyos'],
    ['persiana', 'Persiana'],
    ['bomperDel', 'Bómper delantero'],
    ['capot', 'Capot'],
    ['limpiabrisas', 'Limpiabrisas'],
    ['stops', "Stop's"],
    ['tapaTanqueCombustible', 'Tapa tanque de combustible'],
    ['estribos', 'Estribos'],
  ],
  equipoExt: [
    ['aireAc', 'Aire acondicionado'],
    ['vidriosElectricos', 'Vidrios eléctricos'],
    ['bloqueoCentral', 'Bloqueo central'],
    ['espejosElectricos', 'Espejos eléctricos'],
    ['tapetes', 'Tapetes'],
    ['botiquin', 'Botiquín'],
    ['kitCarretera', 'Kit de carretera'],
    ['tapiceriaCuero', 'Tapicería en cuero'],
    ['tapiceriaMBTEX', 'Tapicería en MBTEX'],
    ['antena', 'Antena'],
    ['tv', 'TV'],
    ['control', 'Control'],
    ['panelesTecho', 'Paneles del techo'],
  ],
  llantas: [
    ['repuesto', 'Repuesto'],
    ['rinesCorrientes', 'Rines corrientes'],
    ['rinesLujo', 'Rines de lujo'],
    ['copas', 'Copas'],
  ],
} as const

export type SeccionChecks = keyof typeof CHECKS

/* --------- VIN → MARCA (copiado de VehiculosApp/src/utils/vinDecoder.ts) --------- */

export const MARCAS = [
  'DFSK',
  'FOTÓN',
  'MERCEDES BENZ',
  'HYUNDAI',
  'RENAULT',
  'FORD',
  'JAC',
  'JOYLONG',
] as const
export type Marca = (typeof MARCAS)[number]

const WMI_POR_MARCA: Record<Marca, string[]> = {
  'MERCEDES BENZ': [
    'WDB', 'WDC', 'WDD', 'WDF', 'WDA', 'WD3', 'WD4', 'WDP', 'WDY', 'WDZ', 'WEB',
    'W1K', 'W1N', 'W1V', 'W1W', 'W1T', 'W1Y', 'W1Z', '9BM', '8AC', 'VSA', 'NMB',
  ],
  FORD: ['1FA', '1FB', '1FC', '1FD', '1FM', '1FT', '2FA', '2FM', '2FT', '3FA', '3FE', '3FT', '9BF', '8AF', 'WF0', 'NM0', 'MAJ', 'MNB', 'LVS', '6FP'],
  HYUNDAI: ['KMH', 'KMJ', 'KMF', 'KMC', 'KM8', '5NP', '5NM', '2HM', 'NLH', 'MAL', 'TMA', '9BH', 'LBE'],
  RENAULT: ['VF1', 'VF6', 'VF8', '93Y', '8A1', '9FB', 'X7L', 'MEE'],
  DFSK: ['LVZ'],
  'FOTÓN': ['LVB', 'LRD'],
  JAC: ['LJ1'],
  JOYLONG: [],
}

/** Modelo que se asume si no hay otro dato (el cliente solo maneja la Sunray de JAC). */
export const MODELO_POR_MARCA: Partial<Record<Marca, string>> = { JAC: 'SUNRAY' }

export const normalizarVin = (valor?: string | null) =>
  (valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export function normalizarMarca(marca?: string | null): string {
  const m = (marca || '').trim().toUpperCase()
  if (!m) return ''
  if (m.startsWith('MERCEDES')) return 'MERCEDES BENZ'
  if (m === 'FOTON') return 'FOTÓN'
  if (m.replace(/\s+/g, '') === 'JOYLONG') return 'JOYLONG'
  if (m.startsWith('JAC')) return 'JAC'
  return (marca || '').trim()
}

export function marcaDesdeVin(vin: string): Marca | null {
  const wmi = normalizarVin(vin).slice(0, 3)
  if (wmi.length < 3) return null
  return (Object.keys(WMI_POR_MARCA) as Marca[]).find((m) => WMI_POR_MARCA[m].includes(wmi)) ?? null
}

export type HistorialVin = { chasis: string | null; marca: string | null; tipo: string | null }

const masFrecuente = (valores: string[]): string | null => {
  const conteo = new Map<string, number>()
  valores.forEach((v) => conteo.set(v, (conteo.get(v) || 0) + 1))
  let mejor: string | null = null
  let max = 0
  conteo.forEach((n, v) => {
    if (n > max) {
      mejor = v
      max = n
    }
  })
  return mejor
}

/**
 * Marca y tipo sugeridos para un VIN:
 * 1. Mismo VIN ya registrado → su marca y tipo.
 * 2. Mismo modelo (primeros 8 caracteres) → tipo más usado.
 * 3. Solo el fabricante → marca.
 */
export function datosDesdeVin(
  vin: string,
  historial: HistorialVin[]
): { marca: string | null; tipo: string | null; origen: 'mismo-vin' | 'mismo-modelo' | 'fabricante' | null } {
  const v = normalizarVin(vin)
  const marcaFabricante = marcaDesdeVin(v)
  if (v.length < 11) {
    return { marca: marcaFabricante, tipo: null, origen: marcaFabricante ? 'fabricante' : null }
  }
  const conDatos = historial.filter((f) => normalizarVin(f.chasis).length >= 11)

  const mismoVin = conDatos.filter((f) => normalizarVin(f.chasis) === v)
  const tipoMismoVin = masFrecuente(mismoVin.map((f) => (f.tipo || '').trim()).filter(Boolean))
  const marcaMismoVin = masFrecuente(mismoVin.map((f) => normalizarMarca(f.marca)).filter(Boolean))
  if (tipoMismoVin || marcaMismoVin) {
    return { marca: marcaMismoVin || marcaFabricante, tipo: tipoMismoVin, origen: 'mismo-vin' }
  }

  const modelo = v.slice(0, 8)
  const mismoModelo = conDatos.filter((f) => normalizarVin(f.chasis).slice(0, 8) === modelo)
  const tipoModelo = masFrecuente(mismoModelo.map((f) => (f.tipo || '').trim()).filter(Boolean))
  if (tipoModelo) {
    const marcaModelo = masFrecuente(mismoModelo.map((f) => normalizarMarca(f.marca)).filter(Boolean))
    return { marca: marcaFabricante || marcaModelo, tipo: tipoModelo, origen: 'mismo-modelo' }
  }

  return {
    marca: marcaFabricante,
    tipo: marcaFabricante ? (MODELO_POR_MARCA[marcaFabricante] ?? null) : null,
    origen: marcaFabricante ? 'fabricante' : null,
  }
}

/* --------- PARQUEADERO (copiado de utils/ubicacionesParqueadero.ts) --------- */

const sinTildes = (valor: string) =>
  valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

function clasificarUbicacion(valor?: string | null): UbicacionParqueadero | null {
  const texto = sinTildes(valor || '')
  if (!texto) return null
  if (texto.includes('semi') || texto.includes('cemi')) return 'Bodega Semi'
  if (texto.includes('nueva')) return 'Bodegas Nuevas'
  if (texto.includes('linea')) return 'En línea'
  if (texto.includes('principal')) return 'Principal'
  if (texto.includes('parqueadero')) return 'Parqueadero'
  return null
}

export function bodegaDeRegistro(
  registro?: { bodegaParqueadero?: string | null; ubicacionParqueadero?: string | null } | null
): UbicacionParqueadero | null {
  if (!registro) return null
  return clasificarUbicacion(registro.bodegaParqueadero) ?? clasificarUbicacion(registro.ubicacionParqueadero)
}

export function textoUbicacion(bodega: string, detalle?: string | null): string {
  const extra = (detalle || '').trim()
  return extra ? `${bodega} · ${extra}` : bodega
}

/* --------- CONSTRUCCIÓN DEL FORMULARIO --------- */

/** Fecha local (Colombia) en formato AAAA-MM-DD, como la usa la app. */
/** Fecha de hoy (AAAA-MM-DD) en hora de Colombia, sin importar la zona del teléfono. */
export function hoy(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
}

export function nuevoId(): string {
  return crypto.randomUUID()
}

export function construirFormularioVacio(
  numeroFormulario: number,
  modo: FormularioTipo,
  base?: Partial<FormularioVehiculo>,
  esPrueba = false,
  emailPrueba = ''
): FormularioVehiculo {
  const modoPrueba = base?.esPrueba ?? esPrueba
  const dg: Partial<FormularioVehiculo['datosGenerales']> = base?.datosGenerales || {}
  const interior: Partial<FormularioVehiculo['interior']> = base?.interior || {}
  const motor: Partial<FormularioVehiculo['motor']> = base?.motor || {}
  const bateria: Partial<FormularioVehiculo['motor']['bateria']> = motor.bateria || {}
  const ec: Partial<FormularioVehiculo['equipoCarretera']> = base?.equipoCarretera || {}
  const vid: Partial<FormularioVehiculo['vidrios']> = base?.vidrios || {}
  const car: Partial<FormularioVehiculo['carroceria']> = base?.carroceria || {}
  const ext: Partial<FormularioVehiculo['equipoExt']> = base?.equipoExt || {}
  const ll: Partial<FormularioVehiculo['llantas']> = base?.llantas || {}
  const acc: Partial<FormularioVehiculo['accesorios']> = base?.accesorios || {}
  const fb: Partial<FormularioVehiculo['firmas']> = base?.firmas || {}
  const isSalida = modo === 'salida'
  const b = (v?: boolean) => v === true

  return {
    id: nuevoId(),
    numeroFormulario,
    tipoFormulario: modo,
    esPrueba: modoPrueba,
    emailDestino: base?.emailDestino || (modoPrueba ? emailPrueba : EMAIL_DESTINO_ANA),
    datosGenerales: {
      fechaIngreso: dg.fechaIngreso || hoy(),
      fechaSalida: isSalida ? hoy() : dg.fechaSalida || '',
      ciudad: dg.ciudad || '',
      marca: normalizarMarca(dg.marca),
      chasis: dg.chasis || '',
      kilometraje: isSalida ? 0 : Number(dg.kilometraje) || 0,
      empresa: dg.empresa || '',
      vendedor: dg.vendedor || '',
      cliente: dg.cliente || '',
      tipo: dg.tipo || '',
      fecha: dg.fecha || hoy(),
    },
    interior: {
      millare: b(interior.millare),
      guantera: b(interior.guantera),
      tablero: b(interior.tablero),
      asientoConductor: b(interior.asientoConductor),
      asientoDelanteroDerecho: b(interior.asientoDelanteroDerecho),
      asientosPasajeros: b(interior.asientosPasajeros),
      luzCabina: b(interior.luzCabina),
      luzPasillo: b(interior.luzPasillo),
      cinturones: typeof interior.cinturones === 'number' ? interior.cinturones : 0,
      radioMarca: b(interior.radioMarca),
      parlantes: b(interior.parlantes),
      parlantesPasillo: b(interior.parlantesPasillo),
      ceniceros: b(interior.ceniceros),
      encendedor: b(interior.encendedor),
      emblemas: b(interior.emblemas),
      panelesPuertas: b(interior.panelesPuertas),
      espejoRetrovisor: b(interior.espejoRetrovisor),
      apoyaCabezas: b(interior.apoyaCabezas),
      manijas: b(interior.manijas),
      pitoSirena: b(interior.pitoSirena),
      espejoslaterales: b(interior.espejoslaterales),
      estucheManuales: b(interior.estucheManuales),
      llavesEncendido: interior.llavesEncendido || 1,
    },
    motor: {
      encendido: b(motor.encendido),
      varillaAceite: b(motor.varillaAceite),
      tapaAceite: b(motor.tapaAceite),
      combustible: motor.combustible || 'Gasolina',
      bateria: {
        voltajeEntrada: Number(bateria.voltajeEntrada) || 0,
        voltajeSalida: isSalida ? 0 : Number(bateria.voltajeSalida) || 0,
        cambiar: b(bateria.cambiar),
      },
    },
    equipoCarretera: {
      gato: b(ec.gato),
      palancaGato: b(ec.palancaGato),
      crucetaLLavePernos: b(ec.crucetaLLavePernos),
      herramientas: b(ec.herramientas),
      banderolas: b(ec.banderolas),
    },
    vidrios: {
      parabrisasDelantero: b(vid.parabrisasDelantero),
      parabrisasTrasero: b(vid.parabrisasTrasero),
      ventanaDelDer: b(vid.ventanaDelDer),
      ventanaDelIzq: b(vid.ventanaDelIzq),
      ventanaTraDer: b(vid.ventanaTraDer),
      ventanaTraIzq: b(vid.ventanaTraIzq),
      ventanasLaterales: b(vid.ventanasLaterales),
    },
    carroceria: {
      luces: b(car.luces),
      direccionalesDel: b(car.direccionalesDel),
      exploradoras: b(car.exploradoras),
      cocuyos: b(car.cocuyos),
      persiana: b(car.persiana),
      bomperDel: b(car.bomperDel),
      capot: b(car.capot),
      limpiabrisas: b(car.limpiabrisas),
      stops: b(car.stops),
      tapaTanqueCombustible: b(car.tapaTanqueCombustible),
      estribos: b(car.estribos),
    },
    equipoExt: {
      aireAc: b(ext.aireAc),
      vidriosElectricos: b(ext.vidriosElectricos),
      bloqueoCentral: b(ext.bloqueoCentral),
      espejosElectricos: b(ext.espejosElectricos),
      tapetes: b(ext.tapetes),
      botiquin: b(ext.botiquin),
      kitCarretera: b(ext.kitCarretera),
      tapiceriaCuero: b(ext.tapiceriaCuero),
      tapiceriaMBTEX: b(ext.tapiceriaMBTEX),
      antena: b(ext.antena),
      tv: b(ext.tv),
      control: b(ext.control),
      panelesTecho: b(ext.panelesTecho),
    },
    llantas: {
      repuesto: b(ll.repuesto),
      rinesCorrientes: b(ll.rinesCorrientes),
      rinesLujo: b(ll.rinesLujo),
      copas: b(ll.copas),
    },
    accesorios: {
      acc1: acc.acc1 || '',
      acc2: acc.acc2 || '',
      acc3: acc.acc3 || '',
      acc4: acc.acc4 || '',
      acc5: acc.acc5 || '',
    },
    fotos: [],
    videos: [],
    croquisUrl: undefined,
    observaciones: isSalida ? '' : base?.observaciones || '',
    firmas: {
      entrega: copiarPersona(fb.entrega),
      recibe: copiarPersona(fb.recibe),
      verifica: copiarPersona(fb.verifica),
    },
  }
}

const copiarPersona = (p?: Partial<FirmaPersona>): FirmaPersona => ({
  empresa: p?.empresa || '',
  nombre: p?.nombre || '',
  cedula: p?.cedula || '',
  firma: p?.firma || '',
})

/**
 * Firmas por defecto según el modo:
 *  Ingreso → logística recibe, transportador entrega.
 *  Salida  → logística entrega, transportador recibe.
 *  Siempre verifica Gerencia Administrativa con su firma guardada.
 */
export function aplicarFirmasPorDefecto(
  f: FormularioVehiculo,
  modo: FormularioTipo,
  firmaVerificaUrl: string
): FormularioVehiculo {
  const next: FormularioVehiculo = {
    ...f,
    tipoFormulario: modo,
    firmas: {
      entrega: { ...f.firmas.entrega },
      recibe: { ...f.firmas.recibe },
      verifica: { ...f.firmas.verifica },
    },
  }
  if (modo === 'ubicacion') return next

  if (modo === 'ingreso') {
    if (!next.firmas.recibe.empresa) next.firmas.recibe.empresa = EMPRESA_VERIFICA
    if (next.firmas.entrega.empresa === EMPRESA_VERIFICA) next.firmas.entrega.empresa = ''
  } else {
    if (!next.firmas.entrega.empresa) next.firmas.entrega.empresa = EMPRESA_VERIFICA
    if (next.firmas.recibe.empresa === EMPRESA_VERIFICA) next.firmas.recibe.empresa = ''
  }
  if (!next.firmas.verifica.empresa) next.firmas.verifica.empresa = EMPRESA_VERIFICA
  if (!next.firmas.verifica.nombre) next.firmas.verifica.nombre = VERIFICA_NOMBRE
  if (!next.firmas.verifica.cedula) next.firmas.verifica.cedula = VERIFICA_CEDULA
  if (!next.firmas.verifica.firma) next.firmas.verifica.firma = firmaVerificaUrl
  return next
}

/** Salida a partir de un ingreso: mismo número, entrega↔recibe invertidos. */
export function construirSalidaDesdeIngreso(
  ingreso: FormularioVehiculo,
  firmaVerificaUrl: string
): FormularioVehiculo {
  const numero = Number(ingreso.numeroFormulario) || 0
  const base: Partial<FormularioVehiculo> = {
    ...ingreso,
    numeroFormulario: numero,
    tipoFormulario: 'salida',
    datosGenerales: { ...ingreso.datosGenerales, fechaSalida: hoy() },
    firmas: {
      entrega: { ...ingreso.firmas?.recibe },
      recibe: { ...ingreso.firmas?.entrega },
      verifica: { ...ingreso.firmas?.verifica },
    } as FormularioVehiculo['firmas'],
  }
  const salida = construirFormularioVacio(numero, 'salida', base)
  return aplicarFirmasPorDefecto({ ...salida, ingresoId: ingreso.id }, 'salida', firmaVerificaUrl)
}

/** Novedades con viñeta "* " en cada línea (igual que la app). */
export function formatearNovedades(text: string): string {
  if (!text || !text.trim()) return ''
  return text
    .split('\n')
    .map((line) => {
      const t = line.trimStart()
      if (!t) return '* '
      if (t.startsWith('*')) return '* ' + t.replace(/^\*\s*/, '')
      return '* ' + t
    })
    .join('\n')
}

/** Batería: decimal obligatorio (12.6 o 12,6), como exige la app. */
export function parsearBateria(raw: string): number | null {
  const v = (raw || '').trim()
  if (!/^\d+[.,]\d+$/.test(v)) return null
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export const etiquetaTipo = (tipo: FormularioTipo) =>
  tipo === 'ingreso' ? 'Ingreso' : tipo === 'salida' ? 'Salida' : 'Parqueadero'

/* --------- FILAS PLANAS (copiado de utils/formularioFlatRow.ts) --------- */

const textoONull = (value: unknown): string | null => {
  if (value === undefined || value === null) return null
  const s = String(value).trim()
  return s.length ? s : null
}

const soloFecha = (value: unknown): string | null => {
  const s = textoONull(value)
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString().slice(0, 10)
}

export function construirFilaPlana(form: FormularioVehiculo) {
  const dg = form.datosGenerales
  const fotos = Array.isArray(form.fotos) ? form.fotos : []
  const email = textoONull(form.emailDestino)
  const numero = Number(form.numeroFormulario) || 0
  const foto = (i: number) => textoONull(fotos[i])
  return {
    id_form: form.id,
    numeroformulario: numero,
    numero_formulario: numero,
    email_destino: email,
    emaildestino: email,
    tipo_formulario: form.tipoFormulario,
    ingreso_id: textoONull(form.ingresoId),
    dg_fechaingreso: textoONull(dg.fechaIngreso),
    dg_ciudad: textoONull(dg.ciudad),
    dg_marca: textoONull(dg.marca),
    dg_chasis: textoONull(dg.chasis),
    dg_kilometraje: Number.isFinite(Number(dg.kilometraje)) ? Math.round(Number(dg.kilometraje)) : null,
    dg_empresa: textoONull(dg.empresa),
    dg_vendedor: textoONull(dg.vendedor),
    dg_cliente: textoONull(dg.cliente),
    dg_tipo: textoONull(dg.tipo),
    dg_fecha: textoONull(dg.fecha),
    fecha_ingreso: soloFecha(dg.fechaIngreso),
    fecha_salida: soloFecha(dg.fechaSalida),
    foto_1: foto(0),
    foto_2: foto(1),
    foto_3: foto(2),
    foto_4: foto(3),
    foto_5: foto(4),
    foto_6: foto(5),
    foto_7: foto(6),
    foto_8: foto(7),
    foto_9: foto(8),
    foto_10: foto(9),
    foto_count: fotos.length,
    firma_entrega_nombre: textoONull(form.firmas?.entrega?.nombre),
    firma_entrega_cedula: textoONull(form.firmas?.entrega?.cedula),
    firma_recibe_nombre: textoONull(form.firmas?.recibe?.nombre),
    firma_recibe_cedula: textoONull(form.firmas?.recibe?.cedula),
    saved_at: new Date().toISOString(),
  }
}

const etiquetaSiNo = (value: unknown) => (value === true ? 'SI' : value === false ? 'NO' : '')

/** Payload para el webhook de Google Sheets (mismo formato v2 de la app). */
export function construirPayloadSheets(form: FormularioVehiculo): Record<string, unknown> {
  const flat = construirFilaPlana(form)
  const dg = form.datosGenerales
  const firmas = form.firmas
  return {
    ...flat,
    id: form.id,
    numeroFormulario: form.numeroFormulario,
    tipoFormulario: form.tipoFormulario,
    esPrueba: form.esPrueba === true,
    emailDestino: form.emailDestino || flat.email_destino,
    ubicacionParqueadero: form.ubicacionParqueadero || null,
    bodegaParqueadero: form.bodegaParqueadero || null,
    detalleUbicacion: form.detalleUbicacion || null,
    fechaUbicacion: form.fechaUbicacion || null,
    ingresoId: form.ingresoId || null,
    datosGenerales: dg,
    interior: form.interior,
    motor: form.motor,
    equipoCarretera: form.equipoCarretera,
    vidrios: form.vidrios,
    carroceria: form.carroceria,
    equipoExt: form.equipoExt,
    llantas: form.llantas,
    accesorios: form.accesorios,
    observaciones: form.observaciones || '',
    fotos: form.fotos || [],
    videos: form.videos || [],
    firmas: {
      entrega: { ...firmas.entrega, firma: firmas.entrega?.firma || null },
      recibe: { ...firmas.recibe, firma: firmas.recibe?.firma || null },
      verifica: { ...firmas.verifica, firma: firmas.verifica?.firma || null },
    },
    firma_entrega_url: textoONull(firmas.entrega?.firma),
    firma_recibe_url: textoONull(firmas.recibe?.firma),
    firma_verifica_nombre: textoONull(firmas.verifica?.nombre),
    firma_verifica_cedula: textoONull(firmas.verifica?.cedula),
    firma_verifica_url: textoONull(firmas.verifica?.firma),
    combustible: textoONull(form.motor?.combustible),
    bateria_voltaje_entrada: form.motor?.bateria?.voltajeEntrada ?? null,
    bateria_voltaje_salida: form.motor?.bateria?.voltajeSalida ?? null,
    bateria_cambiar: etiquetaSiNo(form.motor?.bateria?.cambiar),
    chasis_vin: textoONull(dg.chasis),
    ciudad: textoONull(dg.ciudad),
    marca: textoONull(dg.marca),
    kilometraje: flat.dg_kilometraje,
    empresa: textoONull(dg.empresa),
    vendedor: textoONull(dg.vendedor),
    cliente: textoONull(dg.cliente),
    registradoPor: form.registradoPor?.email || null,
    origen: form.origen || null,
    payloadVersion: 2,
  }
}

/* --------- DATOS DE PRUEBA (modo QA, igual a utils/testProfile.ts) --------- */

export function datosDePrueba(
  numeroFormulario: number,
  modo: FormularioTipo,
  emailPrueba: string
): Partial<FormularioVehiculo> {
  const fecha = hoy()
  return {
    esPrueba: true,
    emailDestino: emailPrueba,
    observaciones: `* [PRUEBA] Formulario ${modo} #${numeroFormulario} desde el panel web — no usar en producción.`,
    datosGenerales: {
      fechaIngreso: fecha,
      fechaSalida: modo === 'salida' ? fecha : '',
      ciudad: 'Bogotá',
      marca: 'HYUNDAI',
      chasis: `TEST${String(numeroFormulario).padStart(6, '0')}`,
      kilometraje: modo === 'salida' ? 0 : 12500,
      empresa: 'Carrera Arango SAS (PRUEBA)',
      vendedor: 'Usuario QA',
      cliente: 'Cliente de prueba',
      tipo: 'SUV',
      fecha,
    },
  }
}
