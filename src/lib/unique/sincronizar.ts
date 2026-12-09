/**
 * Trae de Unique las reservas de un día y las pasa por el mismo importador que la orden de servicio.
 * - Si el equipo todavía no toca la operación (8 pm, la previa), Alux arma o rearma la propuesta.
 * - Si ya empezó a ajustarla, no mueve nada: las reservas nuevas o que cambiaron quedan por acomodar,
 *   con la sugerencia de dónde caben, para que el equipo decida con un toque.
 * Un día se alimenta de una sola fuente: el número de reserva de Unique puede no ser el mismo que el del archivo.
 */
import { q } from '../db';
import { importarFilas, type ResumenImportacion } from '../orden/importar';
import { generarPropuesta } from '../alux/generar';
import { sugerirAcomodo } from '../alux/acomodar';
import { ClienteUnique, configDesdeEntorno, type ReservaUnique } from './cliente';
import { aFilaOrden } from './mapear';

export async function reservasDelDia(cliente: ClienteUnique, fecha: string, locaciones?: string[]): Promise<ReservaUnique[]> {
  const locs = locaciones?.length ? locaciones : (await cliente.locaciones()).map((l) => l.Id);
  const vistas = new Map<string, ReservaUnique>();
  for (const loc of locs) {
    for (const r of await cliente.reservas(fecha, loc)) vistas.set(String(r.id ?? JSON.stringify(r)), r);
  }
  return [...vistas.values()];
}

export type ResultadoSincronizacion = ResumenImportacion & {
  canceladas: number;
  modo: 'propuesta' | 'por_acomodar';
  porAcomodar: number;
};

export async function sincronizarDesdeUnique(
  fecha: string,
  usuarioId: string,
  cliente = new ClienteUnique(configDesdeEntorno()),
): Promise<ResultadoSincronizacion> {
  const locs = process.env.UNIQUE_LOCACIONES?.split(',').map((s) => s.trim()).filter(Boolean);
  const mapeadas = (await reservasDelDia(cliente, fecha, locs)).map(aFilaOrden).filter((m) => !m.fecha || m.fecha === fecha);
  const activas = mapeadas.filter((m) => !m.cancelada && m.fila.reserva);
  // las canceladas no se importan: si ya estaban, el importador las quita y liberan su lugar
  const r = await importarFilas(fecha, activas.map((m) => m.fila), `Unique ${new Date().toISOString()}`, usuarioId);
  const [{ ajustada }] = await q<{ ajustada: boolean }>(
    `select exists (select 1 from transportes where operacion_id = $1 and (bloqueado or origen = 'manual'))
         or exists (select 1 from operaciones where id = $1 and estado = 'aprobada') ajustada`,
    [r.operacionId],
  );
  const canceladas = mapeadas.length - activas.length;
  if (!ajustada) {
    await generarPropuesta(r.operacionId, usuarioId);
    return { ...r, canceladas, modo: 'propuesta', porAcomodar: 0 };
  }
  const sugerencias = await sugerirAcomodo(r.operacionId);
  return { ...r, canceladas, modo: 'por_acomodar', porAcomodar: sugerencias.size };
}
