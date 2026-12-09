# Transporte · Cancun Sailing

PWA para la logística diaria de transporte de los tours: importa las reservas (orden de servicio o Unique),
Alux propone la operación de ida, el equipo la ajusta en el tablero y salen los manifiestos. Ver README.md.

Stack: Next.js 14 (App Router, acciones de servidor), TypeScript, Postgres con `pg`, vitest, scripts con tsx.

## Comandos

- `npm test`, `npm run typecheck`, `npm run build`: correr los tres antes de dar un cambio por terminado.
- `npm run db:migrate`, `npm run db:seed`, `npm run user:create`, `npm run proveedores`, `npm run unique -- probar|sincronizar AAAA-MM-DD`.
- Puesta en marcha del servidor: `docs/puesta-en-marcha.md`.

## Reglas que no se rompen

- El repositorio es público. Nunca subir el `.env`, `data/private/` (datos de pasajeros, respuestas de Unique, armados del equipo) ni tarifas de proveedores.
- No leer ni mostrar el contenido del `.env` ni pedir claves en la conversación: las escribe la persona en el servidor.
- El cliente de Unique es de solo consulta. Nunca llamar a `/reservations/create`, `/amendment` ni `/cancel`, ni ampliar la lista de rutas permitidas en `src/lib/unique/cliente.ts`.
- Nunca se usa ni se llama al teléfono del pasajero.
- En producción no correr `npm run db:reset` ni borrar operaciones o reservas sin que la persona lo confirme.
- Los hoteles con ubicación por confirmar se resuelven antes de cargarlos a producción.
- Textos de la interfaz en español, en altas y bajas.
