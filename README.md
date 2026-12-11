# Noctty

Noctty es una app de apuntes universitarios por bloques (estilo Notion). Es rápida, privada y funciona **100 % en el navegador**: no tiene servidor ni base de datos remota, y su costo de hosting es **$0** en GitHub Pages.

Proyecto Software 2.

## Funcionalidades

- **Cuentas locales** con contraseñas hasheadas (SHA-256 + sal única vía `crypto.subtle`), perfil y avatar comprimido.
- **Dashboard** con tarjetas por color de categoría, filtros horizontales, favoritos, orden y contador de pendientes.
- **Editor por bloques**: texto, títulos (H1–H3), listas, listas numeradas, checklist, cita, callout, código, fórmula, tabla, imagen, YouTube y divisor.
- **Menú `/`** filtrable y navegable con teclado, y **atajos Markdown**: `#`, `##`, `###`, `-`, `1.`, `[]`, `>`, `!>`, ```` ``` ````, `$$`, `---`.
- **Barra flotante de formato**: negrita, cursiva, subrayado, tachado, código en línea, resaltado y enlaces.
- **Código** con resaltado de sintaxis (highlight.js, más de 25 lenguajes), botón *Copiar*, indentación automática y Tab.
- **Fórmulas LaTeX** renderizadas con KaTeX y vista previa en vivo.
- **Callouts** con 6 estilos: nota, definición, fórmula, importante, examen y tip.
- **Tablas editables**: agregar o quitar filas y columnas, activar encabezado y navegar con Tab.
- **Imágenes** comprimidas automáticamente con Canvas (WebP/JPEG), con editor no destructivo (escala, rotación y recorte en 4 lados), pegar desde el portapapeles y arrastrar y soltar.
- **YouTube** embebido con `youtube-nocookie.com`; en el PDF se convierte en un enlace limpio.
- **Contador** de palabras, bloques y tiempo de lectura.
- **Papelera** con restauración, "Deshacer" y borrado automático a los 30 días.
- **Plantillas académicas**: en blanco, apunte de clase, Método Cornell, resumen de parcial, informe de laboratorio y apunte de programación. También se puede **duplicar** un apunte.
- **Buscador global** (`Ctrl/⌘ + K`) que ignora acentos y resalta coincidencias.
- **Modo oscuro** (claro, oscuro o según el sistema), **Modo Zen** y guardado dual: autoguardado y `Ctrl/⌘ + S`.
- **Exportación a PDF A4** generada desde los datos, sin controles de interfaz y con las imágenes ya recortadas.
- **Copias de seguridad** `.json` (exportar e importar) y **medidor de almacenamiento** en *Ajustes › Datos y respaldo*.
- **PWA instalable** que funciona completamente sin conexión gracias a su service worker.
- Pegado enriquecido **sanitizado** con lista blanca, para proteger contra XSS.

## Estructura

```
index.html            Estructura de la app
manifest.json         Manifiesto PWA
sw.js                 Service worker (offline)
css/styles.css        Sistema de diseño propio (sin frameworks)
js/main.js            Arranque, navegación, atajos y PWA
js/store.js           localStorage (claves noctty_*), migraciones, cuota y backups
js/auth.js            Registro, login y migración de contraseñas
js/crypto.js          SHA-256 (Web Crypto + respaldo en JS)
js/ui.js              Toasts, modales, menús y utilidades
js/icons.js           Íconos Lucide embebidos (generado)
js/images.js          Compresión de imágenes con Canvas
js/dashboard.js       Dashboard, categorías, favoritos, papelera y plantillas
js/search.js          Buscador global
js/settings.js        Perfil, tema, almacenamiento y respaldos
js/templates.js       Plantillas académicas
js/editor/*.js        Editor: bloques, menú /, barra de formato, imágenes, PDF y sanitizado
vendor/               KaTeX, highlight.js, html2pdf.js y la fuente Inter (versiones fijas)
icons/                Íconos de la app
tools/build-icons.mjs Regenera js/icons.js desde lucide-static
```

## Datos y compatibilidad

Todo se guarda en `localStorage` con las mismas claves de la versión anterior: `noctty_users`, `noctty_notes`, `noctty_subjects`, `noctty_profile`, `noctty_active_user`, `noctty_auth` y `noctty_dark`. Se agregó una sola clave nueva, `noctty_schema`.

Al abrir la nueva versión, los datos antiguos se migran solos:

- Las contraseñas en texto plano se convierten en hash con sal. Cada usuario sigue entrando con su misma contraseña.
- Los apuntes y categorías existentes quedan asignados al primer usuario que inicie sesión. Desde entonces, cada usuario solo ve sus propios apuntes.
- Los bloques de código antiguos (que se guardaban como HTML) se convierten a texto plano.

La forma de cada apunte (`{ id, ownerId, subjectId, title, content: [{ id, type, text, data }], isFavorite, createdAt, updatedAt, deletedAt }`) se puede pasar directamente a una columna `JSONB` de PostgreSQL.

## Desarrollo local

La app usa módulos ES, así que hay que servirla por HTTP (abrir el archivo con doble clic no funciona):

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

## Despliegue

Haz push a `main` con GitHub Pages activado. No hay paso de compilación. El service worker sirve los archivos de la app con estrategia "red primero", así que cada deploy llega a los usuarios sin trámites. Si agregas o renombras archivos, actualiza la lista `PRECACHE` y sube `CACHE_VERSION` en `sw.js`.

Cuenta demo: `estudiante@unipamplona.edu.co` / `123` (también está el botón *Usar la cuenta demo* en el login).
