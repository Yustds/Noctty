// ==========================================
// Buscador global instantáneo (Ctrl/Cmd + K)
// ==========================================
import { myNotes, findSubject, colorHex } from './store.js';
import { $, $$, escapeHtml, icon, relativeTime, closeModal } from './ui.js';
import { blockPlainText } from './editor/blocks.js';

let openNote = () => {};
let index = 0;

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function highlight(text, terms) {
    let html = escapeHtml(text);
    terms.forEach(t => {
        if (!t) return;
        // Coincidencia insensible a acentos: construimos un patrón tolerante.
        const pattern = t.split('').map(ch => {
            const map = { a: '[aáàä]', e: '[eéèë]', i: '[iíìï]', o: '[oóòö]', u: '[uúùü]', n: '[nñ]' };
            return map[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }).join('');
        html = html.replace(new RegExp(`(${pattern})`, 'gi'), '<mark>$1</mark>');
    });
    return html;
}

function snippet(text, terms) {
    const n = norm(text);
    let pos = -1;
    for (const t of terms) { pos = n.indexOf(t); if (pos > -1) break; }
    if (pos < 0) return text.slice(0, 110);
    const start = Math.max(0, pos - 40);
    return (start > 0 ? '…' : '') + text.slice(start, start + 120) + (start + 120 < text.length ? '…' : '');
}

function render() {
    const raw = $('#search-input').value.trim();
    const terms = norm(raw).split(/\s+/).filter(Boolean);
    const container = $('#search-results');
    let results;
    if (!terms.length) {
        results = myNotes().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6).map(n => ({ note: n, text: '' }));
    } else {
        results = myNotes().map(n => {
            const sub = findSubject(n.subjectId);
            const body = (n.content || []).map(blockPlainText).join(' ').replace(/\s+/g, ' ');
            const hayTitle = norm(n.title);
            const hay = `${hayTitle} ${norm(body)} ${norm(sub ? sub.name : 'general')}`;
            if (!terms.every(t => hay.includes(t))) return null;
            const score = terms.reduce((s, t) => s + (hayTitle.includes(t) ? 10 : 0) + (hayTitle.startsWith(t) ? 5 : 0), 0) + n.updatedAt / 1e13;
            return { note: n, text: body, score };
        }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 30);
    }
    index = Math.min(index, Math.max(0, results.length - 1));
    if (!results.length) {
        container.innerHTML = `<div class="search-empty">${icon('search-x')}<p>Sin resultados para “${escapeHtml(raw)}”</p></div>`;
        return;
    }
    container.innerHTML = (terms.length ? '' : '<p class="search-section">Recientes</p>') + results.map((r, i) => {
        const sub = findSubject(r.note.subjectId);
        return `<button type="button" class="search-item ${i === index ? 'is-active' : ''}" data-result="${escapeHtml(r.note.id)}" role="option" aria-selected="${i === index}">
            <span class="search-icon" style="--c:${sub ? colorHex(sub.color) : '#94a3b8'}">${icon('file-text')}</span>
            <span class="search-text">
                <span class="search-title">${highlight(r.note.title || 'Sin título', terms)}</span>
                ${r.text ? `<span class="search-snippet">${highlight(snippet(r.text, terms), terms)}</span>` : ''}
            </span>
            <span class="search-meta">${escapeHtml(sub ? sub.name : 'General')}<br>${escapeHtml(relativeTime(r.note.updatedAt))}</span>
        </button>`;
    }).join('');
}

function choose(id) {
    closeModal('search-modal');
    openNote(id);
}

export function initSearch(open) {
    openNote = open;
    const input = $('#search-input');
    input.addEventListener('input', () => { index = 0; render(); });
    input.addEventListener('keydown', e => {
        const items = $$('.search-item');
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!items.length) return;
            index = (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
            items.forEach((it, i) => { it.classList.toggle('is-active', i === index); it.setAttribute('aria-selected', i === index); });
            items[index].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (items[index]) choose(items[index].dataset.result);
        }
    });
    $('#search-results').addEventListener('click', e => {
        const item = e.target.closest('[data-result]');
        if (item) choose(item.dataset.result);
    });
    $('#search-modal').addEventListener('modal:open', () => {
        input.value = '';
        index = 0;
        render();
        setTimeout(() => input.focus(), 30);
    });
}
