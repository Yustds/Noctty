// ==========================================
// Sanitización de HTML enriquecido (pegado, importación y render)
// ==========================================
// Lista blanca estricta: solo formato en línea. Todo lo demás se convierte en texto.

const INLINE_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'CODE', 'MARK', 'A', 'BR', 'SUB', 'SUP', 'SPAN']);
const RENAME = { STRONG: 'b', EM: 'i', STRIKE: 's', DEL: 's' };
const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'UL', 'OL', 'TABLE']);
const DROP_ENTIRELY = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH', 'CANVAS', 'VIDEO', 'AUDIO', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'META', 'LINK', 'TITLE', 'HEAD']);

export function safeUrl(url) {
    const value = String(url || '').trim();
    if (/^(https?:|mailto:)/i.test(value)) return value;
    if (/^www\./i.test(value)) return `https://${value}`;
    return null;
}

function cleanNode(node, out, doc) {
    node.childNodes.forEach(child => {
        if (child.nodeType === Node.TEXT_NODE) {
            out.appendChild(doc.createTextNode(child.nodeValue.replace(/ /g, ' ')));
            return;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) return;
        const tag = child.tagName.toUpperCase();
        if (DROP_ENTIRELY.has(tag)) return;
        if (tag === 'BR') { out.appendChild(doc.createElement('br')); return; }
        if (INLINE_TAGS.has(tag)) {
            if (tag === 'SPAN') {
                // Los spans de Google Docs / Word traen negrita/cursiva como estilos.
                const style = (child.getAttribute('style') || '').toLowerCase();
                let target = out;
                const wrap = name => { const el = doc.createElement(name); target.appendChild(el); target = el; };
                if (/font-weight:\s*(bold|[6-9]00)/.test(style)) wrap('b');
                if (/font-style:\s*italic/.test(style)) wrap('i');
                if (/text-decoration[^;]*underline/.test(style)) wrap('u');
                if (/text-decoration[^;]*line-through/.test(style)) wrap('s');
                cleanNode(child, target, doc);
                return;
            }
            const el = doc.createElement(RENAME[tag] || tag.toLowerCase());
            if (tag === 'A') {
                const href = safeUrl(child.getAttribute('href'));
                if (!href) { cleanNode(child, out, doc); return; }
                el.setAttribute('href', href);
                el.setAttribute('target', '_blank');
                el.setAttribute('rel', 'noopener noreferrer');
            }
            cleanNode(child, el, doc);
            if (el.childNodes.length || tag === 'BR') out.appendChild(el);
            return;
        }
        // Elemento de bloque o desconocido: conservamos su contenido y separamos con saltos.
        const isBlock = BLOCK_TAGS.has(tag);
        if (isBlock && out.childNodes.length && out.lastChild.nodeName !== 'BR') out.appendChild(doc.createElement('br'));
        cleanNode(child, out, doc);
        if (tag === 'TD' || tag === 'TH') out.appendChild(doc.createTextNode(' '));
    });
}

/** Devuelve HTML seguro con solo formato en línea permitido. */
export function sanitizeInline(html) {
    if (!html) return '';
    const doc = document.implementation.createHTMLDocument('');
    const tpl = doc.createElement('div');
    tpl.innerHTML = String(html);
    const out = doc.createElement('div');
    cleanNode(tpl, out, doc);
    // Quitar <br> al final (contenteditable los deja colgando).
    while (out.lastChild && out.lastChild.nodeName === 'BR') out.removeChild(out.lastChild);
    while (out.firstChild && out.firstChild.nodeName === 'BR') out.removeChild(out.firstChild);
    return out.innerHTML;
}

/** Convierte HTML a texto plano preservando saltos de línea. */
export function htmlToText(html) {
    if (!html) return '';
    const doc = document.implementation.createHTMLDocument('');
    const div = doc.createElement('div');
    div.innerHTML = String(html)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(div|p|li|h[1-6])>/gi, '\n');
    div.querySelectorAll('script,style,template,noscript').forEach(n => n.remove());
    return (div.textContent || '').replace(/ /g, ' ').replace(/\n+$/, '');
}

/**
 * Divide HTML pegado en párrafos (uno por bloque) a partir de elementos de bloque
 * o dobles saltos de línea. Devuelve un array de strings HTML seguros.
 */
export function splitPastedHtml(html) {
    const doc = document.implementation.createHTMLDocument('');
    const root = doc.createElement('div');
    root.innerHTML = String(html);
    root.querySelectorAll('script,style,meta,link,title').forEach(n => n.remove());
    const parts = [];
    let buffer = doc.createElement('div');
    const flush = () => {
        const clean = sanitizeInline(buffer.innerHTML);
        if (clean.replace(/<br>/g, '').trim()) parts.push(clean);
        buffer = doc.createElement('div');
    };
    const walk = node => {
        Array.from(node.childNodes).forEach(child => {
            if (child.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has(child.tagName.toUpperCase()) && child.tagName !== 'TABLE') {
                const hasNestedBlocks = Array.from(child.children).some(c => BLOCK_TAGS.has(c.tagName.toUpperCase()));
                flush();
                if (hasNestedBlocks) walk(child);
                else { buffer.appendChild(child.cloneNode(true)); flush(); }
            } else {
                buffer.appendChild(child.cloneNode(true));
            }
        });
    };
    walk(root);
    flush();
    return parts;
}

export function plainTextToHtml(text) {
    return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])).replace(/\r?\n/g, '<br>');
}
