// ==========================================
// Barra flotante de formato de texto
// ==========================================
import { escapeHtml, positionFloating, isTouch } from '../ui.js';
import { safeUrl } from './sanitize.js';

let bar, linkForm, linkInput;
let savedRange = null;
let onChange = () => {};

const FORMAT_TARGET = '.block-text, .cell';

function selectionEditable() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
    const host = node && node.closest(FORMAT_TARGET);
    if (!host || !host.closest('#editor-blocks')) return null;
    return host;
}

function wrapSelection(tag) {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const ancestor = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    const existing = ancestor.closest(tag);
    if (existing && existing.closest(FORMAT_TARGET)) {
        // Quitar formato: desenvolver el elemento.
        const parent = existing.parentNode;
        while (existing.firstChild) parent.insertBefore(existing.firstChild, existing);
        existing.remove();
        return;
    }
    const text = range.toString();
    if (!text) return;
    document.execCommand('insertHTML', false, `<${tag}>${escapeHtml(text)}</${tag}>`);
}

function updateState() {
    bar.querySelectorAll('[data-cmd]').forEach(btn => {
        const cmd = btn.dataset.cmd;
        let active = false;
        try {
            if (['bold', 'italic', 'underline', 'strikeThrough'].includes(cmd)) active = document.queryCommandState(cmd);
        } catch (_) { active = false; }
        if (cmd === 'code' || cmd === 'mark' || cmd === 'link') {
            const sel = window.getSelection();
            const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
            active = !!(node && node.closest(cmd === 'link' ? 'a' : cmd));
        }
        btn.classList.toggle('is-active', active);
    });
}

function show() {
    const sel = window.getSelection();
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) return hide();
    bar.hidden = false;
    // En móvil el menú nativo aparece arriba: colocamos la barra debajo.
    positionFloating(bar, rect, { align: 'center', gap: 10, placement: isTouch() ? 'bottom' : 'top' });
    bar.classList.add('is-open');
    updateState();
}

export function hideToolbar() {
    if (!bar) return;
    bar.classList.remove('is-open', 'is-link');
    bar.hidden = true;
}
const hide = hideToolbar;

function exec(cmd) {
    if (cmd === 'link') {
        const sel = window.getSelection();
        const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
        if (node && node.closest('a')) {
            document.execCommand('unlink');
            onChange();
            return;
        }
        savedRange = sel.getRangeAt(0).cloneRange();
        bar.classList.add('is-link');
        linkInput.value = '';
        setTimeout(() => linkInput.focus(), 10);
        return;
    }
    if (cmd === 'code') wrapSelection('code');
    else if (cmd === 'mark') wrapSelection('mark');
    else document.execCommand(cmd, false, null);
    onChange();
    updateState();
}

export function initToolbar(changeCallback) {
    onChange = changeCallback;
    bar = document.getElementById('inline-toolbar');
    linkForm = bar.querySelector('.toolbar-link');
    linkInput = linkForm.querySelector('input');
    bar.addEventListener('mousedown', e => { if (!e.target.closest('input')) e.preventDefault(); });
    bar.addEventListener('click', e => {
        const btn = e.target.closest('[data-cmd]');
        if (btn) exec(btn.dataset.cmd);
    });
    linkForm.addEventListener('submit', e => {
        e.preventDefault();
        const url = safeUrl(linkInput.value);
        bar.classList.remove('is-link');
        if (!savedRange) return;
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
        if (url) {
            const text = savedRange.toString();
            document.execCommand('insertHTML', false, `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`);
            onChange();
        }
        savedRange = null;
        hide();
    });
    linkInput.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); bar.classList.remove('is-link'); savedRange = null; hide(); }
    });
    let raf = 0;
    document.addEventListener('selectionchange', () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
            if (bar.classList.contains('is-link')) return;
            if (selectionEditable()) show();
            else hide();
        });
    });
    // Mantener la barra pegada a la selección mientras se hace scroll.
    document.getElementById('main-scroll').addEventListener('scroll', () => {
        if (!bar.hidden && !bar.classList.contains('is-link') && selectionEditable()) show();
    }, { passive: true });
}
