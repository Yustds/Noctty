// ==========================================
// Utilidades de interfaz: íconos, toasts, modales, diálogos y menús flotantes
// ==========================================
import { ICONS } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function debounce(fn, wait) {
    let t;
    const d = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
    d.flush = (...args) => { clearTimeout(t); fn(...args); };
    d.cancel = () => clearTimeout(t);
    return d;
}

export const isTouch = () => window.matchMedia('(hover: none)').matches;
export const isMac = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
export const modKey = () => (isMac() ? '⌘' : 'Ctrl');

// --- Íconos (SVG embebidos, funcionan offline) ---
export function icon(name, cls = '') {
    const body = ICONS[name] || ICONS['circle'] || '';
    return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function hydrateIcons(root = document) {
    $$('i[data-icon]', root).forEach(el => {
        const tpl = document.createElement('template');
        tpl.innerHTML = icon(el.dataset.icon, el.className);
        const svg = tpl.content.firstElementChild;
        if (el.id) svg.id = el.id;
        el.replaceWith(svg);
    });
}

// --- Fechas ---
const rtf = typeof Intl !== 'undefined' && Intl.RelativeTimeFormat ? new Intl.RelativeTimeFormat('es', { numeric: 'auto' }) : null;
export function relativeTime(ts) {
    if (!ts) return '';
    const diff = (ts - Date.now()) / 1000;
    const abs = Math.abs(diff);
    if (abs < 45) return 'hace un momento';
    const units = [['minute', 60], ['hour', 3600], ['day', 86400], ['week', 604800], ['month', 2592000], ['year', 31536000]];
    let unit = 'minute', value = diff / 60;
    for (let i = units.length - 1; i >= 0; i--) {
        if (abs >= units[i][1]) { unit = units[i][0]; value = diff / units[i][1]; break; }
    }
    return rtf ? rtf.format(Math.round(value), unit) : new Date(ts).toLocaleDateString('es');
}
export function formatDate(ts) {
    return new Date(ts).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
}
export function formatBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

// --- Carga diferida de librerías (vendor/) ---
const scriptCache = new Map();
export function loadScript(src) {
    if (!scriptCache.has(src)) {
        scriptCache.set(src, new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => { scriptCache.delete(src); reject(new Error(`No se pudo cargar ${src}`)); };
            document.head.appendChild(s);
        }));
    }
    return scriptCache.get(src);
}
export function loadStyle(href) {
    if (document.querySelector(`link[href="${href}"]`)) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    document.head.appendChild(l);
}

// --- Descargas ---
export function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
        ta.remove();
        return ok;
    }
}

// --- Toasts ---
export function toast(title, description = '', { type = 'success', action = null, duration = 3500 } = {}) {
    const container = $('#toast-container');
    if (!container) return;
    const iconName = { success: 'check', error: 'circle-alert', info: 'info', warning: 'triangle-alert' }[type] || 'info';
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `<span class="toast-icon">${icon(iconName)}</span>
        <div class="toast-body"><p class="toast-title">${escapeHtml(title)}</p>${description ? `<p class="toast-desc">${escapeHtml(description)}</p>` : ''}</div>
        ${action ? `<button class="toast-action" type="button">${escapeHtml(action.label)}</button>` : ''}`;
    container.appendChild(el);
    // Máximo 3 toasts visibles: los más antiguos se descartan.
    const live = Array.from(container.children);
    live.slice(0, Math.max(0, live.length - 3)).forEach(old => old.remove());
    requestAnimationFrame(() => el.classList.add('is-visible'));
    const close = () => {
        el.classList.remove('is-visible');
        setTimeout(() => el.remove(), 250);
    };
    if (action) {
        el.querySelector('.toast-action').addEventListener('click', () => { action.onClick(); close(); });
    }
    setTimeout(close, action ? Math.max(duration, 6000) : duration);
    return close;
}

// --- Modales ---
const modalStack = [];
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal || modal.classList.contains('is-open')) return;
    closeMenu();
    modal.hidden = false;
    modal._returnFocus = document.activeElement;
    modalStack.push(modal);
    requestAnimationFrame(() => {
        modal.classList.add('is-open');
        const target = modal.querySelector('[autofocus]') || modal.querySelector('.modal-panel ' + FOCUSABLE.split(',')[0]);
        if (target && !isTouch()) target.focus({ preventScroll: true });
        else if (target && target.matches('input[type="text"], input[type="search"]')) target.focus({ preventScroll: true });
    });
    modal.dispatchEvent(new CustomEvent('modal:open'));
}

export function closeModal(id) {
    const modal = typeof id === 'string' ? document.getElementById(id) : id;
    if (!modal || !modal.classList.contains('is-open')) return;
    modal.classList.remove('is-open');
    const idx = modalStack.indexOf(modal);
    if (idx > -1) modalStack.splice(idx, 1);
    setTimeout(() => { if (!modal.classList.contains('is-open')) modal.hidden = true; }, 200);
    const back = modal._returnFocus;
    if (back && document.contains(back) && typeof back.focus === 'function') back.focus({ preventScroll: true });
    modal.dispatchEvent(new CustomEvent('modal:close'));
}

export function toggleModal(id) {
    const modal = document.getElementById(id);
    if (modal && modal.classList.contains('is-open')) closeModal(id);
    else openModal(id);
}

export const topModal = () => modalStack[modalStack.length - 1] || null;

export function initModals() {
    document.addEventListener('click', e => {
        const closer = e.target.closest('[data-close-modal]');
        if (closer) { closeModal(closer.closest('.modal')); return; }
        if (e.target.classList && e.target.classList.contains('modal') && e.target.classList.contains('is-open')) {
            if (e.target.dataset.static !== 'true') closeModal(e.target);
        }
    });
    document.addEventListener('keydown', e => {
        const modal = topModal();
        if (!modal) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            if (modal.dataset.static !== 'true') closeModal(modal);
        } else if (e.key === 'Tab') {
            // Trampa de foco simple dentro del modal activo.
            const items = $$(FOCUSABLE, modal).filter(el => el.offsetParent !== null);
            if (!items.length) return;
            const first = items[0], last = items[items.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });
}

/** Diálogo de confirmación propio (reemplaza a window.confirm, que bloquea y se ve mal en móvil). */
export function confirmDialog({ title, message = '', confirmText = 'Confirmar', cancelText = 'Cancelar', danger = false, iconName = null }) {
    return new Promise(resolve => {
        const modal = $('#confirm-modal');
        $('#confirm-title', modal).textContent = title;
        $('#confirm-message', modal).textContent = message;
        const ok = $('#confirm-ok', modal);
        const cancel = $('#confirm-cancel', modal);
        ok.textContent = confirmText;
        cancel.textContent = cancelText;
        ok.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
        $('#confirm-icon', modal).innerHTML = icon(iconName || (danger ? 'triangle-alert' : 'info'));
        $('#confirm-icon', modal).className = `confirm-icon ${danger ? 'is-danger' : ''}`;
        let done = false;
        const finish = value => {
            if (done) return;
            done = true;
            ok.removeEventListener('click', onOk);
            cancel.removeEventListener('click', onCancel);
            modal.removeEventListener('modal:close', onClose);
            closeModal(modal);
            resolve(value);
        };
        const onOk = () => finish(true);
        const onCancel = () => finish(false);
        const onClose = () => finish(false);
        ok.addEventListener('click', onOk);
        cancel.addEventListener('click', onCancel);
        modal.addEventListener('modal:close', onClose);
        openModal('confirm-modal');
        setTimeout(() => (danger ? cancel : ok).focus({ preventScroll: true }), 60);
    });
}

// --- Menú flotante genérico (popover) ---
let menuState = null;

/**
 * items: [{ id, label, icon, danger, shortcut, divider, active, color }]
 * anchor: elemento o DOMRect. onSelect(id) se llama al elegir.
 */
export function openMenu(anchor, items, onSelect, { align = 'start', className = '', header = '' } = {}) {
    closeMenu();
    const menu = $('#popover-menu');
    menu.className = `popover ${className}`;
    menu.innerHTML = (header ? `<div class="popover-header">${escapeHtml(header)}</div>` : '') + items.map(it => {
        if (it.divider) return '<div class="popover-divider" role="separator"></div>';
        return `<button type="button" role="menuitem" class="popover-item ${it.danger ? 'is-danger' : ''} ${it.active ? 'is-active' : ''}" data-menu-id="${escapeHtml(it.id)}">
            ${it.icon ? `<span class="popover-icon" ${it.color ? `style="color:${it.color}"` : ''}>${icon(it.icon)}</span>` : ''}
            <span class="popover-label">${escapeHtml(it.label)}</span>
            ${it.shortcut ? `<kbd>${escapeHtml(it.shortcut)}</kbd>` : ''}
            ${it.active ? `<span class="popover-check">${icon('check')}</span>` : ''}
        </button>`;
    }).join('');
    menu.hidden = false;
    const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
    positionFloating(menu, rect, { align });
    requestAnimationFrame(() => menu.classList.add('is-open'));
    const onClick = e => {
        const btn = e.target.closest('[data-menu-id]');
        if (!btn) return;
        e.stopPropagation();
        const id = btn.dataset.menuId;
        closeMenu();
        onSelect(id);
    };
    menu.addEventListener('click', onClick);
    const onKey = e => {
        const buttons = $$('.popover-item', menu);
        const idx = buttons.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); buttons[(idx + 1) % buttons.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); buttons[(idx - 1 + buttons.length) % buttons.length].focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
    };
    menu.addEventListener('keydown', onKey);
    menuState = { menu, onClick, onKey, returnFocus: anchor instanceof Element ? anchor : null };
    if (!isTouch()) setTimeout(() => { const first = menu.querySelector('.popover-item'); if (first) first.focus({ preventScroll: true }); }, 30);
}

export function closeMenu(restoreFocus = false) {
    if (!menuState) return;
    const { menu, onClick, onKey, returnFocus } = menuState;
    menu.removeEventListener('click', onClick);
    menu.removeEventListener('keydown', onKey);
    menu.classList.remove('is-open');
    menu.hidden = true;
    menuState = null;
    if (restoreFocus && returnFocus) returnFocus.focus({ preventScroll: true });
}
export const isMenuOpen = () => !!menuState;

/** Coloca un elemento position:fixed junto a un rect, dentro del viewport (incluye teclado móvil). */
export function positionFloating(el, rect, { align = 'start', gap = 6, placement = 'bottom' } = {}) {
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const offX = vv ? vv.offsetLeft : 0;
    const offY = vv ? vv.offsetTop : 0;
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.maxHeight = '';
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = align === 'end' ? rect.right - w : align === 'center' ? rect.left + rect.width / 2 - w / 2 : rect.left;
    left = Math.min(Math.max(8 + offX, left), offX + vw - w - 8);
    let top;
    const below = rect.bottom + gap;
    const above = rect.top - gap - h;
    const spaceBelow = offY + vh - 8 - below;
    const spaceAbove = rect.top - gap - (offY + 8);
    if (placement === 'top') top = above >= offY + 8 ? above : below;
    else if (h <= spaceBelow || spaceBelow >= 200 || spaceBelow >= spaceAbove) top = below; // preferimos abajo, encogiendo si hace falta
    else top = Math.max(offY + 8, above);
    if (top === below && h > spaceBelow) el.style.maxHeight = `${Math.max(140, spaceBelow)}px`;
    else if (top !== below && h > spaceAbove) el.style.maxHeight = `${Math.max(140, spaceAbove)}px`;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(Math.max(offY + 8, top))}px`;
}
