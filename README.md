# Inventario Eureka Clean

Demo web de inventario para computadora y celular. El inicio muestra el catálogo actual, las unidades en stock, los almacenes y los productos que requieren reposición.

## Cómo usar la demo

- **Inicio** permite consultar favoritos, cambios recientes y reposición. Elige una categoría o un almacén para filtrar las existencias. Puedes cambiar la medida del gráfico entre unidades y productos. La distribución por almacén muestra asignaciones a niveles. Un producto puede tener varias ubicaciones.
- **Productos** permite crear, editar o retirar un artículo. Alterna entre fotos y lista. Usa la estrella para elegir qué artículos aparecen en Inicio. La demo incluye nueve favoritos iniciales. Si no indicas un código al crear el producto, se asigna uno automáticamente. El retiro requiere dos confirmaciones y conserva el historial.
- **Búsqueda rápida** se abre con la lupa o con Ctrl + K. Busca por código o nombre, y pulsa Entrar para consultar el primer resultado.
- **Existencias** muestra una fila por producto. Puedes filtrar por categoría, ubicación o disponibilidad y descargar el resultado en CSV. El stock es global y se suma una sola vez por producto. El filtro de almacén identifica los productos ubicados allí y no calcula saldos locales.
- **Movimientos** registra entradas, salidas y conteos físicos individuales. Una entrada suma, una salida resta y un conteo sustituye el stock global por el total contado. Se admite cero en el conteo y hasta dos decimales. Se conserva el saldo anterior y el nuevo.
- **Almacenes** organiza empresas, almacenes, andamios y niveles. Guarda la estructura para aplicar los cambios. Cada andamio permite descargar un Excel de conteo con sus niveles y cantidades en blanco. El CSV cubre el almacén completo. Eliminar andamios o almacenes requiere confirmación y se puede deshacer antes de guardar.
- **Analítica e Inventarios anteriores** permiten revisar los cierres por período, empresa, almacén y producto. Los reportes descargan la vista filtrada en CSV. Un conteo de cero cuenta como realizado.
- **Configuración** permite cambiar de tema y restablecer los datos de la demo. El restablecimiento requiere escribir `RESTABLECER` y descarta los cambios locales de todas las pestañas. Vuelve a cargar las demás pestañas antes de editar.

## Borradores de almacén

Cada pestaña guarda un respaldo independiente en el navegador mientras haya espacio disponible. Al abrir Almacenes puedes recuperar una copia compatible, descargarla en JSON o consultar la estructura guardada. Si se guardó otra versión, la app bloquea la sobrescritura. El JSON sirve de referencia para revisar los cambios pendientes y no se importa automáticamente.

## Datos y alcance

El catálogo inicial contiene 2.278 productos y 2.176 fotos originales. Las cantidades, los responsables, las dos empresas y las ubicaciones son ficticios. Hay cuatro almacenes y doce andamios de tres niveles. Los inventarios cerrados de septiembre y octubre de 2026 contienen 2.278 registros cada uno y permanecen independientes de las ediciones actuales.

El inicio es automático con el usuario de demostración `demo` y contraseña `demo`. Los datos se guardan en el navegador bajo la misma clave de la versión anterior. Borrar los datos del sitio elimina los cambios. No hay autenticación real, sincronización entre equipos ni servidor de escritorio. No se incluye la base SQLite ni datos operativos.

## Desarrollo y pruebas

Sirve la raíz del proyecto con un servidor HTTP local, por ejemplo `python -m http.server 8080`, y abre [localhost](http://localhost:8080/). No se necesita compilación. En Vercel se utiliza el proyecto `inventario-hugo-demo-vercel`, preset Other, salida en la raíz. Las herramientas de prueba se excluyen con `.vercelignore`.

Ejecuta `npm ci` y `npm test` con Google Chrome instalado o define `CHROME_PATH` con la ruta del ejecutable Chromium. Las pruebas abren contextos aislados de Playwright, verifican el catálogo, el guardado y los históricos, simulan dos pestañas escribiendo a la vez y recorren las pantallas en móvil.

Las tipografías [Inter](assets/inter-license.txt) y [Manrope](assets/manrope-license.txt) se sirven localmente con sus licencias OFL.
