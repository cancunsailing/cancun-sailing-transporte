import { describe, expect, it, vi } from 'vitest';
import { ClienteUnique, configDesdeEntorno } from '@/lib/unique/cliente';
import { aFilaOrden, camposSinUsar } from '@/lib/unique/mapear';
import { fechaASincronizar } from '@/lib/unique/horario';

const CFG = { url: 'https://api.test/rsrv', usuario: 'u', clave: 'c', empresa: 'e', modo: 'LIVE' as const };
const respuesta = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('cliente de Unique', () => {
  it('pide las credenciales al entorno y no arranca sin ellas', () => {
    expect(() => configDesdeEntorno({})).toThrow(/UNIQUE_USUARIO, UNIQUE_CLAVE, UNIQUE_EMPRESA/);
    expect(configDesdeEntorno({ UNIQUE_USUARIO: 'a', UNIQUE_CLAVE: 'b', UNIQUE_EMPRESA: 'c' })).toMatchObject({ modo: 'LIVE', url: 'https://apiv1.uniqcloud.com/rsrv' });
  });

  it('inicia sesión una vez y manda el token en cada consulta', async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith('/sessions')) return respuesta(200, { auth_token: 'tok' });
      return respuesta(200, [{ Id: 'L1', Locacion: 'Cancún' }]);
    });
    const c = new ClienteUnique(CFG, f as unknown as typeof fetch);
    await c.locaciones();
    await c.reservas('2026-12-10', 'L1');
    expect(f).toHaveBeenCalledTimes(3);
    const [, init] = f.mock.calls[2] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe('tok');
    expect(JSON.parse(String(init.body))).toEqual({ fecha: '2026-12-10', locacion: 'L1' });
  });

  it('renueva el token una vez si venció', async () => {
    let sesiones = 0;
    let primera = true;
    const f = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith('/sessions')) return respuesta(200, { auth_token: `tok${++sesiones}` });
      if (primera) { primera = false; return respuesta(401, {}); }
      return respuesta(200, []);
    });
    const c = new ClienteUnique(CFG, f as unknown as typeof fetch);
    await expect(c.hoteles()).resolves.toEqual([]);
    expect(sesiones).toBe(2);
  });

  it('nunca llama a crear, modificar ni cancelar', async () => {
    const f = vi.fn(async () => respuesta(200, { auth_token: 'tok' }));
    const c = new ClienteUnique(CFG, f as unknown as typeof fetch) as unknown as { pedir: (m: string, r: string, b?: unknown) => Promise<unknown> };
    for (const ruta of ['/reservations/create', '/reservations/amendment', '/reservations/cancel']) {
      await expect(c.pedir('POST', ruta, {})).rejects.toThrow(/no permitida/);
    }
    expect(f).not.toHaveBeenCalled();
  });
});

describe('reserva de Unique a fila de la orden', () => {
  const ejemplo = {
    id: 'CS-1001', cliente: 'Ana Pérez', hab: '1204', adultos: '2', menores: 1, infantes: 0, incentivos: 1,
    servicio: 'Isla Mujeres Catamarán', horario: '10:00', estado: 'Confirmada', agencia: 'Expedia', rep: 'MAR',
    comentarios: 'Llegan 5 min tarde', fecha: '2026-12-10',
    detalles: { referencia: 'VX-778' },
    transportacion: { hotel: 'Riu Palace Las Américas', pick_up: '08:35' },
  };

  it('mapea los campos que usa el importador', () => {
    const { fila, cancelada, fecha } = aFilaOrden(ejemplo);
    expect(cancelada).toBe(false);
    expect(fecha).toBe('2026-12-10');
    expect(fila).toMatchObject({
      reserva: 'CS-1001', cliente: 'Ana Pérez', cupon: 'VX-778', hotel: 'Riu Palace Las Américas', hora: '08:35',
      adultos: 3, menores: 1, infantes: 0, excursion: 'Isla Mujeres Catamarán ( 10:00 )', agencia: 'Expedia', rep: 'MAR',
    });
  });

  it('sin transportación llega directo, y detecta canceladas', () => {
    const r = aFilaOrden({ ...ejemplo, transportacion: {}, estado: 'CANCELADA' });
    expect(r.fila.hotel).toBe('LLEGAN DIRECTO');
    expect(r.cancelada).toBe(true);
  });

  it('reporta los campos que no reconoce, para ajustar el mapeo con una respuesta real', () => {
    expect(camposSinUsar([{ ...ejemplo, Folio_Agencia: 'x', idioma: 'es' }])).toEqual(['Folio_Agencia']);
  });
});

describe('día a sincronizar', () => {
  it('antes de las 2 pm de Cancún, hoy; después, mañana', () => {
    expect(fechaASincronizar(new Date('2026-12-09T13:00:00Z'))).toBe('2026-12-09'); // 8 am en Cancún
    expect(fechaASincronizar(new Date('2026-12-10T01:00:00Z'))).toBe('2026-12-10'); // 8 pm del 9 en Cancún
    expect(fechaASincronizar(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01'); // 3 pm del 31
  });
});
