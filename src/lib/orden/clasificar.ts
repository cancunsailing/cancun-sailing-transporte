import type { FilaOrden } from './parser';
import { hhmm, norm, parseExcursion } from '../normalize';

export type ProductoCat = { id: number; nombre: string; hora: string; marinaId: number | null; columnaId: number | null; nombresReporte: string[] };
export type Catalogo = {
  alias: Map<string, number>;              // alias normalizado → hotel_id
  productos: ProductoCat[];
  pickups: Map<string, string>;            // `${hotelId}:${columnaId}` → "HH:MM"
  marinas?: Map<string, number>;           // nombre normalizado → marina_id (para la marina que trae el reporte Orden del día)
};

export type EstadoReserva = 'transporte' | 'llegan_directo' | 'sin_datos' | 'charter' | 'solo_regreso';

export type ReservaClasificada = FilaOrden & {
  estado: EstadoReserva;
  hotelId: number | null;
  productoId: number | null;
  marinaId: number | null;
  horaTour: string | null;
  horaPickup: string | null;
  notaTransporte: string | null;
  alertas: string[];
};

const TRANSPORTE = /(PUP|PICK ?UP|RECOG|RECOJ|REGRES|VAN\b|UNIDAD|PUNTO DE ENCUENTRO|LOBBY|PLUMA|PUERTA)/i;
const NO_TRANSPORTE = /(PAGA|PAGO|BALANCE|USD|TAX|ALERG|CUMPLE|CELEBRA|PROMO|VENDE|CONTACT VALUE|INCLUSIONS|A CONFIRMAR)/i;

/** Conserva solo los fragmentos del comentario que tienen que ver con transporte. */
export function notaDeTransporte(comentario: string): string | null {
  const partes = comentario
    .split(/-\|-|\/\/|;/)
    .map((p) => p.trim())
    .filter(Boolean)
    .filter((p) => TRANSPORTE.test(p) && !NO_TRANSPORTE.test(p));
  return partes.length ? partes.join(' · ') : null;
}

export function clasificar(filas: FilaOrden[], cat: Catalogo): ReservaClasificada[] {
  return filas.map((f) => {
    const alertas: string[] = [];
    const hotelTxt = f.hotel.trim();
    const hora = hhmm(f.hora);
    const exc = parseExcursion(f.excursion);
    const nota = notaDeTransporte(f.comentario);
    let estado: EstadoReserva = 'transporte';

    if (norm(hotelTxt) === 'LLEGANDIRECTO') estado = 'llegan_directo';
    else if (norm(f.excursion).startsWith('CHARTER')) estado = 'charter'; // "Charter" o "Charter (NOMBRE DEL BARCO)"
    else if (!hotelTxt && !hora) estado = 'sin_datos';
    else if (/SOLO SE LES DA EL REGRESO|SOLO REGRESO/i.test(f.comentario)) estado = 'solo_regreso';

    let hotelId: number | null = null;
    let producto: ProductoCat | undefined;
    if (estado === 'transporte' || estado === 'charter' || estado === 'solo_regreso') {
      hotelId = cat.alias.get(norm(hotelTxt)) ?? null;
      if (hotelTxt && !hotelId) alertas.push('Hotel no reconocido en el catálogo');
    }
    if (estado === 'charter') {
      alertas.push('Charter: logística manual según el cliente');
    }
    if (estado !== 'llegan_directo' && estado !== 'sin_datos') {
      if (hora === '00:00') alertas.push('Hora 00:00: verificar con reservas');
      if (!hora && estado === 'transporte') alertas.push('Sin hora de pick up');
    }
    // Marina que trae la orden (reporte Orden del día). "Muelle externo" y similares no son marinas de salida.
    const marinaOrden = f.marina ? (cat.marinas?.get(norm(f.marina)) ?? null) : null;
    let marinaId: number | null = null;
    if (estado === 'transporte' || estado === 'solo_regreso') {
      const candidatos = cat.productos.filter((p) => p.hora === exc.hora && p.nombresReporte.includes(exc.nombreNorm));
      producto = candidatos.find((p) => marinaOrden != null && p.marinaId === marinaOrden) ?? candidatos[0];
      marinaId = producto?.marinaId ?? marinaOrden;
      if (!producto) alertas.push(marinaOrden ? 'Producto no está en el catálogo (marina según la orden)' : 'Producto sin regla de marina en el catálogo');
      else if (!marinaId) alertas.push('Marina por confirmar para este producto');
      if (producto?.marinaId && marinaOrden && producto.marinaId !== marinaOrden) {
        // La orden es de la reserva y puede traer un cambio del día; se respeta y se avisa
        marinaId = marinaOrden;
        alertas.push(`La orden dice ${f.marina}; el catálogo tiene este producto en otra marina`);
      }
      if (producto && hotelId && producto.columnaId && hora && hora !== '00:00') {
        const esperado = cat.pickups.get(`${hotelId}:${producto.columnaId}`);
        if (esperado && esperado !== hora) alertas.push(`Pick up ${hora} distinto al catálogo (${esperado})`);
        if (!esperado) alertas.push('El hotel no tiene horario de catálogo para este producto');
      }
    }
    return {
      ...f,
      estado,
      hotelId,
      productoId: producto?.id ?? null,
      marinaId,
      horaTour: exc.hora,
      horaPickup: hora,
      notaTransporte: nota,
      alertas,
    };
  });
}
