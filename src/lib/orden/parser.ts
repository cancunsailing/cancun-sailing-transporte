import { parse, type HTMLElement } from 'node-html-parser';
import { hhmm } from '../normalize';

/** Fila tal como viene en la orden de servicio del sistema de reservas. */
export type FilaOrden = {
  cliente: string;
  cupon: string;
  hab: string;
  hotel: string;
  reserva: string;
  hora: string;
  adultos: number;
  menores: number;
  infantes: number;
  excursion: string;
  rep: string;
  agencia: string;
  preferencia: string;
  comentario: string;
  /** Marina que trae la orden (solo el reporte Orden del día la trae). */
  marina?: string;
};

export type OrdenParseada = { fecha: string | null; filas: FilaOrden[] };

const MESES: Record<string, string> = {
  enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06', julio: '07',
  agosto: '08', septiembre: '09', setiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
};

const COLS: Record<string, keyof FilaOrden> = {
  CLIENTE: 'cliente', CUPON: 'cupon', HAB: 'hab', HOTEL: 'hotel', RESERVA: 'reserva', HORA: 'hora',
  ADTS: 'adultos', MNRS: 'menores', INF: 'infantes', EXCURCION: 'excursion', EXCURSION: 'excursion',
  REP: 'rep', AGENCIA: 'agencia', PREFERENCIA: 'preferencia', COMENTARIO: 'comentario',
};

/** Repara texto doblemente codificado (p. ej. "CancÃºn" → "Cancún"). */
export function repararTexto(s: string): string {
  if (!/[ÃÂ]/.test(s)) return s;
  try {
    const bytes = Uint8Array.from([...s].map((ch) => ch.charCodeAt(0) & 0xff));
    const out = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return out;
  } catch {
    return s;
  }
}

function limpio(s: string | undefined): string {
  return repararTexto(
    String(s ?? '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function sinAcentos(s: string) {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

const clave = (s: string) => sinAcentos(s).replace(/[^A-Z]/g, '');

/**
 * Encabezados del reporte "Orden del día" del sistema de reservas (formato desde diciembre de 2026).
 * Ojo: ahí "Cliente" es la agencia y "Nombre" el pasajero, y "Reserva" aparece dos veces
 * (la primera es la clave de la reserva y la segunda la fecha en que se reservó), por eso se lee por posición.
 */
const COLS_ORDEN_DIA: Record<string, string> = {
  RESERVA: 'reserva', FECHA: 'fecha', SERVICIO: 'servicio', HORARIO: 'horario', MARINA: 'marina',
  ADULTOS: 'adultos', NINOS: 'menores', INFANTES: 'infantes', INCENTIVOS: 'incentivos', CLIENTE: 'agencia',
  REP: 'rep', NOMBRE: 'cliente', HOTEL: 'hotel', PICKUP: 'hora', CUPON: 'cupon', CLASIFICACION: 'preferencia',
  OBSERVACIONES: 'comentario', OPCIONES: 'opciones',
};

function fechaIso(s: string): string | null {
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/** Reporte "Orden del día": una fila por reserva con servicio, horario y marina en columnas separadas. */
function parsearOrdenDelDia(rows: HTMLElement[]): OrdenParseada {
  let idx: Record<string, number> | null = null;
  const leidas: { fecha: string | null; fila: FilaOrden }[] = [];
  for (const tr of rows) {
    const celdas = tr.querySelectorAll('th, td');
    const txt = celdas.map((c) => limpio(c.text));
    if (!idx) {
      const claves = txt.map(clave);
      if (claves.includes('SERVICIO') && claves.includes('PICKUP')) {
        const m: Record<string, number> = {};
        claves.forEach((k, i) => {
          const campo = COLS_ORDEN_DIA[k];
          if (campo && m[campo] == null) m[campo] = i; // la primera columna con ese nombre
        });
        idx = m;
      }
      continue;
    }
    const col = idx;
    const v = (campo: string) => (col[campo] != null ? (txt[col[campo]] ?? '') : '');
    const reserva = v('reserva');
    if (!reserva) continue;
    // El botón de estado de la columna Opciones dice "Activa"; las canceladas no se operan
    const estado = col.opciones != null ? limpio(celdas[col.opciones]?.querySelector('button')?.text) : '';
    if (/CANCEL/i.test(estado)) continue;
    const servicio = v('servicio');
    const horario = hhmm(v('horario'));
    leidas.push({
      fecha: fechaIso(v('fecha')),
      fila: {
        cliente: v('cliente'),
        cupon: v('cupon'),
        hab: '',
        hotel: v('hotel'),
        reserva,
        hora: v('hora'),
        // Los incentivos (cortesías de agencia) ocupan lugar como un adulto
        adultos: (Number(v('adultos')) || 0) + (Number(v('incentivos')) || 0),
        menores: Number(v('menores')) || 0,
        infantes: Number(v('infantes')) || 0,
        excursion: horario ? `${servicio} ( ${horario} )` : servicio,
        rep: v('rep'),
        agencia: v('agencia'),
        preferencia: v('preferencia'),
        comentario: v('comentario'),
        marina: v('marina'),
      },
    });
  }
  if (!idx) throw new Error('No se encontró la tabla de reservas.');
  // La fecha de la operación es la que traen las reservas; si viniera alguna de otro día, no se incluye
  const cuenta = new Map<string, number>();
  for (const l of leidas) if (l.fecha) cuenta.set(l.fecha, (cuenta.get(l.fecha) ?? 0) + 1);
  const fecha = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { fecha, filas: leidas.filter((l) => !l.fecha || l.fecha === fecha).map((l) => l.fila) };
}

/** Lee el archivo de la orden de servicio (HTML con extensión .xls), en el formato anterior o en el reporte Orden del día. */
export function parsearOrden(html: string): OrdenParseada {
  const root = parse(html);
  const rows = root.querySelectorAll('tr');
  for (const tr of rows) {
    const claves = tr.querySelectorAll('th, td').map((c) => clave(limpio(c.text)));
    if (claves.includes('SERVICIO') && claves.includes('PICKUP')) return parsearOrdenDelDia(rows);
    if (claves.includes('CLIENTE') && claves.includes('RESERVA')) break;
  }
  const texto = limpio(root.text);
  let fecha: string | null = null;
  const f = sinAcentos(texto).match(/FECHA:\s*[A-Z]+,\s*(\d{1,2})\s+DE\s+([A-Z]+)\s+DE\s+(\d{4})/);
  if (f && MESES[f[2].toLowerCase()]) fecha = `${f[3]}-${MESES[f[2].toLowerCase()]}-${f[1].padStart(2, '0')}`;

  let header: (keyof FilaOrden | null)[] | null = null;
  const filas: FilaOrden[] = [];
  for (const tr of rows) {
    const cells = tr.querySelectorAll('th, td').map((c) => limpio(c.text));
    if (!header) {
      const keys = cells.map((c) => COLS[clave(c)] ?? null);
      if (keys.includes('cliente') && keys.includes('reserva')) header = keys;
      continue;
    }
    const fila: Record<string, string | number> = {};
    header.forEach((k, i) => {
      if (k) fila[k] = cells[i] ?? '';
    });
    if (!fila.reserva) continue; // totales u otras filas sin reserva
    filas.push({
      cliente: String(fila.cliente ?? ''),
      cupon: String(fila.cupon ?? ''),
      hab: String(fila.hab ?? ''),
      hotel: String(fila.hotel ?? ''),
      reserva: String(fila.reserva ?? ''),
      hora: String(fila.hora ?? ''),
      adultos: Number(fila.adultos) || 0,
      menores: Number(fila.menores) || 0,
      infantes: Number(fila.infantes) || 0,
      excursion: String(fila.excursion ?? ''),
      rep: String(fila.rep ?? ''),
      agencia: String(fila.agencia ?? ''),
      preferencia: String(fila.preferencia ?? ''),
      comentario: String(fila.comentario ?? ''),
    });
  }
  if (!header) throw new Error('No se encontró la tabla de reservas (encabezados Cliente / Reserva).');
  return { fecha, filas };
}
