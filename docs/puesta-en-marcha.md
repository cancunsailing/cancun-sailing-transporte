# Puesta en marcha en el servidor

Pasos técnicos para dejar el sistema en un servidor Ubuntu 24.04 (2 vCPU, 4 GB de RAM). Pensado para seguirlo a mano
o con Claude Code abierto en una copia de este repositorio en el servidor. Cada comando con `sudo` se confirma antes de correrlo.

Supuestos: el servicio vive en `/opt/cs-transporte/app` con el usuario `cs`, el subdominio es
`transporte.cancunsailing.com` (cambiarlo si es otro) y la base es `cs_transporte` con el usuario `cs_app`.

## 1. Servidor y base de datos

```bash
sudo timedatectl set-timezone America/Cancun
sudo apt update && sudo apt install -y git postgresql-16 ufw
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
```

Caddy (HTTPS): instalar con el paquete para Ubuntu de https://caddyserver.com/docs/install.

```bash
sudo useradd -m -d /opt/cs-transporte -s /bin/bash cs
sudo -u postgres createuser cs_app --pwprompt      # la persona escribe la clave
sudo -u postgres createdb -O cs_app cs_transporte
```

DNS: registro A del subdominio hacia la IP del servidor.

Respaldo diario (crontab del usuario postgres, `sudo crontab -u postgres -e`), después de
`sudo -u postgres mkdir -p /var/lib/postgresql/respaldos`:

```
0 3 * * * pg_dump -Fc cs_transporte > /var/lib/postgresql/respaldos/cs_$(date +\%F).dump && find /var/lib/postgresql/respaldos -name 'cs_*.dump' -mtime +14 -delete
```

Copiar los respaldos fuera del servidor y probar restaurar uno en una base de prueba.

## 2. Instalar la app

```bash
sudo -iu cs git clone https://github.com/cancunsailing/cancun-sailing-transporte.git app
sudo -iu cs bash -c 'cd app && cp .env.example .env && chmod 600 .env'
```

La persona edita `/opt/cs-transporte/app/.env` a mano (`sudo -u cs nano /opt/cs-transporte/app/.env`):
`DATABASE_URL=postgres://cs_app:<clave>@localhost:5432/cs_transporte`, `SESSION_SECRET` (salida de
`openssl rand -base64 48`) y `CRON_SECRET` (salida de `openssl rand -hex 32`). Las variables de Unique quedan vacías hasta el paso 4.

```bash
sudo -iu cs bash -c 'cd app && npm ci && npm run db:migrate && npm run build'
```

Servicio `/etc/systemd/system/cs-transporte.service`:

```ini
[Unit]
Description=Transporte Cancun Sailing
After=network.target postgresql.service

[Service]
User=cs
WorkingDirectory=/opt/cs-transporte/app
Environment=NODE_ENV=production
Environment=PORT=3000
ExecStart=/usr/bin/npm start
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now cs-transporte
```

`/etc/caddy/Caddyfile`:

```
transporte.cancunsailing.com {
    reverse_proxy localhost:3000
}
```

```bash
sudo systemctl reload caddy
```

Comprobar: el subdominio muestra la pantalla de inicio de sesión.

Actualizar el código más adelante:

```bash
sudo -iu cs bash -c 'cd app && git pull && npm ci && npm run db:migrate && npm run build'
sudo systemctl restart cs-transporte
```

## 3. Catálogos, tarifas y usuarios

1. Los hoteles pendientes ya deben estar corregidos en `data/seed/hoteles.csv` (en el repositorio).
2. `proveedores.json` (tarifas) lo sube la persona con `scp` a `/tmp/` y luego:

```bash
sudo -u cs mkdir -p /opt/cs-transporte/app/data/private
sudo mv /tmp/proveedores.json /opt/cs-transporte/app/data/private/
sudo chown cs:cs /opt/cs-transporte/app/data/private/proveedores.json
sudo chmod 600 /opt/cs-transporte/app/data/private/proveedores.json
sudo -iu cs bash -c 'cd app && npm run db:seed'
```

3. Usuarios, uno por persona (roles: admin, coordinador, finanzas, transportista, consulta). La contraseña la escribe la persona:

```bash
sudo -iu cs bash -c 'cd app && npm run user:create -- correo@cancunsailing.com "Nombre Apellido" admin "contraseña"'
```

## 4. Unique

La persona escribe en el `.env`: `UNIQUE_USUARIO`, `UNIQUE_CLAVE`, `UNIQUE_EMPRESA`, `UNIQUE_MODO=LIVE`.

```bash
sudo -iu cs bash -c 'cd app && npm run unique -- probar AAAA-MM-DD'   # fecha de mañana
```

- Revisar locaciones, número de reservas contra la orden del día y la línea "Campos que el mapeo no usa".
- Si hay campos sin reconocer, se ajusta `src/lib/unique/mapear.ts` en el repositorio y se actualiza el código (paso 2).
- Poner `UNIQUE_LOCACIONES` con los identificadores de Cancun Sailing y `sudo systemctl restart cs-transporte`.
- Primera sincronización: `npm run unique -- sincronizar AAAA-MM-DD` y revisar el tablero.

## 5. Sincronización programada

`/opt/cs-transporte/sincronizar.sh`:

```bash
#!/bin/bash
SECRETO=$(grep '^CRON_SECRET=' /opt/cs-transporte/app/.env | cut -d= -f2-)
echo "$(date '+%F %T')"
curl -sS -m 300 -X POST -H "Authorization: Bearer $SECRETO" http://localhost:3000/api/unique/sincronizar
echo
```

```bash
sudo chown cs:cs /opt/cs-transporte/sincronizar.sh && sudo chmod 700 /opt/cs-transporte/sincronizar.sh
```

Crontab del usuario cs (`sudo crontab -u cs -e`), en hora de Cancún:

```
*/20 20-23 * * * /opt/cs-transporte/sincronizar.sh >> /opt/cs-transporte/sincronizar.log 2>&1
*/15 6-13 * * * /opt/cs-transporte/sincronizar.sh >> /opt/cs-transporte/sincronizar.log 2>&1
```

Comprobar con `tail -n 20 /opt/cs-transporte/sincronizar.log` después de la corrida de las 8 pm.
