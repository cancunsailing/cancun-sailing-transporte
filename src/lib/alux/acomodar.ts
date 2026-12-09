/**
 * Dónde acomodar las reservas que llegan después de armada la operación (reservas tardías o que cambiaron).
 * No mueve nada: para cada reserva sin transporte propone los transportes de su misma salida donde cabe,
 * respetando las mismas reglas con que Alux arma (lugares, pick ups, tramos, sin regresarse y sin llegar tarde).
 * El equipo elige con un toque; lo que ya ajustó no cambia.
 */
import { q } from '../db';
import { cargarParametros } from './generar';
import { aHora, crearParada, lugares, planHorario, secuenciaValida, type ParametrosAlux, type ReservaAlux } from './proponer';

export type OpcionAcomodo = {
  transporteId: number;
  numero: number;
  /** Ya pasa por ese hotel: no agrega pick up. */
  mismaParada: boolean;
  pickups: number;
  lugaresLibres: number;
  /** Hora a la que llegaría al hotel de la reserva. */
  llegada: string | null;
  /** Quedaría con más pick ups que el máximo normal (usa la excepción). */
  quintoPickup: boolean;
  bloqueado: boolean;
};

export type TransporteActual = {
  id: number;
  numero: number;
  bloqueado: boolean;
  capacidad: number | null; // la de la unidad asignada, si la tiene
  reservas: ReservaAlux[];
};

const clave = (r: ReservaAlux) => (r.hotelId ? `h${r.hotelId}` : `t${r.hotelNombre}`);

/** Opciones para una reserva entre los transportes dados (función pura, para probarla sin base de datos). */
export function opcionesPara(r: ReservaAlux, transportes: TransporteActual[], p: ParametrosAlux, max = 2): OpcionAcomodo[] {
  const ops: OpcionAcomodo[] = [];
  for (const t of transportes) {
    const salida = t.reservas[0];
    if (!salida || salida.marinaId !== r.marinaId || salida.horaTour !== r.horaTour) continue;
    const todas = [...t.reservas, r];
    const cap = t.capacidad ?? p.capacidad;
    const ocupados = lugares(todas.reduce((a, x) => a + x.pax, 0), todas.reduce((a, x) => a + x.infantes, 0), p);
    if (ocupados > cap) continue;
    const porHotel = new Map<string, ReservaAlux[]>();
    for (const x of todas) porHotel.set(clave(x), [...(porHotel.get(clave(x)) ?? []), x]);
    const paradas = [...porHotel.entries()].map(([k, list]) => crearParada(r.marinaNombre, k, list));
    if (paradas.length > p.maxPickupsExcepcion) continue;
    const mismaParada = t.reservas.some((x) => clave(x) === clave(r));
    // Si el equipo ya armó ese transporte fuera de las reglas, sumarse a una parada existente no lo empeora
    const sec = secuenciaValida(r.marinaNombre, paradas, p);
    if (!sec && !mismaParada) continue;
    const orden = sec ?? paradas;
    const plan = planHorario(orden, p);
    const i = orden.findIndex((s) => s.clave === clave(r));
    const llegada = plan.llegadas[i];
    ops.push({
      transporteId: t.id, numero: t.numero, mismaParada, pickups: paradas.length, lugaresLibres: cap - ocupados,
      llegada: llegada != null ? aHora(llegada) : null, quintoPickup: paradas.length > p.maxPickups, bloqueado: t.bloqueado,
    });
  }
  // Primero donde ya pasa por el hotel, luego sin usar la excepción de pick ups, luego el transporte más lleno
  ops.sort((a, b) => Number(b.mismaParada) - Number(a.mismaParada) || Number(a.quintoPickup) - Number(b.quintoPickup) || a.lugaresLibres - b.lugaresLibres || a.numero - b.numero);
  return ops.slice(0, max);
}

/** Sugerencias para todas las reservas con transporte pendiente de una operación: reserva → opciones. */
export async function sugerirAcomodo(operacionId: number, max = 2): Promise<Map<number, OpcionAcomodo[]>> {
  const p = await cargarParametros();
  const rows = await q<{
    id: number; hotel_id: number | null; hotel: string; zona: string | null; marina_id: number; marina: string; hora_tour: string;
    hora_pickup: string | null; pax: number; infantes: number; minutos: string | null; lat: number | null; lon: number | null; km: string | null;
    transporte_id: number | null; numero: number | null; bloqueado: boolean | null; capacidad: number | null;
  }>(
    `select r.id, r.hotel_id, coalesce(h.nombre, r.hotel_texto) hotel, z.clave zona, r.marina_id, m.nombre marina,
            to_char(r.hora_tour, 'HH24:MI') hora_tour, to_char(r.hora_pickup, 'HH24:MI') hora_pickup,
            r.adultos + r.menores pax, r.infantes, hm.minutos::text minutos, h.lat, h.lon, hm.km::text km,
            tr.transporte_id, t.numero, t.bloqueado, u.capacidad
     from reservas r
     join marinas m on m.id = r.marina_id
     left join hoteles h on h.id = r.hotel_id
     left join zonas z on z.id = h.zona_id
     left join hotel_marina hm on hm.hotel_id = r.hotel_id and hm.marina_id = r.marina_id
     left join transporte_reservas tr on tr.reserva_id = r.id
     left join transportes t on t.id = tr.transporte_id
     left join unidades u on u.id = t.unidad_id
     where r.operacion_id = $1 and r.estado = 'transporte' and r.hotel_id is not null and r.hora_tour is not null`,
    [operacionId],
  );
  const aReserva = (r: (typeof rows)[number]): ReservaAlux => ({
    id: r.id, hotelId: r.hotel_id, hotelNombre: r.hotel, zonaClave: r.zona, marinaId: r.marina_id, marinaNombre: r.marina,
    horaTour: r.hora_tour, horaPickup: r.hora_pickup, pax: Number(r.pax), infantes: Number(r.infantes),
    minutosMarina: r.minutos != null ? Number(r.minutos) : null, lat: r.lat, lon: r.lon, kmMarina: r.km != null ? Number(r.km) : null,
  });
  const transportes = new Map<number, TransporteActual>();
  const sueltas: ReservaAlux[] = [];
  for (const r of rows) {
    if (r.transporte_id == null) { sueltas.push(aReserva(r)); continue; }
    const t = transportes.get(r.transporte_id) ?? { id: r.transporte_id, numero: r.numero!, bloqueado: !!r.bloqueado, capacidad: r.capacidad, reservas: [] };
    t.reservas.push(aReserva(r));
    transportes.set(r.transporte_id, t);
  }
  const lista = [...transportes.values()];
  return new Map(sueltas.map((r) => [r.id, opcionesPara(r, lista, p, max)]));
}
