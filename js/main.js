// ==========================================
// Noctty · punto de entrada
// ==========================================
import { state, loadState, findNote, findSubject, onStoreError } from './store.js';
import { login, register, logout, migrateLegacyPasswords, syncProfileFromUser } from './auth.js';
import { $, $$, hydrateIcons, toast, initModals, openModal, closeModal, topModal, isMenuOpen, closeMenu, isMac, confirmDialog } from './ui.js';
import { initDashboard, renderDashboard, renderSidebar, renderTrash, setFilter, openTemplatePicker, openSubjectModal, duplicateNote, trashNote, toggleFavorite, emptyTrash } from './dashboard.js';
import { initEditor, openNote as editorOpen, closeNote, saveNow, isEditorOpen, currentNote, updateFavoriteButton, renderSubjectSelect } from './editor/editor.js';
import { initSearch } from './search.js';
import { initSettings, applyTheme, renderProfile, openSettings } from './settings.js';
import { exportNoteToPDF } from './editor/export-pdf.js';
import { openMenu } from './ui.js';

export const APP_VERSION = '2.0.0';

let currentView = 'dashboard';
let zen = false;

// ------------------------------------------
// Vistas
// ------------------------------------------
function showView(view) {
    currentView = view;
    ['dashboard', 'trash', 'editor'].forEach(v => { $(`#view-${v}`).hidden = v !== view; });
    $$('[data-nav]').forEach(b => b.classList.toggle('is-active', b.dataset.nav === view));
    document.body.dataset.view = view;
    closeSidebar();
}

function showDashboard(filter) {
    if (isEditorOpen()) closeNote();
    if (zen) toggleZen(false);
    if (filter !== undefined) setFilter(filter);
    else renderDashboard();
    showView('dashboard');
    $('#main-scroll').scrollTop = 0;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function showTrash() {
    if (isEditorOpen()) closeNote();
    if (zen) toggleZen(false);
    renderTrash();
    showView('trash');
}

function openNote(id, opts = {}) {
    if (!findNote(id)) { toast('No encontrado', 'Ese apunte ya no existe.', { type: 'warning' }); return; }
    showView('editor');
    editorOpen(id, opts);
    renderSidebar();
    history.replaceState(null, '', `#nota/${id}`);
}

function refresh() {
    if (currentView === 'dashboard') renderDashboard();
    else if (currentView === 'trash') renderTrash();
    else {
        renderSidebar();
        const note = currentNote();
        if (note) { updateFavoriteButton(note); renderSubjectSelect($('#editor-subject-select').value || note.subjectId); }
    }
}

// ------------------------------------------
// Barra lateral móvil y modo Zen
// ------------------------------------------
function toggleSidebar(force) {
    const open = force !== undefined ? force : !document.body.classList.contains('sidebar-open');
    document.body.classList.toggle('sidebar-open', open);
}
const closeSidebar = () => toggleSidebar(false);

function toggleZen(force) {
    zen = force !== undefined ? force : !zen;
    document.body.classList.toggle('is-zen', zen);
    if (zen) toast('Modo Zen', 'Pulsa Esc para salir.', { type: 'info', duration: 2000 });
}

// ------------------------------------------
// Autenticación
// ------------------------------------------
function showAuth() {
    document.documentElement.classList.remove('has-session');
    $('#app-layout').hidden = true;
    $('#view-login').hidden = false;
    requestAnimationFrame(() => $('#view-login').classList.add('is-visible'));
}

function enterApp() {
    const user = state.users.find(u => u.email === state.activeUserEmail);
    if (!user) { logout(); showAuth(); return; }
    syncProfileFromUser(user);
    $('#view-login').hidden = true;
    $('#view-login').classList.remove('is-visible');
    $('#app-layout').hidden = false;
    document.documentElement.classList.add('has-session');
    renderProfile();
    const m = location.hash.match(/^#nota\/(.+)$/);
    if (m && findNote(m[1])) openNote(m[1]);
    else {
        showDashboard();
        if (location.hash === '#nuevo') openTemplatePicker(); // acceso directo de la PWA
    }
}

function setAuthTab(tab) {
    $$('[data-auth-tab]').forEach(b => {
        const on = b.dataset.authTab === tab;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
    });
    $('#form-login').hidden = tab !== 'login';
    $('#form-register').hidden = tab !== 'register';
    $$('.form-error').forEach(e => { e.hidden = true; });
    const first = $(tab === 'login' ? '#login-email' : '#reg-name');
    setTimeout(() => first.focus(), 30);
}

function initAuth() {
    $$('[data-auth-tab]').forEach(b => b.addEventListener('click', () => setAuthTab(b.dataset.authTab)));
    $('#form-login').addEventListener('submit', async e => {
        e.preventDefault();
        const btn = e.target.querySelector('[type="submit"]');
        const err = $('#login-error');
        btn.disabled = true;
        try {
            const user = await login($('#login-email').value, $('#login-pwd').value);
            err.hidden = true;
            e.target.reset();
            enterApp();
            toast('¡Bienvenido!', `Hola de nuevo, ${user.name.split(' ')[0]}.`);
        } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
            $('#login-pwd').select();
            $('.auth-card').classList.remove('shake');
            void $('.auth-card').offsetWidth;
            $('.auth-card').classList.add('shake');
        } finally {
            btn.disabled = false;
        }
    });
    $('#form-register').addEventListener('submit', async e => {
        e.preventDefault();
        const btn = e.target.querySelector('[type="submit"]');
        const err = $('#register-error');
        btn.disabled = true;
        try {
            const user = await register({
                name: $('#reg-name').value,
                email: $('#reg-email').value,
                password: $('#reg-pwd').value,
                confirm: $('#reg-pwd-confirm').value
            });
            err.hidden = true;
            e.target.reset();
            enterApp();
            toast('¡Cuenta creada!', `Bienvenido a Noctty, ${user.name.split(' ')[0]}.`);
        } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
        } finally {
            btn.disabled = false;
        }
    });
    $('#demo-fill').addEventListener('click', () => {
        $('#login-email').value = 'estudiante@unipamplona.edu.co';
        $('#login-pwd').value = '123';
        $('#form-login').requestSubmit();
    });
    $$('[data-toggle-password]').forEach(btn => btn.addEventListener('click', () => {
        const input = btn.parentElement.querySelector('input');
        input.type = input.type === 'password' ? 'text' : 'password';
        btn.setAttribute('aria-label', input.type === 'password' ? 'Mostrar contraseña' : 'Ocultar contraseña');
        btn.classList.toggle('is-active', input.type === 'text');
    }));
}

async function doLogout() {
    if (isEditorOpen()) { saveNow(); closeNote(); }
    logout();
    closeModal('profile-modal');
    showAuth();
    setAuthTab('login');
}

// ------------------------------------------
// Acciones globales (delegación con data-action)
// ------------------------------------------
async function exportPDF() {
    const note = currentNote();
    if (!note) return;
    saveNow();
    const closeToast = toast('Generando PDF…', 'Esto puede tardar unos segundos.', { type: 'info', duration: 20000 });
    try {
        await exportNoteToPDF(note, findSubject(note.subjectId));
        if (closeToast) closeToast();
        toast('PDF listo', 'Se descargó tu apunte en formato A4.');
    } catch (err) {
        if (closeToast) closeToast();
        toast('No se pudo exportar', navigator.onLine ? err.message : 'Abre Noctty una vez con conexión para habilitar el PDF sin conexión.', { type: 'error' });
    }
}

function noteMoreMenu(anchor) {
    const note = currentNote();
    if (!note) return;
    openMenu(anchor, [
        { id: 'dup', label: 'Duplicar apunte', icon: 'copy' },
        { id: 'pdf', label: 'Exportar a PDF', icon: 'file-down' },
        { id: 'zen', label: zen ? 'Salir del modo Zen' : 'Modo Zen', icon: 'maximize-2' },
        { divider: true },
        { id: 'trash', label: 'Mover a la papelera', icon: 'trash-2', danger: true }
    ], id => {
        if (id === 'dup') { saveNow(); const copy = duplicateNote(note.id); if (copy) openNote(copy.id); }
        if (id === 'pdf') exportPDF();
        if (id === 'zen') toggleZen();
        if (id === 'trash') { const nid = note.id; saveNow(); showDashboard(); trashNote(nid); }
    }, { align: 'end' });
}

function handleAction(action, el) {
    switch (action) {
        case 'toggle-sidebar': return toggleSidebar();
        case 'open-search': closeSidebar(); return openModal('search-modal');
        case 'open-settings': closeSidebar(); return openSettings();
        case 'new-note': closeSidebar(); return openTemplatePicker();
        case 'new-subject': return openSubjectModal();
        case 'logout': return doLogout();
        case 'exit-editor': return showDashboard();
        case 'save-note': return saveNow(true);
        case 'export-pdf': return exportPDF();
        case 'toggle-zen': return toggleZen();
        case 'note-more': return noteMoreMenu(el);
        case 'empty-trash': return emptyTrash();
        case 'install-app': return promptInstall();
        case 'toggle-fav-current': {
            const note = currentNote();
            if (note) { saveNow(); const n = toggleFavorite(note.id); updateFavoriteButton(n); }
            return;
        }
        default: return null;
    }
}

function initGlobalEvents() {
    document.addEventListener('click', e => {
        const navBtn = e.target.closest('[data-nav]');
        if (navBtn) { return navBtn.dataset.nav === 'trash' ? showTrash() : showDashboard('all'); }
        const a = e.target.closest('[data-action]');
        if (a && !a.closest('#editor-blocks')) handleAction(a.dataset.action, a);
    });

    document.addEventListener('keydown', e => {
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (!state.isAuthenticated) return;
        if (mod && key === 's') { e.preventDefault(); if (isEditorOpen()) saveNow(true); return; }
        if (mod && key === 'k') {
            e.preventDefault();
            const m = topModal();
            if (m && m.id === 'search-modal') closeModal(m); else openModal('search-modal');
            return;
        }
        if (mod && e.altKey && key === 'n') { e.preventDefault(); openTemplatePicker(); return; }
        if (e.key === 'Escape' && !topModal() && !isMenuOpen()) {
            if (zen) { toggleZen(false); return; }
            if (document.body.classList.contains('sidebar-open')) closeSidebar();
        }
        if (e.key === 'Escape' && isMenuOpen()) closeMenu(true);
    });

    document.addEventListener('click', e => {
        if (isMenuOpen() && !e.target.closest('#popover-menu') && !e.target.closest('[data-action="block-menu"], [data-note-menu], [data-subject-menu], [data-action="note-more"], [data-action="callout-variant"]')) closeMenu();
    }, true);

    // Plataforma: mostrar ⌘ en Mac.
    if (isMac()) $$('.kbd-mod').forEach(k => { k.textContent = k.textContent.replace('Ctrl', '⌘'); });

    onStoreError(kind => {
        if (kind === 'quota') toast('Almacenamiento lleno', 'Exporta una copia de seguridad y libera espacio en Ajustes › Datos.', { type: 'error', duration: 7000 });
    });

    // Gestos: deslizar desde el borde para abrir el menú en móvil.
    let touchX = null;
    document.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
    document.addEventListener('touchend', e => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        if (touchX < 24 && dx > 70 && currentView !== 'editor') toggleSidebar(true);
        if (document.body.classList.contains('sidebar-open') && dx < -70) closeSidebar();
        touchX = null;
    }, { passive: true });

    // Ajuste de altura real en iOS (barra de direcciones y teclado).
    const setVh = () => document.documentElement.style.setProperty('--vh', `${(window.visualViewport ? window.visualViewport.height : window.innerHeight) * 0.01}px`);
    setVh();
    (window.visualViewport || window).addEventListener('resize', setVh);

    const updateOnline = () => { $('#offline-pill').hidden = navigator.onLine; };
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    updateOnline();
}

// ------------------------------------------
// PWA: service worker e instalación
// ------------------------------------------
let deferredInstall = null;
let updateRequested = false;

function promptInstall() {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall.userChoice.finally(() => { deferredInstall = null; $('#install-row').hidden = true; });
}

function initPWA() {
    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        deferredInstall = e;
        $('#install-row').hidden = false;
    });
    window.addEventListener('appinstalled', () => toast('Noctty instalada', 'Ya puedes abrirla desde tu escritorio o pantalla de inicio.'));
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    window.addEventListener('load', async () => {
        try {
            const reg = await navigator.serviceWorker.register('sw.js');
            const notify = worker => toast('Nueva versión disponible', 'Actualiza para obtener las últimas mejoras.', {
                type: 'info', duration: 15000,
                action: { label: 'Actualizar', onClick: () => { updateRequested = true; worker.postMessage({ type: 'SKIP_WAITING' }); } }
            });
            if (reg.waiting && navigator.serviceWorker.controller) notify(reg.waiting);
            reg.addEventListener('updatefound', () => {
                const w = reg.installing;
                w && w.addEventListener('statechange', () => {
                    if (w.state === 'installed' && navigator.serviceWorker.controller) notify(w);
                });
            });
            // Solo recargamos cuando el usuario pidió actualizar (no en la primera instalación,
            // donde clients.claim() también dispara controllerchange y borraría lo que está escribiendo).
            let reloading = false;
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (reloading || !updateRequested) return;
                reloading = true;
                if (isEditorOpen()) saveNow();
                location.reload();
            });
        } catch (_) { /* sin SW: la app sigue funcionando online */ }
    });
}

// ------------------------------------------
// Arranque
// ------------------------------------------
async function boot() {
    loadState();
    applyTheme();
    hydrateIcons();
    initModals();
    initAuth();
    initGlobalEvents();
    initDashboard({ openNote, refresh, showDashboard });
    initEditor({ onChange: () => renderSidebar() });
    initSearch(openNote);
    initSettings({
        onProfileChange: () => { renderProfile(); if (currentView === 'dashboard') renderDashboard(); },
        onRestore: () => {
            closeModal('profile-modal');
            if (isEditorOpen()) closeNote();
            if (state.users.some(u => u.email === state.activeUserEmail)) enterApp();
            else { logout(); showAuth(); toast('Inicia sesión', 'La copia restaurada no incluye tu usuario actual.', { type: 'info' }); }
        }
    });
    initPWA();
    $('#app-version').textContent = `Noctty v${APP_VERSION} · 100% local · sin servidores`;
    applyTheme();
    await migrateLegacyPasswords();
    if (state.isAuthenticated) enterApp();
    else showAuth();
    document.documentElement.classList.add('is-ready');
}

boot().catch(err => {
    console.error(err);
    const div = document.createElement('div');
    div.className = 'fatal';
    div.textContent = `Ocurrió un error al iniciar Noctty. Recarga la página. (${String((err && err.message) || err)})`;
    document.body.prepend(div);
});

// Expuesto para depuración desde la consola.
window.noctty = { version: APP_VERSION, confirmDialog };
