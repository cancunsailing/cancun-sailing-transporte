# Comparación en modo sombra

Herramientas para comparar el armado real del equipo de logística contra la propuesta de Alux
con las mismas reservas. Los archivos de entrada y salida van en una carpeta de trabajo fuera del
repositorio (contienen datos de pasajeros); `D` es esa carpeta.

1. `python3 scripts/sombra/leer_armado.py armado.xlsx D/armado_equipo.json` lee la hoja OPERACION del armado
   (transportes, separadores "LLEVAR A ..." entre viajes de la misma unidad).
2. `python3 scripts/sombra/orden_desde_armado.py D/armado_equipo.json data/private/orden_completa.xls` arma una orden de
   servicio con esas reservas (sin charters ni staff) y `npm run importar -- data/private/orden_completa.xls` la importa
   y genera la propuesta.
3. Si hay hoteles sin reconocer, se dan de alta los alias y `npx tsx scripts/sombra/regenerar.ts <operacionId>` reclasifica
   y vuelve a generar.
4. `npx tsx scripts/sombra/volcar.ts <fecha> D/propuesta_completa.json` guarda la propuesta con su costo.
5. Se exportan de la base `D/catalogo.json`, `D/tiempos.json` y `D/asig_alux.json` (alias, zonas de cobro, flota y tarifas,
   minutos a marina y asignación de Alux) y `python3 scripts/sombra/costo_equipo.py D` estima el costo del armado del equipo:
   tipo de unidad más chico del proveedor donde caben sus pasajeros, unidades con .2 o .3 como la misma unidad y renta del día
   con 2 o más viajes.
6. `python3 scripts/sombra/agregar_comparacion.py D` reúne viajes por salida, coincidencia, costo por proveedor y los viajes
   del equipo fuera de las reglas de Alux.
