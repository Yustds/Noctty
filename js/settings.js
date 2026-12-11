// ==========================================
// Perfil, ajustes, tema, almacenamiento y copias de seguridad
// ==========================================
import { state, saveUsers, saveProfile, currentUser, storageUsage, buildBackup, validateBackup, restoreBackup, getDarkPref, setDarkPref } from './store.js';
import { changePassword } from './auth.js';
import { $, $$, escapeHtml, icon, toast, confirmDialog, formatBytes, downloadBlob, debounce, openModal } from './ui.js';
import { compressAvatar, pickFile } from './images.js';

let hooks = { onProfileChange: () => {}, onRestore: () => {} };

// --- Tema ---
const mql = window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme() {
    const pref = getDarkPref();
    const dark = pref === null ? mql.matches : pref;
    document.documentElement.classList.toggle('dark', dark);
    const iconEl = $('#theme-icon');
    if (iconEl) iconEl.outerHTML = icon(dark ? 'sun' : 'moon').replace('<svg class="icon ', '<svg id="theme-icon" class="icon ');
    const label = $('#theme-label');
    if (label) label.textContent = dark ? 'Modo claro' : 'Modo oscuro';
    $$('.theme-option').forEach(b => {
        const active = b.dataset.theme === (pref === null ? 'system' : pref ? 'dark' : 'light');
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-checked', String(active));
    });
    const meta = document.querySelectorAll('meta[name="theme-color"]');
    meta.forEach(m => m.setAttribute('content', dark ? '#0b0d12' : '#f8fafc'));
}

export function toggleTheme() {
    const dark = document.documentElement.classList.contains('dark');
    setDarkPref(!dark);
    applyTheme();
}

// --- Avatar ---
export function avatarHTML(name, src) {
    if (src) return `<img src="${escapeHtml(src)}" alt="">`;
    const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
    return `<span class="avatar-initials">${escapeHtml(initials)}</span>`;
}

export function renderProfile() {
    const { name, avatar } = state.profile;
    $('#sidebar-avatar').innerHTML = avatarHTML(name, avatar);
    $('#modal-avatar').innerHTML = avatarHTML(name, avatar);
    $('#user-name-display').textContent = name || 'Sin nombre';
    $('#profile-hero-name').textContent = name || 'Sin nombre';
    $('#profile-email').textContent = state.activeUserEmail || '';
    if (document.activeElement !== $('#profile-name')) $('#profile-name').value = name || '';
    $('#remove-avatar-btn').hidden = !avatar;
}

function persistProfile() {
    const user = currentUser();
    if (user) { user.name = state.profile.name; user.avatar = state.profile.avatar; }
    const ok = saveUsers() && saveProfile();
    if (!ok) toast('No se pudo guardar el perfil', 'El almacenamiento está lleno.', { type: 'error' });
    return ok;
}

async function changeAvatar() {
    const file = await pickFile('image/*');
    if (!file) return;
    try {
        const res = await compressAvatar(file);
        const prev = state.profile.avatar;
        state.profile.avatar = res.src;
        if (!persistProfile()) { state.profile.avatar = prev; return; }
        renderProfile();
        hooks.onProfileChange();
        toast('Foto actualizada', `Optimizada a ${formatBytes(Math.round(res.bytes / 1.37))}.`);
    } catch (err) {
        toast('No se pudo cambiar la foto', err.message, { type: 'error' });
    }
}

// --- Almacenamiento ---
export function renderStorage() {
    const u = storageUsage();
    const pct = Math.min(100, (u.used / u.quota) * 100);
    const imgPct = Math.min(pct, (u.images / u.quota) * 100);
    $('#storage-text').textContent = `${formatBytes(u.used)} de ${formatBytes(u.quota)}`;
    const fill = $('#storage-fill');
    fill.style.width = `${pct}%`;
    fill.style.setProperty('--img', `${pct ? (imgPct / pct) * 100 : 0}%`);
    const meter = $('#storage-meter');
    meter.setAttribute('aria-valuenow', pct.toFixed(0));
    meter.classList.toggle('is-warning', pct > 70 && pct <= 90);
    meter.classList.toggle('is-danger', pct > 90);
    $('#storage-notes').textContent = formatBytes(Math.max(0, u.used - u.images));
    $('#storage-images').textContent = formatBytes(u.images);
    $('#storage-free').textContent = formatBytes(Math.max(0, u.quota - u.used));
    $('#storage-hint').textContent = pct > 90
        ? 'Casi sin espacio: exporta un respaldo y elimina apuntes con muchas imágenes.'
        : pct > 70 ? 'Vas por buen camino, pero vigila las imágenes grandes.'
            : `Usas el ${pct.toFixed(1)}% del espacio disponible. Las imágenes se comprimen automáticamente.`;
}

// --- Copias de seguridad ---
function exportBackup() {
    const backup = buildBackup();
    const json = JSON.stringify(backup, null, 2);
    const date = new Date().toISOString().slice(0, 10);
    downloadBlob(new Blob([json], { type: 'application/json' }), `noctty-backup-${date}.json`);
    toast('Copia exportada', `${backup.counts.notes} apuntes · ${formatBytes(json.length)}`);
}

async function importBackup(file) {
    let parsed;
    try {
        parsed = validateBackup(JSON.parse(await file.text()));
    } catch (err) {
        toast('Archivo no válido', err.message.includes('JSON') ? 'El archivo no es un JSON de Noctty.' : err.message, { type: 'error' });
        return;
    }
    const ok = await confirmDialog({
        title: '¿Restaurar esta copia?',
        message: `Contiene ${parsed.notes} apuntes, ${parsed.subjects} categorías y ${parsed.users} usuarios. Reemplazará los datos actuales de este dispositivo. Te recomendamos exportar una copia antes.`,
        confirmText: 'Restaurar', danger: true, iconName: 'database-backup'
    });
    if (!ok) return;
    try {
        restoreBackup(parsed.data);
        toast('Copia restaurada', 'Tus datos se cargaron correctamente.');
        hooks.onRestore();
    } catch (err) {
        toast('No se pudo restaurar', err.message, { type: 'error' });
    }
}

// --- Pestañas ---
function showTab(name) {
    $$('[data-settings-tab]').forEach(b => {
        const on = b.dataset.settingsTab === name;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
    });
    $$('.settings-pane').forEach(p => { p.hidden = p.dataset.pane !== name; });
    if (name === 'data') renderStorage();
}

export function openSettings(tab = 'profile') {
    renderProfile();
    showTab(tab);
    openModal('profile-modal');
}

export function initSettings(callbacks) {
    hooks = { ...hooks, ...callbacks };
    $$('[data-settings-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.settingsTab)));
    const saveName = debounce(() => { persistProfile(); hooks.onProfileChange(); }, 400);
    $('#profile-name').addEventListener('input', e => {
        state.profile.name = e.target.value.trim() ? e.target.value : state.profile.name;
        $('#user-name-display').textContent = state.profile.name;
        $('#profile-hero-name').textContent = state.profile.name;
        saveName();
    });
    $('#profile-name').addEventListener('blur', () => { renderProfile(); hooks.onProfileChange(); });
    $('#password-form').addEventListener('submit', async e => {
        e.preventDefault();
        const err = $('#password-error');
        try {
            await changePassword($('#pwd-current').value, $('#pwd-new').value, $('#pwd-confirm').value);
            err.hidden = true;
            e.target.reset();
            e.target.closest('details').open = false;
            toast('Contraseña actualizada', 'Úsala la próxima vez que inicies sesión.');
        } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
        }
    });
    document.addEventListener('click', async e => {
        const a = e.target.closest('[data-action]');
        if (!a) return;
        const action = a.dataset.action;
        if (action === 'change-avatar') changeAvatar();
        if (action === 'remove-avatar') { state.profile.avatar = null; persistProfile(); renderProfile(); hooks.onProfileChange(); }
        if (action === 'export-backup') exportBackup();
        if (action === 'import-backup') $('#backup-file').click();
        if (action === 'toggle-theme') toggleTheme();
    });
    $$('.theme-option').forEach(b => b.addEventListener('click', () => {
        const t = b.dataset.theme;
        setDarkPref(t === 'system' ? null : t === 'dark');
        applyTheme();
    }));
    $('#backup-file').addEventListener('change', e => {
        const file = e.target.files[0];
        e.target.value = '';
        if (file) importBackup(file);
    });
    mql.addEventListener ? mql.addEventListener('change', applyTheme) : mql.addListener(applyTheme);
}
