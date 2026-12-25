# Taxis Los Jardines

Aplicación de la Cooperativa en Taxi Los Jardines (Quinindé). El pasajero pide el taxi más cercano, lo ve llegar en el mapa, chatea con el conductor y lo califica.

| Pantalla | Dirección | Para quién |
|---|---|---|
| Pasajero | `/` | Clientes. Piden taxi, siguen el viaje, ven perfiles y tarifas. |
| Conductor | `/conductor` | Taxistas, con el usuario que les da la administración. |
| Panel | `/panel` | Administración, con la clave `ADMIN_PASSWORD`. |

## Probar en la computadora

```
npm install
npm run demo
```

Abre http://localhost:3100. La demostración usa taxistas y viajes inventados, no lee `.env` y no toca la base de datos real.

`npm start` sí lee `.env`: si tiene `MONGODB_URI`, trabaja con los datos reales.

Pruebas del servidor: `npm test`.

## Cómo está hecho

- `server.js`: arranque. `src/app.js`: API. `src/despacho.js`: búsqueda del taxi más cercano, viajes y chat. `src/avisos.js`: avisos en vivo con la página abierta. `src/push.js`: avisos al celular con la pantalla apagada. `src/reservas.js`: viajes para más tarde. `src/tarifas.js`: precio aproximado. `src/almacen.js`: MongoDB o memoria.
- `demo.js` y `src/simulador.js`: solo para la demostración.
- `public/`: la página. Se edita en la carpeta `cooperariva de taxi` y se copia aquí con `copiar-pagina.bat`.
- Publicación: Render (`render.yaml`). Usa **una sola instancia**: los viajes en curso se llevan en la memoria del servidor y se recuperan de la base si reinicia.

## Funciones que conviene conocer

- **Tarifas opcionales.** Vienen apagadas: el valor se acuerda con el conductor. Se encienden en Panel, Tarifas.
- **Avisos al celular.** Solo funcionan en la página publicada (necesitan `https`). Cada persona los activa con el botón "Activar avisos". Las llaves se crean solas y se guardan en la base (`config/push`); si se borran, todos deben activarlos otra vez. En iPhone hay que agregar la página a la pantalla de inicio.
- **Reservas.** De 30 minutos a 30 días. Unos 15 minutos antes, el servidor busca el taxi más cercano. En un plan de Render que se duerme, el servidor debe estar despierto a esa hora para enviarlas.
- **Contraseña olvidada.** La administración la cambia en Panel, Pasajeros, después de confirmar por teléfono quién es.

## Variables de entorno

| Variable | Qué es |
|---|---|
| `MONGODB_URI` | Cadena de conexión de MongoDB Atlas (`mongodb+srv://...`). |
| `ADMIN_PASSWORD` | Clave para entrar al Panel. |
| `JWT_SECRET` | Texto secreto largo para firmar las sesiones (Render lo genera solo). |
| `DB_NAME` | Opcional. Nombre de la base (por defecto `taxis_los_jardines`). |
| `MAPA_URL`, `OSRM_URL`, `PHOTON_URL` | Opcionales. Servicios de mapa, rutas y búsqueda. |

Nunca subas estos valores al repositorio.

El mapa (OpenFreeMap, con datos de OpenStreetMap), las rutas (OSRM) y la búsqueda (Photon) usan por defecto servicios públicos gratuitos, pensados para poco uso y sin garantía. Si la cooperativa crece, contrata un proveedor y cambia esas tres variables.
