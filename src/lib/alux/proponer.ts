/**
 * Alux · propuesta de operación de ida.
 *
 * Reglas confirmadas con operación:
 * - Solo se juntan reservas con la misma marina y el mismo horario de salida del tour.
 * - Cada transporte recoge del hotel más lejano al más cercano a su marina, sin regresarse.
 * - Rutas a Las Perlas: Sur (Tulum a Puerto Morelos) o Norte (Costa Mujeres, Playa Mujeres,
 *   Puerto Juárez); ambas pueden terminar en Cancún Centro y Zona Hotelera.
 * - Rutas a Punta Norte: Sur puede sumar Cancún Centro y Puerto Juárez. La Zona Hotelera va en
 *   transportes propios (entrar a ella camino a Punta Norte desperdicia tiempo). Costa y Playa
 *   Mujeres van directo.
 * - Límite de lugares por transporte (20). Adultos y menores ocupan lugar; los primeros 2
 *   infantes por transporte no, del tercero en adelante sí.
 * - Máximo ideal de 4 pick ups; un quinto se permite como excepción.
 * - Un pick up es una parada en un hotel o punto, sin importar cuántas reservas suban ahí.
 * - Entre dos pick ups consecutivos debe haber al menos el tiempo mínimo de la zona a la que se llega
 *   (Riviera Maya 10 min, el resto 0) y nunca menos que lo que se tarda en manejar de un hotel al otro.
 *   El transporte puede llegar hasta 5 min antes de la hora del catálogo y hasta 5 min después; con eso
 *   se recupera tiempo entre paradas cercanas.
 * - "Sin regresarse" se mide también en el mapa: con la ubicación de los hoteles no se juntan paradas
 *   que obligan a pasar de largo la marina (p. ej. Costa Mujeres con la Zona Hotelera lejana hacia Las Perlas).
 */

export type ReservaAlux = {
  id: number;
  hotelId: number | null;
  hotelNombre: string;
  zonaClave: string | null;
  marinaId: number;
  marinaNombre: string;
  horaTour: string;
  horaPickup: string | null;
  pax: number;      // adultos + menores
  infantes: number;
  minutosMarina: number | null; // tiempo de manejo del hotel a su marina
  /** Ubicación del hotel y km por carretera a su marina, para no armar rutas que se regresan. */
  lat?: number | null;
  lon?: number | null;
  kmMarina?: number | null;
};

export type ParametrosAlux = {
  capacidad: number;
  maxPickups: number;
  maxPickupsExcepcion: number;
  infantesSinLugar: number;
  toleranciaMin: number;
  /** Minutos mínimos entre pick ups consecutivos por clave de zona (sin valor = sin restricción). */
  minEntrePickups?: Record<string, number | null | undefined>;
  /** Minutos que el transporte puede llegar antes de la hora de pick up del catálogo. */
  anticipacionMin?: number;
  /** Minutos máximos de retraso contra la hora de pick up del catálogo. */
  toleranciaRetrasoMin?: number;
  /** Km de más que se aceptan entre dos pick ups por pasar de largo la marina (terminar en la Zona Hotelera cercana, etc.). */
  desvioMaxKm?: number;
  /** Ubicación de cada marina por nombre. */
  marinas?: Record<string, { lat: number; lon: number }>;
};

export const PARAMETROS_BASE: ParametrosAlux = {
  capacidad: 20,
  maxPickups: 4,
  maxPickupsExcepcion: 5,
  infantesSinLugar: 2,
  toleranciaMin: 3,
  anticipacionMin: 5,
  toleranciaRetrasoMin: 5,
  desvioMaxKm: 10,
};

export type TransportePropuesto = {
  marinaId: number;
  marinaNombre: string;
  horaTour: string;
  reservaIds: number[];  // en orden de recolección
  lugares: number;
  pickups: number;
  alertas: string[];
};

export type Parada = {
  clave: string;
  reservas: ReservaAlux[];
  pax: number;
  infantes: number;
  dm: number;
  minutosMarina: number | null;
  horaPickup: string;
  tramo: string;
  zona: string | null;
  lat: number | null;
  lon: number | null;
  km: number | null;
};

type Van = { paradas: Parada[]; pax: number; infantes: number };

const SUR = new Set(['TULUM', 'RM_Z1', 'RM_Z2', 'RM_Z3', 'PLAYACAR', 'PDC', 'PTO_MORELOS']);

export function tramo(marina: string, zona: string | null): string {
  if (!zona) return 'Sin zona';
  if (SUR.has(zona)) return 'Sur';
  if (zona === 'COSTA_MUJERES' || zona === 'PLAYA_MUJERES') return 'Norte';
  if (marina === 'Punta Norte') return zona === 'CUN_ZH' ? 'ZH' : 'Cancún'; // Centro y Puerto Juárez
  return zona === 'PTO_JUAREZ' ? 'Norte' : 'Cancún';                         // ZH y Centro
}

const PERMITIDOS: Record<string, string[][]> = {
  'Las Perlas': [['Sur', 'Cancún'], ['Norte', 'Cancún']],
  'Punta Norte': [['Sur', 'Cancún'], ['ZH', 'Cancún'], ['Norte']],
};

type Punto = { lat: number | null; lon: number | null; km: number | null };
type Coordenada = { lat: number; lon: number };

/** Distancia en línea recta en km. */
export function distanciaKm(a: Coordenada, b: Coordenada): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * Km de más que recorre un transporte que va del pick up `a` al `b` y luego a la marina, contra ir de `a` directo a la marina.
 * La carretera entre los dos hoteles se estima con la línea recta por el rodeo de su zona (km por carretera a la marina
 * entre km en línea recta), usando el menor de los dos para no exagerar. Sin ubicación o sin km no se puede medir: 0.
 */
export function desvioKm(a: Punto, b: Punto, marina: Coordenada | undefined): number {
  if (!marina || a.lat == null || a.lon == null || a.km == null || b.lat == null || b.lon == null || b.km == null) return 0;
  const pa = { lat: a.lat, lon: a.lon };
  const pb = { lat: b.lat, lon: b.lon };
  const rodeo = (pt: Coordenada, km: number) => {
    const recta = distanciaKm(pt, marina);
    return recta > 0.5 ? Math.min(2, Math.max(1, km / recta)) : 1.3;
  };
  return distanciaKm(pa, pb) * Math.min(rodeo(pa, a.km), rodeo(pb, b.km)) + b.km - a.km;
}

const aMin = (h: string) => (/^\d{2}:\d{2}$/.test(h) ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) : null);

/**
 * Calcula a qué hora llegaría el transporte a cada parada.
 * - Puede llegar hasta `anticipacion` minutos antes de la hora del catálogo.
 * - Entre una parada y la siguiente debe pasar al menos el mínimo de la zona a la que llega, y al menos
 *   la diferencia de sus tiempos de manejo a la marina (no se puede manejar de un hotel al otro en menos que eso).
 * - Si llega más de `tolerancia` minutos después de la hora del catálogo, la parada queda fuera de tiempo.
 */
export function planHorario(
  paradas: { horaPickup: string | null; zona: string | null; minutosMarina?: number | null }[],
  p: Pick<ParametrosAlux, 'minEntrePickups' | 'anticipacionMin' | 'toleranciaRetrasoMin'>,
): { llegadas: (number | null)[]; retrasos: { indice: number; minutos: number }[] } {
  const llegadas: (number | null)[] = [];
  const retrasos: { indice: number; minutos: number }[] = [];
  let prev: number | null = null;
  let dmPrev: number | null = null;
  paradas.forEach((x, i) => {
    const cat = aMin(x.horaPickup ?? '');
    if (cat == null) { llegadas.push(prev); return; }
    const dm = x.minutosMarina ?? null;
    const manejo = dm != null && dmPrev != null ? Math.round(Math.abs(dmPrev - dm)) : 0;
    dmPrev = dm;
    const min = Math.max((x.zona && p.minEntrePickups?.[x.zona]) || 0, manejo);
    const llegada: number = prev == null ? cat : Math.max(cat - (p.anticipacionMin ?? 5), prev + min);
    llegadas.push(llegada);
    if (llegada - cat > (p.toleranciaRetrasoMin ?? 5)) retrasos.push({ indice: i, minutos: llegada - cat });
    prev = llegada;
  });
  return { llegadas, retrasos };
}

export const aHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function lugares(pax: number, infantes: number, p: ParametrosAlux = PARAMETROS_BASE): number {
  return pax + Math.max(0, infantes - p.infantesSinLugar);
}

/** Una parada: las reservas de un mismo hotel (o del mismo texto de hotel si no está en el catálogo). */
export function crearParada(marina: string, clave: string, list: ReservaAlux[]): Parada {
  return {
    clave,
    reservas: list,
    pax: list.reduce((a, r) => a + r.pax, 0),
    infantes: list.reduce((a, r) => a + r.infantes, 0),
    dm: list[0].minutosMarina ?? 0,
    minutosMarina: list[0].minutosMarina,
    horaPickup: list.map((r) => r.horaPickup ?? '99:99').sort()[0],
    tramo: tramo(marina, list[0].zonaClave),
    zona: list[0].zonaClave,
    lat: list[0].lat ?? null,
    lon: list[0].lon ?? null,
    km: list[0].kmMarina ?? null,
  };
}

/** Dentro de un transporte las paradas van en el orden de sus horas de pick up (son fijas); la distancia a la marina desempata. */
export const ordenarParadas = (ps: Parada[]) => [...ps].sort((a, b) => a.horaPickup.localeCompare(b.horaPickup) || b.dm - a.dm);

/**
 * La secuencia en orden de recolección si esas paradas pueden ir juntas hacia su marina: tramos permitidos,
 * sin regresarse (ni en minutos ni en el mapa) y sin llegar tarde a ningún pick up. Si no pueden, null.
 */
export function secuenciaValida(marina: string, ps: Parada[], p: ParametrosAlux): Parada[] | null {
  const tramos = new Set(ps.map((x) => x.tramo));
  if (tramos.has('Sin zona')) return null;
  const permitidos = PERMITIDOS[marina];
  if (permitidos && !permitidos.some((ok) => [...tramos].every((t) => ok.includes(t)))) return null;
  const sec = ordenarParadas(ps);
  // Los tramos lejanos (Sur, Norte, y Zona Hotelera hacia Punta Norte) van antes que los de Cancún: nunca se regresa.
  const rango = (t: string) => (t === 'Cancún' ? 1 : 0);
  const coordMarina = p.marinas?.[marina];
  const desvioMax = p.desvioMaxKm ?? PARAMETROS_BASE.desvioMaxKm ?? 10;
  const avanza = sec.every(
    (x, i) =>
      i === 0 ||
      (x.dm <= sec[i - 1].dm + p.toleranciaMin && rango(x.tramo) >= rango(sec[i - 1].tramo) && desvioKm(sec[i - 1], x, coordMarina) <= desvioMax),
  );
  return avanza && planHorario(sec, p).retrasos.length === 0 ? sec : null;
}

export function proponer(reservas: ReservaAlux[], p: ParametrosAlux = PARAMETROS_BASE): TransportePropuesto[] {
  const grupos = new Map<string, ReservaAlux[]>();
  // orden estable: el mismo día siempre produce la misma propuesta
  for (const r of [...reservas].sort((a, b) => a.id - b.id)) {
    const k = `${r.marinaNombre}|${r.horaTour}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(r);
  }
  const salida: TransportePropuesto[] = [];
  const claves = [...grupos.keys()].sort((a, b) => {
    const [ma, ha] = a.split('|');
    const [mb, hb] = b.split('|');
    return ma === mb ? ha.localeCompare(hb) : ma.localeCompare(mb);
  });

  for (const k of claves) {
    const rs = grupos.get(k)!;
    const marina = rs[0].marinaNombre;

    // Paradas: una por hotel (o por texto de hotel si no está en el catálogo)
    const porHotel = new Map<string, ReservaAlux[]>();
    for (const r of rs) {
      const c = r.hotelId ? `h${r.hotelId}` : `t${r.hotelNombre}`;
      if (!porHotel.has(c)) porHotel.set(c, []);
      porHotel.get(c)!.push(r);
    }
    let paradas: Parada[] = [...porHotel.entries()].map(([clave, list]) => crearParada(marina, clave, list));
    paradas.sort((a, b) => b.dm - a.dm || a.horaPickup.localeCompare(b.horaPickup));

    const vans: Van[] = [];
    const nueva = (s: Parada): Van => ({ paradas: [s], pax: s.pax, infantes: s.infantes });

    // Paradas que no caben en un transporte: repartir sus reservas en transportes completos
    const pendientes: Parada[] = [];
    for (const s of paradas) {
      if (lugares(s.pax, s.infantes, p) <= p.capacidad) {
        pendientes.push(s);
        continue;
      }
      const orden = [...s.reservas].sort((a, b) => b.pax - a.pax);
      let actual: ReservaAlux[] = [];
      const cerrar = () => {
        if (!actual.length) return;
        vans.push(nueva({ ...s, reservas: actual, pax: actual.reduce((a, r) => a + r.pax, 0), infantes: actual.reduce((a, r) => a + r.infantes, 0) }));
        actual = [];
      };
      const resto: ReservaAlux[] = [];
      for (const r of orden) {
        const tmp = [...actual, r];
        const l = lugares(tmp.reduce((a, x) => a + x.pax, 0), tmp.reduce((a, x) => a + x.infantes, 0), p);
        if (l <= p.capacidad) actual = tmp;
        else if (lugares(r.pax, r.infantes, p) > p.capacidad) vans.push(nueva({ ...s, reservas: [r], pax: r.pax, infantes: r.infantes }));
        else { resto.push(...actual); actual = [r]; }
      }
      // lo que quedó suelto se vuelve una parada normal para barrerse con otras
      const sueltos = [...resto, ...actual];
      // empaca en transportes llenos lo más posible y deja el sobrante como pendiente
      let bolsa: ReservaAlux[] = [];
      for (const r of sueltos) {
        const tmp = [...bolsa, r];
        if (lugares(tmp.reduce((a, x) => a + x.pax, 0), tmp.reduce((a, x) => a + x.infantes, 0), p) <= p.capacidad) bolsa = tmp;
        else { actual = bolsa; cerrar(); bolsa = [r]; }
      }
      if (bolsa.length) pendientes.push({ ...s, reservas: bolsa, pax: bolsa.reduce((a, r) => a + r.pax, 0), infantes: bolsa.reduce((a, r) => a + r.infantes, 0) });
    }
    paradas = pendientes;

    const ordenar = ordenarParadas;
    const cabe = (v: Van, s: Parada, max: number) =>
      lugares(v.pax + s.pax, v.infantes + s.infantes, p) <= p.capacidad && v.paradas.length < max;
    const compatible = (v: Van, s: Parada) => secuenciaValida(marina, [...v.paradas, s], p) !== null;
    const agregar = (v: Van, s: Parada) => {
      v.paradas = ordenar([...v.paradas, s]);
      v.pax += s.pax;
      v.infantes += s.infantes;
    };

    // Barrido: del más lejano al más cercano; cada parada entra al transporte más lleno que la acepte
    for (const s of paradas) {
      const opciones = vans.filter((v) => compatible(v, s) && cabe(v, s, p.maxPickups));
      if (opciones.length) agregar(opciones.reduce((a, b) => (b.pax > a.pax ? b : a)), s);
      else vans.push(nueva(s));
    }

    // Consolidar: transportes de una sola parada que caben en otro (permitiendo el quinto pick up)
    let cambio = true;
    while (cambio) {
      cambio = false;
      vans.sort((a, b) => lugares(a.pax, a.infantes, p) - lugares(b.pax, b.infantes, p));
      for (const chica of vans) {
        if (chica.paradas.length !== 1) continue;
        const s = chica.paradas[0];
        const ops = vans.filter((v) => v !== chica && compatible(v, s) && cabe(v, s, p.maxPickupsExcepcion));
        if (ops.length) {
          const destino = ops.reduce((a, b) => (b.pax > a.pax ? b : a));
          agregar(destino, s);
          destino.paradas = ordenar(destino.paradas);
          vans.splice(vans.indexOf(chica), 1);
          cambio = true;
          break;
        }
      }
    }

    vans.sort((a, b) => a.paradas[0].horaPickup.localeCompare(b.paradas[0].horaPickup));
    for (const v of vans) {
      const l = lugares(v.pax, v.infantes, p);
      const alertas: string[] = [];
      if (v.paradas.length > p.maxPickups) alertas.push(`${v.paradas.length} pick ups`);
      if (l > p.capacidad) alertas.push('Reserva más grande que la capacidad: requiere unidad mayor');
      if (l <= 4) alertas.push(marina === 'Punta Norte' ? 'Pocos pasajeros: evaluar drop off extra desde Las Perlas' : 'Pocos pasajeros');
      if (v.paradas.some((s) => s.tramo === 'Sin zona')) alertas.push('Hotel sin zona: revisar');
      salida.push({
        marinaId: rs[0].marinaId,
        marinaNombre: marina,
        horaTour: rs[0].horaTour,
        reservaIds: v.paradas.flatMap((s) => s.reservas.map((r) => r.id)),
        lugares: l,
        pickups: v.paradas.length,
        alertas,
      });
    }
  }
  return salida;
}
