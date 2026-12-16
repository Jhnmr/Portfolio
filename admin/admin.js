// Panel de administración del portafolio.
// Lee y escribe data/content.json y los archivos subidos directamente en el repo,
// usando la API de GitHub con un token personal del dueño. No hay servidor propio.

import { SECTIONS } from './schema.js';
import { esc, slugify } from '../js/util.js';
import { fetchReadmeMarkdown } from '../js/github.js';
import { openRedactor } from './redact.js';

const API = 'https://api.github.com';
const CONTENT_PATH = 'data/content.json';
const DRAFT_KEY = 'portfolio-admin-draft';
const TOKEN_KEY = 'portfolio-admin-token';

const state = {
    token: '',
    user: null,
    owner: '',
    repo: '',
    branch: 'main',
    original: null,      // contenido publicado (texto JSON)
    originalSha: '',
    draft: null,         // contenido en edición (objeto)
    pending: new Map(),  // ruta -> { blob, dataUrl, name }
    section: 'general'
};

const $ = (sel, root = document) => root.querySelector(sel);

// ========================================
// API DE GITHUB
// ========================================

async function gh(path, { method = 'GET', body, accept = 'application/vnd.github+json', raw = false } = {}) {
    const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
        method,
        cache: 'no-store',
        headers: {
            Accept: accept,
            Authorization: `Bearer ${state.token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) {
        let message = `${res.status}`;
        try { message = (await res.json()).message || message; } catch { /* sin cuerpo */ }
        const err = new Error(friendlyError(res.status, message));
        err.status = res.status;
        throw err;
    }
    if (res.status === 204) return null;
    return raw ? res.text() : res.json();
}

const TOKEN_HELP = 'En GitHub ve a Settings → Developer settings → Fine-grained tokens, abre tu token, '
    + 'y en "Repository permissions" pon "Contents" en "Read and write". Guarda los cambios: el token sigue siendo el mismo, '
    + 'así que solo vuelve a intentarlo aquí.';

function friendlyError(status, message) {
    if (status === 401) return 'El token no es válido o ya venció. Crea uno nuevo y vuelve a entrar.';
    if (status === 403 && /not accessible by personal access token/i.test(message)) {
        return `Tu token no tiene permiso para guardar cambios en el repositorio. ${TOKEN_HELP}`;
    }
    if (status === 404) return `GitHub no encontró el recurso (${message}). Revisa que el token tenga acceso al repositorio ${state.owner}/${state.repo}.`;
    if (status === 403 && /rate limit/i.test(message)) return 'GitHub limitó las peticiones por un rato. Espera unos minutos e inténtalo de nuevo.';
    return `GitHub: ${message}`;
}

/**
 * Comprueba que el token puede escribir. Crea un blob vacío que no se usa en ningún commit
 * (GitHub lo descarta solo), porque la API no dice qué permisos tiene un token fine-grained.
 */
async function checkWriteAccess() {
    await gh(repoPath('/git/blobs'), { method: 'POST', body: { content: '', encoding: 'utf-8' } });
}

function repoPath(suffix = '') {
    return `/repos/${state.owner}/${state.repo}${suffix}`;
}

async function loadRemoteContent() {
    // Una sola petición: la respuesta trae el archivo en base64. Pedir la misma URL dos veces con
    // distinto Accept hacía que el navegador devolviera la respuesta en caché equivocada.
    const meta = await gh(repoPath(`/contents/${CONTENT_PATH}?ref=${encodeURIComponent(state.branch)}&t=${Date.now()}`));
    const bytes = Uint8Array.from(atob(String(meta.content || '').replace(/\s/g, '')), (c) => c.charCodeAt(0));
    const text = new TextDecoder('utf-8').decode(bytes);
    return { sha: meta.sha, text };
}

/** Comprueba que el objeto parece realmente el contenido del portafolio y no otra cosa. */
function assertValidContent(content) {
    const required = ['site', 'hero', 'ui', 'contact'];
    const missing = required.filter((key) => !content || typeof content[key] !== 'object');
    if (missing.length || !content.site?.name) {
        throw new Error(`El contenido no es válido (faltan: ${missing.join(', ') || 'site.name'}). No se publicó nada. Recarga el panel e inténtalo de nuevo.`);
    }
}

/** Rutas de archivos del repo que el contenido usa (img/…, docs/…). */
function localFileRefs(content) {
    return [...usedPaths(content)].filter((v) => /^(img|docs)\/[^\s]+\.[a-z0-9]{2,5}$/i.test(v));
}

function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

/** Publica content.json y todos los archivos pendientes en un solo commit. */
async function publish(message) {
    const remote = await gh(repoPath(`/contents/${CONTENT_PATH}?ref=${encodeURIComponent(state.branch)}`));
    if (remote.sha !== state.originalSha) {
        const ok = confirm('El contenido cambió en GitHub desde que abriste el panel (quizás desde otra pestaña). ¿Publicar de todas formas y reemplazarlo?');
        if (!ok) throw new Error('Publicación cancelada.');
    }
    assertValidContent(state.draft);
    const ref = await gh(repoPath(`/git/ref/heads/${encodeURIComponent(state.branch)}`));
    const headSha = ref.object.sha;
    const headCommit = await gh(repoPath(`/git/commits/${headSha}`));

    // Cada archivo que el contenido usa debe existir en el repo o estar subido en esta sesión.
    const headTree = await gh(repoPath(`/git/trees/${headCommit.tree.sha}?recursive=1`));
    const inRepo = new Set((headTree.tree || []).map((t) => t.path));
    const missing = localFileRefs(state.draft).filter((p) => !inRepo.has(p) && !state.pending.has(p));
    if (missing.length && !headTree.truncated) {
        throw new Error(`Estos archivos no están en el repositorio ni subidos en esta sesión: ${missing.join(', ')}. `
            + 'Vuelve a subirlos (pasa si recargaste la página después de subirlos) y publica de nuevo.');
    }

    const tree = [];
    const used = usedPaths(state.draft);
    for (const [path, file] of state.pending) {
        if (!used.has(path)) continue; // archivo subido y después reemplazado: no se publica
        const blob = await gh(repoPath('/git/blobs'), { method: 'POST', body: { content: await blobToBase64(file.blob), encoding: 'base64' } });
        tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    state.draft.meta = { ...(state.draft.meta || {}), updatedAt: new Date().toISOString().slice(0, 10) };
    const json = `${JSON.stringify(state.draft, null, 2)}\n`;
    tree.push({ path: CONTENT_PATH, mode: '100644', type: 'blob', content: json });

    const newTree = await gh(repoPath('/git/trees'), { method: 'POST', body: { base_tree: headCommit.tree.sha, tree } });
    const commit = await gh(repoPath('/git/commits'), { method: 'POST', body: { message, tree: newTree.sha, parents: [headSha] } });
    await gh(repoPath(`/git/refs/heads/${encodeURIComponent(state.branch)}`), { method: 'PATCH', body: { sha: commit.sha } });

    state.pending.clear();
    state.original = json;
    const fresh = await gh(repoPath(`/contents/${CONTENT_PATH}?ref=${commit.sha}`));
    state.originalSha = fresh.sha;
    localStorage.removeItem(DRAFT_KEY);
    return commit;
}

function usedPaths(obj, set = new Set()) {
    if (typeof obj === 'string') set.add(obj);
    else if (Array.isArray(obj)) obj.forEach((x) => usedPaths(x, set));
    else if (obj && typeof obj === 'object') Object.values(obj).forEach((x) => usedPaths(x, set));
    return set;
}

// ========================================
// UTILIDADES DE DATOS
// ========================================

function getPath(obj, path) {
    if (!path) return obj;
    return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

function setPath(obj, path, value) {
    const keys = path.split('.');
    let target = obj;
    keys.slice(0, -1).forEach((key) => {
        if (target[key] == null || typeof target[key] !== 'object') target[key] = {};
        target = target[key];
    });
    target[keys[keys.length - 1]] = value;
}

let saveTimer;
function changed() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ base: state.originalSha, draft: state.draft })); } catch { /* lleno */ }
        sendPreview();
    }, 350);
    updateDirty();
}

function isDirty() {
    return state.pending.size > 0 || `${JSON.stringify(state.draft, null, 2)}\n` !== state.original;
}

function updateDirty() {
    const dirty = isDirty();
    $('#publish').disabled = !dirty;
    $('#discard').disabled = !dirty;
    $('#dirty-badge').hidden = !dirty;
    $('#dirty-badge').textContent = state.pending.size
        ? `Cambios sin publicar · ${state.pending.size} archivo(s)`
        : 'Cambios sin publicar';
}

function toast(message, kind = 'info', timeout = 5000) {
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.innerHTML = message;
    el.title = 'Clic para cerrar';
    el.addEventListener('click', (e) => { if (!e.target.closest('a')) el.remove(); });
    $('#toasts').appendChild(el);
    if (timeout) setTimeout(() => el.remove(), timeout);
    return el;
}

// ========================================
// ARCHIVOS: imágenes y PDFs
// ========================================

async function resizeImage(file, maxSize, keepFormat) {
    if (keepFormat || file.type === 'image/svg+xml' || file.type === 'image/gif' || /\.ico$/i.test(file.name)) {
        return { blob: file, ext: (file.name.split('.').pop() || 'png').toLowerCase() };
    }
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
    return { blob, ext: 'webp' };
}

function readDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

function pickFile(accept) {
    return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept || '*/*';
        input.onchange = () => resolve(input.files[0] || null);
        input.click();
    });
}

/** Sube (a la lista de pendientes) un archivo para un campo image o file. Devuelve la ruta nueva. */
async function stageUpload(field, withRedact) {
    const accept = field.type === 'image' ? 'image/*' : (field.accept || 'application/pdf');
    let file = await pickFile(accept);
    if (!file) return null;
    if (file.size > 25 * 1024 * 1024) {
        toast('El archivo pesa más de 25 MB. Comprímelo antes de subirlo.', 'error');
        return null;
    }
    let blob = file;
    let ext = (file.name.split('.').pop() || 'bin').toLowerCase();
    if (withRedact) {
        const result = await openRedactor(file);
        if (!result) return null;
        blob = result.blob;
        ext = result.ext;
        file = new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${ext}`, { type: result.type });
    }
    if (field.type === 'image' && !/pdf/.test(file.type)) {
        const resized = await resizeImage(file, field.maxSize || 1400, field.keepFormat);
        blob = resized.blob;
        ext = resized.ext;
    }
    const base = slugify(file.name.replace(/\.[^.]+$/, ''));
    const stamp = Date.now().toString(36);
    let path;
    if (field.fixedPath && ext === 'pdf') path = field.fixedPath;
    else if (field.type === 'image') path = `img/uploads/${base}-${stamp}.${ext}`;
    else path = `${field.folder || 'docs'}/${base}-${stamp}.${ext}`;
    const previous = state.pending.get(path);
    if (previous?.objectUrl) URL.revokeObjectURL(previous.objectUrl);
    state.pending.set(path, { blob, dataUrl: await readDataUrl(blob), objectUrl: URL.createObjectURL(blob), name: file.name });
    return path;
}

function previewSrc(path) {
    if (!path) return '';
    if (state.pending.has(path)) return state.pending.get(path).objectUrl;
    return /^https?:/.test(path) ? path : `../${path}`;
}

// ========================================
// FORMULARIOS
// ========================================

let uid = 0;
const nextId = () => `f${++uid}`;

function helpHtml(field) {
    return field.help ? `<small class="help">${esc(field.help)}</small>` : '';
}

/**
 * Crea el control para un campo. get/set leen y escriben el valor en el borrador.
 * rerender vuelve a dibujar la sección (para cambios de estructura).
 */
function control(field, get, set, rerender) {
    const id = nextId();
    const wrap = document.createElement('div');
    wrap.className = `field field-${field.type}`;
    const label = field.label ? `<label for="${id}">${esc(field.label)}</label>` : '';
    const value = get();

    switch (field.type) {
        case 'text':
        case 'url':
        case 'month':
        case 'number': {
            const type = { text: 'text', url: 'url', month: 'month', number: 'number' }[field.type];
            wrap.innerHTML = `${label}<input id="${id}" type="${type}" ${field.min != null ? `min="${field.min}"` : ''} ${field.max != null ? `max="${field.max}"` : ''} ${field.type === 'url' ? 'placeholder="https://…"' : ''} ${field.type === 'month' ? 'placeholder="AAAA-MM"' : ''}>${helpHtml(field)}`;
            const input = wrap.querySelector('input');
            input.value = value ?? '';
            input.addEventListener('input', () => {
                set(field.type === 'number' ? (input.value === '' ? 0 : Number(input.value)) : input.value);
                changed();
            });
            break;
        }
        case 'textarea': {
            wrap.innerHTML = `${label}<textarea id="${id}" rows="4"></textarea>${helpHtml(field)}`;
            const ta = wrap.querySelector('textarea');
            ta.value = value ?? '';
            ta.addEventListener('input', () => { set(ta.value); changed(); });
            break;
        }
        case 'color': {
            wrap.innerHTML = `${label}<div class="color-row"><input id="${id}" type="color"><input type="text" class="color-hex" maxlength="7" aria-label="Código hexadecimal"></div>${helpHtml(field)}`;
            const [picker, hex] = wrap.querySelectorAll('input');
            picker.value = /^#[0-9a-f]{6}$/i.test(value) ? value : '#6366f1';
            hex.value = value || '';
            picker.addEventListener('input', () => { hex.value = picker.value; set(picker.value); changed(); });
            hex.addEventListener('input', () => {
                if (/^#[0-9a-f]{6}$/i.test(hex.value)) { picker.value = hex.value; set(hex.value); changed(); }
            });
            break;
        }
        case 'bool': {
            wrap.innerHTML = `<label class="switch"><input id="${id}" type="checkbox"><span>${esc(field.label)}</span></label>${helpHtml(field)}`;
            const cb = wrap.querySelector('input');
            cb.checked = value == null ? Boolean(field.path?.startsWith('sections.')) : Boolean(value);
            cb.addEventListener('change', () => { set(cb.checked); changed(); });
            break;
        }
        case 'select': {
            const opts = field.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
            wrap.innerHTML = `${label}<select id="${id}">${opts}</select>${helpHtml(field)}`;
            const sel = wrap.querySelector('select');
            sel.value = value ?? field.options[0][0];
            sel.addEventListener('change', () => { set(sel.value); changed(); if (field.rerender) rerender(); });
            break;
        }
        case 'i18n':
        case 'i18nTextarea': {
            const area = field.type === 'i18nTextarea';
            const tag = (lang) => area
                ? `<textarea data-lang="${lang}" rows="3" aria-label="${esc(field.label || '')} (${lang})"></textarea>`
                : `<input type="text" data-lang="${lang}" aria-label="${esc(field.label || '')} (${lang})">`;
            wrap.innerHTML = `${field.label ? `<span class="label">${esc(field.label)}</span>` : ''}
                <div class="i18n">
                    <div class="i18n-row"><span class="lang-tag">ES</span>${tag('es')}</div>
                    <div class="i18n-row"><span class="lang-tag">EN</span>${tag('en')}</div>
                </div>${helpHtml(field)}`;
            wrap.querySelectorAll('[data-lang]').forEach((input) => {
                const lang = input.dataset.lang;
                input.value = (value && typeof value === 'object' ? value[lang] : (lang === 'es' ? value : '')) || '';
                input.addEventListener('input', () => {
                    const current = get();
                    const next = current && typeof current === 'object' ? { ...current } : { es: current || '', en: '' };
                    next[lang] = input.value;
                    set(next);
                    changed();
                });
            });
            break;
        }
        case 'tags': {
            wrap.innerHTML = `${label}<input id="${id}" type="text" placeholder="Separadas por coma">${helpHtml(field)}`;
            const input = wrap.querySelector('input');
            input.value = (value || []).join(', ');
            input.addEventListener('input', () => {
                set(input.value.split(',').map((x) => x.trim()).filter(Boolean));
                changed();
            });
            break;
        }
        case 'markdown': {
            wrap.innerHTML = `${label}<textarea id="${id}" rows="8" class="mono" placeholder="# Mi proyecto&#10;&#10;Descripción, capturas, cómo usarlo…"></textarea>
                ${field.importReadme ? '<button type="button" class="btn ghost small" data-act="import-readme"><i class="fab fa-github"></i> Traer README desde GitHub</button>' : ''}
                ${helpHtml(field)}`;
            const ta = wrap.querySelector('textarea');
            ta.value = value || '';
            ta.addEventListener('input', () => { set(ta.value); changed(); });
            wrap.querySelector('[data-act="import-readme"]')?.addEventListener('click', async (e) => {
                const project = field.context?.();
                if (!project?.repo) { toast('Primero escribe el nombre del repo.', 'error'); return; }
                e.currentTarget.disabled = true;
                try {
                    const md = await fetchReadmeMarkdown(state.owner, project.repo, { token: state.token });
                    ta.value = md;
                    set(md);
                    changed();
                    toast('README importado. Revísalo: todo lo que quede aquí será público.', 'success');
                } catch (err) {
                    toast(esc(err.message), 'error');
                } finally {
                    e.currentTarget.disabled = false;
                }
            });
            break;
        }
        case 'image':
        case 'file': {
            const render = () => {
                const v = get();
                const pending = state.pending.has(v);
                const isImage = field.type === 'image' || /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(v || '');
                wrap.innerHTML = `${field.label ? `<span class="label">${esc(field.label)}</span>` : ''}
                    <div class="upload">
                        <div class="upload-preview">${v
                            ? (isImage ? `<img src="${esc(previewSrc(v))}" alt="">` : `<a href="${esc(previewSrc(v))}" target="_blank" rel="noopener"><i class="fas fa-file-pdf"></i> Ver archivo</a>`)
                            : '<span class="muted">Sin archivo</span>'}</div>
                        <div class="upload-info">
                            <input type="text" class="upload-path" aria-label="Ruta del archivo" value="${esc(v || '')}" placeholder="ruta/al/archivo o https://…">
                            ${pending ? '<span class="badge-pending">Pendiente de publicar</span>' : ''}
                            <div class="upload-buttons">
                                <button type="button" class="btn ghost small" data-act="upload"><i class="fas fa-upload"></i> ${v ? 'Reemplazar' : 'Subir'}</button>
                                ${field.redact ? '<button type="button" class="btn ghost small" data-act="redact"><i class="fas fa-eye-slash"></i> Subir y tapar datos</button>' : ''}
                                ${v ? '<button type="button" class="btn ghost small danger" data-act="clear"><i class="fas fa-times"></i> Quitar</button>' : ''}
                            </div>
                        </div>
                    </div>${helpHtml(field)}`;
                wrap.querySelector('.upload-path').addEventListener('change', (e) => { set(e.target.value.trim()); changed(); render(); });
                const handle = async (withRedact) => {
                    try {
                        const path = await stageUpload(field, withRedact);
                        if (path) { set(path); changed(); render(); }
                    } catch (err) {
                        toast(`No se pudo preparar el archivo: ${esc(err.message)}`, 'error');
                    }
                };
                wrap.querySelector('[data-act="upload"]').addEventListener('click', () => handle(false));
                wrap.querySelector('[data-act="redact"]')?.addEventListener('click', () => handle(true));
                wrap.querySelector('[data-act="clear"]')?.addEventListener('click', () => { set(''); changed(); render(); });
            };
            render();
            break;
        }
        case 'list': {
            renderList(wrap, field, get, set, rerender);
            break;
        }
        case 'uiStrings': {
            const ui = value || { es: {}, en: {} };
            const keys = [...new Set([...Object.keys(ui.es || {}), ...Object.keys(ui.en || {})])];
            wrap.innerHTML = '<div class="ui-strings"></div>';
            const box = wrap.querySelector('.ui-strings');
            keys.forEach((key) => {
                const sub = control({ type: 'i18n', label: key },
                    () => ({ es: get()?.es?.[key] || '', en: get()?.en?.[key] || '' }),
                    (v) => {
                        const current = get() || { es: {}, en: {} };
                        current.es = { ...(current.es || {}), [key]: v.es };
                        current.en = { ...(current.en || {}), [key]: v.en };
                        set(current);
                    }, rerender);
                box.appendChild(sub);
            });
            break;
        }
        case 'json': {
            wrap.innerHTML = `${label}<textarea id="${id}" rows="30" class="mono" spellcheck="false"></textarea>
                <div class="row"><button type="button" class="btn primary small" data-act="apply-json">Aplicar JSON</button><span class="json-status muted"></span></div>`;
            const ta = wrap.querySelector('textarea');
            ta.value = JSON.stringify(state.draft, null, 2);
            wrap.querySelector('[data-act="apply-json"]').addEventListener('click', () => {
                try {
                    const parsed = JSON.parse(ta.value);
                    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Debe ser un objeto.');
                    assertValidContent(parsed);
                    state.draft = parsed;
                    changed();
                    wrap.querySelector('.json-status').textContent = 'Aplicado.';
                } catch (err) {
                    wrap.querySelector('.json-status').textContent = `JSON no válido: ${err.message}`;
                }
            });
            break;
        }
        default:
            wrap.textContent = `Tipo de campo desconocido: ${field.type}`;
    }
    return wrap;
}

function renderList(wrap, field, get, set, rerender) {
    const items = Array.isArray(get()) ? get() : [];
    const objectItems = Boolean(field.fields);
    wrap.innerHTML = `<div class="list-head"><span class="label">${esc(field.label || '')}</span><span class="muted">${items.length}</span></div>${helpHtml(field)}<div class="list-items"></div>
        <button type="button" class="btn ghost small" data-act="add"><i class="fas fa-plus"></i> ${esc(field.addLabel || 'Agregar')}</button>`;
    const box = wrap.querySelector('.list-items');

    items.forEach((item, index) => {
        const card = document.createElement(objectItems ? 'details' : 'div');
        card.className = objectItems ? 'list-card' : 'list-row';
        if (objectItems) {
            const title = field.itemLabel ? field.itemLabel(item) : `#${index + 1}`;
            card.innerHTML = `<summary><span class="item-title">${esc(title || `#${index + 1}`)}</span><span class="item-tools"></span></summary><div class="item-body"></div>`;
            if (wrap.dataset.open === String(index) || listOpenState.get(field) === index) card.open = true;
            card.addEventListener('toggle', () => { if (card.open) listOpenState.set(field, index); });
            const body = card.querySelector('.item-body');
            field.fields.forEach((sub) => {
                const subField = { ...sub };
                if (sub.type === 'markdown') subField.context = () => get()[index];
                body.appendChild(control(subField,
                    () => get()[index]?.[sub.key],
                    (v) => {
                        get()[index][sub.key] = v;
                        const titleEl = card.querySelector('.item-title');
                        if (titleEl && field.itemLabel) titleEl.textContent = field.itemLabel(get()[index]) || `#${index + 1}`;
                    },
                    rerender));
            });
        } else {
            card.innerHTML = '<div class="item-body"></div><span class="item-tools"></span>';
            card.querySelector('.item-body').appendChild(control({ ...field.item, label: '' },
                () => get()[index],
                (v) => { get()[index] = v; },
                rerender));
        }
        const tools = card.querySelector('.item-tools');
        tools.innerHTML = `
            <button type="button" class="icon-btn" data-act="up" title="Subir" aria-label="Subir" ${index === 0 ? 'disabled' : ''}><i class="fas fa-arrow-up"></i></button>
            <button type="button" class="icon-btn" data-act="down" title="Bajar" aria-label="Bajar" ${index === items.length - 1 ? 'disabled' : ''}><i class="fas fa-arrow-down"></i></button>
            <button type="button" class="icon-btn danger" data-act="remove" title="Eliminar" aria-label="Eliminar"><i class="fas fa-trash"></i></button>`;
        tools.addEventListener('click', (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;
            e.preventDefault();
            const list = get();
            if (btn.dataset.act === 'remove') {
                if (!confirm('¿Eliminar este elemento?')) return;
                list.splice(index, 1);
            } else {
                const to = btn.dataset.act === 'up' ? index - 1 : index + 1;
                [list[index], list[to]] = [list[to], list[index]];
                listOpenState.set(field, to);
            }
            changed();
            rerender();
        });
        box.appendChild(card);
    });

    wrap.querySelector('[data-act="add"]').addEventListener('click', () => {
        const list = Array.isArray(get()) ? get() : [];
        const fresh = field.newItem ? field.newItem() : (field.item?.type?.startsWith('i18n') ? { es: '', en: '' } : '');
        list.push(fresh);
        set(list);
        listOpenState.set(field, list.length - 1);
        changed();
        rerender();
    });
}

const listOpenState = new WeakMap();

function renderSection() {
    const section = SECTIONS.find((s) => s.id === state.section) || SECTIONS[0];
    const main = $('#editor');
    const scroll = main.scrollTop;
    main.innerHTML = `<header class="editor-head">
            <h1><i class="${esc(section.icon)}"></i> ${esc(section.title)}</h1>
            ${section.description ? `<p class="muted">${esc(section.description)}</p>` : ''}
            <div class="section-actions"></div>
        </header><div class="fields"></div>`;
    const fields = main.querySelector('.fields');
    section.fields.forEach((field) => {
        fields.appendChild(control(field,
            () => getPath(state.draft, field.path),
            (v) => (field.path ? setPath(state.draft, field.path, v) : (state.draft = v)),
            renderSection));
    });
    if (section.actions?.includes('importRepos')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn primary small';
        btn.innerHTML = '<i class="fab fa-github"></i> Importar repos de GitHub';
        btn.addEventListener('click', openRepoImporter);
        main.querySelector('.section-actions').appendChild(btn);
    }
    document.querySelectorAll('.nav-section').forEach((a) => a.classList.toggle('active', a.dataset.section === section.id));
    main.scrollTop = scroll;
}

// ========================================
// IMPORTAR REPOS (públicos y privados)
// ========================================

async function openRepoImporter() {
    const dialog = $('#repo-dialog');
    const list = $('#repo-list');
    list.innerHTML = '<p class="muted"><i class="fas fa-spinner fa-spin"></i> Cargando tus repositorios…</p>';
    dialog.showModal();
    try {
        const repos = [];
        for (let page = 1; page <= 5; page++) {
            const batch = await gh(`/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner`);
            repos.push(...batch);
            if (batch.length < 100) break;
        }
        const existing = new Set((state.draft.projects || []).map((p) => String(p.repo).toLowerCase()));
        list.innerHTML = repos.map((r) => `
            <label class="repo-item">
                <input type="checkbox" value="${esc(r.name)}" ${existing.has(r.name.toLowerCase()) ? 'disabled checked' : ''}>
                <span><strong>${esc(r.name)}</strong> ${r.private ? '<span class="badge-private">🔒 Privado</span>' : ''}
                <small class="muted">${esc(r.description || '')} ${r.language ? `· ${esc(r.language)}` : ''}</small></span>
            </label>`).join('') || '<p class="muted">No se encontraron repositorios. Revisa que el token tenga acceso a ellos.</p>';
        $('#repo-import').onclick = async () => {
            const chosen = [...list.querySelectorAll('input:checked:not(:disabled)')].map((i) => repos.find((r) => r.name === i.value));
            for (const r of chosen) {
                const project = {
                    id: `${slugify(r.name)}-${Date.now().toString(36)}`,
                    visibility: r.private ? 'private' : 'public',
                    repo: r.name,
                    title: { es: r.name, en: r.name },
                    description: { es: r.description || '', en: r.description || '' },
                    image: '',
                    demo: r.homepage || '',
                    tech: r.language ? [r.language] : [],
                    status: 'in-progress',
                    pinned: false,
                    readme: ''
                };
                if (r.private) {
                    try {
                        project.readme = await fetchReadmeMarkdown(state.owner, r.name, { token: state.token });
                    } catch { /* sin README */ }
                }
                state.draft.projects = [...(state.draft.projects || []), project];
            }
            dialog.close();
            if (chosen.length) {
                changed();
                renderSection();
                toast(`${chosen.length} proyecto(s) agregados. Revisa títulos y descripciones; en los privados, revisa el README antes de publicar.`, 'success', 8000);
            }
        };
    } catch (err) {
        list.innerHTML = `<p class="error">${esc(err.message)}</p>`;
    }
}

// ========================================
// VISTA PREVIA
// ========================================

function previewFiles() {
    const files = {};
    for (const [path, file] of state.pending) files[path] = file.dataUrl;
    return files;
}

function sendPreview() {
    const frame = $('#preview-frame');
    if (!frame?.contentWindow || $('#preview').hidden) return;
    frame.contentWindow.postMessage({ type: 'portfolio-preview', content: state.draft, files: previewFiles() }, location.origin);
}

window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return;
    if (event.data?.type === 'portfolio-preview-ready') sendPreview();
});

function togglePreview() {
    const panel = $('#preview');
    panel.hidden = !panel.hidden;
    document.body.classList.toggle('with-preview', !panel.hidden);
    $('#toggle-preview').setAttribute('aria-pressed', String(!panel.hidden));
    if (!panel.hidden) {
        const frame = $('#preview-frame');
        if (!frame.src) frame.src = '../index.html?preview=1';
        else sendPreview();
    }
}

// ========================================
// SESIÓN
// ========================================

function detectRepo(siteContent) {
    const host = location.hostname;
    const m = /^([a-z0-9-]+)\.github\.io$/i.exec(host);
    const firstSegment = location.pathname.split('/').filter(Boolean)[0];
    return {
        owner: siteContent?.site?.githubUser || (m ? m[1] : ''),
        repo: siteContent?.site?.repo || (m && firstSegment && firstSegment !== 'admin' ? firstSegment : `${m?.[1]}.github.io`),
        branch: siteContent?.site?.branch || 'main'
    };
}

async function login(token, remember) {
    state.token = token.trim();
    const status = $('#login-status');
    status.textContent = 'Verificando…';
    try {
        state.user = await gh('/user');
        const repo = await gh(repoPath());
        if (repo.permissions && !repo.permissions.push) throw new Error('Tu cuenta no tiene permiso de escritura en este repositorio.');
        await checkWriteAccess();
        state.branch = state.branch || repo.default_branch;
        const remote = await loadRemoteContent();
        state.original = remote.text;
        state.originalSha = remote.sha;
        state.draft = JSON.parse(remote.text);
        assertValidContent(state.draft);

        const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
        if (saved?.draft?.site?.name && saved.draft.ui && JSON.stringify(saved.draft) !== JSON.stringify(state.draft)) {
            const msg = saved.base === remote.sha
                ? 'Tienes un borrador sin publicar de una sesión anterior. ¿Quieres recuperarlo?'
                : 'Tienes un borrador anterior, pero el contenido publicado cambió desde entonces. ¿Recuperar el borrador de todas formas?';
            if (confirm(msg)) {
                state.draft = saved.draft;
                toast('Borrador recuperado. Los archivos que habías subido sin publicar no se guardan al recargar: vuelve a subirlos antes de publicar.', 'info', 15000);
            }
            else localStorage.removeItem(DRAFT_KEY);
        }

        (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, state.token);
        $('#login').hidden = true;
        $('#app').hidden = false;
        $('#user-name').textContent = state.user.login;
        $('#user-avatar').src = state.user.avatar_url;
        $('#repo-link').href = `https://github.com/${state.owner}/${state.repo}`;
        $('#repo-link').textContent = `${state.owner}/${state.repo}`;
        renderNav();
        renderSection();
        updateDirty();
    } catch (err) {
        state.token = '';
        status.textContent = err.message;
    }
}

function logout() {
    if (isDirty() && !confirm('Tienes cambios sin publicar. El borrador de texto queda guardado en este navegador, pero los archivos subidos se perderán. ¿Salir?')) return;
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    location.reload();
}

function renderNav() {
    $('#sections-nav').innerHTML = SECTIONS.map((s) =>
        `<a href="#${s.id}" class="nav-section" data-section="${s.id}"><i class="${esc(s.icon)}"></i> ${esc(s.title)}</a>`).join('');
}

async function init() {
    let siteContent = null;
    try { siteContent = await (await fetch('../data/content.json', { cache: 'no-cache' })).json(); } catch { /* sin contenido público */ }
    Object.assign(state, detectRepo(siteContent));
    $('#login-repo').textContent = `${state.owner}/${state.repo}`;
    state.section = location.hash.slice(1) || 'general';

    $('#login-form').addEventListener('submit', (e) => {
        e.preventDefault();
        login($('#token').value, $('#remember').checked);
    });
    $('#logout').addEventListener('click', logout);
    $('#toggle-preview').addEventListener('click', togglePreview);
    $('#discard').addEventListener('click', () => {
        if (!confirm('¿Descartar todos los cambios sin publicar?')) return;
        state.draft = JSON.parse(state.original);
        state.pending.clear();
        localStorage.removeItem(DRAFT_KEY);
        renderSection();
        updateDirty();
        sendPreview();
    });
    $('#publish').addEventListener('click', async () => {
        const btn = $('#publish');
        const message = prompt('Describe el cambio (mensaje del commit):', 'Actualizar portafolio desde el panel');
        if (message === null) return;
        btn.disabled = true;
        const working = toast('<i class="fas fa-spinner fa-spin"></i> Publicando…', 'info', 0);
        try {
            const commit = await publish(message || 'Actualizar portafolio desde el panel');
            working.remove();
            toast(`Publicado. GitHub Pages tarda alrededor de 1 minuto en mostrar los cambios. <a href="${esc(commit.html_url)}" target="_blank" rel="noopener">Ver commit</a>`, 'success', 12000);
            renderSection();
        } catch (err) {
            working.remove();
            toast(esc(err.message), 'error', 30000);
        } finally {
            updateDirty();
        }
    });
    window.addEventListener('hashchange', () => {
        const id = location.hash.slice(1);
        if (SECTIONS.some((s) => s.id === id)) {
            state.section = id;
            renderSection();
            $('#editor').scrollTop = 0;
        }
    });
    window.addEventListener('beforeunload', (e) => {
        if (state.pending.size) { e.preventDefault(); e.returnValue = ''; }
    });
    $('#repo-cancel').addEventListener('click', () => $('#repo-dialog').close());

    const saved = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
    if (saved) {
        $('#remember').checked = Boolean(localStorage.getItem(TOKEN_KEY));
        await login(saved, $('#remember').checked);
    }
}

init();
