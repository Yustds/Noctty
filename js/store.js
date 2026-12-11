// ==========================================
// Persistencia en localStorage (claves noctty_*)
// ==========================================
// Modelo documental pensado para mapear 1:1 a PostgreSQL JSONB:
//   user    { email, name, avatar, passwordHash, salt, createdAt }
//   subject { id, ownerId, name, color, createdAt }
//   note    { id, ownerId, subjectId, title, content:[{id,type,text,data}],
//             isFavorite, createdAt, updatedAt, deletedAt }

export const KEYS = Object.freeze({
    users: 'noctty_users',
    activeUser: 'noctty_active_user',
    auth: 'noctty_auth',
    subjects: 'noctty_subjects',
    notes: 'noctty_notes',
    profile: 'noctty_profile',
    dark: 'noctty_dark',
    schema: 'noctty_schema'
});

export const SCHEMA_VERSION = 2;
export const TRASH_RETENTION_DAYS = 30;
export const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // límite típico de localStorage (≈5 MB)

export const SUBJECT_COLORS = [
    { cls: 'bg-blue-500', hex: '#3b82f6', name: 'Azul' },
    { cls: 'bg-purple-500', hex: '#a855f7', name: 'Morado' },
    { cls: 'bg-pink-500', hex: '#ec4899', name: 'Rosa' },
    { cls: 'bg-red-500', hex: '#ef4444', name: 'Rojo' },
    { cls: 'bg-orange-500', hex: '#f97316', name: 'Naranja' },
    { cls: 'bg-yellow-400', hex: '#eab308', name: 'Amarillo' },
    { cls: 'bg-green-500', hex: '#22c55e', name: 'Verde' },
    { cls: 'bg-teal-500', hex: '#14b8a6', name: 'Turquesa' },
    { cls: 'bg-indigo-500', hex: '#6366f1', name: 'Índigo' },
    { cls: 'bg-gray-400', hex: '#94a3b8', name: 'Gris' }
];

/** Traduce el color guardado (clase Tailwind legada o hex) a un hex utilizable. */
export function colorHex(color) {
    if (!color) return '#94a3b8';
    if (color.startsWith('#')) return color;
    const found = SUBJECT_COLORS.find(c => c.cls === color);
    if (found) return found.hex;
    const fallback = { red: '#ef4444', blue: '#3b82f6', green: '#22c55e', purple: '#a855f7', yellow: '#eab308', pink: '#ec4899', orange: '#f97316', teal: '#14b8a6', indigo: '#6366f1', gray: '#94a3b8' };
    const m = color.match(/bg-(\w+)-/);
    return (m && fallback[m[1]]) || '#94a3b8';
}

export function generateId() {
    if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    return Math.random().toString(36).slice(2, 11) + Date.now().toString(36).slice(-3);
}

// --- Lectura / escritura segura ---
function read(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        if (raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
    } catch (_) {
        return fallback;
    }
}

const listeners = new Set();
export function onStoreError(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function write(key, value) {
    try {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
        return true;
    } catch (err) {
        const quota = err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
        listeners.forEach(fn => fn(quota ? 'quota' : 'unknown', err));
        return false;
    }
}

// --- Estado en memoria ---
export const state = {
    users: [],
    subjects: [],
    notes: [],
    profile: { name: '', avatar: null },
    activeUserEmail: null,
    isAuthenticated: false
};

export function loadState() {
    const storedUsers = read(KEYS.users, null);
    state.users = Array.isArray(storedUsers) ? storedUsers : [
        // Cuenta demo heredada de la versión anterior (se hashea automáticamente al arrancar).
        { email: 'estudiante@unipamplona.edu.co', password: '123', name: 'Juan Diego S.', avatar: null }
    ];
    const storedSubjects = read(KEYS.subjects, null);
    state.subjects = Array.isArray(storedSubjects) ? storedSubjects : [{ id: 's1', name: 'Ingeniería', color: 'bg-blue-500' }];
    const storedNotes = read(KEYS.notes, []);
    state.notes = Array.isArray(storedNotes) ? storedNotes : [];
    state.profile = read(KEYS.profile, null) || { name: '', avatar: null };
    state.activeUserEmail = localStorage.getItem(KEYS.activeUser) || null;
    state.isAuthenticated = localStorage.getItem(KEYS.auth) === 'true' && !!state.activeUserEmail;
    migrate();
}

/** Normaliza datos antiguos sin romper nada (idempotente). */
function migrate() {
    const now = Date.now();
    state.notes.forEach(note => {
        if (!note.id) note.id = generateId();
        if (!note.createdAt) note.createdAt = note.updatedAt || now;
        if (!note.updatedAt) note.updatedAt = note.createdAt;
        if (note.deletedAt === undefined) note.deletedAt = null;
        if (typeof note.isFavorite !== 'boolean') note.isFavorite = !!note.isFavorite;
        if (!Array.isArray(note.content)) note.content = [];
        note.content.forEach(b => {
            if (!b.id) b.id = generateId();
            if (!b.data || typeof b.data !== 'object') b.data = {};
            if (typeof b.text !== 'string') b.text = b.text == null ? '' : String(b.text);
        });
    });
    state.subjects.forEach(s => { if (!s.createdAt) s.createdAt = now; });
    purgeTrash();
    if (read(KEYS.schema, 0) < SCHEMA_VERSION) {
        persistAll();
        write(KEYS.schema, SCHEMA_VERSION);
    }
}

export function saveUsers() { return write(KEYS.users, state.users); }
export function saveSubjects() { return write(KEYS.subjects, state.subjects); }
export function saveNotes() { return write(KEYS.notes, state.notes); }
export function saveProfile() { return write(KEYS.profile, state.profile); }
export function persistAll() {
    return [saveUsers(), saveSubjects(), saveNotes(), saveProfile()].every(Boolean);
}

export function setSession(email) {
    state.activeUserEmail = email;
    state.isAuthenticated = !!email;
    if (email) {
        write(KEYS.activeUser, email);
        write(KEYS.auth, 'true');
    } else {
        localStorage.removeItem(KEYS.activeUser);
        write(KEYS.auth, 'false');
    }
}

export function getDarkPref() {
    const v = localStorage.getItem(KEYS.dark);
    return v === null ? null : v === 'true';
}
export function setDarkPref(value) {
    if (value === null) localStorage.removeItem(KEYS.dark);
    else write(KEYS.dark, String(!!value));
}

// --- Datos del usuario activo ---
export function currentUser() {
    return state.users.find(u => u.email === state.activeUserEmail) || null;
}

/** Los apuntes y categorías sin dueño (versión anterior) pasan al primer usuario que inicia sesión. */
export function claimLegacyData(email) {
    let changed = false;
    state.subjects.forEach(s => { if (!s.ownerId) { s.ownerId = email; changed = true; } });
    state.notes.forEach(n => { if (!n.ownerId) { n.ownerId = email; changed = true; } });
    if (changed) { saveSubjects(); saveNotes(); }
}

const mine = item => item.ownerId === state.activeUserEmail;
export const mySubjects = () => state.subjects.filter(mine);
export const myNotes = () => state.notes.filter(n => mine(n) && !n.deletedAt);
export const myTrash = () => state.notes.filter(n => mine(n) && n.deletedAt);
export const findNote = id => state.notes.find(n => n.id === id && mine(n)) || null;
export const findSubject = id => state.subjects.find(s => s.id === id && mine(s)) || null;

export function purgeTrash() {
    const limit = Date.now() - TRASH_RETENTION_DAYS * 86400000;
    const before = state.notes.length;
    state.notes = state.notes.filter(n => !n.deletedAt || n.deletedAt > limit);
    if (state.notes.length !== before) saveNotes();
}

// --- Medidor de almacenamiento ---
/** localStorage guarda strings UTF-16; los navegadores cuentan ≈ caracteres de clave + valor. */
export function storageUsage() {
    let total = 0;
    const byKey = {};
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const v = localStorage.getItem(k) || '';
        const size = k.length + v.length;
        total += size;
        byKey[k] = size;
    }
    let images = 0;
    state.notes.forEach(n => (n.content || []).forEach(b => {
        if (b.type === 'image' && b.data && typeof b.data.src === 'string') images += b.data.src.length;
    }));
    state.users.forEach(u => { if (typeof u.avatar === 'string') images += u.avatar.length; });
    if (state.profile && typeof state.profile.avatar === 'string') images += state.profile.avatar.length;
    return { used: total, quota: STORAGE_QUOTA_BYTES, images, notes: byKey[KEYS.notes] || 0, byKey };
}

// --- Copias de seguridad ---
const BACKUP_KEYS = [KEYS.users, KEYS.subjects, KEYS.notes, KEYS.profile, KEYS.dark, KEYS.schema];

export function buildBackup() {
    const data = {};
    BACKUP_KEYS.forEach(k => {
        const raw = localStorage.getItem(k);
        if (raw !== null) {
            try { data[k] = JSON.parse(raw); } catch (_) { data[k] = raw; }
        }
    });
    return {
        format: 'noctty-backup',
        version: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        counts: { users: state.users.length, subjects: state.subjects.length, notes: state.notes.length },
        data
    };
}

/** Valida un respaldo y devuelve un resumen, o lanza un Error legible. */
export function validateBackup(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('El archivo no es un JSON válido.');
    const data = obj.format === 'noctty-backup' ? obj.data : obj; // también acepta volcados crudos noctty_*
    if (!data || typeof data !== 'object') throw new Error('El respaldo no contiene datos.');
    const notes = data[KEYS.notes];
    const subjects = data[KEYS.subjects];
    const users = data[KEYS.users];
    if (notes !== undefined && !Array.isArray(notes)) throw new Error('Formato de apuntes inválido.');
    if (subjects !== undefined && !Array.isArray(subjects)) throw new Error('Formato de categorías inválido.');
    if (users !== undefined && !Array.isArray(users)) throw new Error('Formato de usuarios inválido.');
    if (!notes && !subjects && !users) throw new Error('No se encontraron datos de Noctty en el archivo.');
    return { data, notes: (notes || []).length, subjects: (subjects || []).length, users: (users || []).length };
}

export function restoreBackup(data) {
    const snapshot = {};
    BACKUP_KEYS.forEach(k => { snapshot[k] = localStorage.getItem(k); });
    try {
        BACKUP_KEYS.forEach(k => {
            if (data[k] === undefined) return;
            localStorage.setItem(k, typeof data[k] === 'string' ? data[k] : JSON.stringify(data[k]));
        });
    } catch (err) {
        // Revertimos si el respaldo no cabe.
        BACKUP_KEYS.forEach(k => {
            if (snapshot[k] === null) localStorage.removeItem(k);
            else localStorage.setItem(k, snapshot[k]);
        });
        throw new Error('El respaldo no cabe en el almacenamiento disponible.');
    }
    loadState();
}
