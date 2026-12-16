// Utilidades compartidas entre el sitio y el panel /admin.

/** Escapa texto para insertarlo en HTML. */
export function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Devuelve una URL segura para href/src: http(s), mailto, tel, data:image
 * o rutas relativas. Cualquier otra cosa (javascript:, etc.) se descarta.
 */
export function safeUrl(url, { allowDataImage = false } = {}) {
    const value = String(url ?? '').trim();
    if (!value) return '';
    if (allowDataImage && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(value)) return value;
    if (/^(https?:|mailto:|tel:)/i.test(value)) return value;
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '';
    return value;
}

/** Toma el texto en el idioma pedido de un campo {es, en} o de un string. */
export function tr(field, lang, fallbackLang = 'es') {
    if (field == null) return '';
    if (typeof field === 'string') return field;
    return field[lang] || field[fallbackLang] || Object.values(field).find(Boolean) || '';
}

/** "2025-04" -> "abr 2025" / "Apr 2025". "2024" -> "2024". */
export function formatYearMonth(value, lang) {
    if (!value) return '';
    const [year, month] = String(value).split('-');
    if (!month) return year;
    const date = new Date(Number(year), Number(month) - 1, 1);
    const locale = lang === 'en' ? 'en-US' : 'es-CR';
    return date.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
}

/** Tiempo relativo: "hace 3 días" / "3 days ago". */
export function timeAgo(iso, lang) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const seconds = Math.round((date.getTime() - Date.now()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(lang === 'en' ? 'en' : 'es', { numeric: 'auto' });
    const units = [
        ['year', 31536000], ['month', 2592000], ['week', 604800],
        ['day', 86400], ['hour', 3600], ['minute', 60]
    ];
    for (const [unit, size] of units) {
        if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
    }
    return rtf.format(0, 'minute');
}

/** Convierte "#rrggbb" en "r, g, b". */
export function hexToRgb(hex) {
    const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!match) return null;
    const n = parseInt(match[1], 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export function slugify(text) {
    return String(text || '')
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'archivo';
}
