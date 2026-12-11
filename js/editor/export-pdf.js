// ==========================================
// Exportación limpia a PDF A4 (html2pdf.js) generada desde el JSON del apunte
// ==========================================
// No se captura el editor en vivo: se construye un documento estático sin controles
// de interfaz, con los videos convertidos en enlaces y las imágenes ya recortadas.
import { escapeHtml, loadScript, formatDate } from '../ui.js';
import { sanitizeInline, htmlToText } from './sanitize.js';
import { calloutVariant, extractYouTubeID, highlightCode, libs, renderImageToDataURL } from './blocks.js';
import { colorHex } from '../store.js';

/** Mezcla un color hex con blanco (html2canvas no entiende color-mix()). */
function tint(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const mix = c => Math.round(c * amount + 255 * (1 - amount));
    return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

async function blockToHTML(b, listState) {
    const text = sanitizeInline(b.text || '');
    switch (b.type) {
        case 'h1': return `<h1>${text}</h1>`;
        case 'h2': return `<h2>${text}</h2>`;
        case 'h3': return `<h3>${text}</h3>`;
        case 'ul': return `<div class="pdf-li"><span class="pdf-bullet">•</span><div>${text || '&nbsp;'}</div></div>`;
        case 'ol': return `<div class="pdf-li"><span class="pdf-bullet">${listState.n}.</span><div>${text || '&nbsp;'}</div></div>`;
        case 'todo': return `<div class="pdf-li pdf-todo ${b.data.checked ? 'is-done' : ''}"><span class="pdf-box">${b.data.checked ? '✓' : ''}</span><div>${text || '&nbsp;'}</div></div>`;
        case 'quote': return `<blockquote>${text}</blockquote>`;
        case 'callout': {
            const v = calloutVariant(b.data.variant);
            return `<div class="pdf-callout" style="background:${tint(v.color, 0.09)};border-color:${tint(v.color, 0.35)}"><span class="pdf-callout-label" style="color:${v.color}">${escapeHtml(v.label)}</span><div>${text}</div></div>`;
        }
        case 'divider': return '<hr>';
        case 'code': {
            const code = b.data.plain ? b.text : htmlToText(b.text);
            return `<pre class="pdf-code"><code class="hljs">${highlightCode(code, b.data.lang)}</code></pre>`;
        }
        case 'math': {
            const holder = document.createElement('div');
            holder.className = 'pdf-math';
            try { window.katex.render(b.text || '', holder, { displayMode: true, throwOnError: false, output: 'html' }); }
            catch (_) { holder.textContent = b.text; }
            return holder.outerHTML;
        }
        case 'table': {
            const rows = b.data.rows || [];
            const header = b.data.header !== false;
            return `<table class="pdf-table">${rows.map((r, i) => `<tr>${r.map(c => (header && i === 0) ? `<th>${sanitizeInline(c)}</th>` : `<td>${sanitizeInline(c)}</td>`).join('')}</tr>`).join('')}</table>`;
        }
        case 'image': {
            if (!b.data.src) return '';
            let src = b.data.src;
            try { src = await renderImageToDataURL(b.data); } catch (_) { /* usa el original */ }
            const scale = Math.min(100, Math.max(20, Number(b.data.scale) || 100));
            return `<figure class="pdf-figure"><img src="${escapeHtml(src)}" style="max-width:${scale}%;max-height:205mm">${text ? `<figcaption>${text}</figcaption>` : ''}</figure>`;
        }
        case 'youtube': {
            const id = extractYouTubeID(b.data.url);
            if (!id) return '';
            const url = `https://www.youtube.com/watch?v=${id}`;
            return `<p class="pdf-video">▶ Video de YouTube: <a href="${url}">${url}</a></p>`;
        }
        default: return text ? `<p>${text}</p>` : '<p class="pdf-empty">&nbsp;</p>';
    }
}

export async function exportNoteToPDF(note, subject) {
    const needsMath = note.content.some(b => b.type === 'math');
    const needsCode = note.content.some(b => b.type === 'code');
    await Promise.all([
        loadScript('vendor/html2pdf/html2pdf.bundle.min.js'),
        needsMath ? libs.katex() : null,
        needsCode ? libs.hljs() : null
    ]);
    const doc = document.createElement('div');
    doc.className = 'pdf-doc';
    const parts = [];
    let listState = { n: 0 };
    for (const b of note.content) {
        listState.n = b.type === 'ol' ? listState.n + 1 : 0;
        parts.push(await blockToHTML(b, listState));
    }
    const color = subject ? colorHex(subject.color) : '#94a3b8';
    doc.innerHTML = `
        <header class="pdf-header">
            <div class="pdf-meta"><span class="pdf-dot" style="background:${color}"></span>${escapeHtml(subject ? subject.name : 'General')} · ${escapeHtml(formatDate(note.updatedAt || Date.now()))}</div>
            <h1 class="pdf-title">${escapeHtml(note.title || 'Apunte sin título')}</h1>
        </header>
        <main class="pdf-body">${parts.join('')}</main>
        <footer class="pdf-footer">Generado con Noctty</footer>`;
    const filename = `${(note.title || 'Apunte').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'Apunte'}.pdf`;
    const opt = {
        margin: [14, 14, 16, 14],
        filename,
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['img', 'tr', '.pdf-callout', '.pdf-math', '.pdf-li', 'h1', 'h2', 'h3', 'blockquote'] }
    };
    await window.html2pdf().set(opt).from(doc).save();
}
