// ==========================================
// Compresión de imágenes con Canvas (protege el límite de ~5 MB de localStorage)
// ==========================================

const supportsWebp = (() => {
    try {
        const c = document.createElement('canvas');
        c.width = c.height = 1;
        return c.toDataURL('image/webp').startsWith('data:image/webp');
    } catch (_) { return false; }
})();

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        img.src = src;
    });
}

function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('No se pudo leer el archivo.'));
        r.readAsDataURL(file);
    });
}

/**
 * Redimensiona y recomprime una imagen.
 * @returns {Promise<{src:string,width:number,height:number,bytes:number,originalBytes:number}>}
 */
export async function compressImage(file, { maxSize = 1600, quality = 0.8, maxBytes = 300 * 1024, square = false } = {}) {
    if (!file || !/^image\//.test(file.type)) throw new Error('El archivo no es una imagen.');
    const original = await readAsDataURL(file);
    // Los GIF animados y SVG se dejan tal cual si son pequeños (el canvas los aplanaría).
    if ((file.type === 'image/gif' || file.type === 'image/svg+xml') && file.size <= maxBytes) {
        const img = await loadImage(original);
        return { src: original, width: img.naturalWidth, height: img.naturalHeight, bytes: original.length, originalBytes: file.size };
    }
    const img = await loadImage(original);
    let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
    if (square) {
        const side = Math.min(sw, sh);
        sx = (sw - side) / 2; sy = (sh - side) / 2; sw = sh = side;
    }
    let size = maxSize;
    let q = quality;
    let out = null, w = 0, h = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const type = supportsWebp ? 'image/webp' : 'image/jpeg';
    for (let attempt = 0; attempt < 6; attempt++) {
        const ratio = Math.min(1, size / Math.max(sw, sh));
        w = Math.max(1, Math.round(sw * ratio));
        h = Math.max(1, Math.round(sh * ratio));
        canvas.width = w;
        canvas.height = h;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
        else ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
        out = canvas.toDataURL(type, q);
        if (out.length <= maxBytes * 1.37) break; // base64 ≈ 1.37× bytes
        q = Math.max(0.5, q - 0.1);
        size = Math.round(size * 0.8);
    }
    // Si por algún motivo el original ya era más liviano y cabe, lo conservamos.
    if (!square && original.length < out.length && file.size <= maxBytes && Math.max(img.naturalWidth, img.naturalHeight) <= maxSize) {
        return { src: original, width: img.naturalWidth, height: img.naturalHeight, bytes: original.length, originalBytes: file.size };
    }
    return { src: out, width: w, height: h, bytes: out.length, originalBytes: file.size };
}

export const compressAvatar = file => compressImage(file, { maxSize: 256, quality: 0.85, maxBytes: 60 * 1024, square: true });

/** Abre el selector de archivos y devuelve el File elegido (o null). */
export function pickFile(accept = 'image/*') {
    return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', () => {
            resolve(input.files && input.files[0] ? input.files[0] : null);
            input.remove();
        }, { once: true });
        input.addEventListener('cancel', () => { resolve(null); input.remove(); }, { once: true });
        input.click();
    });
}
