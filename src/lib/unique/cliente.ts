/**
 * Cliente del WS de Unique Reservaciones, solo para consultar.
 * La API también crea, modifica y cancela reservas: este cliente no tiene esas llamadas y rechaza cualquier ruta
 * que no esté en la lista de lecturas, para que nunca toque una reserva real.
 */
export type ConfigUnique = { url: string; usuario: string; clave: string; empresa: string; modo: 'LIVE' | 'SANDBOX' };

export type LocacionUnique = { Id: string; Locacion: string };
export type ServicioUnique = { Id: string; Servicio: string; Horario: string[] };
export type HotelUnique = { Id: string; Hotel: string; Zona?: string };
export type ReservaUnique = Record<string, unknown>;

const LECTURAS = new Set(['GET /locations', 'POST /services', 'GET /hoteles', 'POST /pickup', 'POST /reservations', 'GET /reservations/:cupon']);
const ESPERA_MS = 30_000;

export function configDesdeEntorno(env: Record<string, string | undefined> = process.env): ConfigUnique {
  const faltan = ['UNIQUE_USUARIO', 'UNIQUE_CLAVE', 'UNIQUE_EMPRESA'].filter((k) => !env[k]);
  if (faltan.length) throw new Error(`Faltan las variables de Unique: ${faltan.join(', ')}.`);
  const modo = (env.UNIQUE_MODO ?? 'LIVE').toUpperCase();
  if (modo !== 'LIVE' && modo !== 'SANDBOX') throw new Error('UNIQUE_MODO debe ser LIVE o SANDBOX.');
  return {
    url: (env.UNIQUE_URL ?? 'https://apiv1.uniqcloud.com/rsrv').replace(/\/$/, ''),
    usuario: env.UNIQUE_USUARIO!, clave: env.UNIQUE_CLAVE!, empresa: env.UNIQUE_EMPRESA!, modo,
  };
}

export class ClienteUnique {
  private token: string | null = null;
  constructor(private cfg: ConfigUnique, private fetchFn: typeof fetch = fetch) {}

  private async llamar(metodo: 'GET' | 'POST', ruta: string, cuerpo: unknown, token: string | null) {
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), ESPERA_MS);
    try {
      return await this.fetchFn(this.cfg.url + ruta, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: token } : {}) },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(reloj);
    }
  }

  private async sesion(): Promise<string> {
    const res = await this.llamar('POST', '/sessions', { user: this.cfg.usuario, password: this.cfg.clave, modo: this.cfg.modo, uniqid_empresa: this.cfg.empresa }, null);
    if (!res.ok) throw new Error(`Unique no aceptó el inicio de sesión (${res.status}).`);
    const j = (await res.json()) as { auth_token?: string };
    if (!j.auth_token) throw new Error('Unique no devolvió el token de sesión.');
    this.token = j.auth_token;
    return j.auth_token;
  }

  private async pedir<T>(metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown, reintento = true): Promise<T> {
    const permiso = `${metodo} ${ruta.startsWith('/reservations/') ? '/reservations/:cupon' : ruta}`;
    if (!LECTURAS.has(permiso)) throw new Error(`Llamada a Unique no permitida: ${metodo} ${ruta}. Este cliente solo consulta.`);
    const token = this.token ?? (await this.sesion());
    const res = await this.llamar(metodo, ruta, cuerpo, token);
    if ((res.status === 401 || res.status === 403) && reintento) {
      this.token = null; // el token venció: una sesión nueva y un solo reintento
      return this.pedir<T>(metodo, ruta, cuerpo, false);
    }
    if (!res.ok) throw new Error(`Unique respondió ${res.status} en ${ruta}.`);
    return (await res.json()) as T;
  }

  locaciones() { return this.pedir<LocacionUnique[]>('GET', '/locations'); }
  servicios(locacion: string) { return this.pedir<ServicioUnique[]>('POST', '/services', { locacion }); }
  hoteles() { return this.pedir<HotelUnique[]>('GET', '/hoteles'); }
  pickup(locacion: string, servicio: string, hotel: string, horario: string) {
    return this.pedir<{ hora: string }>('POST', '/pickup', { locacion, servicio, hotel, horario });
  }
  reservas(fecha: string, locacion: string) { return this.pedir<ReservaUnique[]>('POST', '/reservations', { fecha, locacion }); }
  reservaPorCupon(cupon: string) { return this.pedir<ReservaUnique>('GET', `/reservations/${encodeURIComponent(cupon)}`); }
}
