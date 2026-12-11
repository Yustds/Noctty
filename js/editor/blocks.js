// ==========================================
// Registro de bloques: render (JSON → DOM) y serialización (DOM → JSON)
// ==========================================
import { generateId } from '../store.js';
import { escapeHtml, icon, loadScript, loadStyle } from '../ui.js';
import { sanitizeInline, htmlToText, safeUrl } from './sanitize.js';

export const TEXT_TYPES = new Set(['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'quote', 'callout']);
export const isTextType = t => TEXT_TYPES.has(t);

export const PLACEHOLDERS = {
    p: "Escribe '/' para ver comandos…",
    h1: 'Título 1',
    h2: 'Título 2',
    h3: 'Título 3',
    ul: 'Elemento de lista',
    ol: 'Elemento de lista',
    todo: 'Tarea pendiente',
    quote: 'Cita',
    callout: 'Escribe una nota destacada…'
};

export const CALLOUT_VARIANTS = [
    { id: 'info', label: 'Nota', icon: 'lightbulb', color: '#3b82f6' },
    { id: 'definition', label: 'Definición', icon: 'book-open', color: '#a855f7' },
    { id: 'formula', label: 'Fórmula', icon: 'sigma', color: '#22c55e' },
    { id: 'warning', label: 'Importante', icon: 'triangle-alert', color: '#f59e0b' },
    { id: 'exam', label: 'Ojo: examen', icon: 'target', color: '#ef4444' },
    { id: 'tip', label: 'Tip', icon: 'circle-check', color: '#14b8a6' }
];
export const calloutVariant = id => CALLOUT_VARIANTS.find(v => v.id === id) || CALLOUT_VARIANTS[0];

export const CODE_LANGUAGES = [
    ['auto', 'Auto'], ['plaintext', 'Texto plano'], ['python', 'Python'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'],
    ['java', 'Java'], ['c', 'C'], ['cpp', 'C++'], ['csharp', 'C#'], ['go', 'Go'], ['rust', 'Rust'], ['kotlin', 'Kotlin'],
    ['swift', 'Swift'], ['php', 'PHP'], ['ruby', 'Ruby'], ['r', 'R'], ['sql', 'SQL'], ['bash', 'Bash'], ['xml', 'HTML / XML'],
    ['css', 'CSS'], ['json', 'JSON'], ['yaml', 'YAML'], ['markdown', 'Markdown'], ['lua', 'Lua'], ['vbnet', 'VB.NET']
];

// --- Librerías bajo demanda ---
export const libs = {
    hljs: () => loadScript('vendor/hljs/highlight.min.js').then(() => window.hljs),
    katex: () => { loadStyle('vendor/katex/katex.min.css'); return loadScript('vendor/katex/katex.min.js').then(() => window.katex); }
};

export function highlightCode(code, lang) {
    const hljs = window.hljs;
    if (!hljs) return escapeHtml(code);
    try {
        if (lang && lang !== 'auto' && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
        if (lang === 'plaintext') return escapeHtml(code);
        return hljs.highlightAuto(code).value;
    } catch (_) {
        return escapeHtml(code);
    }
}

export function renderMath(el, latex, displayMode = true) {
    const src = String(latex || '').trim();
    if (!src) {
        el.innerHTML = '<span class="math-empty">Fórmula vacía: haz clic para escribir LaTeX</span>';
        return;
    }
    if (!window.katex) {
        el.innerHTML = `<code class="math-fallback">${escapeHtml(src)}</code>`;
        libs.katex().then(() => renderMath(el, latex, displayMode)).catch(() => {});
        return;
    }
    try {
        window.katex.render(src, el, { displayMode, throwOnError: false, strict: 'ignore', trust: false, output: 'htmlAndMathml' });
    } catch (err) {
        el.innerHTML = `<span class="math-error">${escapeHtml(err.message)}</span>`;
    }
}

// --- YouTube ---
export function extractYouTubeID(url) {
    if (!url) return null;
    const match = String(url).trim().match(/^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|live\/|shorts\/|watch\?(?:.*&)?v=))([\w-]{11})(?:\S*)?$/);
    return match ? match[1] : null;
}

// --- Geometría de imágenes (recorte no destructivo + rotación) ---
const clampPct = v => Math.min(90, Math.max(0, Number(v) || 0));

export function imageGeometry(data, natW, natH) {
    const rot = (((Number(data.rotation) || 0) % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const W0 = swap ? natH : natW;
    const H0 = swap ? natW : natH;
    let l = clampPct(data.cropLeft), r = clampPct(data.cropRight), t = clampPct(data.cropTop), b = clampPct(data.cropBottom);
    if (l + r > 90) r = Math.max(0, 90 - l);
    if (t + b > 90) b = Math.max(0, 90 - t);
    const fw = (100 - l - r) / 100;
    const fh = (100 - t - b) / 100;
    return { rot, swap, W0, H0, l, r, t, b, fw, fh, aspect: (W0 * fw) / (H0 * fh) };
}

/** Estructura de la imagen recortada/rotada sin modificar el archivo original. */
export function imageFrameHTML(data, natW, natH) {
    const g = imageGeometry(data, natW, natH);
    const scale = Math.min(100, Math.max(20, Number(data.scale) || 100));
    const imgW = g.swap ? (natW / natH) * 100 : 100;
    const imgH = g.swap ? (natH / natW) * 100 : 100;
    return `<div class="img-frame" style="width:${scale}%;aspect-ratio:${g.aspect.toFixed(5)}">
        <div class="img-full" style="width:${(100 / g.fw).toFixed(4)}%;height:${(100 / g.fh).toFixed(4)}%;left:${(-g.l / g.fw).toFixed(4)}%;top:${(-g.t / g.fh).toFixed(4)}%">
            <img src="${escapeHtml(data.src)}" alt="" draggable="false" style="width:${imgW.toFixed(4)}%;height:${imgH.toFixed(4)}%;transform:translate(-50%,-50%) rotate(${g.rot}deg)">
        </div>
    </div>`;
}

export function getNaturalSize(data) {
    if (data.width && data.height) return Promise.resolve({ w: Number(data.width), h: Number(data.height) });
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
        img.onerror = () => resolve({ w: 4, h: 3 });
        img.src = data.src;
    });
}

/** Renderiza la imagen recortada y rotada a un canvas (para PDF, donde html2canvas no soporta clip-path). */
export async function renderImageToDataURL(data, maxSide = 1800) {
    const { w, h } = await getNaturalSize(data);
    const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = data.src;
    });
    const g = imageGeometry(data, w, h);
    const cropW = g.W0 * g.fw, cropH = g.H0 * g.fh;
    const ratio = Math.min(1, maxSide / Math.max(cropW, cropH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(cropW * ratio));
    canvas.height = Math.max(1, Math.round(cropH * ratio));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(ratio, ratio);
    ctx.translate(-g.W0 * g.l / 100, -g.H0 * g.t / 100);
    ctx.translate(g.W0 / 2, g.H0 / 2);
    ctx.rotate(g.rot * Math.PI / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    return canvas.toDataURL('image/jpeg', 0.9);
}

// --- Render de bloques ---
function gutter() {
    return `<div class="block-gutter" contenteditable="false">
        <button type="button" class="gutter-btn" data-action="block-add" tabindex="-1" aria-label="Añadir bloque debajo" title="Añadir bloque">${icon('plus')}</button>
        <button type="button" class="gutter-btn drag-handle" data-action="block-menu" draggable="true" tabindex="-1" aria-label="Opciones del bloque" title="Arrastra para mover · clic para opciones">${icon('grip-vertical')}</button>
    </div>`;
}

const editable = (type, html, extraClass = '') =>
    `<div class="block-text ${extraClass}" contenteditable="true" spellcheck="true" data-placeholder="${escapeHtml(PLACEHOLDERS[type] || '')}">${sanitizeInline(html)}</div>`;

function codeBody(block) {
    const lang = block.data.lang || 'auto';
    const code = block.text;
    const options = CODE_LANGUAGES.map(([v, l]) => `<option value="${v}" ${v === lang ? 'selected' : ''}>${l}</option>`).join('');
    return `<div class="code-block" contenteditable="false">
        <div class="code-header">
            <span class="code-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            <select class="code-lang" aria-label="Lenguaje">${options}</select>
            <button type="button" class="code-copy" data-action="code-copy">${icon('copy')}<span>Copiar</span></button>
        </div>
        <div class="code-editor">
            <pre class="code-highlight" aria-hidden="true"><code class="hljs"></code></pre>
            <textarea class="code-input" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="soft" aria-label="Código" placeholder="// Escribe o pega tu código aquí">${escapeHtml(code)}</textarea>
        </div>
    </div>`;
}

function mathBody(block) {
    return `<div class="math-block ${block.text.trim() ? '' : 'is-editing'}" contenteditable="false">
        <div class="math-render" data-action="math-edit" tabindex="0" role="button" aria-label="Editar fórmula"></div>
        <div class="math-editor">
            <div class="math-editor-label">${icon('sigma')} LaTeX</div>
            <textarea class="math-input" spellcheck="false" autocapitalize="off" autocomplete="off" rows="2" placeholder="Ej. \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}">${escapeHtml(block.text)}</textarea>
            <div class="math-editor-actions"><span class="math-hint">Vista previa en vivo · <kbd>Esc</kbd> o <kbd>${'Ctrl'}+Enter</kbd> para terminar</span><button type="button" class="btn btn-sm btn-primary" data-action="math-done">Listo</button></div>
        </div>
    </div>`;
}

function tableBody(block) {
    let rows = Array.isArray(block.data.rows) && block.data.rows.length ? block.data.rows : [['', '', ''], ['', '', ''], ['', '', '']];
    const cols = Math.max(1, ...rows.map(r => r.length));
    rows = rows.map(r => Array.from({ length: cols }, (_, i) => r[i] || ''));
    const header = block.data.header !== false;
    const body = rows.map((r, ri) => `<tr>${r.map(c => `<td class="cell ${header && ri === 0 ? 'is-header' : ''}" contenteditable="true">${sanitizeInline(c)}</td>`).join('')}</tr>`).join('');
    return `<div class="table-block" contenteditable="false">
        <div class="table-toolbar" role="toolbar" aria-label="Opciones de tabla">
            <button type="button" data-action="table-add-row" title="Agregar fila">${icon('between-horizontal-start')}<span>Fila</span></button>
            <button type="button" data-action="table-add-col" title="Agregar columna">${icon('between-vertical-start')}<span>Columna</span></button>
            <button type="button" data-action="table-del-row" title="Eliminar fila actual">${icon('minus')}<span>Fila</span></button>
            <button type="button" data-action="table-del-col" title="Eliminar columna actual">${icon('minus')}<span>Columna</span></button>
            <button type="button" data-action="table-toggle-header" class="${header ? 'is-active' : ''}" title="Encabezado">${icon('heading')}<span>Encabezado</span></button>
        </div>
        <div class="table-scroll"><table class="note-table ${header ? 'has-header' : ''}"><tbody>${body}</tbody></table></div>
    </div>`;
}

function imageBody(block) {
    if (!block.data.src) {
        return `<div class="media-placeholder" contenteditable="false" data-action="image-upload" role="button" tabindex="0">
            ${icon('image-plus')}
            <div><p class="media-title">Sube una imagen</p><p class="media-sub">Toca para elegir o arrastra y suelta aquí · se comprime automáticamente</p></div>
        </div>`;
    }
    return `<figure class="image-block" contenteditable="false">
        <div class="image-stage" data-action="image-edit" title="Editar imagen"><div class="img-loading"></div></div>
        <div class="image-actions">
            <button type="button" data-action="image-edit">${icon('crop')}<span>Editar</span></button>
            <button type="button" data-action="image-replace">${icon('refresh-cw')}<span>Reemplazar</span></button>
        </div>
        <figcaption class="block-text image-caption" contenteditable="true" data-placeholder="Añade una descripción…">${sanitizeInline(block.text)}</figcaption>
    </figure>`;
}

function youtubeBody(block) {
    const id = extractYouTubeID(block.data.url);
    if (!id) {
        return `<div class="media-placeholder is-form" contenteditable="false">
            ${icon('square-play')}
            <form class="youtube-form" data-action="youtube-submit">
                <input type="url" class="input" inputmode="url" placeholder="Pega el enlace de YouTube…" value="${escapeHtml(block.data.url || '')}" aria-label="Enlace de YouTube">
                <button type="submit" class="btn btn-primary btn-sm">Insertar</button>
            </form>
            ${block.data.url ? '<p class="media-error">Ese enlace no parece un video de YouTube válido.</p>' : ''}
        </div>`;
    }
    const watch = `https://www.youtube.com/watch?v=${id}`;
    return `<div class="youtube-block" contenteditable="false">
        <div class="youtube-frame">
            <iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0" title="Video de YouTube" loading="lazy" frameborder="0"
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
        </div>
        <a class="youtube-link" href="${watch}" target="_blank" rel="noopener noreferrer">${icon('external-link')} Abrir en YouTube</a>
    </div>`;
}

export function renderBlock(block) {
    const b = { id: block.id || generateId(), type: block.type || 'p', text: typeof block.text === 'string' ? block.text : '', data: { ...(block.data || {}) } };
    const el = document.createElement('div');
    el.className = 'block';
    el.dataset.id = b.id;
    el.dataset.type = b.type;
    el._data = b.data;
    let body = '';
    switch (b.type) {
        case 'p': case 'h1': case 'h2': case 'h3': case 'ul': case 'ol': case 'quote':
            body = editable(b.type, b.text);
            break;
        case 'todo':
            body = `<label class="todo-check" contenteditable="false"><input type="checkbox" ${b.data.checked ? 'checked' : ''} aria-label="Completada"><span class="todo-box">${icon('check')}</span></label>${editable('todo', b.text)}`;
            if (b.data.checked) el.classList.add('is-checked');
            break;
        case 'callout': {
            const v = calloutVariant(b.data.variant);
            b.data.variant = v.id;
            el.dataset.variant = v.id;
            body = `<div class="callout" style="--callout:${v.color}"><button type="button" class="callout-icon" data-action="callout-variant" contenteditable="false" title="Cambiar estilo (${escapeHtml(v.label)})" aria-label="Cambiar estilo">${icon(v.icon)}</button>${editable('callout', b.text)}</div>`;
            break;
        }
        case 'divider':
            body = '<div class="divider" contenteditable="false" tabindex="0" role="separator"><hr></div>';
            break;
        case 'code':
            if (!b.data.plain) b.text = htmlToText(b.text); // los bloques antiguos guardaban HTML
            b.data.plain = true;
            b.data.lang = b.data.lang || 'auto';
            body = codeBody(b);
            break;
        case 'math': body = mathBody(b); break;
        case 'table': body = tableBody(b); break;
        case 'image': body = imageBody(b); break;
        case 'youtube': body = youtubeBody(b); break;
        default:
            el.dataset.type = 'p';
            body = editable('p', b.text);
    }
    el.innerHTML = `${gutter()}<div class="block-body">${body}</div>`;
    hydrateBlock(el, b);
    return el;
}

/** Pasos que necesitan el DOM real (resaltado, KaTeX, imagen). */
export function hydrateBlock(el, b) {
    if (b.type === 'code') refreshCodeHighlight(el);
    if (b.type === 'math') renderMath(el.querySelector('.math-render'), b.text);
    if (b.type === 'image' && b.data.src) mountImage(el);
}

export function refreshCodeHighlight(el) {
    const ta = el.querySelector('.code-input');
    const out = el.querySelector('.code-highlight code');
    if (!ta || !out) return;
    const lang = el.querySelector('.code-lang').value;
    const code = ta.value;
    // El espacio final evita que el último salto de línea colapse y desalinee la capa.
    out.innerHTML = highlightCode(code, lang) + (code.endsWith('\n') || !code ? ' ' : '');
    if (!window.hljs) libs.hljs().then(() => refreshCodeHighlight(el)).catch(() => {});
}

export async function mountImage(el) {
    const data = el._data;
    const stage = el.querySelector('.image-stage');
    if (!stage || !data.src) return;
    const { w, h } = await getNaturalSize(data);
    if (!data.width) { data.width = w; data.height = h; }
    stage.innerHTML = imageFrameHTML(data, w, h);
}

// --- Serialización ---
export function serializeBlock(el) {
    const type = el.dataset.type;
    const data = { ...(el._data || {}) };
    let text = '';
    if (isTextType(type)) {
        const t = el.querySelector('.block-text');
        text = t ? sanitizeInline(t.innerHTML) : '';
        if (type === 'todo') data.checked = !!el.querySelector('.todo-check input').checked;
        if (type === 'callout') data.variant = el.dataset.variant || 'info';
    } else if (type === 'code') {
        text = el.querySelector('.code-input').value;
        data.lang = el.querySelector('.code-lang').value;
        data.plain = true;
    } else if (type === 'math') {
        text = el.querySelector('.math-input').value;
    } else if (type === 'table') {
        const rows = Array.from(el.querySelectorAll('tr')).map(tr => Array.from(tr.cells).map(td => sanitizeInline(td.innerHTML)));
        data.rows = rows;
        data.header = el.querySelector('.note-table').classList.contains('has-header');
    } else if (type === 'image') {
        const cap = el.querySelector('.image-caption');
        text = cap ? sanitizeInline(cap.innerHTML) : '';
    }
    return { id: el.dataset.id, type, text, data };
}

/** Texto plano de un bloque (búsqueda, estadísticas y vistas previas). */
export function blockPlainText(block) {
    if (!block) return '';
    if (block.type === 'table') return (block.data.rows || []).flat().map(htmlToText).join(' ');
    if (block.type === 'code') return block.data && block.data.plain ? block.text : htmlToText(block.text);
    if (block.type === 'math') return block.text || '';
    if (block.type === 'youtube' || block.type === 'divider') return '';
    return htmlToText(block.text || '');
}

export { safeUrl };
