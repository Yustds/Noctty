// ==========================================
// Menú de comandos "/" (filtrable y navegable con teclado)
// ==========================================
import { icon, escapeHtml, positionFloating } from '../ui.js';

export const SLASH_ITEMS = [
    { type: 'p', label: 'Texto', desc: 'Párrafo simple', icon: 'type', keys: 'texto parrafo text paragraph p' },
    { type: 'h1', label: 'Título 1', desc: 'Encabezado de sección grande', icon: 'heading-1', keys: 'titulo h1 heading encabezado #', md: '#' },
    { type: 'h2', label: 'Título 2', desc: 'Encabezado mediano', icon: 'heading-2', keys: 'titulo h2 subtitulo heading ##', md: '##' },
    { type: 'h3', label: 'Título 3', desc: 'Encabezado pequeño', icon: 'heading-3', keys: 'titulo h3 heading ###', md: '###' },
    { type: 'ul', label: 'Lista con viñetas', desc: 'Lista simple', icon: 'list', keys: 'lista vinetas bullet ul -', md: '-' },
    { type: 'ol', label: 'Lista numerada', desc: 'Pasos en orden', icon: 'list-ordered', keys: 'lista numerada ol numbered 1.', md: '1.' },
    { type: 'todo', label: 'Checklist', desc: 'Tareas con casilla', icon: 'square-check', keys: 'todo tarea check checklist pendiente []', md: '[]' },
    { type: 'quote', label: 'Cita', desc: 'Texto citado', icon: 'quote', keys: 'cita quote >', md: '>' },
    { type: 'callout', label: 'Callout', desc: 'Definición, fórmula o alerta de examen', icon: 'lightbulb', keys: 'callout nota destacada alerta definicion examen importante tip' },
    { type: 'code', label: 'Código', desc: 'Con resaltado de sintaxis', icon: 'code-xml', keys: 'codigo code programa snippet ```', md: '```' },
    { type: 'math', label: 'Fórmula (LaTeX)', desc: 'Ecuación renderizada con KaTeX', icon: 'sigma', keys: 'math formula latex ecuacion katex matematica $$', md: '$$' },
    { type: 'table', label: 'Tabla', desc: 'Filas y columnas editables', icon: 'table', keys: 'tabla table grid' },
    { type: 'image', label: 'Imagen', desc: 'Sube una foto (se comprime sola)', icon: 'image', keys: 'imagen foto image picture' },
    { type: 'youtube', label: 'Video de YouTube', desc: 'Incrustado sin cookies', icon: 'square-play', keys: 'video youtube yt' },
    { type: 'divider', label: 'Divisor', desc: 'Línea separadora', icon: 'minus', keys: 'divisor linea separador divider hr ---', md: '---' }
];

const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

let menu = null;
let current = null; // { block, items, index, onSelect }

function render() {
    if (!current) return;
    const { items, index } = current;
    if (!items.length) {
        menu.innerHTML = '<div class="slash-empty">Sin resultados</div>';
        return;
    }
    menu.innerHTML = `<div class="slash-header">Bloques básicos</div>` + items.map((it, i) => `
        <button type="button" class="slash-item ${i === index ? 'is-active' : ''}" data-index="${i}" role="option" aria-selected="${i === index}">
            <span class="slash-icon">${icon(it.icon)}</span>
            <span class="slash-text"><span class="slash-label">${escapeHtml(it.label)}</span><span class="slash-desc">${escapeHtml(it.desc)}</span></span>
            ${it.md ? `<kbd>${escapeHtml(it.md)}</kbd>` : ''}
        </button>`).join('');
    const active = menu.querySelector('.slash-item.is-active');
    if (active) active.scrollIntoView({ block: 'nearest' });
}

function caretRect(fallbackEl) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0).cloneRange();
        r.collapse(true);
        const rects = r.getClientRects();
        if (rects.length && rects[0].height) return rects[0];
    }
    return fallbackEl.getBoundingClientRect();
}

export function initSlashMenu() {
    menu = document.getElementById('slash-menu');
    menu.addEventListener('mousedown', e => e.preventDefault()); // no perder el foco del bloque
    menu.addEventListener('click', e => {
        const btn = e.target.closest('.slash-item');
        if (!btn || !current) return;
        choose(Number(btn.dataset.index));
    });
    menu.addEventListener('mousemove', e => {
        const btn = e.target.closest('.slash-item');
        if (!btn || !current) return;
        const i = Number(btn.dataset.index);
        if (i !== current.index) { current.index = i; render(); }
    });
}

export function updateSlashMenu(block, textEl, text, onSelect) {
    const query = norm(text.slice(1));
    if (query.length > 24 || /\s{2,}|\n/.test(query)) { closeSlashMenu(); return; }
    const items = SLASH_ITEMS.filter(it => !query || norm(`${it.label} ${it.keys}`).includes(query.trim()));
    if (!items.length && query.endsWith(' ')) { closeSlashMenu(); return; }
    const sameBlock = current && current.block === block;
    current = { block, items, index: sameBlock ? Math.min(current.index, Math.max(0, items.length - 1)) : 0, onSelect };
    menu.hidden = false;
    render();
    positionFloating(menu, caretRect(textEl), { gap: 8 });
    requestAnimationFrame(() => menu.classList.add('is-open'));
}

function choose(i) {
    if (!current) return;
    const item = current.items[i];
    const { block, onSelect } = current;
    closeSlashMenu();
    if (item) onSelect(block, item.type);
}

export const isSlashOpen = () => !!current;

/** Devuelve true si consumió la tecla. */
export function handleSlashKey(e) {
    if (!current) return false;
    const n = current.items.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) { current.index = (current.index + 1) % n; render(); } return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (n) { current.index = (current.index - 1 + n) % n; render(); } return true; }
    if (e.key === 'Enter' || e.key === 'Tab') {
        if (!n) { closeSlashMenu(); return false; }
        e.preventDefault();
        choose(current.index);
        return true;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSlashMenu(); return true; }
    return false;
}

export function closeSlashMenu() {
    current = null;
    if (!menu) return;
    menu.classList.remove('is-open');
    menu.hidden = true;
}
