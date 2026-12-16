// Acceso a la API pública de GitHub, compartido por el sitio y el panel.
// Sin token: 60 peticiones por hora por visitante, por eso todo se guarda en caché.

const API = 'https://api.github.com';
const REPO_TTL = 6 * 60 * 60 * 1000;   // 6 horas
const MISS_TTL = 60 * 60 * 1000;       // 1 hora para repos que no se pudieron leer

function headers(token, accept = 'application/vnd.github+json') {
    const h = { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
}

function cacheGet(key) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return undefined;
        const { at, ttl, value } = JSON.parse(raw);
        if (Date.now() - at > ttl) return undefined;
        return value;
    } catch {
        return undefined;
    }
}

function cacheSet(key, value, ttl) {
    try {
        localStorage.setItem(key, JSON.stringify({ at: Date.now(), ttl, value }));
    } catch {
        /* almacenamiento lleno o bloqueado: seguimos sin caché */
    }
}

/**
 * Información de un repo público: descripción, último push, lenguajes, etc.
 * Devuelve null si el repo no existe, es privado o se agotó el límite.
 */
export async function fetchRepoInfo(owner, repo, { token, useCache = true } = {}) {
    if (!owner || !repo) return null;
    const key = `gh:repo:${owner}/${repo}`.toLowerCase();
    if (useCache && !token) {
        const cached = cacheGet(key);
        if (cached !== undefined) return cached;
    }
    try {
        const [infoRes, langRes] = await Promise.all([
            fetch(`${API}/repos/${owner}/${repo}`, { headers: headers(token) }),
            fetch(`${API}/repos/${owner}/${repo}/languages`, { headers: headers(token) })
        ]);
        if (!infoRes.ok) {
            if (!token) cacheSet(key, null, MISS_TTL);
            return null;
        }
        const info = await infoRes.json();
        const langs = langRes.ok ? await langRes.json() : {};
        const value = {
            name: info.name,
            private: Boolean(info.private),
            description: info.description || '',
            homepage: info.homepage || '',
            htmlUrl: info.html_url,
            pushedAt: info.pushed_at,
            stars: info.stargazers_count || 0,
            topics: info.topics || [],
            languages: Object.keys(langs)
        };
        if (!token) cacheSet(key, value, REPO_TTL);
        return value;
    } catch {
        return null;
    }
}

/** Cambia enlaces e imágenes relativas del README para que apunten a GitHub. */
function absolutizeReadme(html, owner, repo) {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    const rawBase = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/`;
    const blobBase = `https://github.com/${owner}/${repo}/blob/HEAD/`;
    const isRelative = (u) => u && !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(u);
    root.querySelectorAll('img[src]').forEach((img) => {
        const src = img.getAttribute('src');
        if (isRelative(src)) img.setAttribute('src', rawBase + src.replace(/^\.?\//, ''));
        img.setAttribute('loading', 'lazy');
    });
    root.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href');
        if (isRelative(href)) a.setAttribute('href', blobBase + href.replace(/^\.?\//, ''));
        if (!href.startsWith('#')) {
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
        }
    });
    return root.innerHTML;
}

/** README de un repo, ya convertido a HTML por GitHub (sin sanitizar). */
export async function fetchReadmeHtml(owner, repo, { token } = {}) {
    const key = `gh:readme:${owner}/${repo}`.toLowerCase();
    if (!token) {
        try {
            const cached = sessionStorage.getItem(key);
            if (cached) return cached;
        } catch { /* sin sessionStorage */ }
    }
    const res = await fetch(`${API}/repos/${owner}/${repo}/readme`, {
        headers: headers(token, 'application/vnd.github.html+json')
    });
    if (!res.ok) throw new Error(`README no disponible (${res.status})`);
    const html = absolutizeReadme(await res.text(), owner, repo);
    if (!token) {
        try { sessionStorage.setItem(key, html); } catch { /* sin sessionStorage */ }
    }
    return html;
}

/** README en Markdown crudo (lo usa el panel para importar repos privados). */
export async function fetchReadmeMarkdown(owner, repo, { token } = {}) {
    const res = await fetch(`${API}/repos/${owner}/${repo}/readme`, {
        headers: headers(token, 'application/vnd.github.raw')
    });
    if (!res.ok) throw new Error(`README no disponible (${res.status})`);
    return res.text();
}

/** Convierte Markdown en HTML usando el renderizador de GitHub. */
export async function renderMarkdown(text, { token } = {}) {
    const res = await fetch(`${API}/markdown`, {
        method: 'POST',
        headers: { ...headers(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mode: 'gfm' })
    });
    if (!res.ok) throw new Error(`No se pudo convertir el README (${res.status})`);
    return res.text();
}
