// ==========================================
// Editor modular por bloques
// ==========================================
import { state, saveNotes, findNote, findSubject, mySubjects, generateId, colorHex } from '../store.js';
import { $, $$, escapeHtml, icon, toast, debounce, openMenu, closeMenu, relativeTime, isTouch, modKey, copyText } from '../ui.js';
import { renderBlock, serializeBlock, isTextType, refreshCodeHighlight, renderMath, blockPlainText,
    CALLOUT_VARIANTS, calloutVariant, extractYouTubeID, libs } from './blocks.js';
import { sanitizeInline, splitPastedHtml, plainTextToHtml } from './sanitize.js';
import { initSlashMenu, updateSlashMenu, closeSlashMenu, handleSlashKey, isSlashOpen } from './slash.js';
import { initToolbar, hideToolbar } from './toolbar.js';
import { initImageEditor, openImageEditor } from './image-editor.js';
import { compressImage, pickFile } from '../images.js';

let root;            // #editor-blocks
let titleEl;         // #editor-title
let currentNoteId = null;
let lastSavedJSON = '';
let hooks = { onChange: () => {}, onExit: () => {} };
let dragState = null;

export const getCurrentNoteId = () => currentNoteId;
export const isEditorOpen = () => !!currentNoteId;

// ------------------------------------------
// Utilidades de cursor
// ------------------------------------------
const textOf = el => (el.textContent || '').replace(/ /g, ' ');
const blockOf = node => (node && (node.nodeType === 1 ? node : node.parentElement))?.closest('.block') || null;
const mainText = block => block && block.querySelector(':scope > .block-body .block-text, :scope > .block-body .callout > .block-text');

function placeCaret(el, atStart = false) {
    if (!el) return;
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(atStart);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    scrollIntoViewIfNeeded(el);
}

function scrollIntoViewIfNeeded(el) {
    const r = el.getBoundingClientRect();
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    if (r.bottom > vh - 60 || r.top < 70) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function caretRange() {
    const sel = window.getSelection();
    return sel && sel.rangeCount ? sel.getRangeAt(0) : null;
}

function isCaretAtStart(el) {
    const r = caretRange();
    if (!r || !r.collapsed) return false;
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(r.startContainer, r.startOffset);
    return pre.toString().length === 0 && !pre.cloneContents().querySelector('img,br');
}

function isCaretAtEnd(el) {
    const r = caretRange();
    if (!r || !r.collapsed) return false;
    const post = document.createRange();
    post.selectNodeContents(el);
    post.setStart(r.endContainer, r.endOffset);
    return post.toString().replace(/\n$/, '').length === 0;
}

function caretLine(el, which) {
    const r = caretRange();
    if (!r || !r.collapsed) return false;
    if (!textOf(el).trim()) return true;
    const rects = r.getClientRects();
    const caret = rects.length ? rects[0] : null;
    if (!caret || !caret.height) return which === 'first' ? isCaretAtStart(el) : isCaretAtEnd(el);
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const lh = parseFloat(style.lineHeight) || caret.height * 1.4;
    return which === 'first' ? caret.top - box.top < lh * 0.9 : box.bottom - caret.bottom < lh * 0.9;
}

/** Elimina los primeros n caracteres visibles del elemento conservando el formato del resto. */
function stripLeadingChars(el, n) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while (n > 0 && (node = walker.nextNode())) {
        const take = Math.min(n, node.nodeValue.length);
        node.nodeValue = node.nodeValue.slice(take);
        n -= take;
    }
}

// ------------------------------------------
// Bloques: crear, convertir, mover, enfocar
// ------------------------------------------
export function focusBlock(block, atStart = false) {
    if (!block) return;
    const type = block.dataset.type;
    if (isTextType(type)) return placeCaret(mainText(block), atStart);
    if (type === 'code') {
        const ta = block.querySelector('.code-input');
        ta.focus({ preventScroll: true });
        const pos = atStart ? 0 : ta.value.length;
        ta.setSelectionRange(pos, pos);
        scrollIntoViewIfNeeded(ta);
        return;
    }
    if (type === 'math') return openMath(block);
    if (type === 'table') return placeCaret(block.querySelector('.cell'), atStart);
    if (type === 'image') {
        const cap = block.querySelector('.image-caption');
        if (cap) return placeCaret(cap, atStart);
        const ph = block.querySelector('.media-placeholder');
        if (ph) ph.focus();
        return;
    }
    if (type === 'youtube') {
        const input = block.querySelector('input');
        if (input) return input.focus();
    }
    const focusable = block.querySelector('[tabindex="0"]');
    if (focusable) focusable.focus();
}

function insertBlockAfter(ref, data) {
    const el = renderBlock({ id: generateId(), text: '', data: {}, ...data });
    if (ref) ref.after(el); else root.appendChild(el);
    return el;
}

function convertBlock(block, newType, extraData = {}) {
    const old = serializeBlock(block);
    const keepText = isTextType(old.type) && isTextType(newType);
    const data = { ...extraData };
    if (newType === 'todo') data.checked = false;
    if (newType === 'callout') data.variant = extraData.variant || 'info';
    const el = renderBlock({ id: old.id, type: newType, text: keepText ? old.text : '', data });
    block.replaceWith(el);
    return el;
}

function moveBlock(block, dir) {
    if (dir < 0 && block.previousElementSibling) block.previousElementSibling.before(block);
    else if (dir > 0 && block.nextElementSibling) block.nextElementSibling.after(block);
    else return;
    block.classList.add('is-moved');
    setTimeout(() => block.classList.remove('is-moved'), 400);
    scheduleSave();
}

function duplicateBlock(block) {
    const copy = serializeBlock(block);
    const el = renderBlock({ ...copy, id: generateId(), data: JSON.parse(JSON.stringify(copy.data)) });
    block.after(el);
    scheduleSave();
    return el;
}

function deleteBlock(block) {
    const prev = block.previousElementSibling;
    const next = block.nextElementSibling;
    block.remove();
    if (!root.querySelector('.block')) insertBlockAfter(null, { type: 'p' });
    const target = prev || next || root.querySelector('.block');
    if (target && isTextType(target.dataset.type)) focusBlock(target, false);
    scheduleSave();
}

/** Aplica el tipo elegido en el menú "/" sobre un bloque (que ya fue limpiado del texto "/consulta"). */
async function applyBlockType(block, type) {
    const text = mainText(block);
    if (text) text.innerHTML = '';
    if (isTextType(type)) {
        const el = convertBlock(block, type);
        focusBlock(el, false);
    } else if (type === 'divider') {
        const el = convertBlock(block, 'divider');
        const next = el.nextElementSibling && isTextType(el.nextElementSibling.dataset.type) && !textOf(mainText(el.nextElementSibling)).trim()
            ? el.nextElementSibling : insertBlockAfter(el, { type: 'p' });
        focusBlock(next, true);
    } else if (type === 'image') {
        const el = convertBlock(block, 'image');
        ensureTrailingParagraph(el);
        const file = await pickFile('image/*');
        if (file) await setImageFromFile(el, file);
    } else {
        const el = convertBlock(block, type, type === 'code' ? { lang: 'auto', plain: true } : type === 'table' ? { header: true, rows: [['', '', ''], ['', '', ''], ['', '', '']] } : {});
        ensureTrailingParagraph(el);
        if (type === 'math') { libs.katex().catch(() => {}); openMath(el); }
        else focusBlock(el, true);
    }
    scheduleSave();
}

function ensureTrailingParagraph(block) {
    if (!block.nextElementSibling) insertBlockAfter(block, { type: 'p' });
}

// ------------------------------------------
// Imágenes y YouTube
// ------------------------------------------
async function setImageFromFile(block, file) {
    const status = toast('Procesando imagen…', 'Comprimiendo para ahorrar espacio.', { type: 'info', duration: 8000 });
    try {
        const res = await compressImage(file);
        const prev = block._data || {};
        const el = renderBlock({
            id: block.dataset.id,
            type: 'image',
            text: block.querySelector('.image-caption') ? block.querySelector('.image-caption').innerHTML : '',
            data: { src: res.src, width: res.width, height: res.height, scale: prev.scale || 100, rotation: 0, cropTop: 0, cropRight: 0, cropBottom: 0, cropLeft: 0 }
        });
        block.replaceWith(el);
        if (status) status();
        const saved = Math.max(0, res.originalBytes - Math.round(res.bytes / 1.37));
        toast('Imagen añadida', saved > 20480 ? `Comprimida: ahorraste ${(saved / 1024 / 1024).toFixed(2)} MB.` : 'Lista en tu apunte.');
        scheduleSave();
        return el;
    } catch (err) {
        if (status) status();
        toast('No se pudo agregar la imagen', err.message, { type: 'error' });
        return block;
    }
}

async function insertImageFiles(afterBlock, files) {
    let ref = afterBlock;
    for (const file of files) {
        const placeholder = insertBlockAfter(ref, { type: 'image' });
        ref = await setImageFromFile(placeholder, file);
    }
    ensureTrailingParagraph(ref);
}

function editImage(block) {
    openImageEditor(block._data, data => {
        const caption = block.querySelector('.image-caption');
        const el = renderBlock({ id: block.dataset.id, type: 'image', text: caption ? caption.innerHTML : '', data });
        block.replaceWith(el);
        scheduleSave();
    });
}

// ------------------------------------------
// Fórmulas
// ------------------------------------------
function openMath(block) {
    const wrap = block.querySelector('.math-block');
    wrap.classList.add('is-editing');
    const ta = block.querySelector('.math-input');
    autoGrow(ta);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
    scrollIntoViewIfNeeded(ta);
}

function closeMath(block, focusNext = false) {
    const wrap = block.querySelector('.math-block');
    const ta = block.querySelector('.math-input');
    renderMath(block.querySelector('.math-render'), ta.value);
    if (ta.value.trim()) wrap.classList.remove('is-editing');
    if (focusNext) {
        const next = block.nextElementSibling || insertBlockAfter(block, { type: 'p' });
        focusBlock(next, true);
    }
}

function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
}

// ------------------------------------------
// Tablas
// ------------------------------------------
function tableAction(block, action) {
    const table = block.querySelector('.note-table');
    const tbody = table.tBodies[0];
    const cell = block._lastCell && block.contains(block._lastCell) ? block._lastCell : null;
    const rowIdx = cell ? cell.parentElement.rowIndex : tbody.rows.length - 1;
    const colIdx = cell ? cell.cellIndex : tbody.rows[0].cells.length - 1;
    const cols = tbody.rows[0].cells.length;
    const newCell = () => { const td = document.createElement('td'); td.className = 'cell'; td.contentEditable = 'true'; return td; };
    if (action === 'table-add-row') {
        const tr = document.createElement('tr');
        for (let i = 0; i < cols; i++) tr.appendChild(newCell());
        tbody.rows[rowIdx].after(tr);
        placeCaret(tr.cells[Math.min(colIdx, cols - 1)], true);
    } else if (action === 'table-add-col') {
        Array.from(tbody.rows).forEach((tr, i) => {
            const td = newCell();
            if (i === 0 && table.classList.contains('has-header')) td.classList.add('is-header');
            tr.cells[colIdx].after(td);
        });
        placeCaret(tbody.rows[rowIdx].cells[colIdx + 1], true);
    } else if (action === 'table-del-row') {
        if (tbody.rows.length <= 1) return toast('La tabla necesita al menos una fila', '', { type: 'info' });
        tbody.rows[rowIdx].remove();
        const r = tbody.rows[Math.min(rowIdx, tbody.rows.length - 1)];
        placeCaret(r.cells[Math.min(colIdx, r.cells.length - 1)], true);
        if (table.classList.contains('has-header')) Array.from(tbody.rows[0].cells).forEach(c => c.classList.add('is-header'));
    } else if (action === 'table-del-col') {
        if (cols <= 1) return toast('La tabla necesita al menos una columna', '', { type: 'info' });
        Array.from(tbody.rows).forEach(tr => tr.cells[colIdx].remove());
        placeCaret(tbody.rows[rowIdx].cells[Math.min(colIdx, cols - 2)], true);
    } else if (action === 'table-toggle-header') {
        const on = table.classList.toggle('has-header');
        Array.from(tbody.rows[0].cells).forEach(c => c.classList.toggle('is-header', on));
        block.querySelector('[data-action="table-toggle-header"]').classList.toggle('is-active', on);
    }
    scheduleSave();
}

function handleCellKeydown(e, cell) {
    const block = blockOf(cell);
    const tbody = cell.closest('tbody');
    const cells = Array.from(tbody.querySelectorAll('.cell'));
    const idx = cells.indexOf(cell);
    if (e.key === 'Tab') {
        e.preventDefault();
        if (e.shiftKey) { if (idx > 0) placeCaret(cells[idx - 1]); return; }
        if (idx < cells.length - 1) placeCaret(cells[idx + 1]);
        else { block._lastCell = cell; tableAction(block, 'table-add-row'); placeCaret(tbody.rows[tbody.rows.length - 1].cells[0], true); }
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        const below = tbody.rows[cell.parentElement.rowIndex + 1];
        if (below) placeCaret(below.cells[cell.cellIndex], false);
        else {
            const next = block.nextElementSibling || insertBlockAfter(block, { type: 'p' });
            focusBlock(next, true);
        }
    }
}

// ------------------------------------------
// Atajos Markdown
// ------------------------------------------
const MD_RULES = [
    { re: /^#\s$/, type: 'h1' }, { re: /^##\s$/, type: 'h2' }, { re: /^###\s$/, type: 'h3' },
    { re: /^[-*•]\s$/, type: 'ul' }, { re: /^1[.)]\s$/, type: 'ol' },
    { re: /^\[\s?\]\s$/, type: 'todo' }, { re: /^\[x\]\s$/i, type: 'todo', checked: true },
    { re: /^>\s$/, type: 'quote' }, { re: /^!>\s$/, type: 'callout' },
    { re: /^```\s?$/, type: 'code', full: true }, { re: /^\$\$\s$/, type: 'math', full: true },
    { re: /^---$/, type: 'divider', full: true }, { re: /^\*\*\*$/, type: 'divider', full: true }
];

function applyMarkdownShortcut(block, textEl, e) {
    if (block.dataset.type !== 'p') return false;
    if (e.inputType && !e.inputType.startsWith('insert')) return false;
    const text = textOf(textEl);
    // Solo evaluamos el prefijo hasta el cursor (permite convertir texto que ya existía).
    const r = caretRange();
    if (!r || !r.collapsed) return false;
    const pre = document.createRange();
    pre.selectNodeContents(textEl);
    pre.setEnd(r.startContainer, r.startOffset);
    const prefix = pre.toString().replace(/ /g, ' ');
    if (prefix.length > 4) return false;
    const rule = MD_RULES.find(rl => rl.re.test(prefix) && (!rl.full || text === prefix));
    if (!rule) return false;
    stripLeadingChars(textEl, prefix.length);
    if (rule.full) {
        applyBlockType(block, rule.type);
    } else {
        const el = convertBlock(block, rule.type, rule.checked ? {} : {});
        if (rule.checked) { el.querySelector('.todo-check input').checked = true; el.classList.add('is-checked'); }
        focusBlock(el, true);
    }
    scheduleSave();
    return true;
}

// ------------------------------------------
// Eventos de los bloques
// ------------------------------------------
function onInput(e) {
    const target = e.target;
    const block = blockOf(target);
    if (!block) return;
    if (target.classList.contains('code-input')) {
        refreshCodeHighlight(block);
    } else if (target.classList.contains('math-input')) {
        autoGrow(target);
        renderMath(block.querySelector('.math-render'), target.value);
    } else if (target.classList.contains('block-text') && target === mainText(block)) {
        if (target.innerHTML === '<br>') target.innerHTML = '';
        if (applyMarkdownShortcut(block, target, e)) return;
        const text = textOf(target);
        if (text.startsWith('/') && block.dataset.type !== 'code') {
            updateSlashMenu(block, target, text, (b, type) => applyBlockType(b, type));
        } else if (isSlashOpen()) closeSlashMenu();
    } else if (target.classList.contains('cell') || target.classList.contains('image-caption')) {
        if (target.innerHTML === '<br>') target.innerHTML = '';
    } else if (target.closest('.youtube-form')) {
        return; // no guardar mientras escribe la URL
    }
    scheduleSave();
}

function onKeydown(e) {
    const target = e.target;
    const block = blockOf(target);
    if (!block || e.isComposing) return;

    // Mover bloques con Alt+Shift+↑/↓
    if (e.altKey && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        moveBlock(block, e.key === 'ArrowUp' ? -1 : 1);
        if (target.focus) target.focus({ preventScroll: true });
        return;
    }

    if (target.classList.contains('code-input')) return handleCodeKeydown(e, block, target);
    if (target.classList.contains('math-input')) {
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); closeMath(block, e.key === 'Enter'); }
        return;
    }
    if (target.classList.contains('cell')) return handleCellKeydown(e, target);
    if (target.classList.contains('image-caption')) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); focusBlock(insertBlockAfter(block, { type: 'p' }), true); scheduleSave(); }
        return;
    }
    if (!target.classList.contains('block-text')) {
        if (block.dataset.type === 'divider' && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); deleteBlock(block); }
        return;
    }

    if (handleSlashKey(e)) return;
    const type = block.dataset.type;
    const empty = !textOf(target).trim() && !target.querySelector('img');

    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        closeSlashMenu();
        if (empty && ['ul', 'ol', 'todo', 'quote', 'callout'].includes(type)) {
            focusBlock(convertBlock(block, 'p'), true);
            scheduleSave();
            return;
        }
        if (!empty && isCaretAtStart(target)) {
            const before = renderBlock({ id: generateId(), type: ['ul', 'ol', 'todo'].includes(type) ? type : 'p', text: '', data: {} });
            block.before(before);
            scheduleSave();
            return;
        }
        // Dividir el bloque en el cursor.
        const r = caretRange();
        if (r && !r.collapsed) r.deleteContents();
        const tail = document.createRange();
        tail.selectNodeContents(target);
        const sel = caretRange();
        tail.setStart(sel.endContainer, sel.endOffset);
        const frag = tail.extractContents();
        const holder = document.createElement('div');
        holder.appendChild(frag);
        const nextType = ['ul', 'ol', 'todo'].includes(type) ? type : 'p';
        const el = insertBlockAfter(block, { type: nextType, text: sanitizeInline(holder.innerHTML) });
        if (target.innerHTML === '<br>') target.innerHTML = '';
        focusBlock(el, true);
        scheduleSave();
        return;
    }

    if (e.key === 'Backspace' && isCaretAtStart(target) && window.getSelection().isCollapsed) {
        if (type !== 'p') {
            e.preventDefault();
            focusBlock(convertBlock(block, 'p'), true);
            scheduleSave();
            return;
        }
        const prev = block.previousElementSibling;
        if (!prev) { if (empty && block.nextElementSibling) { e.preventDefault(); const n = block.nextElementSibling; block.remove(); focusBlock(n, true); scheduleSave(); } return; }
        e.preventDefault();
        if (isTextType(prev.dataset.type)) {
            const prevText = mainText(prev);
            const marker = document.createElement('span');
            prevText.appendChild(marker);
            prevText.insertAdjacentHTML('beforeend', target.innerHTML);
            block.remove();
            prevText.focus({ preventScroll: true });
            const range = document.createRange();
            range.setStartBefore(marker);
            range.collapse(true);
            marker.remove();
            const s = window.getSelection();
            s.removeAllRanges();
            s.addRange(range);
        } else if (empty) {
            block.remove();
            focusBlock(prev, false);
        } else {
            focusBlock(prev, false);
        }
        scheduleSave();
        return;
    }

    if (e.key === 'Delete' && isCaretAtEnd(target)) {
        const next = block.nextElementSibling;
        if (next && isTextType(next.dataset.type)) {
            e.preventDefault();
            const marker = document.createElement('span');
            target.appendChild(marker);
            target.insertAdjacentHTML('beforeend', mainText(next).innerHTML);
            next.remove();
            const range = document.createRange();
            range.setStartBefore(marker);
            range.collapse(true);
            marker.remove();
            const s = window.getSelection();
            s.removeAllRanges();
            s.addRange(range);
            scheduleSave();
        }
        return;
    }

    if ((e.key === 'ArrowUp' && caretLine(target, 'first')) || (e.key === 'ArrowLeft' && isCaretAtStart(target))) {
        const prev = block.previousElementSibling;
        if (prev) { e.preventDefault(); focusBlock(prev, false); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); titleEl.focus(); }
        return;
    }
    if ((e.key === 'ArrowDown' && caretLine(target, 'last')) || (e.key === 'ArrowRight' && isCaretAtEnd(target))) {
        const next = block.nextElementSibling;
        if (next) { e.preventDefault(); focusBlock(next, true); }
        return;
    }
    if (e.key === 'Escape') { target.blur(); hideToolbar(); }
}

function handleCodeKeydown(e, block, ta) {
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const { selectionStart: s, selectionEnd: en, value } = ta;
        if (e.shiftKey) {
            const lineStart = value.lastIndexOf('\n', s - 1) + 1;
            if (value.slice(lineStart, lineStart + 2) === '  ') {
                ta.value = value.slice(0, lineStart) + value.slice(lineStart + 2);
                ta.setSelectionRange(Math.max(lineStart, s - 2), Math.max(lineStart, en - 2));
            }
        } else {
            ta.setRangeText('  ', s, en, 'end');
        }
        refreshCodeHighlight(block);
        scheduleSave();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        // Mantener la indentación de la línea actual.
        const { selectionStart: s, value } = ta;
        const lineStart = value.lastIndexOf('\n', s - 1) + 1;
        const line = value.slice(lineStart, s);
        let indent = (line.match(/^[ \t]*/) || [''])[0];
        if (/[:{[(]\s*$/.test(line)) indent += '    '; // abre bloque (Python, C, JS…)
        if (indent) { e.preventDefault(); ta.setRangeText('\n' + indent, s, ta.selectionEnd, 'end'); refreshCodeHighlight(block); scheduleSave(); }
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        focusBlock(block.nextElementSibling || insertBlockAfter(block, { type: 'p' }), true);
    } else if (e.key === 'Backspace' && !ta.value) {
        e.preventDefault();
        focusBlock(convertBlock(block, 'p'), true);
        scheduleSave();
    } else if (e.key === 'ArrowDown' && ta.selectionStart === ta.value.length) {
        e.preventDefault();
        focusBlock(block.nextElementSibling || insertBlockAfter(block, { type: 'p' }), true);
    } else if (e.key === 'ArrowUp' && ta.selectionStart === 0 && block.previousElementSibling) {
        e.preventDefault();
        focusBlock(block.previousElementSibling, false);
    } else if (e.key === 'Escape') {
        ta.blur();
    }
}

async function onPaste(e) {
    const target = e.target;
    const block = blockOf(target);
    if (!block) return;
    if (target.matches('textarea, input')) return; // código, fórmulas y URL: texto plano nativo
    const cd = e.clipboardData;
    if (!cd) return;
    const files = Array.from(cd.files || []).filter(f => f.type.startsWith('image/'));
    if (files.length) {
        e.preventDefault();
        await insertImageFiles(block, files);
        return;
    }
    const html = cd.getData('text/html');
    const text = cd.getData('text/plain');
    e.preventDefault();
    const inline = target.classList.contains('cell') || target.classList.contains('image-caption') || target !== mainText(block);
    let parts = html ? splitPastedHtml(html) : String(text || '').split(/\r?\n/).map(plainTextToHtml);
    if (!html && parts.length > 1 && parts.filter(p => p.trim()).length === 0) parts = [''];
    if (inline || parts.length <= 1) {
        const single = html ? parts.join('<br>') : plainTextToHtml(text || '');
        document.execCommand('insertHTML', false, single);
        scheduleSave();
        return;
    }
    // Pegado de varios párrafos: el primero entra en el bloque actual y el resto como bloques nuevos.
    document.execCommand('insertHTML', false, parts[0]);
    let ref = block;
    parts.slice(1).forEach(p => {
        if (!p.replace(/<br>/g, '').trim() && !html) return;
        let type = 'p';
        let content = p;
        const plain = p.replace(/<[^>]+>/g, '');
        const rules = [[/^#{3}\s/, 'h3'], [/^#{2}\s/, 'h2'], [/^#\s/, 'h1'], [/^[-*•]\s/, 'ul'], [/^\d+[.)]\s/, 'ol'], [/^\[\s?\]\s/, 'todo'], [/^>\s/, 'quote']];
        for (const [re, t] of rules) {
            const m = plain.match(re);
            if (m) { type = t; content = p.replace(m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ''); break; }
        }
        ref = insertBlockAfter(ref, { type, text: content });
    });
    focusBlock(ref, false);
    scheduleSave();
}

function onClick(e) {
    const actionEl = e.target.closest('[data-action]');
    const block = blockOf(e.target);
    if (actionEl && block && root.contains(actionEl)) {
        const action = actionEl.dataset.action;
        if (action === 'youtube-submit') return;
        e.preventDefault();
        switch (action) {
            case 'block-menu': return showBlockMenu(block, actionEl);
            case 'block-add': {
                const empty = isTextType(block.dataset.type) && !textOf(mainText(block)).trim();
                const target = empty ? block : insertBlockAfter(block, { type: 'p' });
                if (target.dataset.type !== 'p') return;
                const t = mainText(target);
                t.textContent = '/';
                placeCaret(t, false);
                updateSlashMenu(target, t, '/', (b, type) => applyBlockType(b, type));
                return;
            }
            case 'code-copy': return copyCode(block, actionEl);
            case 'math-edit': return openMath(block);
            case 'math-done': return closeMath(block, true);
            case 'callout-variant': return showCalloutPicker(block, actionEl);
            case 'image-upload': case 'image-replace':
                return pickFile('image/*').then(file => file && setImageFromFile(block, file));
            case 'image-edit': return editImage(block);
            default:
                if (action.startsWith('table-')) return tableAction(block, action);
        }
    }
    if (e.target === root) focusEnd();
}

/** Clic en el espacio vacío debajo del último bloque: enfocar o crear un párrafo. */
function focusEnd() {
    const last = root.lastElementChild;
    if (last && last.dataset.type === 'p' && !textOf(mainText(last)).trim()) focusBlock(last, false);
    else { focusBlock(insertBlockAfter(last, { type: 'p' }), true); scheduleSave(); }
}

async function copyCode(block, btn) {
    const ok = await copyText(block.querySelector('.code-input').value);
    const label = btn.querySelector('span');
    btn.classList.add('is-done');
    label.textContent = ok ? '¡Copiado!' : 'Error';
    btn.querySelector('svg').outerHTML = icon(ok ? 'check' : 'x');
    setTimeout(() => {
        btn.classList.remove('is-done');
        label.textContent = 'Copiar';
        btn.querySelector('svg').outerHTML = icon('copy');
    }, 1600);
}

function showCalloutPicker(block, anchor) {
    const current = block.dataset.variant;
    openMenu(anchor, CALLOUT_VARIANTS.map(v => ({ id: v.id, label: v.label, icon: v.icon, color: v.color, active: v.id === current })), id => {
        const v = calloutVariant(id);
        block.dataset.variant = v.id;
        block._data.variant = v.id;
        const callout = block.querySelector('.callout');
        callout.style.setProperty('--callout', v.color);
        const btn = callout.querySelector('.callout-icon');
        btn.innerHTML = icon(v.icon);
        btn.title = `Cambiar estilo (${v.label})`;
        scheduleSave();
        placeCaret(mainText(block), false);
    }, { header: 'Estilo del callout' });
}

const CONVERTIBLE = [
    ['p', 'Texto', 'type'], ['h1', 'Título 1', 'heading-1'], ['h2', 'Título 2', 'heading-2'], ['h3', 'Título 3', 'heading-3'],
    ['ul', 'Lista', 'list'], ['ol', 'Lista numerada', 'list-ordered'], ['todo', 'Checklist', 'square-check'], ['quote', 'Cita', 'quote'], ['callout', 'Callout', 'lightbulb']
];

function showBlockMenu(block, anchor) {
    const items = [
        { id: 'dup', label: 'Duplicar', icon: 'copy' },
        { id: 'up', label: 'Subir', icon: 'arrow-up', shortcut: 'Alt⇧↑', },
        { id: 'down', label: 'Bajar', icon: 'arrow-down', shortcut: 'Alt⇧↓' }
    ];
    if (isTextType(block.dataset.type)) items.push({ id: 'convert', label: 'Convertir en…', icon: 'repeat' });
    if (block.dataset.type === 'image' && block._data.src) items.push({ id: 'edit-image', label: 'Editar imagen', icon: 'crop' });
    items.push({ divider: true }, { id: 'delete', label: 'Eliminar', icon: 'trash-2', danger: true, shortcut: 'Supr' });
    const rect = anchor.getBoundingClientRect();
    openMenu(anchor, items, id => {
        if (id === 'dup') focusBlock(duplicateBlock(block), false);
        if (id === 'up') moveBlock(block, -1);
        if (id === 'down') moveBlock(block, 1);
        if (id === 'delete') deleteBlock(block);
        if (id === 'edit-image') editImage(block);
        if (id === 'convert') {
            openMenu(rect, CONVERTIBLE.map(([t, l, i]) => ({ id: t, label: l, icon: i, active: t === block.dataset.type })), t => {
                focusBlock(convertBlock(block, t), false);
                scheduleSave();
            }, { header: 'Convertir en' });
        }
    });
}

// ------------------------------------------
// Arrastrar y soltar (reordenar bloques y soltar imágenes)
// ------------------------------------------
function clearDropMarks() {
    $$('.block.drop-before, .block.drop-after', root).forEach(b => b.classList.remove('drop-before', 'drop-after'));
}

function initDragAndDrop() {
    root.addEventListener('dragstart', e => {
        const handle = e.target.closest && e.target.closest('.drag-handle');
        if (!handle) return;
        const block = blockOf(handle);
        dragState = { block };
        block.classList.add('is-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', '');
        try { e.dataTransfer.setDragImage(block, 20, 20); } catch (_) { /* Safari antiguo */ }
        closeMenu();
    });
    root.addEventListener('dragover', e => {
        const isFiles = e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
        if (!dragState && !isFiles) return;
        e.preventDefault();
        const over = blockOf(e.target);
        clearDropMarks();
        if (!over || (dragState && over === dragState.block)) return;
        const r = over.getBoundingClientRect();
        over.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
    });
    root.addEventListener('dragleave', e => { if (e.target === root) clearDropMarks(); });
    root.addEventListener('drop', async e => {
        const over = blockOf(e.target) || root.lastElementChild;
        const before = over && over.classList.contains('drop-before');
        clearDropMarks();
        if (dragState) {
            e.preventDefault();
            if (over && over !== dragState.block) {
                if (before) over.before(dragState.block); else over.after(dragState.block);
                scheduleSave();
            }
            return;
        }
        const files = Array.from(e.dataTransfer.files || []).filter(f => f.type.startsWith('image/'));
        if (!files.length) return;
        e.preventDefault();
        if (over && over.dataset.type === 'image' && !over._data.src) { await setImageFromFile(over, files[0]); return; }
        let ref = before ? over.previousElementSibling : over;
        if (!ref) {
            const ph = insertBlockAfter(null, { type: 'image' });
            root.prepend(ph);
            ref = await setImageFromFile(ph, files.shift());
        }
        if (files.length) await insertImageFiles(ref, files);
    });
    root.addEventListener('dragend', () => {
        if (dragState) dragState.block.classList.remove('is-dragging');
        dragState = null;
        clearDropMarks();
    });
}

// ------------------------------------------
// Guardado (autoguardado con debounce + manual Ctrl+S)
// ------------------------------------------
function serializeNote() {
    return {
        title: titleEl.value.trim() ? titleEl.value : '',
        subjectId: $('#editor-subject-select').value || null,
        content: $$('.block', root).map(serializeBlock)
    };
}

function setStatus(kind) {
    const el = $('#save-status');
    if (!el) return;
    const map = {
        saving: ['loader', 'Guardando…', 'is-saving'],
        saved: ['cloud-check', 'Guardado', 'is-saved'],
        manual: ['circle-check', 'Guardado', 'is-saved'],
        error: ['circle-alert', 'Sin espacio', 'is-error']
    };
    const [ic, label, cls] = map[kind];
    el.className = `save-status ${cls}`;
    el.innerHTML = `${icon(ic)}<span>${label}</span>`;
}

function commit({ manual = false } = {}) {
    if (!currentNoteId) return true;
    const note = findNote(currentNoteId);
    if (!note) return false;
    const data = serializeNote();
    const json = JSON.stringify(data);
    if (json !== lastSavedJSON) {
        Object.assign(note, data, { updatedAt: Date.now() });
        if (!saveNotes()) {
            setStatus('error');
            toast('No se pudo guardar', 'El almacenamiento está lleno. Libera espacio o exporta una copia de seguridad.', { type: 'error', duration: 6000 });
            return false;
        }
        lastSavedJSON = json;
        hooks.onChange(note);
    }
    setStatus(manual ? 'manual' : 'saved');
    updateMeta(note);
    return true;
}

const debouncedCommit = debounce(() => commit(), 700);

export function scheduleSave() {
    if (!currentNoteId) return;
    setStatus('saving');
    debouncedCommit();
    debouncedStats();
}

export function saveNow(manual = false) {
    if (!currentNoteId) return false;
    debouncedCommit.cancel();
    const ok = commit({ manual });
    if (ok && manual) toast('Guardado', 'Tus cambios están seguros en este dispositivo.');
    return ok;
}

// ------------------------------------------
// Estadísticas: palabras, bloques y tiempo de lectura
// ------------------------------------------
function computeStats() {
    if (!currentNoteId) return;
    const blocks = $$('.block', root).map(serializeBlock);
    const text = [titleEl.value, ...blocks.map(blockPlainText)].join(' ');
    const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
    const minutes = Math.max(1, Math.ceil(words / 200));
    $('#stat-words').textContent = `${words.toLocaleString('es')} ${words === 1 ? 'palabra' : 'palabras'}`;
    $('#stat-blocks').textContent = `${blocks.length} ${blocks.length === 1 ? 'bloque' : 'bloques'}`;
    $('#stat-time').textContent = `${minutes} min de lectura`;
}
const debouncedStats = debounce(computeStats, 400);

function updateMeta(note) {
    const el = $('#editor-meta-updated');
    if (el) el.textContent = `Editado ${relativeTime(note.updatedAt)}`;
}

// ------------------------------------------
// Abrir / cerrar apuntes
// ------------------------------------------
export function renderSubjectSelect(selectedId) {
    const select = $('#editor-subject-select');
    select.innerHTML = '<option value="">General</option>' + mySubjects().map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
    select.value = selectedId && findSubject(selectedId) ? selectedId : '';
    updateSubjectDot();
}

function updateSubjectDot() {
    const select = $('#editor-subject-select');
    const sub = findSubject(select.value);
    $('#editor-subject-dot').style.background = sub ? colorHex(sub.color) : '#94a3b8';
}

export function openNote(id, { focusTitle = false } = {}) {
    const note = findNote(id);
    if (!note || note.deletedAt) return false;
    if (currentNoteId && currentNoteId !== id) saveNow();
    currentNoteId = id;
    if (!note.content || !note.content.length) note.content = [{ id: generateId(), type: 'p', text: '', data: {} }];
    titleEl.value = note.title || '';
    autoGrow(titleEl);
    renderSubjectSelect(note.subjectId);
    root.innerHTML = '';
    const frag = document.createDocumentFragment();
    note.content.forEach(b => frag.appendChild(renderBlock(b)));
    root.appendChild(frag);
    if (note.content.some(b => b.type === 'code')) libs.hljs().then(() => $$('.block[data-type="code"]', root).forEach(refreshCodeHighlight)).catch(() => {});
    lastSavedJSON = JSON.stringify(serializeNote());
    updateFavoriteButton(note);
    updateMeta(note);
    setStatus('saved');
    computeStats();
    $('#main-scroll').scrollTop = 0;
    if (focusTitle || !note.title) setTimeout(() => { titleEl.focus({ preventScroll: true }); titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length); }, 60);
    return true;
}

export function updateFavoriteButton(note) {
    const btn = $('#editor-fav-btn');
    if (!btn || !note) return;
    btn.classList.toggle('is-active', !!note.isFavorite);
    btn.setAttribute('aria-pressed', String(!!note.isFavorite));
    btn.title = note.isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos';
}

function isNoteEmpty(note) {
    if (note.title && note.title.trim()) return false;
    return !note.content.some(b => blockPlainText(b).trim() || (b.type === 'image' && b.data.src) || (b.type === 'youtube' && b.data.url) || b.type === 'divider' || b.type === 'table');
}

/** Cierra el editor guardando. Los apuntes nuevos que quedaron vacíos se descartan. */
export function closeNote() {
    if (!currentNoteId) return;
    saveNow();
    const note = findNote(currentNoteId);
    if (note && isNoteEmpty(note)) {
        state.notes = state.notes.filter(n => n.id !== note.id);
        saveNotes();
    }
    currentNoteId = null;
    lastSavedJSON = '';
    closeSlashMenu();
    hideToolbar();
    closeMenu();
    root.innerHTML = '';
}

export function currentNote() {
    return currentNoteId ? findNote(currentNoteId) : null;
}

// ------------------------------------------
// Inicialización
// ------------------------------------------
export function initEditor(callbacks) {
    hooks = { ...hooks, ...callbacks };
    root = $('#editor-blocks');
    titleEl = $('#editor-title');
    initSlashMenu();
    initToolbar(() => scheduleSave());
    initImageEditor();

    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKeydown);
    root.addEventListener('paste', onPaste);
    root.addEventListener('click', onClick);
    $('#editor-tail').addEventListener('click', focusEnd);
    root.addEventListener('change', e => {
        const block = blockOf(e.target);
        if (!block) return;
        if (e.target.matches('.todo-check input')) {
            block.classList.toggle('is-checked', e.target.checked);
            scheduleSave();
        } else if (e.target.matches('.code-lang')) {
            libs.hljs().then(() => refreshCodeHighlight(block)).catch(() => {});
            scheduleSave();
        }
    });
    root.addEventListener('submit', e => {
        const form = e.target.closest('.youtube-form');
        if (!form) return;
        e.preventDefault();
        const block = blockOf(form);
        const url = form.querySelector('input').value.trim();
        const valid = !!extractYouTubeID(url);
        const el = renderBlock({ id: block.dataset.id, type: 'youtube', text: '', data: { url } });
        block.replaceWith(el);
        if (valid) { ensureTrailingParagraph(el); scheduleSave(); }
        else { const input = el.querySelector('input'); if (input) input.focus(); }
    });
    root.addEventListener('focusin', e => {
        const cell = e.target.closest && e.target.closest('.cell');
        if (cell) blockOf(cell)._lastCell = cell;
        const block = blockOf(e.target);
        $$('.block.is-focused', root).forEach(b => b !== block && b.classList.remove('is-focused'));
        if (block) block.classList.add('is-focused');
        if (isTouch() && e.target.matches('[contenteditable="true"], textarea, input')) {
            setTimeout(() => scrollIntoViewIfNeeded(e.target), 350); // esperar al teclado virtual
        }
    });
    root.addEventListener('focusout', e => {
        const block = blockOf(e.target);
        if (!block) return;
        if (block.dataset.type === 'math' && !block.contains(e.relatedTarget)) closeMath(block);
        if (!block.contains(e.relatedTarget)) block.classList.remove('is-focused');
        if (isSlashOpen() && !block.contains(e.relatedTarget)) setTimeout(closeSlashMenu, 120);
    });
    initDragAndDrop();

    // Título: crece con el texto; Enter/↓ bajan al primer bloque.
    titleEl.addEventListener('input', () => { autoGrow(titleEl); scheduleSave(); });
    titleEl.addEventListener('keydown', e => {
        if ((e.key === 'Enter' && !e.isComposing) || (e.key === 'ArrowDown' && titleEl.selectionStart === titleEl.value.length)) {
            e.preventDefault();
            const first = root.querySelector('.block');
            if (first) focusBlock(first, true);
        }
    });
    titleEl.addEventListener('paste', e => {
        e.preventDefault();
        const text = (e.clipboardData.getData('text/plain') || '').replace(/\s*\n+\s*/g, ' ');
        titleEl.setRangeText(text, titleEl.selectionStart, titleEl.selectionEnd, 'end');
        autoGrow(titleEl);
        scheduleSave();
    });
    $('#editor-subject-select').addEventListener('change', () => { updateSubjectDot(); scheduleSave(); });
    window.addEventListener('resize', debounce(() => autoGrow(titleEl), 150));
    $('#main-scroll').addEventListener('scroll', () => { if (isSlashOpen()) closeSlashMenu(); closeMenu(); }, { passive: true });

    // Guardar al ocultar la pestaña o cerrar (crítico en iOS/Android, donde no hay "beforeunload" fiable).
    const flush = () => { if (currentNoteId) saveNow(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    window.addEventListener('pagehide', flush);
    $('#stat-hint').textContent = `${modKey()}+S guardar`;
}
