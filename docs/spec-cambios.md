# Cambios al spec

`docs/spec.md` no se edita. Este archivo lo complementa y, **donde se contradicen, manda este**. Cada cambio lleva fecha y motivo.

## C1 · PIN apagado por defecto (10/10/2026)

**Motivo:** en las pruebas el PIN confundió. Se saca del uso diario, pero queda construido para prenderlo si un local lo pide.

**Interruptor.** Ajustes > Funciones > **"PIN en el mostrador"**, apagado por defecto. Va con las demás funciones del modo simple (promociones, lotes, conteos y varias cajas).

**Con el PIN apagado (por defecto):**

- **Ingreso.** Todos entran con usuario (o email) y contraseña, como el dueño. Cajero y repositor pueden tener un usuario sin email.
- **Cambio de usuario en la Mac.** Se toca el avatar, se elige la persona y se pone su contraseña. El bloqueo por inactividad sigue y pide la contraseña de quien estaba.
- **Matriz de permisos.** Cada celda "PIN" de §Usuarios y permisos se toma como **"Sí, con aviso"**: el cajero puede hacerlo sin pedir nada y queda registrado en Actividad. Las que más importan generan además un aviso al dueño: venta anulada, devolución, retiro o gasto, cajón abierto sin venta, descuento por encima del tope y fiado por encima del límite o con deuda vencida.
- El dueño puede quitarle cualquiera de esas acciones a una persona desde Ajustes > Usuarios (permisos finos). Si se la quita, el botón se ve con candado y dice "Pedile a un encargado"; un encargado la hace desde su propio usuario.
- No aparece ningún teclado de PIN, ni en el alta de usuarios ni en el mostrador.

**Con el PIN prendido:** todo vuelve a ser como dice el spec (overlay "Autorizá con tu PIN", ingreso con PIN en dispositivos habilitados, cambio rápido con PIN y bloqueo tras 5 intentos). Al prenderlo, se le pide a cada persona que defina su PIN la próxima vez que entra.

**Cómo está hoy (T08, T09, T23, T26, T28, T44 y T47) y qué cambia:**

- Hoy, cajero y repositor entran solo con PIN en un dispositivo habilitado (`X-Device-Token`, sesión de 12 h). Con el PIN apagado entran con **usuario y contraseña** como el resto (Better Auth; el usuario puede no tener email). El dueño les pone la contraseña en Ajustes > Usuarios y la persona la puede cambiar. Habilitar el dispositivo solo hace falta con el PIN prendido.
- Hoy, la autorización viaja en `x-authorize` y `member_permissions` admite `pin`. Con el PIN apagado, el middleware trata `pin` como `allow`, registra la acción en Actividad y dispara el aviso al dueño (tipos nuevos o reutilizados de la matriz de avisos: venta anulada, devolución, retiro o gasto, cajón sin venta, descuento sobre el tope y fiado sobre el límite). La cola sin conexión deja de exigir quién autorizó.
- Hoy, un cliente nuevo arranca con límite $ 0 y fiarle pide PIN (decisión de T26). Con el PIN apagado, se fía igual y queda el aviso de "fiado sobre el límite".
- Las pantallas que muestran PIN (overlay "Autorizá con tu PIN", teclado, ingreso con PIN, PIN en el alta de usuario, PIN de los encargados en Ajustes, candados en Caja y Vender) se ocultan con el interruptor apagado. El código no se borra.
- Al prender el interruptor: a quien no tiene PIN se le pide definirlo la próxima vez que entra; el ingreso con PIN vuelve a ofrecerse en los dispositivos habilitados.
- `db:seed` deja el interruptor apagado y carga contraseñas de ejemplo para Lucía, Tomás y Nico (en el README), además de los PIN de hoy.
- Tests: los e2e del día a día corren con el PIN apagado; se conserva al menos un e2e y los tests de API de cada acción con PIN con el interruptor prendido.

## C2 · Paridad con Cobrando.app (10/10/2026)

**Motivo:** cubrir todo lo que hace Cobrando, salvo facturación ARCA y bot de WhatsApp. El relevamiento está en `docs/benchmark-cobrando.md`.

### Vender

- **Consultar precio:** botón en Vender (y tecla F7) que abre un buscador con escáner y muestra precio, stock y presentaciones, sin tocar la venta.
- **Doble Enter** con el buscador vacío funciona como F12 (Cobrar). F12 y Ctrl + Enter siguen igual.
- **Motivo al quitar un ítem** (Ajustes > Funciones, apagado): al quitar una línea se elige un motivo (se arrepintió, error de escaneo, sin plata, otro). Queda en Actividad y en el reporte de caja.
- **Precio al cobrar:** opción por producto. Al agregarlo, pide el importe (como F3 Varios, pero con el producto y su stock).
- **Redondeo de pesables:** el subtotal de cada pesable se redondea a $ 10, $ 50 o $ 100 (Ajustes > Precios y stock; apagado).
- **Deuda en el ticket:** opción para que el ticket de una venta fiada muestre el saldo total del cliente (Ajustes > Tickets; apagado).

### Productos

- **Listas de precios de venta** (distinto de la lista de precios del proveedor que hizo T39): además del precio de venta (lista "Minorista"), el dueño puede crear listas como "Mayorista", con precio por producto o con un % sobre la minorista. Cada cliente puede tener una lista asignada; en Vender, al asignar el cliente, la venta pasa a su lista y la línea muestra el nombre de la lista. Un interruptor define si al cambiar de lista se recalculan las líneas ya cargadas. Arranca apagado (Ajustes > Funciones).
- **Variantes:** un producto puede tener variantes (sabor, color, talle) con stock y código propios y el mismo precio. Es distinto de las presentaciones vinculadas, que comparten stock. Apagado por defecto.
- **Combos:** se dan de alta como producto (lista de componentes con cantidad y precio del combo) y descuentan stock de cada componente. Disponibles aunque las promociones estén apagadas.
- **Categorías precargadas por rubro:** al elegir el rubro en el alta se crean categorías sugeridas (almacén: Almacén, Bebidas, Lácteos, Fiambres y quesos, Panadería, Limpieza, Perfumería, Kiosco, Verdulería, Congelados). La categoría deja de ser obligatoria: sin categoría va a "Sin categoría".
- **Imágenes:** hasta 5 por producto (la primera es la del botón rápido).
- Cada importación (productos, clientes, proveedores y categorías) ofrece **descargar una plantilla CSV**.

### Compras

- **Factura por foto (IA):** en Recepción, "Cargar desde foto": se saca foto o se sube el PDF de la factura o el remito; el sistema propone proveedor, líneas (producto relacionado, cantidad y costo) y total. Todo se revisa antes de confirmar (principio 5: el sistema propone, la persona confirma). Lo que no relaciona queda como "Producto nuevo" con alta rápida. Usa un modelo de visión desde la API (worker de pg-boss); la clave va en `.env` y, sin clave, el botón no aparece.
- **Precio sugerido:** cuando entra un costo nuevo, el precio sugerido sale de la ganancia de la categoría o del producto, con el redondeo configurado. No hay comparación con el mercado.

### Catálogo online

- Página pública de solo lectura (`/c/<negocio>`) con productos activos, foto, precio de la lista minorista y "Hay" o "No hay" (sin cantidades).
- El cliente arma un carrito y "Pedir por WhatsApp" abre wa.me al número del local con el pedido escrito. No hay pago online ni bot.
- En Ajustes > Catálogo se elige qué categorías se muestran, el WhatsApp y el texto de bienvenida. Apagado por defecto.

### Dispositivos

- **Balanza USB o serie** (Chrome en la Mac, Web Serial): en Ajustes > Dispositivos se conecta y se prueba. En Vender, el teclado de peso suma "Leer balanza" (y la tecla F8), que trae el peso estable. Si no hay balanza, todo sigue igual que hoy.
- **Etiquetas con peso o precio incluido:** hoy los EAN-13 que empiezan con 2 son los códigos internos de la planilla (T22). Se suma un formato configurable para los de balanza: si el lector lee un EAN-13 con el prefijo configurado (por ejemplo 20 a 29, sin chocar con los internos), se interpreta como código de balanza (PLU, peso o importe) según el formato configurado. Así funciona con una balanza etiquetadora si algún día la hay.

### Inicio y primeros pasos

- **Asistente de alta** de pocos pasos: nombre del negocio, rubro, provincia y localidad, condición fiscal y medios de pago. Después, la checklist de Primeros pasos.
- **Bienvenida** con tres caminos: tutorial interactivo (cargar un producto y hacer la primera venta, paso a paso, en el negocio real), ver videos u omitir. La bienvenida **nunca le saca el foco al buscador** de Vender.
- **Restablecer negocio** en Ajustes > Datos: borra productos, ventas, clientes y compras de prueba, sin tocar usuarios ni ajustes. Pide escribir el nombre del negocio para confirmar. Es la única excepción a "nunca se borra" y solo la ve el dueño.

### Reportes

- Inventario: columna **"Plata en stock"** por producto (costo × stock) y total arriba.
- Rentabilidad: **"Los que más ganancia dejan"** al lado de "Los más vendidos".
- Exportar ventas a CSV o Excel con detalle de líneas.
