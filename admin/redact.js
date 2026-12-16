// Editor para tapar datos sensibles (cédula, firmas, direcciones…) antes de publicar un PDF o una imagen.
// Todo ocurre en el navegador: el archivo original nunca se sube.
// Un PDF se convierte en imágenes, se tapan las zonas y se vuelve a armar como PDF,
// así no queda texto oculto debajo de las zonas tapadas.

const PDFJS_URL = new URL('../vendor/pdfjs/pdf.min.mjs', import.meta.url).href;
const PDFJS_WORKER = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const JSPDF_URL = new URL('../vendor/jspdf.umd.min.js', import.meta.url).href;
const MAX_RENDER_WIDTH = 1700;

let jspdfPromise;
function loadJsPdf() {
    if (window.jspdf) return Promise.resolve(window.jspdf);
    jspdfPromise ||= new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = JSPDF_URL;
        s.onload = () => resolve(window.jspdf);
        s.onerror = () => reject(new Error('No se pudo cargar jsPDF'));
        document.head.appendChild(s);
    });
    return jspdfPromise;
}

async function pdfToPages(file) {
    const pdfjs = await import(PDFJS_URL);
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2.5, MAX_RENDER_WIDTH / base.width);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        pages.push({ canvas, widthPt: base.width, heightPt: base.height, rects: [] });
    }
    return pages;
}

async function imageToPages(file) {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    return [{ canvas, rects: [] }];
}

/** Pixela fuerte y después desenfoca la zona: el texto queda ilegible y no se puede recuperar. */
function obscure(canvas, rect, mode) {
    const ctx = canvas.getContext('2d');
    const x = Math.max(0, Math.round(rect.x));
    const y = Math.max(0, Math.round(rect.y));
    const w = Math.min(canvas.width - x, Math.round(rect.w));
    const h = Math.min(canvas.height - y, Math.round(rect.h));
    if (w < 2 || h < 2) return;
    if (mode === 'solid') {
        ctx.fillStyle = '#111';
        ctx.fillRect(x, y, w, h);
        return;
    }
    const block = Math.max(10, Math.round(Math.min(w, h) / 3));
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.ceil(w / block));
    small.height = Math.max(1, Math.ceil(h / block));
    const sctx = small.getContext('2d');
    sctx.drawImage(canvas, x, y, w, h, 0, 0, small.width, small.height);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
    ctx.restore();
    // Segunda pasada con desenfoque para un acabado suave
    const region = document.createElement('canvas');
    region.width = w;
    region.height = h;
    const rctx = region.getContext('2d');
    rctx.filter = 'blur(8px)';
    rctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
    ctx.drawImage(region, x, y);
}

function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function exportPages(pages, kind) {
    if (kind === 'pdf') {
        const { jsPDF } = await loadJsPdf();
        let pdf;
        pages.forEach((p, i) => {
            const orientation = p.widthPt > p.heightPt ? 'l' : 'p';
            const size = [p.widthPt, p.heightPt];
            if (i === 0) pdf = new jsPDF({ unit: 'pt', format: size, orientation, compress: true });
            else pdf.addPage(size, orientation);
            pdf.addImage(p.canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, p.widthPt, p.heightPt);
        });
        return { blob: pdf.output('blob'), type: 'application/pdf', ext: 'pdf' };
    }
    const blob = await canvasToBlob(pages[0].canvas, 'image/webp', 0.9);
    return { blob, type: 'image/webp', ext: 'webp' };
}

/**
 * Abre el editor. Devuelve una promesa con { blob, type, ext } o null si se cancela.
 */
export async function openRedactor(file) {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const overlay = document.createElement('div');
    overlay.className = 'redactor';
    overlay.innerHTML = `
        <div class="redactor-bar">
            <div>
                <strong>Tapar datos sensibles</strong>
                <span class="redactor-hint">Arrastra sobre lo que quieras ocultar. Toca una zona para quitarla.</span>
            </div>
            <div class="redactor-actions">
                <label>Efecto
                    <select class="redactor-mode">
                        <option value="blur">Desenfoque</option>
                        <option value="solid">Bloque negro</option>
                    </select>
                </label>
                <button type="button" class="btn ghost" data-act="undo"><i class="fas fa-undo"></i> Deshacer</button>
                <button type="button" class="btn ghost" data-act="cancel">Cancelar</button>
                <button type="button" class="btn primary" data-act="save"><i class="fas fa-check"></i> Aplicar y usar</button>
            </div>
        </div>
        <div class="redactor-pages"><p class="redactor-loading"><i class="fas fa-spinner fa-spin"></i> Preparando el archivo…</p></div>`;
    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');

    const container = overlay.querySelector('.redactor-pages');
    let pages;
    try {
        pages = isPdf ? await pdfToPages(file) : await imageToPages(file);
    } catch (err) {
        container.innerHTML = `<p class="redactor-loading">No se pudo abrir el archivo: ${String(err.message || err)}</p>`;
        return new Promise((resolve) => {
            overlay.querySelector('[data-act="cancel"]').onclick = () => { overlay.remove(); document.body.classList.remove('no-scroll'); resolve(null); };
        });
    }
    container.innerHTML = '';
    const history = [];

    pages.forEach((page, index) => {
        const wrap = document.createElement('div');
        wrap.className = 'redactor-page';
        const view = document.createElement('canvas');
        view.width = page.canvas.width;
        view.height = page.canvas.height;
        view.setAttribute('aria-label', `Página ${index + 1}`);
        wrap.appendChild(view);
        container.appendChild(wrap);
        page.view = view;
        draw(page);

        let start = null;
        let current = null;
        const point = (e) => {
            const r = view.getBoundingClientRect();
            return { x: (e.clientX - r.left) * (view.width / r.width), y: (e.clientY - r.top) * (view.height / r.height) };
        };
        view.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            view.setPointerCapture(e.pointerId);
            start = point(e);
            current = null;
        });
        view.addEventListener('pointermove', (e) => {
            if (!start) return;
            const p = point(e);
            current = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
            draw(page, current);
        });
        view.addEventListener('pointerup', (e) => {
            if (!start) return;
            const p = point(e);
            if (current && current.w > 6 && current.h > 6) {
                page.rects.push(current);
                history.push(page);
            } else {
                // Clic sin arrastrar: quita la zona que esté debajo
                const hit = page.rects.findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
                if (hit >= 0) page.rects.splice(hit, 1);
            }
            start = null;
            current = null;
            draw(page);
        });
    });

    function draw(page, pending) {
        const ctx = page.view.getContext('2d');
        ctx.drawImage(page.canvas, 0, 0);
        const lw = Math.max(2, page.view.width / 400);
        [...page.rects, pending].filter(Boolean).forEach((r) => {
            ctx.fillStyle = 'rgba(99, 102, 241, 0.35)';
            ctx.fillRect(r.x, r.y, r.w, r.h);
            ctx.strokeStyle = '#4f46e5';
            ctx.lineWidth = lw;
            ctx.strokeRect(r.x, r.y, r.w, r.h);
        });
    }

    return new Promise((resolve) => {
        const close = (value) => {
            overlay.remove();
            document.body.classList.remove('no-scroll');
            resolve(value);
        };
        overlay.querySelector('[data-act="cancel"]').onclick = () => close(null);
        overlay.querySelector('[data-act="undo"]').onclick = () => {
            const page = history.pop();
            if (page) { page.rects.pop(); draw(page); }
        };
        overlay.querySelector('[data-act="save"]').onclick = async (e) => {
            e.currentTarget.disabled = true;
            e.currentTarget.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Procesando…';
            const mode = overlay.querySelector('.redactor-mode').value;
            pages.forEach((page) => page.rects.forEach((r) => obscure(page.canvas, r, mode)));
            close(await exportPages(pages, isPdf ? 'pdf' : 'image'));
        };
    });
}
