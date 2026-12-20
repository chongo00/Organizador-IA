# Sortify

(Antes se llamaba Organizador IA.) Programa de escritorio para Windows que ordena cualquier carpeta por sí mismo, en español o en inglés. Le das una carpeta y:

- **Carpeta de películas:** cada película va a su propia carpeta con su nombre y año (`Nosferatu (1922)/Nosferatu (1922).mkv`), con sus subtítulos y extras. Las sagas se juntan en una colección (`El Viaje (Colección)`).
- **Carpeta de series o anime:** cada serie queda con sus temporadas y los episodios renombrados (`Los Viajeros/Temporada 2/Los Viajeros - S02E05 - El puerto.mp4`), aunque los archivos solo tengan un número suelto (`Hunter x Hunter 03.mp4`, `11 los viajeros.mp4`, `Episodio (3).mp4`).
- **Carpeta ya ordenada:** se puede volver a ordenar cuando llegan archivos nuevos. Lo que ya estaba en su sitio no se renombra; lo nuevo entra en la carpeta que ya tenía su serie o película (la temporada 3 recién descargada va a `Temporada 3`, el subtítulo suelto va junto a su episodio) y una versión distinta de un episodio que ya existe queda como `(versión 2)`.
- **Episodios que faltan:** cada serie incompleta recibe `Faltan episodios.txt` con los episodios y temporadas que faltan (del 1 al último que tienes). Se actualiza en cada pasada y se borra solo cuando ya no falta nada. Se apaga en Ajustes.
- **Carpeta mixta:** primero agrupa cada película, serie o colección, y luego lo manda todo a carpetas por tipo: Películas, Series, Anime, Documentales, Videos, Música, Imágenes, Documentos, Libros, Comprimidos, Programas...

Mueve y renombra los archivos él mismo; no hace falta pegar ningún script. Antes de mover nada te muestra el plan, salvo que actives el modo automático en Ajustes.

## Sin internet y sin IA

El reconocimiento de nombres, temporadas, episodios, años, idiomas de subtítulos, duplicados y basura (`Thumbs.db`, `desktop.ini`) funciona sin conexión.

## IA opcional

En **Ajustes** pegas una clave y la app reconoce de qué proveedor es:

| Proveedor | Clave | Modelo por defecto |
| --- | --- | --- |
| Google Gemini | `AIza…` | gemini-2.5-flash |
| Claude (Anthropic) | `sk-ant-…` | claude-opus-5-5 |
| NVIDIA | `nvapi-…` | meta/llama-3.3-70b-instruct |
| IA local (Ollama, LM Studio) | no necesita | llama3.1 |

La IA solo revisa títulos difíciles (nombres raros, años, sagas, si algo es anime o documental). Solo recibe nombres de archivo, nunca su contenido. Si falla, se ordena igual sin ella. Las claves se guardan cifradas con tu usuario de Windows.

## Si algo sale mal, se arregla solo

- Archivo abierto en otro programa: espera y reintenta.
- Archivo de solo lectura: le quita el atributo.
- Ya existe un archivo con ese nombre: no pisa nada; agrega `(2)`, o lo aparta en `Duplicados` si es una copia idéntica.
- Ruta demasiado larga: acorta el nombre.
- Mover entre discos: copia, verifica y borra el original.
- Cadenas y ciclos de nombres (A pasa a llamarse B y B pasa a llamarse A): se resuelven sin dejar ningún archivo con un nombre provisional.

Cada organización queda en el **Historial** y se puede deshacer, incluso después de cerrar el programa.

## Desarrollo

```powershell
npm install
npm run dev        # interfaz en el navegador con datos de ejemplo
npm start          # app de escritorio
npm test           # pruebas del motor
npm run dist       # instalador en release/
```

- `src/engine`: motor (lectura de carpetas, reconocimiento de nombres, plan, ejecución con deshacer e IA).
- `src/renderer`: interfaz en React.
- `electron`: proceso principal y puente seguro con la interfaz.
- `scripts/dry-run.ts`: muestra el plan de una carpeta sin mover nada.
