# Diseño de Sortify

Dirección elegida por el dueño del proyecto: **etiquetadora**, con tema claro y oscuro a elegir. Logo: **del desorden al orden**. Nombre: **Sortify** (antes Organizador IA; la carpeta de instalación y la de datos conservan el nombre antiguo para no perder ajustes ni historial).

Lectura del diseño: utilidad de escritorio de Windows, en español o inglés, para una persona que ordena cualquier carpeta (descargas, documentos, fotos, películas y series), con el lenguaje visual de una etiquetadora sobre un escritorio de oficina. Diales: ENERGÍA 2, RITMO 2, MOVIMIENTO 1.

## Idea

La app pone nombre y sitio a cada archivo. Eso es lo que hace una etiquetadora, así que la cinta de etiquetar es el motivo que se repite: cada categoría es una cinta de color con letras en relieve, y el nombre limpio de un archivo aparece junto a su cinta como una etiqueta recién impresa. Todo lo demás es tinta sobre papel gris.

## Color

| Nombre | Valor | Uso y motivo |
|---|---|---|
| Escritorio | `#E9ECEF` | Fondo. Gris frío para que las cintas de color destaquen y no parezca papel crema. |
| Papel | `#FBFCFC` | Listas, campos y hojas que se apoyan sobre el escritorio. |
| Tinta | `#15233A` | Texto y botón principal. Azul tinta de bolígrafo, el color de lo que escribe una persona. |
| Tinta 2 | `#4A5668` | Texto secundario (6,3:1 sobre el escritorio). |
| Tinta 3 | `#5E6A79` | Rutas y datos de apoyo (4,6:1 sobre el escritorio). |
| Línea | `#C9D0D6` | Separadores y bordes. |

Cintas (solo para categorías, nunca de adorno):

| Cinta | Valor | Categorías |
|---|---|---|
| Roja | `#C7352B` | Películas |
| Azul | `#1F5AA6` | Series |
| Verde | `#1E7A4C` | Anime |
| Amarilla | `#F2C230` (letras en tinta) | Documentales, shows |
| Negra | `#1E2228` | Todo lo demás |
| Blanca | `#FBFCFC` (letras en tinta) | Papelera y duplicados |

La cinta siempre lleva escrito el nombre de la categoría, así que el color nunca es la única pista. El amarillo es además el acento del logo: la tira que ya quedó recta.

### Modo oscuro

El mismo escritorio de noche: se invierte el papel y la tinta, y las cintas no cambian porque son objetos físicos (su tinta y la cinta blanca son fijas). Por defecto sigue el tema de Windows; en Ajustes y en la barra superior se puede fijar claro u oscuro.

| Nombre | Valor | Uso y motivo |
|---|---|---|
| Escritorio | `#161B22` | Fondo: azul pizarra, no negro puro, para que la cinta negra aún se distinga. |
| Papel | `#1E252E` | Listas, campos y hojas. |
| Tinta | `#E8ECF1` | Texto y botón principal (el botón principal pasa a ser claro con letras oscuras). |
| Tinta 2 | `#B0BAC6` | Texto secundario (7,9:1 sobre el papel). |
| Tinta 3 | `#97A2B0` | Rutas y datos de apoyo (6:1 sobre el papel). |
| Enlace y foco | `#7FB0EF` | 6,9:1 sobre el papel. |

La cinta negra y la pestaña negra llevan un canto claro de 1 px en oscuro para no fundirse con el fondo.

## Letra

- **Archivo Variable** (eje de anchura 62 a 125 %) para títulos y cintas. Los títulos van estrechos y gruesos, como rotulados; las cintas usan la misma familia aún más estrecha y en mayúsculas porque así imprime una etiquetadora.
- **Segoe UI Variable** (la del sistema) para el texto corrido: la app vive en Windows y se lee igual de nítida que el Explorador.
- **Consolas / Cascadia Mono** solo para nombres de archivo y rutas tal como vienen, para separar el nombre crudo del nombre limpio.

## Forma

- Radios: 3 px en cintas (plástico cortado), 6 px en botones y campos, 10 px en hojas de papel. Nada en forma de píldora.
- Sombra solo en lo que flota de verdad: el aviso emergente y la hoja de Ayuda.
- La Ayuda es una hoja que se abre sobre la ventana (se cierra con Escape, con «Entendido» o pulsando fuera). Lleva el texto que antes ocupaba la portada, los tres pasos reales y la leyenda de colores de las cintas, para que la portada quede en el título y el botón.

## Idioma

Español e inglés, a elegir en la barra superior (ES / EN) o en Ajustes. Por defecto, el del sistema. Las carpetas que se crean (Películas, Series, Documentos...) se llaman igual en los dos idiomas, para que cambiar el idioma nunca reordene una biblioteca ya ordenada.
- Sin franjas de color a la izquierda, sin degradados de fondo, sin brillos.

## Movimiento

Solo respuestas a lo que hace el usuario (hover, abrir un grupo, la barra de progreso) y un único momento al abrir la app: las etiquetas de ejemplo salen de la etiquetadora una tras otra, una sola vez. Con «reducir movimiento» activado no se anima nada.
