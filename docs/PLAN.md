# Plan de construcción — Mostrador v1

Una tarea por vez, en orden. `- [ ]` pendiente · `- [x]` hecha · `- [~]` trabada (ver `BLOCKERS.md`).
Cada tarea dice qué secciones del spec leer (§) y cuándo está lista. Las tareas de pantallas siguen `docs/design/` si existe.

**Antes de cada tarea, leé también `docs/spec-cambios.md`: complementa el spec y, si se contradicen, manda ese archivo.** Hoy cambia dos cosas: el PIN pasa a ser opcional y arranca apagado (C1, tarea T48) y se suman las funciones del Hito 11 (C2). El relevamiento que las origina está en `docs/benchmark-cobrando.md`.

## Hito 0 · Base del repo

- [x] T01 · **Monorepo y herramientas.** Bun workspaces con `apps/web`, `apps/api` y `packages/shared`; TypeScript estricto; Biome; Vitest; scripts `dev`, `check`, `test`, `e2e`, `db:migrate` y `db:seed` en el `package.json` raíz; `.gitignore` y `.env.example`. §Arquitectura técnica.
  Listo cuando: `bun install` y `bun run check` salen con 0, con un test de ejemplo en cada paquete.
- [x] T02 · **Base de datos y migraciones.** Drizzle con PostgreSQL vía `DATABASE_URL`; carpeta de migraciones; `docker-compose.dev.yml` con Postgres 16 para desarrollar fuera del contenedor. §Arquitectura técnica.
  Listo cuando: `bun run db:migrate` funciona sobre una base vacía y un test de integración se conecta.
- [x] T03 · **API base.** Hono en Bun: `/api/health`, manejo de errores, logs JSON, validación con Zod. §Arquitectura técnica.
  Listo cuando: el test de `/api/health` pasa.
- [x] T04 · **App base.** React, Vite, Tailwind; tokens del sistema de diseño como variables CSS con tema claro y oscuro; React Router; barra inferior en iPhone y barra lateral en Mac; proxy de `/api` en desarrollo. §Sistema de diseño · §Navegación.
  Listo cuando: el build no tiene errores y hay un test de render del layout en los dos tamaños.
- [x] T05 · **PWA.** vite-plugin-pwa: manifest (nombre provisorio Mostrador, íconos de prueba), service worker que precachea la app, aviso "Hay una versión nueva" que nunca interrumpe una venta, guía de instalación para iPhone. §Arquitectura técnica (PWA).
  Listo cuando: el build genera manifest y service worker, y el componente del aviso tiene test.

## Hito 1 · Datos, usuarios y permisos

- [x] T06 · **Esquema núcleo.** Negocio, usuarios, roles y permisos, dispositivos, categorías, productos, códigos de barras, presentaciones vinculadas, proveedores y sus productos, movimientos de stock, lotes, cajas, turnos, movimientos de caja, ventas, líneas, pagos, clientes, cuenta corriente, pedidos y líneas, recepciones, facturas y pagos a proveedores, promociones, avisos, ajustes, auditoría y operaciones de sincronización. Plata en centavos, cantidades `numeric(12,3)`, IDs UUIDv7. §Productos y stock · §Caja · §Clientes y fiado · §Proveedores y compras · §Ventas sin conexión.
  Listo cuando: la migración se aplica y hay tests de las restricciones clave (código de barras único, `op_id` único).
- [x] T07 · **Datos de ejemplo.** `db:seed` carga el escenario de §Datos de ejemplo: Almacén La Esquina, equipo, productos con costo y precio, proveedores, clientes con fiado y pedido 0042.
  Listo cuando: el seed corre dos veces sin duplicar y un test verifica saldos de fiado ($ 73.800 en la calle, $ 46.800 vencidos) y el total del pedido 0042 ($ 186.400).
- [x] T08 · **Autenticación.** Better Auth con email y contraseña para dueño y encargado; PIN de 4 a 6 dígitos con argon2 y bloqueo de 5 minutos tras 5 intentos; dispositivos habilitados por el dueño; cambio rápido de usuario con PIN. §Usuarios y permisos.
  Listo cuando: hay tests de login, PIN correcto, PIN incorrecto y bloqueo.
- [x] T09 · **Permisos en la API.** Middleware que aplica la matriz, con autorización por PIN para las acciones marcadas así y ajustes por persona. §Usuarios y permisos.
  Listo cuando: hay tests por rol de al menos 8 acciones de la matriz.
- [x] T10 · **Auditoría.** Registro de cambios sensibles (quién, dispositivo, cuándo, valor anterior y nuevo) y endpoint de lectura con filtros. §Requisitos transversales.
  Listo cuando: el helper y el endpoint tienen tests.

## Hito 2 · Motor sin conexión

- [x] T11 · **Protocolo de sincronización** en `packages/shared`: tipos de operación (`sale.create`, `cash.movement`, `stock.adjust`, `product.upsert`, etc.), esquemas Zod y reglas de conflicto. §Ventas sin conexión.
  Listo cuando: hay tests de validación de cada tipo de operación.
- [x] T12 · **`POST /api/sync/push`.** Aplica las operaciones en transacción, idempotente por `op_id`, con respuesta por operación (aplicada o rechazada con motivo); lo rechazado va a Avisos.
  Listo cuando: hay tests de operación duplicada, orden y rechazo.
- [x] T13 · **`GET /api/sync/pull?since=`.** Cursor por secuencia; cambios y bajas de las entidades que necesita cada dispositivo.
  Listo cuando: hay tests de cursor y de bajas.
- [x] T14 · **Cliente de sincronización en la web.** Dexie con catálogo, clientes, caja y cola; aplicación optimista; envío por lotes de hasta 100; disparadores (inicio, cada 20 s, al volver internet, después de cada venta, aviso por SSE); chip "Sin conexión · N ventas por sincronizar". §Requisitos transversales.
  Listo cuando: la cola tiene tests unitarios.
- [x] T15 · **SSE `/api/events`** que avisa a los dispositivos que hay cambios.
  Listo cuando: un test verifica que un push dispara el evento.
- [x] T16 · **Conflictos.** Los seis casos de §Ventas sin conexión como tests de integración: última unidad en dos dispositivos, precio cambiado sin conexión, edición concurrente, fiado sobre el límite, código repetido y cierre de turno sin conexión.
  Listo cuando: los seis pasan.

## Hito 3 · Catálogo

- [x] T17 · **API de catálogo:** productos, códigos, categorías, presentaciones vinculadas, precio fijo, servicios a comisión y envases retornables. §Productos y stock.
  Listo cuando: el CRUD tiene tests y respeta permisos.
- [x] T18 · **Lista y ficha de producto.** Tabla en Mac, tarjetas en iPhone, filtros y selección múltiple; ficha con pestañas. §Productos y stock.
  Listo cuando: un e2e crea y edita un producto.
- [x] T19 · **Lectores.** Hook que reconoce la pistola por velocidad de tipeo en cualquier pantalla de Vender; escáner por cámara con @zxing/browser; pitido y aviso en pantalla. §Requisitos transversales.
  Listo cuando: el hook tiene tests con eventos de teclado simulados.
- [x] T20 · **Alta rápida y Modo carga.** Código desconocido → nombre y precio en diez segundos; Modo carga en serie con pistola o cámara. Open Food Facts a través de la API: User-Agent propio, caché y límite de 15 consultas por minuto. §Productos y stock.
  Listo cuando: el proxy tiene tests con fetch simulado y hay un e2e del Modo carga.
- [x] T21 · **Importar productos** desde Excel o CSV con asistente: relacionar columnas, vista previa (nuevos, actualizados, con error) y confirmar.
  Listo cuando: un test importa un archivo de ejemplo.
- [x] T22 · **Planilla de códigos y etiquetas de góndola.** Página imprimible o PDF en A4; códigos internos que empiezan con 2 para lo que no tiene código de barras. §Productos y stock.
  Listo cuando: un test genera la planilla con los productos sin código.

## Hito 4 · Vender y caja

- [x] T23 · **Caja: abrir turno, turno en curso y movimientos** (retiro, gasto, ingreso, pago a proveedor) con motivo y PIN. §Caja.
  Listo cuando: un test calcula el efectivo esperado del ejemplo del spec ($ 121.900).
- [x] T24 · **Vender en modo simple** para Mac e iPhone: lista, botones rápidos y Cobrar; atajos de teclado; ventas en espera. §Vender · §Navegación.
  Listo cuando: un e2e vende 4 productos usando solo el teclado.
- [x] T25 · **Pesables:** teclado de peso con atajos de 100 g, ¼ kg y ½ kg, y modo por plata. §Vender.
  Listo cuando: los tests dan 0,750 kg × $ 3.800 = $ 2.850 y "$ 2.000 de queso" a $ 13.500/kg = cortar 148 g.
- [x] T26 · **Cobro:** Efectivo, Tarjeta, Transferencia o QR (con "Verificada") y Fiado (con límite); pago combinado y vuelto. §Vender.
  Listo cuando: un e2e reproduce el flujo 1 de §Flujos clave (total $ 18.550, vuelto $ 1.450).
- [x] T27 · **Ticket** de 58 y 80 mm con la impresión del navegador, y Compartir como PDF. §Vender · §Datos de ejemplo.
  Listo cuando: hay un snapshot del ticket de ejemplo.
- [x] T28 · **Historial, devoluciones y anulaciones** con PIN; lo devuelto vuelve a la góndola o va a merma. §Vender.
  Listo cuando: hay tests de las dos salidas del stock.
- [x] T29 · **Venta sin conexión de punta a punta.** e2e con Playwright: cortar la red, vender 3 veces, reconectar.
  Listo cuando: las 3 ventas quedan en el servidor una sola vez.
- [x] T30 · **Arqueo ciego y cierre:** conteo por denominación, otros medios, tolerancia con comentario obligatorio, comprobante e historial. §Caja.
  Listo cuando: un test con $ 120.700 contados da una diferencia de −$ 1.200.

## Hito 5 · Stock

- [x] T31 · **Movimientos y ajustes de stock** con motivo; los del repositor quedan para aprobar. §Productos y stock.
  Listo cuando: hay tests del libro de movimientos y de la aprobación.
- [x] T32 · **Cambio masivo de precios** con vista previa y redondeo; los de precio fijo quedan afuera.
  Listo cuando: un test aplica +7 % a una categoría.
- [x] T33 · **Conteo de inventario:** modo iPhone ciego y revisión en Mac.
  Listo cuando: un e2e completa un conteo chico.
- [x] T34 · **Vencimientos, lotes y promociones** (2×1, 3×2, enésima unidad, combo, % por categoría, día de la semana). Arrancan apagados (modo simple).
  Listo cuando: cada tipo de promoción tiene su test en el carrito.

## Hito 6 · Compras

- [x] T35 · **Proveedores:** ficha, condiciones, WhatsApp, productos con código y costo. §Proveedores y compras.
  Listo cuando: el CRUD tiene tests.
- [x] T36 · **Pedido sugerido** con la fórmula del spec y su explicación en palabras.
  Listo cuando: el test da 24 unidades (2 cajas de 12) para 3 por día, 11 días a cubrir y stock 9.
- [x] T37 · **Pedidos:** estados marcados a mano, PDF del pedido con pdf-lib, botón "Enviar por WhatsApp" (enlace wa.me con el pedido escrito) y pedido fijo. El bot es fase 2.
  Listo cuando: hay tests del texto del mensaje y del enlace.
- [x] T38 · **Recepción en iPhone,** con o sin pedido: faltantes, lotes, foto del remito y aviso de costo que cambió (el repositor no ve costos).
  Listo cuando: un e2e recibe el pedido 0042.
- [x] T39 · **Facturas y pagos a proveedores** (pagar desde la caja crea el movimiento) y **lista de precios** del proveedor (Excel, IVA y bonificación).
  Listo cuando: hay tests del saldo por proveedor.

## Hito 7 · Clientes y fiado

- [x] T40 · **Clientes y cuenta corriente:** límites, plazo, cobro que cancela lo más viejo y estado de cuenta para compartir. §Clientes y fiado.
  Listo cuando: el test del flujo 6 da $ 18.400 → $ 25.100 → $ 5.100.

## Hito 8 · Inicio, avisos y reportes

- [x] T41 · **Avisos** en la app y Web Push (VAPID), con matriz por tipo y rol. §Requisitos transversales · §Ajustes.
  Listo cuando: hay tests de stock bajo, diferencia de caja y pedido sin confirmar en 24 h.
- [x] T42 · **Inicio:** panel del día con números, "Requiere atención", accesos y gráficos; variantes por rol. §Inicio.
  Listo cuando: un test con ventas conocidas verifica los números del panel.
- [x] T43 · **Reportes:** las siete preguntas de §Reportes, con período, comparación y exportar a Excel o CSV.
  Listo cuando: hay tests de margen y de resultado del mes.

## Hito 9 · Ajustes y primeros pasos

- [x] T44 · **Ajustes:** todas las secciones de §Ajustes, incluidas la pantalla "Próximamente" de facturación y Funciones (modo simple).
  Listo cuando: un e2e cambia un medio de pago y el cambio se ve en el cobro.
- [x] T45 · **Primeros pasos:** checklist de §Inicio y flujo 8 de §Flujos clave.
  Listo cuando: un e2e va desde la base vacía hasta la primera venta.

## Hito 10 · Listo para desplegar (sin desplegar)

- [x] T46 · **Infraestructura de producción:** Dockerfiles de api y web, `infra/docker-compose.prod.yml` (caddy, api, worker, postgres, backup), `infra/Caddyfile` con el subdominio tomado de `.env`, backup con pg_dump y restic, y `docs/DEPLOY.md`. §Arquitectura técnica. No ejecutar nada contra el VPS.
  Listo cuando: un test valida el YAML del compose.
- [x] T47 · **Repaso final:** `bun run check` y `bun run e2e` en verde; README con cómo levantar todo y la lista de pendientes.
  Listo cuando: los dos comandos salen con 0.

## Hito 11 · PIN opcional y paridad con Cobrando (ver `docs/spec-cambios.md`)

- [x] T48 · **PIN opcional, apagado por defecto** (C1). Interruptor en Ajustes > Funciones; con el PIN apagado, todos entran con usuario y contraseña, las acciones con PIN pasan a "Sí, con aviso" (Actividad más aviso al dueño), la cola sin conexión no exige autorización y se ocultan las pantallas de PIN; con el PIN prendido, todo queda como hoy. Seed con el PIN apagado y contraseñas de ejemplo.
  Listo cuando: un e2e entra como Tomás con contraseña, anula una venta sin PIN y el dueño ve el aviso; los tests de PIN existentes pasan con el interruptor prendido; `bun run check` y `bun run e2e` en verde.
- [x] T49 · **Vender, extras:** Consultar precio (botón y F7), doble Enter con el buscador vacío como Cobrar, motivo al quitar un ítem (interruptor), producto con precio al cobrar, redondeo del subtotal de pesables y deuda del cliente en el ticket de fiado.
  Listo cuando: hay tests del redondeo ($ 3.375 → $ 3.400 con múltiplo de 50) y un e2e cobra con doble Enter.
- [x] T50 · **Listas de precios de venta:** Minorista por defecto, listas extra con precio por producto o % sobre la minorista, lista asignada al cliente, cambio de lista en Vender con o sin recálculo; funciona sin conexión.
  Listo cuando: un test vende el mismo producto a dos clientes con listas distintas y da precios distintos.
- [x] T51 · **Variantes y combos como producto:** variantes con stock y código propios; combos que descuentan stock de cada componente, aunque las promociones estén apagadas.
  Listo cuando: hay tests de stock de un combo y de una variante.
- [x] T52 · **Alta del negocio y bienvenida:** rubro, provincia y localidad en la pantalla de datos del negocio (T45), categorías precargadas por rubro, categoría no obligatoria y bienvenida con tutorial interactivo, videos u omitir, sin robar el foco de Vender.
  Listo cuando: un e2e crea el negocio, elige Almacén, ve las categorías y escanea sin hacer clic.
- [x] T53 · **Plantillas CSV y Restablecer negocio:** plantilla descargable en cada importación (productos, clientes, proveedores y categorías) y Restablecer negocio con confirmación escrita, solo para el dueño.
  Listo cuando: un test importa la plantilla con dos filas y otro restablece sin borrar usuarios ni ajustes.
- [x] T54 · **Balanza:** Web Serial en Ajustes > Dispositivos, "Leer balanza" (F8) en el teclado de peso y lectura de etiquetas de balanza con formato configurable que no choque con los códigos internos de T22.
  Listo cuando: hay tests del parser (peso e importe) y del lector serie con un puerto simulado.
- [x] T55 · **Factura por foto:** "Cargar desde foto" en Recepción; job en pg-boss que llama a un modelo de visión y devuelve proveedor, líneas y total para revisar; relación con productos por código del proveedor o nombre. Sin clave en `.env`, el botón no aparece.
  Listo cuando: un test con la respuesta del modelo simulada arma la recepción y no confirma nada sola.
- [x] T56 · **Catálogo online:** página pública por negocio con las categorías elegidas, precio minorista, "Hay" o "No hay", carrito y "Pedir por WhatsApp" (wa.me). Ajustes > Catálogo, apagado por defecto. Caddy sirve la ruta pública.
  Listo cuando: un e2e abre el catálogo sin sesión, arma un carrito y el enlace wa.me trae el pedido escrito.
- [ ] T57 · **Reportes extra y repaso:** "Plata en stock" por producto en la lista, "Los que más ganancia dejan" en rentabilidad, exportar ventas con detalle; README y pendientes al día.
  Listo cuando: hay tests de plata en stock y del orden por ganancia, y `bun run check` y `bun run e2e` salen con 0.
