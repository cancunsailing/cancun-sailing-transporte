/**
 * Convierte una reserva de Unique en una fila de la orden de servicio, la misma que lee el importador.
 * La documentación del WS solo muestra algunos campos (cliente, pax, servicio, hotel, pick up, cupón y comentarios);
 * los demás (horario del tour, estado, menores, infantes, agencia, rep) se buscan con los nombres más probables.
 * Cuando se vea una respuesta real, aquí se ajustan los nombres: `camposSinUsar` dice cuáles no se reconocieron.
 */
import type { FilaOrden } from '../orden/parser';
import { hhmm } from '../normalize';
import type { ReservaUnique } from './cliente';

const NOMBRES = {
  reserva: ['reserva', 'folio', 'clave', 'codigo', 'id'],
  cliente: ['cliente', 'nombre'],
  cupon: ['cupon', 'voucher'],
  hab: ['hab', 'habitacion'],
  servicio: ['servicio', 'actividad', 'excursion'],
  horario: ['horario', 'hora_tour', 'hora_servicio'],
  adultos: ['adultos', 'adts', 'pax_adultos', 'pax'],
  menores: ['menores', 'paxn', 'ninos', 'niños', 'mnrs'],
  infantes: ['infantes', 'inf', 'paxi', 'bebes'],
  incentivos: ['incentivos', 'cortesias'],
  agencia: ['agencia', 'cliente_agencia', 'agency'],
  rep: ['rep', 'representante', 'vendedor'],
  preferencia: ['clasificacion', 'preferencia', 'canal'],
  comentario: ['comentarios', 'comentario', 'observaciones'],
  marina: ['marina', 'muelle'],
  estado: ['estado', 'status', 'estatus'],
  fecha: ['fecha'],
} as const;
const OTROS = new Set(['detalles', 'transportacion', 'locacion', 'fecha_compra', 'asistio', 'idioma']);
const CONOCIDOS = new Set<string>([...Object.values(NOMBRES).flat(), ...OTROS]);

function campo(r: ReservaUnique, nombres: readonly string[]): unknown {
  const llaves = Object.keys(r);
  for (const n of nombres) {
    const k = llaves.find((x) => x.toLowerCase() === n);
    if (k && r[k] !== null && r[k] !== undefined && r[k] !== '') return r[k];
  }
  return undefined;
}
const texto = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
const numero = (v: unknown) => {
  const n = Number(texto(v));
  return Number.isFinite(n) ? n : 0;
};
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export type ReservaMapeada = { fila: FilaOrden; cancelada: boolean; fecha: string | null };

export function aFilaOrden(r: ReservaUnique): ReservaMapeada {
  const det = obj(r.detalles);
  const tr = obj(r.transportacion);
  const servicio = texto(campo(r, NOMBRES.servicio));
  const horario = hhmm(texto(campo(r, NOMBRES.horario)));
  const hotel = texto(tr.hotel ?? campo(r, ['hotel']));
  const estado = texto(campo(r, NOMBRES.estado));
  return {
    fila: {
      reserva: texto(campo(r, NOMBRES.reserva)),
      cliente: texto(campo(r, NOMBRES.cliente)),
      cupon: texto(det.referencia ?? campo(r, NOMBRES.cupon)),
      hab: texto(campo(r, NOMBRES.hab)),
      // sin datos de transportación, la reserva llega directo a la marina
      hotel: hotel || 'LLEGAN DIRECTO',
      hora: texto(tr.pick_up ?? tr.pickup ?? campo(r, ['pick_up', 'pickup'])),
      // los incentivos (cortesías) ocupan lugar como un adulto, igual que en la orden
      adultos: numero(campo(r, NOMBRES.adultos)) + numero(campo(r, NOMBRES.incentivos)),
      menores: numero(campo(r, NOMBRES.menores)),
      infantes: numero(campo(r, NOMBRES.infantes)),
      excursion: horario ? `${servicio} ( ${horario} )` : servicio,
      rep: texto(campo(r, NOMBRES.rep)),
      agencia: texto(campo(r, NOMBRES.agencia)),
      preferencia: texto(campo(r, NOMBRES.preferencia)),
      comentario: texto(campo(r, NOMBRES.comentario)),
      marina: texto(campo(r, NOMBRES.marina)) || undefined,
    },
    cancelada: /cancel/i.test(estado),
    fecha: texto(campo(r, NOMBRES.fecha)).slice(0, 10) || null,
  };
}

/** Campos de la respuesta que el mapeo no usa: sirven para ajustar los nombres con una respuesta real. */
export function camposSinUsar(rs: ReservaUnique[]): string[] {
  const s = new Set<string>();
  for (const r of rs) for (const k of Object.keys(r)) if (!CONOCIDOS.has(k.toLowerCase())) s.add(k);
  return [...s].sort();
}
