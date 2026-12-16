// Descripción de los formularios del panel. Cada sección edita una parte de data/content.json.
// Tipos de campo: text, textarea, url, color, number, select, bool, month, i18n, i18nTextarea,
// tags, image, file, markdown, list (de objetos o de valores), group, uiStrings, json.

const i18n = (label, extra = {}) => ({ type: 'i18n', label, ...extra });
const i18nArea = (label, extra = {}) => ({ type: 'i18nTextarea', label, ...extra });

const ICON_HELP = 'Clase de Font Awesome, por ejemplo "fab fa-github" o "fas fa-code". Busca íconos en fontawesome.com/icons.';

export const SECTIONS = [
    {
        id: 'general',
        title: 'General',
        icon: 'fas fa-id-card',
        description: 'Tu nombre, foto, favicon y datos básicos del sitio.',
        fields: [
            { path: 'site.name', type: 'text', label: 'Nombre completo' },
            { path: 'site.logoShort', type: 'text', label: 'Iniciales del logo' },
            { path: 'site.logoText', type: 'text', label: 'Texto junto al logo' },
            { path: 'site.photo', type: 'image', label: 'Foto de perfil', maxSize: 800 },
            { path: 'site.photoAlt', ...i18n('Descripción de la foto (accesibilidad)') },
            { path: 'site.favicon', type: 'image', label: 'Favicon (ícono de la pestaña)', maxSize: 256, keepFormat: true },
            { path: 'site.defaultLanguage', type: 'select', label: 'Idioma por defecto', options: [['es', 'Español'], ['en', 'English']] },
            { path: 'site.seoDescription', ...i18nArea('Descripción para Google y redes sociales') },
            { path: 'site.url', type: 'url', label: 'URL pública del sitio', help: 'Cámbiala cuando tengas dominio propio.' },
            { path: 'site.githubUser', type: 'text', label: 'Usuario de GitHub' },
            { path: 'site.sortProjectsByUpdate', type: 'bool', label: 'Ordenar proyectos por última actualización en GitHub' }
        ]
    },
    {
        id: 'theme',
        title: 'Colores y secciones',
        icon: 'fas fa-palette',
        description: 'Colores del sitio en modo claro y oscuro, y qué secciones se muestran.',
        fields: [
            { path: 'theme.primary', type: 'color', label: 'Color principal (modo claro)' },
            { path: 'theme.secondary', type: 'color', label: 'Color secundario (modo claro)' },
            { path: 'theme.accent', type: 'color', label: 'Color de acento (modo claro)' },
            { path: 'theme.darkPrimary', type: 'color', label: 'Color principal (modo oscuro)' },
            { path: 'theme.darkSecondary', type: 'color', label: 'Color secundario (modo oscuro)' },
            { path: 'theme.defaultMode', type: 'select', label: 'Tema por defecto', options: [['system', 'Según el dispositivo'], ['light', 'Claro'], ['dark', 'Oscuro']] },
            { path: 'sections.about', type: 'bool', label: 'Mostrar "Sobre mí"' },
            { path: 'sections.projects', type: 'bool', label: 'Mostrar "Proyectos"' },
            { path: 'sections.skills', type: 'bool', label: 'Mostrar "Habilidades"' },
            { path: 'sections.experience', type: 'bool', label: 'Mostrar "Experiencia"' },
            { path: 'sections.education', type: 'bool', label: 'Mostrar "Educación"' },
            { path: 'sections.certifications', type: 'bool', label: 'Mostrar "Certificados"' },
            { path: 'sections.faith', type: 'bool', label: 'Mostrar "Fe"' },
            { path: 'sections.contact', type: 'bool', label: 'Mostrar "Contacto"' }
        ]
    },
    {
        id: 'status',
        title: 'Estado actual',
        icon: 'fas fa-signal',
        description: 'La etiqueta que aparece arriba de tu nombre.',
        fields: [
            { path: 'status.enabled', type: 'bool', label: 'Mostrar estado' },
            { path: 'status.kind', type: 'select', label: 'Tipo (color del punto)', options: [['working', 'Trabajando (verde)'], ['available', 'Disponible (verde)'], ['studying', 'Estudiando (naranja)'], ['busy', 'No disponible (rojo)']] },
            { path: 'status.text', ...i18n('Texto del estado') }
        ]
    },
    {
        id: 'hero',
        title: 'Inicio y CV',
        icon: 'fas fa-home',
        description: 'Titular, frase y tu currículum en PDF.',
        fields: [
            { path: 'hero.title', ...i18n('Titular') },
            { path: 'hero.tagline', ...i18nArea('Frase debajo del titular') },
            { path: 'site.cv.es', type: 'file', label: 'CV en español (PDF)', accept: 'application/pdf', fixedPath: 'docs/cv-es.pdf', redact: true },
            { path: 'site.cv.en', type: 'file', label: 'CV en inglés (PDF)', accept: 'application/pdf', fixedPath: 'docs/cv-en.pdf', redact: true, help: 'Si no tienes versión en inglés, deja la misma ruta que el español.' }
        ]
    },
    {
        id: 'about',
        title: 'Sobre mí',
        icon: 'fas fa-user',
        fields: [
            { path: 'about.greeting', ...i18n('Saludo (antes de tu nombre)') },
            { path: 'about.paragraphs', type: 'list', label: 'Párrafos', addLabel: 'Agregar párrafo', item: { type: 'i18nTextarea' } },
            {
                path: 'about.stats', type: 'list', label: 'Cifras', addLabel: 'Agregar cifra',
                help: 'Valores automáticos: auto:projects, auto:languages, auto:years, auto:certifications. También puedes escribir un número fijo.',
                itemLabel: (x) => x?.label?.es || x?.value,
                fields: [
                    { key: 'value', type: 'text', label: 'Valor' },
                    { key: 'label', ...i18n('Etiqueta') },
                    { key: 'icon', type: 'text', label: 'Ícono', help: ICON_HELP }
                ],
                newItem: () => ({ value: '', label: { es: '', en: '' }, icon: 'fas fa-star' })
            }
        ]
    },
    {
        id: 'projects',
        title: 'Proyectos',
        icon: 'fas fa-code',
        description: 'Los proyectos públicos se sincronizan solos con GitHub. Los privados solo muestran lo que escribas aquí.',
        actions: ['importRepos'],
        fields: [
            {
                path: 'projects', type: 'list', label: 'Proyectos', addLabel: 'Agregar proyecto a mano',
                itemLabel: (x) => `${x?.title?.es || x?.repo || 'Proyecto'}${x?.visibility === 'private' ? ' 🔒' : ''}`,
                fields: [
                    { key: 'visibility', type: 'select', label: 'Visibilidad', options: [['public', 'Público: sincronizar con GitHub'], ['private', 'Privado: no mostrar código']] },
                    { key: 'repo', type: 'text', label: 'Nombre del repo en GitHub', help: 'Solo el nombre, por ejemplo "Store".' },
                    { key: 'title', ...i18n('Título') },
                    { key: 'description', ...i18nArea('Descripción', { help: 'Si la dejas vacía, se usa la descripción del repo en GitHub.' }) },
                    { key: 'image', type: 'image', label: 'Imagen', maxSize: 1400 },
                    { key: 'demo', type: 'url', label: 'Enlace a la demo' },
                    { key: 'tech', type: 'tags', label: 'Tecnologías', help: 'Separadas por coma. Los lenguajes de GitHub se agregan solos.' },
                    { key: 'status', type: 'select', label: 'Estado', options: [['completed', 'Terminado'], ['in-progress', 'En desarrollo']] },
                    { key: 'pinned', type: 'bool', label: 'Fijar al principio' },
                    { key: 'readme', type: 'markdown', label: 'README propio (Markdown)', help: 'Opcional en públicos (reemplaza el de GitHub). En privados es lo único que se muestra.', importReadme: true }
                ],
                newItem: () => ({ id: `p-${Date.now().toString(36)}`, visibility: 'public', repo: '', title: { es: '', en: '' }, description: { es: '', en: '' }, image: '', demo: '', tech: [], status: 'in-progress', pinned: false, readme: '' })
            }
        ]
    },
    {
        id: 'skills',
        title: 'Habilidades',
        icon: 'fas fa-tools',
        fields: [
            {
                path: 'skills.technical', type: 'list', label: 'Técnicas', addLabel: 'Agregar habilidad',
                itemLabel: (x) => x?.name,
                fields: [
                    { key: 'name', type: 'text', label: 'Nombre' },
                    { key: 'icon', type: 'text', label: 'Ícono', help: ICON_HELP },
                    { key: 'level', type: 'number', label: 'Nivel (0 a 100, 0 oculta la barra)', min: 0, max: 100 }
                ],
                newItem: () => ({ name: '', icon: 'fas fa-code', level: 50 })
            },
            { path: 'skills.tools', type: 'tags', label: 'Herramientas', help: 'Separadas por coma.' },
            {
                path: 'skills.soft', type: 'list', label: 'Blandas', addLabel: 'Agregar habilidad blanda',
                itemLabel: (x) => x?.name?.es,
                fields: [
                    { key: 'name', ...i18n('Nombre') },
                    { key: 'icon', type: 'text', label: 'Ícono', help: ICON_HELP }
                ],
                newItem: () => ({ name: { es: '', en: '' }, icon: 'fas fa-star' })
            },
            {
                path: 'skills.languages', type: 'list', label: 'Idiomas', addLabel: 'Agregar idioma',
                itemLabel: (x) => x?.name?.es,
                fields: [
                    { key: 'name', ...i18n('Idioma') },
                    { key: 'level', ...i18n('Nivel', { help: 'Por ejemplo "Intermedio (B1)".' }) },
                    { key: 'percent', type: 'number', label: 'Barra (0 a 100)', min: 0, max: 100 }
                ],
                newItem: () => ({ name: { es: '', en: '' }, level: { es: '', en: '' }, percent: 50 })
            }
        ]
    },
    {
        id: 'experience',
        title: 'Experiencia',
        icon: 'fas fa-briefcase',
        fields: [
            {
                path: 'experience', type: 'list', label: 'Trabajos', addLabel: 'Agregar experiencia',
                itemLabel: (x) => `${x?.company || 'Empresa'} · ${x?.role?.es || ''}`,
                fields: [
                    { key: 'company', type: 'text', label: 'Empresa' },
                    { key: 'companyUrl', type: 'url', label: 'Página de la empresa' },
                    { key: 'role', ...i18n('Puesto') },
                    { key: 'type', ...i18n('Tipo', { help: 'Tiempo completo, contrato, práctica…' }) },
                    { key: 'location', ...i18n('Ubicación') },
                    { key: 'start', type: 'month', label: 'Inicio' },
                    { key: 'end', type: 'month', label: 'Fin (vacío = actualmente)' },
                    { key: 'summary', ...i18nArea('Resumen') },
                    { key: 'bullets', type: 'list', label: 'Logros y tareas', addLabel: 'Agregar punto', item: { type: 'i18n' } },
                    { key: 'tech', type: 'tags', label: 'Herramientas y habilidades' }
                ],
                newItem: () => ({ company: '', companyUrl: '', role: { es: '', en: '' }, type: { es: '', en: '' }, location: { es: '', en: '' }, start: '', end: '', summary: { es: '', en: '' }, bullets: [], tech: [] })
            }
        ]
    },
    {
        id: 'education',
        title: 'Educación',
        icon: 'fas fa-graduation-cap',
        fields: [
            {
                path: 'education', type: 'list', label: 'Estudios', addLabel: 'Agregar estudio',
                itemLabel: (x) => x?.institution,
                fields: [
                    { key: 'institution', type: 'text', label: 'Institución' },
                    { key: 'url', type: 'url', label: 'Página de la institución' },
                    { key: 'degree', ...i18n('Título o carrera') },
                    { key: 'start', type: 'text', label: 'Año de inicio' },
                    { key: 'end', type: 'text', label: 'Año de fin (vacío = actualmente)' },
                    { key: 'details', type: 'list', label: 'Detalles', addLabel: 'Agregar detalle', item: { type: 'i18n' } }
                ],
                newItem: () => ({ institution: '', url: '', degree: { es: '', en: '' }, start: '', end: '', details: [] })
            }
        ]
    },
    {
        id: 'certifications',
        title: 'Certificados y títulos',
        icon: 'fas fa-certificate',
        description: 'Sube el PDF o la imagen. Usa "Subir y tapar datos" para desenfocar cédula, firmas u otros datos sensibles antes de publicarlo.',
        fields: [
            {
                path: 'certifications', type: 'list', label: 'Certificados', addLabel: 'Agregar certificado',
                itemLabel: (x) => x?.name?.es,
                fields: [
                    { key: 'name', ...i18n('Nombre') },
                    { key: 'issuer', type: 'text', label: 'Emitido por' },
                    { key: 'date', type: 'month', label: 'Fecha' },
                    { key: 'status', type: 'select', label: 'Estado', options: [['earned', 'Obtenido'], ['in-progress', 'En curso']] },
                    { key: 'url', type: 'url', label: 'Enlace de verificación' },
                    { key: 'file', type: 'file', label: 'Archivo (PDF o imagen)', accept: 'application/pdf,image/*', redact: true, folder: 'docs/certificados' },
                    { key: 'image', type: 'image', label: 'Miniatura', maxSize: 900, redact: true }
                ],
                newItem: () => ({ name: { es: '', en: '' }, issuer: '', date: '', status: 'earned', url: '', file: '', image: '' })
            }
        ]
    },
    {
        id: 'faith',
        title: 'Fe',
        icon: 'fas fa-heart',
        fields: [
            { path: 'faith.title', ...i18n('Título de la sección') },
            { path: 'faith.text', ...i18nArea('Texto') },
            {
                path: 'faith.links', type: 'list', label: 'Enlaces', addLabel: 'Agregar enlace',
                itemLabel: (x) => x?.label?.es || x?.url,
                fields: [
                    { key: 'label', ...i18n('Texto del enlace') },
                    { key: 'url', type: 'url', label: 'URL' },
                    { key: 'icon', type: 'text', label: 'Ícono', help: ICON_HELP }
                ],
                newItem: () => ({ label: { es: '', en: '' }, url: '', icon: 'fas fa-link' })
            }
        ]
    },
    {
        id: 'contact',
        title: 'Contacto',
        icon: 'fas fa-envelope',
        fields: [
            { path: 'contact.intro', ...i18nArea('Texto de introducción') },
            { path: 'contact.location', ...i18n('Ubicación') },
            {
                path: 'contact.items', type: 'list', label: 'Medios de contacto', addLabel: 'Agregar medio',
                itemLabel: (x) => `${x?.label || ''} · ${x?.value || ''}`,
                fields: [
                    { key: 'type', type: 'select', label: 'Tipo', options: [['email', 'Email'], ['whatsapp', 'WhatsApp'], ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['youtube', 'YouTube'], ['telegram', 'Telegram'], ['other', 'Otro']] },
                    { key: 'label', type: 'text', label: 'Nombre visible' },
                    { key: 'value', type: 'text', label: 'Dato visible' },
                    { key: 'url', type: 'url', label: 'Enlace', help: 'mailto:correo@… para email, https://wa.me/506… para WhatsApp.' },
                    { key: 'icon', type: 'text', label: 'Ícono', help: ICON_HELP },
                    { key: 'footer', type: 'bool', label: 'Mostrar como ícono en el inicio y el pie de página' }
                ],
                newItem: () => ({ type: 'other', label: '', value: '', url: '', icon: 'fas fa-link', footer: false })
            }
        ]
    },
    {
        id: 'ui',
        title: 'Textos de la interfaz',
        icon: 'fas fa-language',
        description: 'Menú, botones y etiquetas en español e inglés.',
        fields: [{ path: 'ui', type: 'uiStrings', label: 'Textos' }]
    },
    {
        id: 'json',
        title: 'JSON avanzado',
        icon: 'fas fa-file-code',
        description: 'Todo el contenido en un solo archivo. Útil para cambios masivos; si el JSON no es válido no se aplica.',
        fields: [{ path: '', type: 'json', label: 'content.json' }]
    }
];
