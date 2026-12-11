// ==========================================
// Autenticación local con contraseñas hasheadas (SHA-256 + sal)
// ==========================================
import { state, saveUsers, saveProfile, setSession, claimLegacyData } from './store.js';
import { hashPassword, randomSalt, safeEqual } from './crypto.js';

export const MIN_PASSWORD_LENGTH = 6;

const normalizeEmail = email => String(email || '').trim().toLowerCase();

async function setPassword(user, password) {
    user.salt = randomSalt();
    user.passwordHash = await hashPassword(password, user.salt);
    delete user.password;
}

/**
 * Migra de forma transparente cualquier contraseña en texto plano heredada a hash con sal.
 * El usuario sigue entrando con la misma contraseña; solo cambia cómo se guarda.
 */
export async function migrateLegacyPasswords() {
    let changed = false;
    for (const user of state.users) {
        if (typeof user.password === 'string' && !user.passwordHash) {
            await setPassword(user, user.password);
            changed = true;
        }
    }
    if (changed) saveUsers();
}

async function verify(user, password) {
    if (user.passwordHash && user.salt) {
        return safeEqual(await hashPassword(password, user.salt), user.passwordHash);
    }
    if (typeof user.password === 'string') {
        // Respaldo por si la migración no se pudo completar: valida y actualiza al vuelo.
        if (user.password !== password) return false;
        await setPassword(user, password);
        saveUsers();
        return true;
    }
    return false;
}

export async function login(email, password) {
    const user = state.users.find(u => u.email === normalizeEmail(email));
    if (!user || !(await verify(user, password))) throw new Error('Correo o contraseña incorrectos.');
    startSession(user);
    return user;
}

export async function register({ name, email, password, confirm }) {
    name = String(name || '').trim();
    email = normalizeEmail(email);
    if (!name) throw new Error('Escribe tu nombre.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('El correo no es válido.');
    if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    if (password !== confirm) throw new Error('Las contraseñas no coinciden.');
    if (state.users.some(u => u.email === email)) throw new Error('El correo ya está registrado.');
    const user = { email, name, avatar: null, createdAt: Date.now() };
    await setPassword(user, password);
    state.users.push(user);
    if (!saveUsers()) {
        state.users.pop();
        throw new Error('No hay espacio para crear la cuenta.');
    }
    startSession(user);
    return user;
}

export async function changePassword(current, next, confirm) {
    const user = state.users.find(u => u.email === state.activeUserEmail);
    if (!user) throw new Error('No hay sesión activa.');
    if (!(await verify(user, current))) throw new Error('La contraseña actual no es correcta.');
    if (next.length < MIN_PASSWORD_LENGTH) throw new Error(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    if (next !== confirm) throw new Error('Las contraseñas nuevas no coinciden.');
    await setPassword(user, next);
    saveUsers();
}

function startSession(user) {
    setSession(user.email);
    claimLegacyData(user.email);
    syncProfileFromUser(user);
}

export function syncProfileFromUser(user) {
    state.profile = { name: user.name, avatar: user.avatar || null, email: user.email };
    saveProfile();
}

export function logout() {
    setSession(null);
}
