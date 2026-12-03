-- "Sin regresarse" medido con la ubicación de los hoteles: km de más que se aceptan entre dos pick ups
-- por pasar de largo la marina (p. ej. una ruta del norte que termina en la primera parte de la Zona Hotelera).
insert into parametros (clave, valor, descripcion) values
  ('desvio_max_km', '10', 'Km de más que se aceptan entre dos pick ups por pasar de largo la marina')
on conflict (clave) do nothing;
