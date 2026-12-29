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

## Hito QA · QA con usuarios

Cinco usuarios nuevos recorrieron la app (docs/QA-USUARIOS.md). Las tareas agrupan los hallazgos por pantalla o por causa y llevan los Q que cierran. Cada arreglo lleva su test (un e2e que reproduzca el problema siempre que se pueda). Lo que contradiga el spec o el diseño no se toca: va a BLOCKERS.md.

- [x] T48 · **Vender con teclado (Mac).** Enter sobre un medio de pago enfocado elige ese medio (no confirma en efectivo) y la franja muestra una tecla por medio; F3 funciona dentro de "El código no está cargado"; la tecla que cierra la pantalla verde llega a la venta nueva ("2*" sobre la pantalla verde multiplica); "Verificada en el banco" con tecla; F5 funciona dentro del cobro; Enter agrega pago y Ctrl+Enter confirma, dicho en pantalla; "¿Vender igual?" con teclas; Varios con monto inválido avisa. §Navegación (atajos) · §Vender (cobro). Cierra Q23, Q24, Q25, Q43, Q47, Q77, Q42, Q87.
  Listo cuando: un e2e cobra combinado solo con teclado (efectivo + tarjeta) y otro multiplica desde la pantalla verde.
- [x] T49 · **Pistola contra teclado.** El detector de la pistola no frena dígitos tipeados en un campo numérico de un diálogo (peso, efectivo, fondo, PIN) y lo que frena lo devuelve siempre; un escaneo con el cobro abierto no escribe en el monto; la prueba de la pistola en Ajustes no abre la ficha rápida. §Requisitos transversales (pistola). Cierra Q01, Q52.
  Listo cuando: un test tipea "10000" a 40 ms en el cobro y queda $ 10.000; "350" en el peso da 0,350 kg.
- [x] T50 · **Cobro.** "Recibido" y "Falta" coherentes al abrir; Confirmar siempre visible (QR en 1280×800 e iPhone 375); los billetes rápidos suman; el monto a cobrar con crédito incluye el recargo; la pantalla verde dice los medios de un pago combinado; el teclado de peso dice que entran gramos; descuento acotado entre 0 y el total; textos sin "Ctrl ⏎" ni "Cualquier tecla" en el celular. §Vender (cobro, venta lista). Cierra Q09, Q10, Q45, Q46, Q75, Q78, Q58, Q44.
  Listo cuando: tests de billetes que suman (20.000 + 10.000) y de crédito ($ 13.300 → "Cobrá $ 14.630"); e2e del cobro en 375 px con Confirmar visible.
- [x] T51 · **Caja y cajero.** El cajero sale de Vender a Caja (chip de caja tocable y "Salir del modo mostrador" a Caja); al entrar otro cajero con turno abierto se avisa y el cierre lo firma quien cierra; cerrar el turno de otro pide PIN; "Cerrar turno" sin "avisar al dueño" cuando cierra el dueño; "No coincide" recién después de contar; Total directo primero en el celular; sin 404 al abrir; retiro con tope y pie con el esperado real; el conteo del cierre sobrevive una recarga y los campos inválidos avisan. §Caja. Cierra Q26, Q11, Q70, Q84, Q85, Q86, Q82, Q59, Q69.
  Listo cuando: un e2e entra como cajero, vende, va a Caja desde Vender y cierra; el comprobante lleva su nombre.
- [x] T52 · **Validar antes de encolar.** Toda operación de la cola (venta, apertura, cierre, ajuste, recepción, movimiento, cliente) se valida con el esquema de packages/shared antes de darla por hecha; si igual se rechaza, la app deshace el estado local y lo dice en la pantalla (no solo en Avisos); un analizador único de números argentinos ("1000.50" = 1.000,50) con topes; precio 0, mínimo decimal por unidad y costo negativo se rechazan; plurales y géneros correctos. §Ventas sin conexión · §Requisitos transversales. Cierra Q27, Q62, Q60, Q64, Q89.
  Listo cuando: tests de la validación local (fondo −500, descuento −50 %, nota de 5000) y del analizador; e2e: abrir con −500 no deja caja fantasma.
- [x] T53 · **Doble clic e idempotencia.** Un gesto, una operación: ajuste, recepción, altas (proveedor, usuario, cliente, borrador, conteo) y PUT de Ajustes se deshabilitan hasta la respuesta; cobro de fiado con tope en la deuda (o saldo a favor explícito) y uno por toque; anular un cobro en efectivo genera el contramovimiento en caja; numeración única entre pestañas. §Caja · §Clientes y fiado. Cierra Q28, Q29, Q30, Q31, Q57.
  Listo cuando: e2e de doble clic en Ajustar stock (10 → +10 una vez) y en Confirmar recepción; test del contramovimiento.
- [x] T54 · **Errores que se entienden.** Los errores de validación de la API llegan en español, por campo y junto al campo (mapa de Zod → mensaje); el error se ve sin scrollear en el celular; Ajustes no dice "Guardado" sobre un 400 y la basura no se vuelve 0; importar muestra las filas con error y confirmar es idempotente; cambio masivo limpia el error; "Guardar borrador" y "Confirmar recepción" avisan si fallan; PIN único por negocio; nombres sin < >; sesión vencida ofrece volver a entrar. §Sistema de diseño · §Ajustes. Cierra Q61, Q08, Q65, Q66, Q67, Q68, Q63, Q90, Q91.
  Listo cuando: test del mapa de errores (rubro de 5000 → "Como mucho 60 caracteres" en Rubro); e2e: invitar con el PIN de otro falla con mensaje.
- [x] T55 · **Cámara.** Al abrir un diálogo desde un escaneo se cierra la cámara; toast "Agregado: Yerba 1 kg" (× N) sobre el visor; ventana fija para repetidos; código desconocido ofrece cargarlo también fuera de Vender; sin advertencias de ZXing en consola; Recepción y Modo carga reabren la cámara al confirmar. §Vender · §Requisitos transversales (hardware). Cierra Q16, Q17, Q32, Q02, Q13, Q71.
  Listo cuando: test de SellPage con la cámara abierta (diálogo visible y toast) y e2e con la cámara falsa de scripts/qa.
- [x] T56 · **Sin conexión y esperas.** El chip "Sin conexión · N ventas por sincronizar" y "Todo sincronizado" también en el celular; la recepción sin internet termina al instante y lo dice; esqueletos o estado de carga en los botones que tardan (entrar, cobrar fiado, reportes, sugerido). §Requisitos transversales. Cierra Q41, Q18, Q74.
  Listo cuando: e2e en 375 px: cortar la red, cobrar, chip con 1 venta; recepción sin red confirma en menos de 2 s.
- [x] T57 · **Productos en el iPhone.** Menú "Más acciones" en el celular con Modo carga, Conteos, Movimientos, Vencimientos, Promociones, Importar y Cambio masivo (según función y permiso); "Nuevo producto" con nombre y cámara para el código; confirmación al guardar; placeholders que no parecen valores (y "Listo" en Recepción confirma lo pedido); motivo del ajuste en español con la nota; sin "lotes" con la función apagada; la ficha rápida según el rol; sección de costo oculta a quien no la ve; "Buscar en N productos" estable. §Productos. Cierra Q21, Q22, Q34, Q37, Q38, Q06, Q36, Q39, Q35, Q79, Q72.
  Listo cuando: e2e en 393 px: repositor abre Modo carga y crea un producto con la cámara; dueño llega a Conteos.
- [x] T58 · **Compras y recepción.** Desde un borrador, "Ya llegó: recibir"; el seed nunca pone horas en el futuro; estados en español en la ficha del proveedor; listas y detalle que entran en 375 px; después de confirmar con faltantes, el pedido dice "Recibido parcial · faltan N"; el repositor entra a Compras y cae en Recepción; el sugerido muestra al proveedor con pedido en curso. §Compras. Cierra Q03, Q04, Q19, Q05, Q07, Q20, Q33.
  Listo cuando: e2e en 393 px: repositor recibe el 0041 desde Compras; test del seed sin fechas futuras.
- [x] T59 · **Inicio, avisos, reportes y primeros pasos.** Tarjeta de instalación chica y una sola vez; Avisos con título y volver; lo de "Requiere atención" también en la campana (o dicho); Reportes del cajero aclara "tus ventas"; los reportes cierran con el total (línea de recargos); primeros pasos ofrece Importar; vista previa de importación con datos y aviso de pesables; lista de clientes que muestra al recién creado; scroll arriba al cambiar de módulo; recargo de fábrica avisado; "¿Quién sos?"; sin 503 de Open Food Facts; "pide PIN" solo a quien no autoriza; cuenta corriente legible en 375 px. §Inicio · §Reportes · §Clientes y fiado. Cierra Q14, Q15, Q40, Q12, Q48, Q49, Q50, Q51, Q80, Q81, Q83, Q73, Q76, Q88, Q53.
  Listo cuando: test de reportes (categorías + recargos = total) y e2e de importación con vista previa de precios.
- [x] T60 · **Lenguaje de mostrador.** Un nombre por cosa (Ajustar stock, Recibir, Escanear, Sumar al pedido, Mayorista…), palabras técnicas con ayuda o traducidas (breakage, sent, PLU, u, Confirm.), íconos con texto (campana, escanear, nuevo). §Sistema de diseño. Cierra Q54, Q55, Q56.
  Listo cuando: un test busca en apps/web las palabras en inglés de la lista y no las encuentra.
- [x] T61 · **Auditoría UI: lo que bloquea.** Búsqueda global (Ctrl+K y lupa); el bloqueo por inactividad no se destraba sin PIN; cliente e historial desde Vender en el celular; pantalla de categorías; errores visibles en Cambiar categoría; "Elegir tickets" con texto. Cierra Q92 a Q98.
  Listo cuando: cada uno tiene su test.
- [x] T62 · **Auditoría UI y cámara: lo que confunde.** Los Q99 a Q159 de docs/QA-USUARIOS.md, por pantalla, en el orden de la tabla. Revisados uno por uno contra el código el 22/10. Q100 queda para la prueba en el iPhone (PRUEBA-MANUAL) y Q139 a medias (el cierre sigue en una página; DECISIONS).
  Listo cuando: cada Q tildado en QA-USUARIOS.md con su test.
- [x] T63 · **Auditoría UI: detalles.** Los Q160 a Q207, por pantalla. Quedan a medias Q174, Q187, Q198, Q200 y Q204, y abierto Q202 (filtros y deslizar en Productos); Q163 y Q184 no se cambian (DECISIONS).
  Listo cuando: cada Q tildado en QA-USUARIOS.md.
- [x] T64 · **Ronda 2: lo que rompió el destructor y lo que siguió.** Formularios que rechazan basura con mensaje y todos los errores juntos (fondo del cierre que no pasa lo contado, apertura y billetes solo con montos, medios de pago y billetes de Ajustes, conteo con tope y confirmación al aprobar, enteros en lo que se vende por unidad, códigos de barras numéricos, dañados y vencimientos en Recepción, DNI y teléfono, Varios con tope, categorías únicas, PIN obligatorio para cajero y repositor, negocio y proveedor sin HTML); PIN con teclado después de "Cambiar de usuario"; sesión vencida que lleva a entrar; proveedores solo para quien recibe o pide; descuento que se muestra al reabrir; "codigo" al importar. Cierra Q01, Q30, Q59, Q61, Q63, Q64, Q65, Q66, Q68, Q90, Q91 y, de la ronda 2, Q208, Q210, Q211, Q214 a Q229, Q232, Q234, Q236, Q239 y Q241 (Q209, Q213, Q231 y Q235 van a BLOCKERS.md; Q212, Q230, Q233, Q237, Q238 y Q240 quedan para T65).
  Listo cuando: tests de validación en shared y en la API; e2e en verde.
- [x] T65 · **Ronda 2: lo que quedó chico.** Importar avisa y cuenta los productos que cambian de nombre; efectivo rápido con Ctrl+1 a 4; tocar la cantidad en el celular abre el teclado; la barra del celular deja leer el título; el buscador de Productos en su fila; historial de cierres con encabezados. Cierra Q212, Q230, Q233, Q237, Q238, Q240.
  Listo cuando: e2e de la cantidad al toque y del efectivo rápido con teclado; check en verde.
- [x] T66 · **Ronda 3: Recepción y lo que bloqueó.** Recepción que no se reinicia con la sincronización (regresión de T62); peso con P y K y Enter que respeta el botón; tarjeta con D y C; "−" con una unidad no borra; conteos apagados dichos y tareas con todas las recepciones; barra del celular con texto y sin desbordar; sesión vencida en el celular lleva a entrar; memoria de pantallas vaciada al cambiar de persona; PLU al importar; billetes decimales; proveedor único y CUIT; mensajes en su campo; PIN que no delata. Cierra Q242 a Q265. Lo abierto (Q266 a Q283) va a BLOCKERS.md.
- [x] T67 · **Ronda 3: lo que quedó abierto.** Arqueo y cierre con teclado (F8 y Enter, foco en el primer billete, Enter para ver el resultado y cerrar) y la diferencia con un solo signo; Recepción con palabras y con cada error en su campo; "Entrar con email" de un toque; categorías en opciones planas; Ajustes sin palabras técnicas; aviso de lo que se subió al volver internet; sugerido con aviso del borrador y cantidades marcadas; clientes con encabezados; conteo con diferencias enormes marcadas; "* 99999" sin alta rápida; sesión vencida en la compu que pide el PIN; Medios de pago que se guardan solos; detalles del cobro y del pedido. Cierra Q266, Q269 a Q274, Q276 a Q282 y parte de Q283. Q267, Q268 y Q275 siguen en BLOCKERS.md.

- [x] T68 · **Simplificar UI y UX.** Pedido del dueño el 27/10: menos cosas en pantalla y menos pasos. Por pantalla, sacar lo vacío, lo repetido y lo que el spec deja en "Más"; acortar los flujos de todos los días (abrir caja, vender, cobrar, recibir, pedir). §Navegación, §Módulo Vender (modo simple), §Módulo Inicio, §Sistema de diseño.
  Listo cuando: e2e de recepción con corte de red; tests de importar, proveedores y billetes; check y e2e en verde.

- [x] T69 · **CI en GitHub Actions.** Pedido del dueño el 02/11: ver los pipelines en GitHub. Un workflow que corre `bun run check` y `bun run e2e` con Postgres 16 en cada push y PR, y guarda las trazas si un e2e falla. El deploy sigue siendo manual (`bash infra/vps/deploy.sh`).
  Listo cuando: `.github/workflows/ci.yml` existe, el YAML es válido y check queda en verde.

## Hito 11 · PIN opcional y paridad con Cobrando (ver `docs/spec-cambios.md`)

Se hizo en paralelo al hito QA (del 10 al 11/10) y se sumó el 29/12: los números T48 a T57 se repiten con los de arriba, pero son otras tareas.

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
- [x] T57 · **Reportes extra y repaso:** "Plata en stock" por producto en la lista, "Los que más ganancia dejan" en rentabilidad, exportar ventas con detalle; README y pendientes al día.
  Listo cuando: hay tests de plata en stock y del orden por ganancia, y `bun run check` y `bun run e2e` salen con 0.

## Hito Rediseño · La cara de Patio, estilo Wise

Pedido del dueño el 29/12: que todas las apps de Patio se vean y funcionen con la calidad de wise.com. Lo visual sale del kit compartido de Patio (tokens, componentes y su guía); reemplaza a `docs/design` en colores, tipografía, formas y espacios. Las reglas de negocio, los textos y los permisos siguen siendo los del spec. El inicio de sesión cambia de aspecto, no de funcionamiento: unificar los logins es otro trabajo.

- [x] T70 · **Tests que vencían.** Dos tests usaban un vencimiento fijo que ya pasó y dejaban `check` en rojo desde antes del rediseño.
  Listo cuando: las fechas son relativas a hoy y los dos pasan.
- [x] T71 · **Base del rediseño:** tokens claro y oscuro, tipografía y componentes de `ui/` con el kit; lo que se repetía en cada pantalla (encabezado, tarjeta, lista, dato, buscador, aviso) pasa a componentes. §Sistema de diseño.
  Listo cuando: ninguna pantalla usa colores fuera de los tokens (con su test) y el contraste de texto da AA en los dos temas.
- [x] T72 · **Armazón y entrada:** barra lateral, barras superior e inferior, modo mostrador, búsqueda global, menús, login, "¿Quién sos?", PIN, primeros pasos e Inicio. §Navegación · §Inicio · §Usuarios y permisos.
  Listo cuando: iPhone (393 px) y Mac (1280 px) sin desbordes en claro y oscuro, con cada rol.
- [x] T73 · **Vender y Caja:** venta, cobro, peso, venta lista, historial, abrir turno, turno en curso, arqueo, cierre y comprobantes. §Vender · §Caja.
  Listo cuando: los e2e de venta y caja pasan y Cobrar se ve sin desplazar en 375 px.
- [x] T74 · **Productos y Compras:** todas sus pantallas y hojas. §Productos y stock · §Proveedores y compras.
  Listo cuando: los e2e de productos, conteos y recepción pasan en 393 px y 1280 px.
- [x] T75 · **Clientes, Reportes, Avisos y Ajustes:** todas sus pantallas. §Clientes y fiado · §Reportes · §Ajustes.
  Listo cuando: iPhone y Mac sin desbordes en claro y oscuro.
- [x] T76 · **Fuera de la app:** ícono y colores de la PWA, panel de soporte (`/api/admin`), PDF y recibos.
  Listo cuando: el test del build de la PWA pasa y el panel se ve con el mismo estilo.
- [x] T77 · **Repaso final del rediseño:** contraste, sin conexión, teclado y capturas en los dos tamaños.
  Listo cuando: `bun run check` y `bun run e2e` salen con 0.

- [x] T78 · **Sumar lo que estaba solo en el VPS.** Pedido del dueño el 29/12: los 11 commits del servidor entran al repo y al diseño nuevo, con su ingreso.
  Listo cuando: están en la rama y sus pantallas usan los mismos componentes que el resto.

- [x] T79 · **Entrar con la cuenta Patio.** Pedido del dueño el 29/12: un solo ingreso para todas las apps y para todo el equipo. Apagado hasta que se carguen `PATIO_URL` y `PATIO_CLIENT_SECRET`. §Usuarios y permisos.
  Listo cuando: dueño y encargado entran por su email confirmado, cajero y repositor unen su usuario una vez, cerrar la cuenta corta las sesiones de acá, y sin las variables todo sigue como estaba (con tests).
