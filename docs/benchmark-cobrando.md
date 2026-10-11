# Benchmark: Cobrando.app

Relevado el 10/10/2026 con una cuenta de prueba (Plan Gratis de 7 días, rubro Almacén, Mendoza) desde Chrome en una pantalla de 1526 × 639. Se probó: alta, catálogo, venta con código y pesable, cobro en efectivo y a cuenta corriente, cliente, caja, compras, inventario, usuarios, reportes y configuración. Los módulos de los planes Pro e IA (catálogo online, listas de precios, balanza, escaneo de facturas) están bloqueados en la prueba: se relevaron por la web y por la pantalla Sistema, no se usaron.

Objetivo: que Mostrador cubra todo lo que hace Cobrando, salvo facturación ARCA y bot de WhatsApp (fase 2). Lo nuevo para Mostrador está en `docs/spec-cambios.md` y en el Hito 11 de `docs/PLAN.md`.

## Mapa de Cobrando

| Menú | Qué tiene |
| --- | --- |
| Punto de Venta | Buscador con lector, Consultar precio, Agregar monto, carrito, cliente, resumen, Gestionar extras (descuento o recargo en % o $), Procesar venta |
| Compras | Historial y "Nueva compra" de **un producto por vez**: cantidad, costo, unidad, fecha, vencimiento y "actualizar precio de venta" |
| Productos | Lista, alta, exportar e importar CSV, categorías, proveedores, "Ajustar precios por %" (todo, por categoría o por proveedor, con historial) y combos |
| Inventario | Stock valorizado ("dinero en stock") y movimientos (resumen y detalle por rango de fechas; alta manual con aumentar o disminuir y nota) |
| Clientes | Lista con deuda total y última compra, cuenta corriente, registrar pago, importar y exportar |
| Usuarios | Alta con usuario y contraseña (email opcional) o invitación. Roles: Propietario, Gerente, Empleado Plus (vista de caja), Empleado, Cajero Plus (vista de caja), Cajero |
| Reportes | Tarjetas (ingresos, ganancia estimada, cantidad de ventas, ticket promedio) y pestañas Resumen, Ventas, Productos, Métodos de pago e Historial de caja |
| Configuración | Negocio (nombre, CUIT, rubro, provincia, localidad, "Restablecer negocio"), Plan y Sistema (interruptores de funciones) |
| Mi Caja | Caja por usuario: abrir con monto inicial, ingresar o retirar efectivo con motivo, cerrar con resumen y monto contado |

### Interruptores de Sistema

- Sistema de caja.
- Guardado de ítems removidos: pide motivo al quitar algo del carrito.
- Productos con imágenes (hasta 5 por producto).
- Cálculo de precio por costo y margen.
- Configurar impresión.
- Redondeo de pesables al múltiplo de $ 50.
- Agregar monto personalizado.
- Mostrar la deuda del cliente en el ticket de cuenta corriente.
- Plan Pro: catálogo online con pedido por WhatsApp, listas de precios, carrito con varias listas y balanza USB o serie ("Cobrar por balanza").
- Plan IA: sugerencias de precio, escaneo de facturas, análisis de mercado y productos de baja rotación.

### Atajos del POS (F1)

- Al entrar, el foco va al buscador.
- Enter agrega el primer resultado; ↑ y ↓ recorren los resultados; Esc limpia la búsqueda o el carrito.
- **Doble Enter** (menos de 400 ms) abre el cobro.
- F4 vacía el carrito.
- **Doble Shift** abre descuentos y recargos.
- En el cobro: flechas para elegir el medio, Enter procesa.

## Recorrido y lo que se vio

### Alta y primer uso

- Nueve pasos: teléfono, datos, rubro (Almacén, Kiosco, Gastronomía, Indumentaria, Farmacia y otros) y demás. Después, una bienvenida con tres caminos: tutorial interactivo, videos u omitir.
- Aunque se elige Almacén, el catálogo arranca vacío y **sin categorías**. Como la categoría es obligatoria, para cargar el primer producto hay que crearla desde un modal.
- La bienvenida aparece encima del POS y le saca el foco al buscador: el primer escaneo se perdió.

### Alta de producto

- Formulario largo en cuatro secciones: Identificación, Precios (con IVA por defecto), Stock y Opciones avanzadas (proveedor, imágenes, vencimiento y estado).
- Sirve "Definir precio al cobrar": el POS pide el importe cada vez.
- No hay ganancia sobre costo (solo costo y precio, con un botón opcional). No admite varios códigos por producto.
- Al guardar con error se perdieron nombre y código; hubo que tipear de nuevo.

### Venta

- Pantalla en una columna: buscador, carrito, cliente y resumen apilados. En una pantalla de 639 px de alto, **el total y el botón de cobrar quedan abajo de todo** y hay que hacer scroll.
- Escanear dos veces suma cantidad (bien). Si se tipea el código y Enter antes de que termine la búsqueda, no agrega nada.
- Pesable: un modal pide "Cantidad (kg)" en decimales (0.25). No tiene teclado en gramos, atajos de ¼ o ½ kg ni venta por importe.
- Formatos sin criterio argentino: "0.25 kg", "1.8 kg", "kilogramo", "$4600.00".

### Cobro

- Modal con resumen a la izquierda y medios a la derecha: Efectivo, Tarjeta, Transferencia, QR y (solo si hay cliente elegido) Cuenta corriente. Tiene "Varios pagos".
- Efectivo: un campo con "Mínimo $ X" y el vuelto en verde. No hay billetes rápidos.
- Cuenta corriente: no muestra saldo, límite ni saldo después de la compra.
- Venta lista: ticket con ID hexadecimal (#59499E4B), total, vuelto y "¿Imprimir ticket?".

### Clientes y fiado

- Alta: nombre, teléfono (obligatorio), CUIT o DNI, condición de IVA, domicilio y provincia. **No hay límite de crédito ni plazo.**
- Cuenta: movimientos con un **ícono para borrarlos**, montos en "$4600.00" y el saldo pendiente en verde.
- Registrar pago: monto (con tope en la deuda, así que no admite saldo a favor), medio y descripción.

### Caja

- Una caja por usuario, abierta con monto inicial.
- El cierre muestra primero el resumen (ingresos por medio, apertura, efectivo recibido, ingresos y retiros manuales) y después pide el monto contado **con el esperado a la vista**: no es conteo ciego.
- Los retiros llevan monto y motivo libre, sin categoría.

### Compras e inventario

- La compra es de **un producto por vez**: no hay remito ni factura con varias líneas, no se elige proveedor y no hay pedidos.
- El ajuste de stock tiene aumentar o disminuir y nota libre, sin motivo tipificado.
- Movimientos: buena vista resumen (inicial, entradas, salidas y final) por rango de fechas.

### Precios

- "Ajustar precios por %": un porcentaje sobre todo, una categoría o un proveedor. **Sin vista previa, sin redondeo y sin etiquetas.** Tiene "Ver historial".

### Reportes

- "Ganancia estimada" descuenta el IVA del precio (con 17.175 de ventas y 12.300 de costo muestra 1.894, 13 %), así que asume responsable inscripto. Para un monotributista la ganancia real era 4.875 (28 %).
- Lo fiado cuenta como ingreso del período.
- En Ventas, "Acciones" permite **eliminar ventas seleccionadas**. Por venta: ver, imprimir o cancelar.
- Historial de caja: apertura, usuario, cierre, montos inicial y final, diferencia y estado.

## Qué conviene copiar

1. **Consultar precio** como botón del POS (modal con escáner) además del escaneo global.
2. **F1 con la lista de atajos** en un modal. Sumar **doble Enter** como alias de F12: es cómodo y no choca con lo nuestro.
3. **Interruptores de Sistema** con una línea que explica cada uno. Nuestro Ajustes > Funciones debería verse así.
4. **Motivo al quitar un ítem del carrito** (opcional, antirrobo).
5. **Redondeo de pesables** a $ 10, $ 50 o $ 100.
6. **Deuda del cliente en el ticket** de fiado (opcional).
7. **"Definir precio al cobrar"** por producto (además de F3 Varios).
8. **Listas de precios** (minorista, mayorista, por cliente).
9. **Catálogo online** público con pedido por WhatsApp (wa.me, sin bot).
10. **Balanza USB o serie** con Web Serial.
11. **Carga de factura por foto** (IA) que arma la recepción.
12. **Bienvenida con tutorial interactivo** y videos; elegir rubro y **precargar categorías**.
13. **Plantilla CSV descargable** en cada importación.
14. **Restablecer negocio**: borrar datos de prueba sin borrar usuarios ni configuración.
15. En Inventario, **"dinero en stock"** por producto. En Reportes, **"productos que más ganancia dejan"** al lado de los más vendidos.
16. Ícono de WhatsApp al lado del teléfono del cliente.

## Qué no copiar (y ya está mejor en el spec)

- POS en una columna con el total abajo: lo nuestro son dos paneles y el total fijo.
- Peso en kg con decimales: lo nuestro es el teclado de peso en gramos, con atajos y venta por importe.
- Borrar ventas y movimientos de cuenta: lo nuestro anula con contramovimiento y nunca borra.
- Cierre con el esperado a la vista: lo nuestro es conteo ciego.
- Compra de un producto por vez: lo nuestro es recepción por remito o pedido, con proveedor.
- Ajuste de precios sin vista previa: lo nuestro tiene vista previa, redondeo y etiquetas.
- Ganancia neta de IVA para todos: la nuestra depende de la condición fiscal del negocio.
- Fiado sin límite ni plazo.
- IDs hexadecimales de ticket: lo nuestro es numeración correlativa (004187).
- Requiere internet: nosotros vendemos sin conexión.
- Análisis de precios contra el mercado: necesita datos de miles de comercios; no se puede hacer con un solo local.

## Teclado

Cobrando también está pensado para teclado (doble Enter, doble Shift y flechas en el cobro), pero depende de gestos con tiempo (menos de 400 ms) que no se descubren solos. Mostrador mantiene teclado primero: teclas F visibles en la franja inferior, F1 con todo, y ningún flujo del mostrador que obligue a usar el mouse. Lo que se suma de Cobrando entra como atajo extra, no como reemplazo.
