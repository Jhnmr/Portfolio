# Portafolio · Daniel Argüello Martínez

Sitio estático publicado con GitHub Pages en https://jhnmr.github.io/Portfolio/.

Todo el contenido (textos en ES/EN, proyectos, experiencia, educación, certificados, enlaces, imágenes y colores)
vive en [`data/content.json`](data/content.json) y se edita desde el panel **`/admin`**.

## Panel de administración (`/admin`)

1. Crea un token *fine-grained* en https://github.com/settings/personal-access-tokens/new
   - **Repository access:** *Only select repositories* → `Portfolio` (y los repos privados que quieras importar).
   - **Permissions → Contents:** *Read and write*.
2. Abre https://jhnmr.github.io/Portfolio/admin/ y pega el token.
3. Edita, revisa con **Vista previa** y pulsa **Publicar**. Cada publicación es un commit en `main`;
   GitHub Pages tarda alrededor de un minuto en mostrarla.

El token solo se guarda en tu navegador y solo se envía a `api.github.com`.

### Proyectos

- **Públicos:** la página lee de la API de GitHub la descripción, los lenguajes, la fecha del último cambio y el README.
  Se ordenan solos por actualización (se puede fijar uno arriba).
- **Privados:** solo se muestra lo que escribas en el panel. Con "Traer README desde GitHub" puedes copiar el README
  como punto de partida; revísalo antes de publicar, porque todo lo que está en este repo es público.

### Datos sensibles

En los campos de archivo (CV y certificados) el botón **Subir y tapar datos** abre un editor donde marcas zonas
(cédula, firmas, teléfonos de referencias…) que se desenfocan o tapan **en tu navegador** antes de subir.
Los PDF se convierten a imágenes al taparlos, para que no quede texto oculto debajo.

## Estructura

```
index.html          estructura de la página (el contenido lo pinta js/main.js)
data/content.json   todo el contenido editable
js/                 main.js (render), github.js (API de GitHub), util.js
css/                estilos (claro y oscuro)
admin/              panel: formularios, publicación y editor para tapar datos
docs/               CV y certificados en PDF
img/                imágenes (las nuevas se guardan en img/uploads/ en WebP)
vendor/             pdf.js, jsPDF y DOMPurify (copias locales con sus licencias)
```

## Probar en local

```
python3 -m http.server 8000
# http://localhost:8000/ y http://localhost:8000/admin/
```

## Dominio propio (más adelante)

1. En *Settings → Pages → Custom domain* escribe el dominio; GitHub crea el archivo `CNAME`.
2. Configura el DNS según https://docs.github.com/pages/configuring-a-custom-domain-for-your-github-pages-site
3. En el panel, sección **General**, cambia la *URL pública del sitio*.
4. Actualiza las URL de `index.html` (canonical y og), `robots.txt` y `sitemap.xml`.

## Licencia

Código privado. Todos los derechos reservados: se puede ver como muestra de trabajo, pero no copiar ni usar sin permiso. Ver [LICENSE](LICENSE).
