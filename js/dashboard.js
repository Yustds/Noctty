// ==========================================
// Dashboard, barra lateral, categorías, favoritos, papelera y plantillas
// ==========================================
import { state, saveNotes, saveSubjects, mySubjects, myNotes, myTrash, findNote, findSubject, generateId, colorHex, SUBJECT_COLORS, TRASH_RETENTION_DAYS } from './store.js';
import { $, escapeHtml, icon, relativeTime, toast, confirmDialog, openModal, closeModal, openMenu } from './ui.js';
import { blockPlainText } from './editor/blocks.js';
import { TEMPLATES, buildTemplate } from './templates.js';

let nav = { openNote: () => {}, refresh: () => {} };
let currentFilter = 'all';
let currentSort = 'updated';
let editingSubjectId = null;
let selectedColor = 'bg-blue-500';

export const getFilter = () => currentFilter;

// --- Utilidades ---
function notePreview(note) {
    const text = (note.content || []).filter(b => !['code', 'math', 'youtube', 'image', 'divider'].includes(b.type)).map(blockPlainText).join(' ').replace(/\s+/g, ' ').trim();
    return text.slice(0, 160);
}
function noteBadges(note) {
    const c = note.content || [];
    const out = [];
    const todos = c.filter(b => b.type === 'todo');
    if (todos.length) out.push(`<span class="badge">${icon('square-check')} ${todos.filter(t => t.data && t.data.checked).length}/${todos.length}</span>`);
    if (c.some(b => b.type === 'image' && b.data && b.data.src)) out.push(`<span class="badge" title="Imágenes">${icon('image')}</span>`);
    if (c.some(b => b.type === 'code')) out.push(`<span class="badge" title="Código">${icon('code-xml')}</span>`);
    if (c.some(b => b.type === 'math')) out.push(`<span class="badge" title="Fórmulas">${icon('sigma')}</span>`);
    if (c.some(b => b.type === 'youtube' && b.data && b.data.url)) out.push(`<span class="badge" title="Video">${icon('square-play')}</span>`);
    return out.join('');
}
const subjectOf = note => findSubject(note.subjectId) || { id: '', name: 'General', color: 'bg-gray-400' };

// --- Barra lateral ---
export function renderSidebar() {
    const subjects = mySubjects();
    const notes = myNotes();
    const list = $('#subjects-list');
    list.innerHTML = subjects.length ? subjects.map(s => {
        const count = notes.filter(n => n.subjectId === s.id).length;
        return `<div class="nav-row ${currentFilter === s.id ? 'is-active' : ''}">
            <button type="button" class="nav-item" data-filter="${escapeHtml(s.id)}">
                <span class="dot" style="background:${colorHex(s.color)}"></span><span class="truncate">${escapeHtml(s.name)}</span><span class="nav-count">${count}</span>
            </button>
            <button type="button" class="icon-btn icon-btn-xs nav-row-action" data-subject-menu="${escapeHtml(s.id)}" aria-label="Opciones de ${escapeHtml(s.name)}">${icon('ellipsis')}</button>
        </div>`;
    }).join('') : '<p class="nav-empty">Crea tu primera categoría con <b>+</b></p>';

    const favs = notes.filter(n => n.isFavorite).sort((a, b) => b.updatedAt - a.updatedAt);
    $('#favorites-list').innerHTML = favs.length ? favs.map(n => `
        <button type="button" class="nav-item" data-open-note="${escapeHtml(n.id)}">
            ${icon('star', 'is-star')}<span class="truncate">${escapeHtml(n.title || 'Sin título')}</span>
        </button>`).join('') : '<p class="nav-empty">Marca apuntes con ★ para verlos aquí</p>';

    const trashCount = myTrash().length;
    const badge = $('#trash-count');
    badge.hidden = !trashCount;
    badge.textContent = trashCount;
}

// --- Dashboard ---
function greeting() {
    const h = new Date().getHours();
    const first = (state.profile.name || '').split(' ')[0];
    const g = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
    return first ? `${g}, ${first}` : g;
}

export function renderDashboard() {
    renderSidebar();
    const subjects = mySubjects();
    if (currentFilter !== 'all' && currentFilter !== 'fav' && !findSubject(currentFilter)) currentFilter = 'all';
    const all = myNotes();
    $('#dash-greeting').textContent = greeting();
    $('#dash-sub').textContent = all.length
        ? `${all.length} ${all.length === 1 ? 'apunte' : 'apuntes'} en ${subjects.length} ${subjects.length === 1 ? 'categoría' : 'categorías'}`
        : 'Empieza creando tu primer apunte.';

    const chip = (id, label, color, count) => `<button type="button" role="tab" class="chip ${currentFilter === id ? 'is-active' : ''}" data-filter="${escapeHtml(id)}" aria-selected="${currentFilter === id}">
        ${color ? `<span class="dot" style="background:${color}"></span>` : ''}${label}${count !== undefined ? `<span class="chip-count">${count}</span>` : ''}</button>`;
    $('#category-filters').innerHTML = chip('all', 'Todos', null, all.length)
        + chip('fav', `${icon('star')} Favoritos`, null, all.filter(n => n.isFavorite).length)
        + subjects.map(s => chip(s.id, escapeHtml(s.name), colorHex(s.color), all.filter(n => n.subjectId === s.id).length)).join('');

    let notes = all;
    if (currentFilter === 'fav') notes = notes.filter(n => n.isFavorite);
    else if (currentFilter !== 'all') notes = notes.filter(n => n.subjectId === currentFilter);
    const sorters = {
        updated: (a, b) => b.updatedAt - a.updatedAt,
        created: (a, b) => b.createdAt - a.createdAt,
        title: (a, b) => (a.title || 'zzz').localeCompare(b.title || 'zzz', 'es', { sensitivity: 'base' })
    };
    notes = [...notes].sort(sorters[currentSort]);

    const grid = $('#notes-grid');
    if (!notes.length) {
        const filtered = currentFilter !== 'all';
        grid.innerHTML = `<div class="empty-state">
            <div class="empty-illustration">${icon(filtered ? 'folder-open' : 'notebook-pen')}</div>
            <h3>${filtered ? 'No hay apuntes aquí todavía' : 'Tu espacio está listo'}</h3>
            <p>${filtered ? 'Crea un apunte en esta categoría o cambia el filtro.' : 'Crea tu primer apunte o empieza con una plantilla académica.'}</p>
            <button type="button" class="btn btn-primary" data-action="new-note">${icon('plus')} Nuevo apunte</button>
        </div>`;
        return;
    }
    grid.innerHTML = notes.map(note => {
        const sub = subjectOf(note);
        const color = colorHex(sub.color);
        const preview = notePreview(note);
        return `<article class="note-card" style="--c:${color}" data-open-note="${escapeHtml(note.id)}" tabindex="0" role="link" aria-label="${escapeHtml(note.title || 'Sin título')}">
            <div class="note-card-top">
                <span class="note-subject"><span class="dot" style="background:${color}"></span>${escapeHtml(sub.name)}</span>
                <div class="note-card-actions">
                    <button type="button" class="icon-btn icon-btn-sm fav-btn ${note.isFavorite ? 'is-active' : ''}" data-fav="${escapeHtml(note.id)}" aria-label="${note.isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}" aria-pressed="${note.isFavorite}">${icon('star')}</button>
                    <button type="button" class="icon-btn icon-btn-sm" data-note-menu="${escapeHtml(note.id)}" aria-label="Más opciones">${icon('ellipsis')}</button>
                </div>
            </div>
            <h3 class="note-title">${escapeHtml(note.title || 'Sin título')}</h3>
            <p class="note-preview">${preview ? escapeHtml(preview) : '<span class="muted">Apunte vacío</span>'}</p>
            <div class="note-card-foot">
                <span class="note-date">${icon('clock')} ${escapeHtml(relativeTime(note.updatedAt))}</span>
                <span class="note-badges">${noteBadges(note)}</span>
            </div>
        </article>`;
    }).join('');
}

export function setFilter(id) {
    currentFilter = id;
    renderDashboard();
}

// --- Acciones sobre apuntes ---
export function createNote(templateId = 'blank') {
    const { title, content } = buildTemplate(templateId);
    const now = Date.now();
    const subjectId = currentFilter !== 'all' && currentFilter !== 'fav' && findSubject(currentFilter) ? currentFilter : null;
    const note = { id: generateId(), ownerId: state.activeUserEmail, subjectId, title, content, isFavorite: false, createdAt: now, updatedAt: now, deletedAt: null };
    state.notes.push(note);
    if (!saveNotes()) {
        state.notes.pop();
        toast('Sin espacio', 'No hay espacio para un nuevo apunte. Exporta un respaldo y libera espacio.', { type: 'error' });
        return null;
    }
    nav.openNote(note.id, { focusTitle: true });
    return note;
}

export function duplicateNote(id) {
    const src = findNote(id);
    if (!src) return null;
    const now = Date.now();
    const copy = JSON.parse(JSON.stringify(src));
    Object.assign(copy, { id: generateId(), title: `${src.title || 'Sin título'} (copia)`, isFavorite: false, createdAt: now, updatedAt: now, deletedAt: null });
    copy.content.forEach(b => { b.id = generateId(); });
    state.notes.push(copy);
    if (!saveNotes()) {
        state.notes.pop();
        toast('Sin espacio', 'No se pudo duplicar el apunte.', { type: 'error' });
        return null;
    }
    toast('Apunte duplicado', copy.title);
    nav.refresh();
    return copy;
}

export function trashNote(id) {
    const note = findNote(id);
    if (!note) return;
    note.deletedAt = Date.now();
    saveNotes();
    nav.refresh();
    toast('Movido a la papelera', note.title || 'Sin título', {
        type: 'info',
        action: { label: 'Deshacer', onClick: () => { note.deletedAt = null; saveNotes(); nav.refresh(); } }
    });
}

export function toggleFavorite(id) {
    const note = findNote(id);
    if (!note) return null;
    note.isFavorite = !note.isFavorite;
    saveNotes();
    nav.refresh();
    return note;
}

export function showNoteMenu(id, anchor) {
    const note = findNote(id);
    if (!note) return;
    openMenu(anchor, [
        { id: 'open', label: 'Abrir', icon: 'arrow-up-right' },
        { id: 'fav', label: note.isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos', icon: 'star' },
        { id: 'dup', label: 'Duplicar', icon: 'copy' },
        { divider: true },
        { id: 'trash', label: 'Mover a la papelera', icon: 'trash-2', danger: true }
    ], action => {
        if (action === 'open') nav.openNote(id);
        if (action === 'fav') toggleFavorite(id);
        if (action === 'dup') duplicateNote(id);
        if (action === 'trash') trashNote(id);
    }, { align: 'end' });
}

// --- Papelera ---
export function renderTrash() {
    renderSidebar();
    const items = myTrash().sort((a, b) => b.deletedAt - a.deletedAt);
    $('#empty-trash-btn').disabled = !items.length;
    const list = $('#trash-list');
    if (!items.length) {
        list.innerHTML = `<div class="empty-state">
            <div class="empty-illustration">${icon('trash-2')}</div>
            <h3>La papelera está vacía</h3>
            <p>Los apuntes que elimines aparecerán aquí durante ${TRASH_RETENTION_DAYS} días.</p>
        </div>`;
        return;
    }
    list.innerHTML = items.map(n => {
        const sub = subjectOf(n);
        const daysLeft = Math.max(0, TRASH_RETENTION_DAYS - Math.floor((Date.now() - n.deletedAt) / 86400000));
        return `<div class="trash-item">
            <span class="dot" style="background:${colorHex(sub.color)}"></span>
            <div class="trash-info">
                <p class="trash-title">${escapeHtml(n.title || 'Sin título')}</p>
                <p class="muted small">${escapeHtml(sub.name)} · eliminado ${escapeHtml(relativeTime(n.deletedAt))} · ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'} restantes</p>
            </div>
            <div class="trash-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-restore="${escapeHtml(n.id)}">${icon('rotate-ccw')}<span class="hide-xs">Restaurar</span></button>
                <button type="button" class="icon-btn is-danger" data-destroy="${escapeHtml(n.id)}" aria-label="Eliminar definitivamente" title="Eliminar definitivamente">${icon('trash-2')}</button>
            </div>
        </div>`;
    }).join('');
}

export function restoreNote(id) {
    const note = state.notes.find(n => n.id === id && n.ownerId === state.activeUserEmail);
    if (!note) return;
    note.deletedAt = null;
    if (note.subjectId && !findSubject(note.subjectId)) note.subjectId = null;
    saveNotes();
    renderTrash();
    toast('Apunte restaurado', note.title || 'Sin título', { action: { label: 'Abrir', onClick: () => nav.openNote(id) } });
}

export async function destroyNote(id) {
    const ok = await confirmDialog({ title: '¿Eliminar definitivamente?', message: 'Esta acción no se puede deshacer.', confirmText: 'Eliminar', danger: true });
    if (!ok) return;
    state.notes = state.notes.filter(n => n.id !== id);
    saveNotes();
    renderTrash();
}

export async function emptyTrash() {
    const items = myTrash();
    if (!items.length) return;
    const ok = await confirmDialog({ title: 'Vaciar la papelera', message: `Se eliminarán ${items.length} ${items.length === 1 ? 'apunte' : 'apuntes'} para siempre.`, confirmText: 'Vaciar', danger: true });
    if (!ok) return;
    const ids = new Set(items.map(n => n.id));
    state.notes = state.notes.filter(n => !ids.has(n.id));
    saveNotes();
    renderTrash();
    toast('Papelera vaciada', '');
}

// --- Categorías ---
function renderColorPicker() {
    $('#color-picker').innerHTML = SUBJECT_COLORS.map(c => `
        <button type="button" role="radio" class="color-swatch ${c.cls === selectedColor ? 'is-active' : ''}" data-color="${c.cls}" style="--swatch:${c.hex}" aria-checked="${c.cls === selectedColor}" aria-label="${c.name}" title="${c.name}"></button>`).join('');
}

export function openSubjectModal(id = null) {
    editingSubjectId = id;
    const sub = id ? findSubject(id) : null;
    selectedColor = sub ? sub.color : SUBJECT_COLORS[mySubjects().length % SUBJECT_COLORS.length].cls;
    $('#subject-title').textContent = sub ? 'Editar categoría' : 'Nueva categoría';
    $('#subject-submit').textContent = sub ? 'Guardar cambios' : 'Crear categoría';
    $('#new-subject-name').value = sub ? sub.name : '';
    renderColorPicker();
    openModal('subject-modal');
}

function submitSubject(e) {
    e.preventDefault();
    const name = $('#new-subject-name').value.trim();
    if (!name) { $('#new-subject-name').focus(); return; }
    const dup = mySubjects().find(s => s.name.toLowerCase() === name.toLowerCase() && s.id !== editingSubjectId);
    if (dup) { toast('Ya existe', `Ya tienes una categoría llamada “${name}”.`, { type: 'warning' }); return; }
    if (editingSubjectId) {
        const sub = findSubject(editingSubjectId);
        Object.assign(sub, { name, color: selectedColor });
        toast('Categoría actualizada', name);
    } else {
        state.subjects.push({ id: generateId(), ownerId: state.activeUserEmail, name, color: selectedColor, createdAt: Date.now() });
        toast('Categoría creada', name);
    }
    saveSubjects();
    closeModal('subject-modal');
    nav.refresh();
}

async function deleteSubject(id) {
    const sub = findSubject(id);
    if (!sub) return;
    const count = myNotes().filter(n => n.subjectId === id).length;
    const ok = await confirmDialog({
        title: `¿Eliminar “${sub.name}”?`,
        message: count ? `Sus ${count} ${count === 1 ? 'apunte se moverá' : 'apuntes se moverán'} a la papelera (podrás restaurarlos durante ${TRASH_RETENTION_DAYS} días).` : 'La categoría está vacía.',
        confirmText: 'Eliminar', danger: true
    });
    if (!ok) return;
    const now = Date.now();
    state.notes.forEach(n => { if (n.ownerId === state.activeUserEmail && n.subjectId === id && !n.deletedAt) n.deletedAt = now; });
    state.subjects = state.subjects.filter(s => s.id !== id);
    if (currentFilter === id) currentFilter = 'all';
    saveSubjects();
    saveNotes();
    nav.refresh();
    toast('Categoría eliminada', count ? 'Sus apuntes están en la papelera.' : '');
}

function showSubjectMenu(id, anchor) {
    openMenu(anchor, [
        { id: 'edit', label: 'Editar', icon: 'pencil' },
        { id: 'delete', label: 'Eliminar', icon: 'trash-2', danger: true }
    ], action => {
        if (action === 'edit') openSubjectModal(id);
        if (action === 'delete') deleteSubject(id);
    }, { align: 'end' });
}

// --- Plantillas ---
export function openTemplatePicker() {
    $('#template-grid').innerHTML = TEMPLATES.map(t => `
        <button type="button" class="template-card" data-template="${t.id}" style="--t:${t.color}">
            <span class="template-icon">${icon(t.icon)}</span>
            <span class="template-name">${escapeHtml(t.name)}</span>
            <span class="template-desc">${escapeHtml(t.description)}</span>
        </button>`).join('');
    openModal('template-modal');
}

// --- Inicialización ---
export function initDashboard(navigation) {
    nav = navigation;
    document.addEventListener('click', e => {
        const t = e.target;
        const fav = t.closest('[data-fav]');
        if (fav) { e.stopPropagation(); toggleFavorite(fav.dataset.fav); return; }
        const noteMenu = t.closest('[data-note-menu]');
        if (noteMenu) { e.stopPropagation(); showNoteMenu(noteMenu.dataset.noteMenu, noteMenu); return; }
        const subMenu = t.closest('[data-subject-menu]');
        if (subMenu) { e.stopPropagation(); showSubjectMenu(subMenu.dataset.subjectMenu, subMenu); return; }
        const filter = t.closest('[data-filter]');
        if (filter) { nav.showDashboard(filter.dataset.filter); return; }
        const open = t.closest('[data-open-note]');
        if (open) { nav.openNote(open.dataset.openNote); return; }
        const restore = t.closest('[data-restore]');
        if (restore) { restoreNote(restore.dataset.restore); return; }
        const destroy = t.closest('[data-destroy]');
        if (destroy) { destroyNote(destroy.dataset.destroy); return; }
        const swatch = t.closest('[data-color]');
        if (swatch) { selectedColor = swatch.dataset.color; renderColorPicker(); return; }
        const tpl = t.closest('[data-template]');
        if (tpl) { closeModal('template-modal'); createNote(tpl.dataset.template); }
    });
    $('#notes-grid').addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.matches('.note-card')) nav.openNote(e.target.dataset.openNote);
    });
    $('#sort-select').addEventListener('change', e => { currentSort = e.target.value; renderDashboard(); });
    $('#subject-form').addEventListener('submit', submitSubject);
}
