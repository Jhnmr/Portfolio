/* ========================================
   PORTAFOLIO - DANIEL ARGÜELLO MARTÍNEZ
   Todo el contenido sale de data/content.json (editable desde /admin).
   ======================================== */

import { esc, safeUrl, tr, formatYearMonth, timeAgo, hexToRgb } from './util.js';
import { fetchRepoInfo, fetchReadmeHtml, renderMarkdown } from './github.js';

const params = new URLSearchParams(location.search);
const PREVIEW = params.has('preview');

const state = {
    content: null,
    lang: 'es',
    repos: {},          // id de proyecto -> info de GitHub
    previewFiles: {},   // ruta -> dataURL (solo en vista previa desde /admin)
    slide: 0
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ========================================
// CARGA DE DATOS
// ========================================

async function loadContent() {
    if (PREVIEW && window.parent !== window) {
        return new Promise((resolve) => {
            window.addEventListener('message', (event) => {
                if (event.origin !== location.origin || event.data?.type !== 'portfolio-preview') return;
                state.previewFiles = event.data.files || {};
                if (!state.content) resolve(event.data.content);
                else {
                    state.content = event.data.content;
                    renderAll();
                }
            });
            window.parent.postMessage({ type: 'portfolio-preview-ready' }, location.origin);
        });
    }
    const res = await fetch('data/content.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`No se pudo cargar el contenido (${res.status})`);
    return res.json();
}

/** Ruta de un archivo del sitio; en vista previa usa los archivos aún no publicados. */
function asset(path) {
    if (!path) return '';
    return state.previewFiles[path] || safeUrl(path);
}

const t = (key) => state.content?.ui?.[state.lang]?.[key] ?? state.content?.ui?.es?.[key] ?? key;
const L = (field) => tr(field, state.lang);

// ========================================
// TEMA (colores editables + claro/oscuro)
// ========================================

function applyThemeColors(theme = {}) {
    const p = theme.primary || '#6366f1';
    const s = theme.secondary || '#8b5cf6';
    const a = theme.accent || '#818cf8';
    const dp = theme.darkPrimary || '#a78bfa';
    const ds = theme.darkSecondary || '#7c3aed';
    const rgb = hexToRgb(p) || '99, 102, 241';
    const drgb = hexToRgb(dp) || '167, 139, 250';
    let style = document.getElementById('theme-vars');
    if (!style) {
        style = document.createElement('style');
        style.id = 'theme-vars';
        document.head.appendChild(style);
    }
    style.textContent = `
:root {
  --primary-color: ${p}; --secondary-color: ${s}; --accent-color: ${a};
  --gradient-primary: linear-gradient(135deg, ${p} 0%, ${s} 100%);
  --gradient-secondary: linear-gradient(135deg, ${p} 0%, ${s} 100%);
  --gradient-blue: linear-gradient(135deg, ${a} 0%, ${p} 100%);
  --gradient-hero: linear-gradient(135deg, rgba(${rgb}, 0.1) 0%, rgba(${hexToRgb(s) || rgb}, 0.1) 100%);
  --primary-transparent: rgba(${rgb}, 0.1);
  --shadow-glow: 0 0 20px rgba(${rgb}, 0.3);
}
[data-theme="dark"] {
  --primary-color: ${dp}; --secondary-color: ${ds}; --accent-color: ${dp};
  --gradient-primary: linear-gradient(135deg, ${ds} 0%, ${dp} 100%);
  --gradient-secondary: linear-gradient(135deg, ${ds} 0%, ${dp} 100%);
  --gradient-hero: linear-gradient(135deg, rgba(${drgb}, 0.1) 0%, rgba(${drgb}, 0.05) 100%);
  --primary-transparent: rgba(${drgb}, 0.15);
  --shadow-glow: 0 0 20px rgba(${drgb}, 0.4);
}`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p);
}

function initializeTheme() {
    const toggle = document.getElementById('theme-toggle');
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch { /* sin localStorage */ }
    if (!saved) {
        const mode = state.content?.theme?.defaultMode || 'system';
        const dark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    }
    updateThemeIcon();
    toggle?.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('theme', next); } catch { /* sin localStorage */ }
        updateThemeIcon();
    });
}

function updateThemeIcon() {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const sun = document.querySelector('#theme-toggle .fa-sun');
    const moon = document.querySelector('#theme-toggle .fa-moon');
    if (sun && moon) {
        sun.style.display = dark ? 'block' : 'none';
        moon.style.display = dark ? 'none' : 'block';
    }
}

// ========================================
// RENDER DE SECCIONES
// ========================================

const SECTION_IDS = {
    about: 'sobre-mi', projects: 'proyectos', skills: 'habilidades', experience: 'experiencia',
    education: 'educacion', certifications: 'certificados', faith: 'fe', contact: 'contacto'
};

function enabledSections() {
    const flags = state.content.sections || {};
    return Object.keys(SECTION_IDS).filter((key) => flags[key] !== false && hasData(key));
}

function hasData(key) {
    const c = state.content;
    switch (key) {
        case 'projects': return (c.projects || []).length > 0;
        case 'experience': return (c.experience || []).length > 0;
        case 'education': return (c.education || []).length > 0;
        case 'certifications': return (c.certifications || []).length > 0;
        case 'faith': return Boolean(c.faith);
        default: return true;
    }
}

function link(url, inner, attrs = '') {
    const href = safeUrl(url);
    if (!href) return inner;
    const external = /^https?:/i.test(href);
    return `<a href="${esc(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''} ${attrs}>${inner}</a>`;
}

function icon(cls) {
    const safe = String(cls || '').replace(/[^a-z0-9 -]/gi, '');
    return safe ? `<i class="${safe}" aria-hidden="true"></i>` : '';
}

function renderNav() {
    const items = enabledSections().map((key) =>
        `<li><a href="#${SECTION_IDS[key]}">${esc(t(`nav.${key}`))}</a></li>`).join('');
    document.getElementById('nav-links').innerHTML = items;
    document.querySelector('[data-bind="logoShort"]').textContent = state.content.site?.logoShort || '';
    document.querySelector('[data-bind="logoText"]').textContent = state.content.site?.logoText || '';
}

function socialLinks(className = '') {
    return (state.content.contact?.items || [])
        .filter((item) => item.footer)
        .map((item) => link(item.url, icon(item.icon), `aria-label="${esc(item.label)}" class="${className}"`))
        .join('');
}

function renderHero() {
    const { site = {}, hero = {}, status = {} } = state.content;
    const cv = site.cv?.[state.lang] || site.cv?.es;
    const statusHtml = status.enabled && L(status.text)
        ? `<p class="status-badge status-${esc(status.kind || 'working')}"><span class="status-dot" aria-hidden="true"></span>${esc(L(status.text))}</p>`
        : '';
    document.getElementById('hero').innerHTML = `
        ${statusHtml}
        <h1>${esc(site.name)}</h1>
        <p class="typing-text">${esc(L(hero.title))}</p>
        <p class="hero-tagline">${esc(L(hero.tagline))}</p>
        <div class="hero-buttons">
            ${cv ? `<a href="${esc(asset(cv))}" class="btn btn-primary" download>${icon('fas fa-download')} <span>${esc(t('hero.cv'))}</span></a>` : ''}
            <a href="#contacto" class="btn btn-outline">${icon('fas fa-paper-plane')} <span>${esc(t('hero.contact'))}</span></a>
        </div>
        <div class="social-links">${socialLinks()}</div>`;
}

function computeStat(value) {
    const c = state.content;
    switch (value) {
        case 'auto:projects': return String((c.projects || []).length);
        case 'auto:languages': return String((c.skills?.languages || []).length);
        case 'auto:certifications': return String((c.certifications || []).filter((x) => x.status !== 'in-progress').length);
        case 'auto:years': {
            const starts = (c.experience || []).map((e) => e.start).filter(Boolean).sort();
            if (!starts.length) return '0';
            const [y, m = '1'] = starts[0].split('-');
            const years = (Date.now() - new Date(Number(y), Number(m) - 1, 1)) / (365.25 * 864e5);
            return `${Math.max(1, Math.floor(years))}+`;
        }
        default: return value;
    }
}

function sectionWrap(key, title, inner, subtitle = '') {
    return `<section id="${SECTION_IDS[key]}" class="section">
        <h2 class="section-title">${esc(title)}</h2>
        ${subtitle ? `<p class="section-subtitle">${esc(subtitle)}</p>` : ''}
        ${inner}
    </section>`;
}

function renderAbout() {
    const { site = {}, about = {} } = state.content;
    const stats = (about.stats || []).map((s) => `
        <div class="stat-item">${icon(s.icon)}<h4>${esc(computeStat(s.value))}</h4><p>${esc(L(s.label))}</p></div>`).join('');
    return sectionWrap('about', t('nav.about'), `
        <div class="about-content">
            ${site.photo ? `<div class="about-img"><img src="${esc(asset(site.photo))}" alt="${esc(L(site.photoAlt))}" width="400" height="400" loading="lazy"></div>` : ''}
            <div class="about-text">
                <h3>${esc(L(about.greeting))} <span class="highlight">${esc(site.name)}</span></h3>
                ${(about.paragraphs || []).map((p) => `<p>${esc(L(p))}</p>`).join('')}
                <div class="about-stats">${stats}</div>
            </div>
        </div>`);
}

function projectTech(project) {
    const info = state.repos[project.id];
    const seen = new Set();
    return [...(project.tech || []), ...(info?.languages || [])].filter((name) => {
        const k = String(name).toLowerCase();
        if (!name || seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

function renderProjectCard(project, index) {
    const owner = state.content.site?.githubUser || 'Jhnmr';
    const info = state.repos[project.id];
    const isPrivate = project.visibility === 'private';
    const description = L(project.description) || info?.description || '';
    const demo = project.demo || info?.homepage || '';
    const codeUrl = !isPrivate && project.repo ? (info?.htmlUrl || `https://github.com/${owner}/${project.repo}`) : '';
    const hasReadme = Boolean(project.readme) || (!isPrivate && project.repo);
    const badges = [
        project.status === 'in-progress' ? `<span class="badge badge-progress">${esc(t('projects.inProgress'))}</span>` : '',
        isPrivate ? `<span class="badge badge-private">${icon('fas fa-lock')} ${esc(t('projects.private'))}</span>` : ''
    ].join('');
    return `
    <div class="project-slide${index === state.slide ? ' active' : ''}" role="group" aria-roledescription="slide" aria-label="${index + 1} / ${state.content.projects.length}">
        <article class="project-card">
            <div class="project-image">
                ${project.image ? `<img src="${esc(asset(project.image))}" alt="${esc(L(project.title))}" loading="lazy" decoding="async">` : ''}
                <div class="image-fallback${project.image ? '' : ' visible'}">${icon('fas fa-code')}<p>${esc(L(project.title))}</p></div>
                <div class="project-overlay">
                    <div class="project-links">
                        ${demo ? link(demo, icon('fas fa-external-link-alt'), `class="btn-project" aria-label="${esc(t('projects.demo'))}" title="${esc(t('projects.demo'))}"`) : ''}
                        ${codeUrl ? link(codeUrl, icon('fab fa-github'), `class="btn-project" aria-label="${esc(t('projects.code'))}" title="${esc(t('projects.code'))}"`) : ''}
                        ${hasReadme ? `<button type="button" class="btn-project" data-readme="${esc(project.id)}" aria-label="${esc(t('projects.readme'))}" title="${esc(t('projects.readme'))}">${icon('fas fa-book-open')}</button>` : ''}
                    </div>
                </div>
            </div>
            <div class="project-content">
                <div class="project-badges">${badges}</div>
                <h3>${esc(L(project.title))}</h3>
                <p>${esc(description)}</p>
                <div class="project-tech">${projectTech(project).map((x) => `<span>${esc(x)}</span>`).join('')}</div>
                <div class="project-footer">
                    ${info?.pushedAt ? `<small class="project-updated">${icon('fas fa-sync-alt')} ${esc(t('projects.updated'))} ${esc(timeAgo(info.pushedAt, state.lang))}</small>` : ''}
                    ${hasReadme ? `<button type="button" class="btn-readme" data-readme="${esc(project.id)}">${icon('fas fa-book-open')} ${esc(t('projects.readme'))}</button>` : ''}
                </div>
            </div>
        </article>
    </div>`;
}

function renderProjects() {
    const projects = state.content.projects || [];
    if (state.slide >= projects.length) state.slide = 0;
    const dots = projects.map((p, i) =>
        `<button type="button" class="carousel-dot${i === state.slide ? ' active' : ''}" data-slide="${i}" aria-label="${esc(L(p.title))}"></button>`).join('');
    return sectionWrap('projects', t('nav.projects'), `
        <div class="carousel-wrapper">
        <div class="projects-carousel" tabindex="0" aria-roledescription="carousel" aria-label="${esc(t('nav.projects'))}">
            ${projects.map(renderProjectCard).join('')}
        </div>
        <button type="button" class="carousel-button prev" aria-label="Anterior / Previous">${icon('fas fa-chevron-left')}</button>
        <button type="button" class="carousel-button next" aria-label="Siguiente / Next">${icon('fas fa-chevron-right')}</button>
        </div>
        <div class="carousel-indicators">${dots}</div>`, t('projects.subtitle'));
}

function bar(percent) {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    return `<div class="progress-bar" role="progressbar" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="100"><div class="progress" style="width: ${value}%"></div></div>`;
}

function renderSkills() {
    const skills = state.content.skills || {};
    const technical = (skills.technical || []).map((s) => `
        <div class="skill">${icon(s.icon)}<span>${esc(s.name)}</span>${s.level ? bar(s.level) : ''}</div>`).join('');
    const tools = (skills.tools || []).map((x) => `<span class="chip">${esc(x)}</span>`).join('');
    const soft = (skills.soft || []).map((s) => `<span class="chip">${icon(s.icon)} ${esc(L(s.name))}</span>`).join('');
    const languages = (skills.languages || []).map((s) => `
        <div class="skill">${icon('fas fa-language')}<span>${esc(L(s.name))} <small class="skill-level">${esc(L(s.level))}</small></span>${bar(s.percent)}</div>`).join('');
    return sectionWrap('skills', t('nav.skills'), `
        <div class="skills-container">
            ${technical ? `<div class="skill-category"><h3>${esc(t('skills.technical'))}</h3><div class="skills-grid">${technical}</div></div>` : ''}
            ${tools ? `<div class="skill-category"><h3>${esc(t('skills.tools'))}</h3><div class="chip-list">${tools}</div></div>` : ''}
            ${soft ? `<div class="skill-category"><h3>${esc(t('skills.soft'))}</h3><div class="chip-list">${soft}</div></div>` : ''}
            ${languages ? `<div class="skill-category"><h3>${esc(t('skills.languages'))}</h3><div class="skills-grid">${languages}</div></div>` : ''}
        </div>`);
}

function renderExperience() {
    const items = (state.content.experience || []).map((job, i) => {
        const period = `${formatYearMonth(job.start, state.lang)} – ${job.end ? formatYearMonth(job.end, state.lang) : t('experience.present')}`;
        const details = (job.bullets || []).length || (job.tech || []).length;
        return `
        <div class="timeline-item">
            <div class="timeline-dot"></div>
            <div class="timeline-content">
                <div class="timeline-header">
                    <div class="timeline-date">${esc(period)}</div>
                    <h3>${job.companyUrl ? link(job.companyUrl, `${esc(job.company)} ${icon('fas fa-external-link-alt fa-xs')}`, 'class="company-link"') : esc(job.company)}</h3>
                    <span class="job-title">${esc(L(job.role))}</span>
                    <span class="job-meta">${esc([L(job.type), L(job.location)].filter(Boolean).join(' · '))}</span>
                </div>
                <div class="timeline-preview">
                    <p>${esc(L(job.summary))}</p>
                    ${details ? `<button type="button" class="btn-expand" aria-expanded="false" aria-controls="job-${i}">${esc(t('experience.more'))}</button>` : ''}
                </div>
                <div class="timeline-details" id="job-${i}">
                    <ul>${(job.bullets || []).map((b) => `<li>${esc(L(b))}</li>`).join('')}</ul>
                    <div class="tech-stack">${(job.tech || []).map((x) => `<span>${esc(x)}</span>`).join('')}</div>
                </div>
            </div>
        </div>`;
    }).join('');
    return sectionWrap('experience', t('nav.experience'), `<div class="timeline-container">${items}</div>`);
}

function renderEducation() {
    const cards = (state.content.education || []).map((ed) => `
        <div class="education-card"><div class="education-content">
            <h3>${ed.url ? link(ed.url, esc(ed.institution)) : esc(ed.institution)}</h3>
            <p class="education-period">${esc(ed.start || '')} – ${esc(ed.end || t('experience.present'))}</p>
            <p class="education-title">${esc(L(ed.degree))}</p>
            <div class="education-details"><ul>${(ed.details || []).map((d) => `<li>${esc(L(d))}</li>`).join('')}</ul></div>
        </div></div>`).join('');
    return sectionWrap('education', t('nav.education'), `<div class="education-grid">${cards}</div>`);
}

function renderCertifications() {
    const cards = (state.content.certifications || []).map((c) => {
        const file = c.file ? asset(c.file) : '';
        return `
        <article class="cert-card">
            ${c.image ? `<img class="cert-image" src="${esc(asset(c.image))}" alt="${esc(L(c.name))}" loading="lazy">` : `<div class="cert-icon">${icon('fas fa-certificate')}</div>`}
            <div class="cert-body">
                ${c.status === 'in-progress' ? `<span class="badge badge-progress">${esc(t('certifications.inProgress'))}</span>` : ''}
                <h3>${esc(L(c.name))}</h3>
                <p class="cert-issuer">${esc(c.issuer || '')}${c.date ? ` · ${esc(formatYearMonth(c.date, state.lang))}` : ''}</p>
                <div class="cert-actions">
                    ${file ? `<a class="btn-readme" href="${esc(file)}" target="_blank" rel="noopener">${icon('fas fa-file-pdf')} ${esc(t('certifications.view'))}</a>` : ''}
                    ${c.url ? link(c.url, `${icon('fas fa-check-circle')} ${esc(t('certifications.verify'))}`, 'class="btn-readme"') : ''}
                </div>
            </div>
        </article>`;
    }).join('');
    return sectionWrap('certifications', t('nav.certifications'), `<div class="cert-grid">${cards}</div>`);
}

function renderFaith() {
    const faith = state.content.faith || {};
    const links = (faith.links || []).map((l) => link(l.url, `${icon(l.icon)} <span>${esc(L(l.label))}</span>`, 'class="faith-link"')).join('');
    return `<section id="${SECTION_IDS.faith}" class="section">
        <h2 class="section-title">${esc(L(faith.title) || t('nav.faith'))}</h2>
        <div class="faith-card">
            <p>${esc(L(faith.text))}</p>
            <div class="faith-links">${links}</div>
        </div>
    </section>`;
}

function renderContact() {
    const contact = state.content.contact || {};
    const cards = (contact.items || []).map((item) => {
        const inner = `${icon(item.icon)}<h3>${esc(item.label)}</h3><p>${esc(item.value)}</p>`;
        const href = safeUrl(item.url);
        return href
            ? `<a href="${esc(href)}" class="contact-card clickable"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`
            : `<div class="contact-card">${inner}</div>`;
    }).join('');
    const location = L(contact.location);
    return sectionWrap('contact', t('contact.title'), `
        <div class="contact-container">
            <div class="contact-intro"><p>${esc(L(contact.intro))}</p></div>
            <div class="contact-grid">
                ${cards}
                ${location ? `<div class="contact-card">${icon('fas fa-map-marker-alt')}<h3>${esc(t('contact.location'))}</h3><p>${esc(location)}</p></div>` : ''}
            </div>
        </div>`);
}

function renderFooter() {
    const { site = {}, hero = {}, contact = {} } = state.content;
    const nav = enabledSections().map((key) => `<li><a href="#${SECTION_IDS[key]}">${esc(t(`nav.${key}`))}</a></li>`).join('');
    const direct = (contact.items || []).filter((i) => ['email', 'whatsapp'].includes(i.type))
        .map((i) => `<li>${link(i.url, esc(i.value))}</li>`).join('');
    document.getElementById('footer').innerHTML = `
        <div class="footer-content">
            <div class="footer-main">
                <div class="footer-info">
                    <h3>${esc(site.name)}</h3>
                    <p>${esc(L(hero.title))}</p>
                    <div class="footer-social">${socialLinks('social-icon-footer')}</div>
                </div>
                <div class="footer-links">
                    <div class="footer-section"><h4>${esc(t('footer.nav'))}</h4><ul>${nav}</ul></div>
                    <div class="footer-section"><h4>${esc(t('footer.contact'))}</h4><ul>${direct}<li>${esc(L(contact.location))}</li></ul></div>
                </div>
            </div>
            <div class="footer-bottom">
                <p class="copyright">&copy; ${new Date().getFullYear()} ${esc(site.name)}. ${esc(t('footer.rights'))}</p>
            </div>
        </div>`;
}

const RENDERERS = {
    about: renderAbout, projects: renderProjects, skills: renderSkills, experience: renderExperience,
    education: renderEducation, certifications: renderCertifications, faith: renderFaith, contact: renderContact
};

function updateHead() {
    const { site = {}, hero = {} } = state.content;
    document.documentElement.lang = state.lang;
    document.title = `${site.name} | ${L(hero.title)}`;
    const desc = L(site.seoDescription);
    if (desc) document.querySelector('meta[name="description"]')?.setAttribute('content', desc);
    if (site.favicon) document.getElementById('favicon')?.setAttribute('href', asset(site.favicon));
    document.querySelector('.current-lang').textContent = state.lang.toUpperCase();
    document.querySelector('.skip-link').textContent = state.lang === 'en' ? 'Skip to content' : 'Saltar al contenido';

    let ld = document.getElementById('jsonld');
    if (!ld) {
        ld = document.createElement('script');
        ld.type = 'application/ld+json';
        ld.id = 'jsonld';
        document.head.appendChild(ld);
    }
    const current = (state.content.experience || []).find((e) => !e.end);
    ld.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Person',
        name: site.name,
        url: site.url,
        image: site.url ? new URL(site.photo || '', site.url).href : undefined,
        jobTitle: L(hero.title),
        worksFor: current ? { '@type': 'Organization', name: current.company } : undefined,
        address: { '@type': 'PostalAddress', addressLocality: 'Cartago', addressCountry: 'CR' },
        sameAs: (state.content.contact?.items || []).map((i) => i.url).filter((u) => /^https:/.test(u))
    });
}

function renderAll() {
    applyThemeColors(state.content.theme);
    updateHead();
    renderNav();
    renderHero();
    document.getElementById('sections').innerHTML = enabledSections().map((key) => RENDERERS[key]()).join('');
    renderFooter();
    bindDynamic();
}

// ========================================
// INTERACCIÓN
// ========================================

function bindDynamic() {
    bindProjects();
    initializeTimeline();
    initializeAnimations();
}

function bindProjects() {
    initializeCarousel();
    document.querySelectorAll('[data-readme]').forEach((btn) =>
        btn.addEventListener('click', () => openReadme(btn.dataset.readme)));
    document.querySelectorAll('.project-image img').forEach((img) => {
        if (img.complete && img.naturalWidth === 0) img.parentElement.classList.add('image-error');
        img.addEventListener('error', () => img.parentElement.classList.add('image-error'), { once: true });
    });
}

function initializeLanguage() {
    let saved = null;
    try { saved = localStorage.getItem('preferredLanguage'); } catch { /* sin localStorage */ }
    const browser = (navigator.language || '').toLowerCase().startsWith('en') ? 'en' : null;
    state.lang = ['es', 'en'].includes(saved) ? saved : (browser || state.content.site?.defaultLanguage || 'es');

    const toggle = document.querySelector('.lang-toggle');
    const selector = document.querySelector('.language-selector');
    toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = selector.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', () => {
        selector.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.lang-option').forEach((option) => {
        option.addEventListener('click', () => {
            state.lang = option.dataset.lang;
            try { localStorage.setItem('preferredLanguage', state.lang); } catch { /* sin localStorage */ }
            selector.classList.remove('open');
            toggle.setAttribute('aria-expanded', 'false');
            renderAll();
        });
    });
}

function initializeNavbar() {
    const menuBtn = document.querySelector('.menu-btn');
    const navLinks = document.getElementById('nav-links');
    const navbar = document.querySelector('.navbar');

    const closeMenu = () => {
        navLinks.classList.remove('active');
        menuBtn.classList.remove('active');
        menuBtn.setAttribute('aria-expanded', 'false');
    };
    menuBtn.addEventListener('click', () => {
        const open = navLinks.classList.toggle('active');
        menuBtn.classList.toggle('active', open);
        menuBtn.setAttribute('aria-expanded', String(open));
    });
    navLinks.addEventListener('click', (e) => { if (e.target.closest('a')) closeMenu(); });

    let lastScroll = 0;
    window.addEventListener('scroll', () => {
        const y = window.scrollY;
        navbar.classList.toggle('scrolled', y > 50);
        navbar.classList.toggle('hidden', y > lastScroll && y > 100 && !navLinks.classList.contains('active'));
        lastScroll = y;
    }, { passive: true });
}

let autoPlay;
function initializeCarousel() {
    clearInterval(autoPlay);
    const carousel = document.querySelector('.projects-carousel');
    if (!carousel) return;
    const slides = carousel.querySelectorAll('.project-slide');
    const dots = document.querySelectorAll('.carousel-dot');
    if (!slides.length) return;

    const show = (index) => {
        state.slide = (index + slides.length) % slides.length;
        slides.forEach((s, i) => s.classList.toggle('active', i === state.slide));
        dots.forEach((d, i) => {
            d.classList.toggle('active', i === state.slide);
            d.setAttribute('aria-current', i === state.slide ? 'true' : 'false');
        });
    };
    const start = () => {
        clearInterval(autoPlay);
        if (!reducedMotion && slides.length > 1) autoPlay = setInterval(() => show(state.slide + 1), 6000);
    };
    const go = (index) => { show(index); start(); };

    document.querySelector('.carousel-button.prev')?.addEventListener('click', () => go(state.slide - 1));
    document.querySelector('.carousel-button.next')?.addEventListener('click', () => go(state.slide + 1));
    dots.forEach((dot, i) => dot.addEventListener('click', () => go(i)));

    // Flechas del teclado solo cuando el carrusel tiene el foco
    carousel.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(state.slide - 1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); go(state.slide + 1); }
    });

    let touchX = 0;
    carousel.addEventListener('touchstart', (e) => { touchX = e.changedTouches[0].screenX; }, { passive: true });
    carousel.addEventListener('touchend', (e) => {
        const diff = touchX - e.changedTouches[0].screenX;
        if (Math.abs(diff) > 50) go(state.slide + (diff > 0 ? 1 : -1));
    });
    carousel.addEventListener('mouseenter', () => clearInterval(autoPlay));
    carousel.addEventListener('mouseleave', start);
    carousel.addEventListener('focusin', () => clearInterval(autoPlay));

    show(state.slide);
    start();
}

function initializeTimeline() {
    document.querySelectorAll('.btn-expand').forEach((button) => {
        button.addEventListener('click', () => {
            const details = document.getElementById(button.getAttribute('aria-controls'));
            const open = details.classList.toggle('active');
            button.setAttribute('aria-expanded', String(open));
            button.textContent = open ? t('experience.less') : t('experience.more');
        });
    });
}

function initializeAnimations() {
    if (reducedMotion || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add('animate-in');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
    document.querySelectorAll('.skill, .project-card, .timeline-item, .contact-card, .education-card, .stat-item, .cert-card, .faith-card')
        .forEach((el) => {
            el.classList.add('animate-hidden');
            observer.observe(el);
        });
}

// ========================================
// MODAL DE README
// ========================================

let lastFocus = null;

function openModal(title, html) {
    const modal = document.getElementById('modal');
    lastFocus = document.activeElement;
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = html;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    modal.querySelector('.modal-close').focus();
}

function closeModal() {
    const modal = document.getElementById('modal');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    lastFocus?.focus();
}

function sanitize(html) {
    if (window.DOMPurify) return window.DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
    const div = document.createElement('div');
    div.textContent = html;
    return div.innerHTML;
}

async function openReadme(id) {
    const project = (state.content.projects || []).find((p) => p.id === id);
    if (!project) return;
    const owner = state.content.site?.githubUser || 'Jhnmr';
    openModal(L(project.title), `<p class="readme-loading">${icon('fas fa-spinner fa-spin')} ${esc(t('loading'))}</p>`);
    try {
        let html;
        if (project.readme) html = await renderMarkdown(project.readme);
        else html = await fetchReadmeHtml(owner, project.repo);
        document.getElementById('modal-body').innerHTML = `<div class="readme markdown-body">${sanitize(html)}</div>`;
    } catch (err) {
        const fallback = project.repo && project.visibility !== 'private'
            ? link(`https://github.com/${owner}/${project.repo}#readme`, esc(t('projects.code'))) : '';
        document.getElementById('modal-body').innerHTML = `<p>${esc(err.message)}</p><p>${fallback}</p>`;
    }
}

function initializeModal() {
    const modal = document.getElementById('modal');
    modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal();
        if (e.key === 'Tab' && !modal.hidden) {
            const focusables = modal.querySelectorAll('a[href], button, [tabindex]:not([tabindex="-1"])');
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });
}

// ========================================
// SINCRONIZACIÓN CON GITHUB
// ========================================

async function syncRepos() {
    const owner = state.content.site?.githubUser || 'Jhnmr';
    const publicProjects = (state.content.projects || []).filter((p) => p.repo && p.visibility !== 'private');
    const results = await Promise.all(publicProjects.map(async (p) => [p.id, await fetchRepoInfo(owner, p.repo)]));
    let changed = false;
    for (const [id, info] of results) {
        if (info) { state.repos[id] = info; changed = true; }
    }
    if (changed) {
        // Ordena: los proyectos actualizados más recientemente primero
        const pushed = (p) => Date.parse(state.repos[p.id]?.pushedAt || p.updatedAt || 0) || 0;
        if (state.content.site?.sortProjectsByUpdate !== false) {
            state.content.projects = [...state.content.projects].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || pushed(b) - pushed(a));
        }
        const section = document.getElementById(SECTION_IDS.projects);
        if (section) {
            section.outerHTML = renderProjects();
            bindProjects();
        }
    }
}

// ========================================
// INICIO
// ========================================

async function init() {
    try {
        state.content = await loadContent();
    } catch (err) {
        document.getElementById('sections').innerHTML = `<p class="section">${esc(err.message)}</p>`;
        return;
    }
    initializeLanguage();
    initializeTheme();
    initializeNavbar();
    initializeModal();
    renderAll();
    if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
    syncRepos();
}

init();
