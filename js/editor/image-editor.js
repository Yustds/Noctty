// ==========================================
// Editor visual de imágenes no destructivo (escala, rotación y recorte en 4 lados)
// ==========================================
import { openModal, closeModal, $ } from '../ui.js';
import { getNaturalSize, imageGeometry } from './blocks.js';

let session = null; // { data, nat:{w,h}, onApply }

const SLIDERS = ['scale', 'cropLeft', 'cropRight', 'cropTop', 'cropBottom'];

function render() {
    if (!session) return;
    const { data, nat } = session;
    const g = imageGeometry(data, nat.w, nat.h);
    const stageWrap = $('#img-edit-stage');
    const box = $('#img-edit-box');
    const img = $('#img-to-edit');
    // Ajustar la caja (imagen rotada completa) al espacio disponible.
    const maxW = stageWrap.clientWidth - 24;
    const maxH = stageWrap.clientHeight - 24;
    const ratio = Math.min(maxW / g.W0, maxH / g.H0);
    const bw = Math.max(40, g.W0 * ratio), bh = Math.max(40, g.H0 * ratio);
    box.style.width = `${bw}px`;
    box.style.height = `${bh}px`;
    img.style.width = `${nat.w * ratio}px`;
    img.style.height = `${nat.h * ratio}px`;
    img.style.transform = `translate(-50%, -50%) rotate(${g.rot}deg)`;
    const crop = $('#img-crop-rect');
    crop.style.left = `${g.l}%`;
    crop.style.right = `${g.r}%`;
    crop.style.top = `${g.t}%`;
    crop.style.bottom = `${g.b}%`;
    SLIDERS.forEach(key => {
        const out = document.querySelector(`[data-out="${key}"]`);
        if (out) out.textContent = `${Math.round(key === 'scale' ? data.scale : g[{ cropLeft: 'l', cropRight: 'r', cropTop: 't', cropBottom: 'b' }[key]])}%`;
    });
    $('#img-rotation-out').textContent = `${g.rot}°`;
}

function syncSliders() {
    const d = session.data;
    $('#img-scale-slider').value = d.scale;
    $('#img-crop-left-slider').value = d.cropLeft;
    $('#img-crop-right-slider').value = d.cropRight;
    $('#img-crop-top-slider').value = d.cropTop;
    $('#img-crop-bottom-slider').value = d.cropBottom;
}

export function initImageEditor() {
    const map = { 'img-scale-slider': 'scale', 'img-crop-left-slider': 'cropLeft', 'img-crop-right-slider': 'cropRight', 'img-crop-top-slider': 'cropTop', 'img-crop-bottom-slider': 'cropBottom' };
    Object.entries(map).forEach(([id, key]) => {
        $(`#${id}`).addEventListener('input', e => {
            if (!session) return;
            let v = Number(e.target.value);
            const d = session.data;
            // Evita recortes imposibles (lado opuesto + este > 90%).
            const opposite = { cropLeft: 'cropRight', cropRight: 'cropLeft', cropTop: 'cropBottom', cropBottom: 'cropTop' }[key];
            if (opposite && v + Number(d[opposite]) > 90) { v = 90 - Number(d[opposite]); e.target.value = v; }
            d[key] = v;
            render();
        });
    });
    document.addEventListener('click', e => {
        const btn = e.target.closest('[data-img-action]');
        if (!btn || !session) return;
        const action = btn.dataset.imgAction;
        if (action === 'rotate-left') session.data.rotation = (Number(session.data.rotation) || 0) - 90;
        if (action === 'rotate-right') session.data.rotation = (Number(session.data.rotation) || 0) + 90;
        if (action === 'reset') {
            Object.assign(session.data, { scale: 100, rotation: 0, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 });
            syncSliders();
        }
        if (action === 'apply') {
            const d = session.data;
            d.rotation = (((Number(d.rotation) || 0) % 360) + 360) % 360;
            session.onApply(d);
            session = null;
            closeModal('image-editor-modal');
            return;
        }
        render();
    });
    window.addEventListener('resize', () => { if (session) render(); });
    $('#image-editor-modal').addEventListener('modal:close', () => { session = null; });
}

export async function openImageEditor(data, onApply) {
    const nat = await getNaturalSize(data);
    session = {
        nat,
        onApply,
        data: {
            ...data,
            scale: Number(data.scale) || 100,
            rotation: Number(data.rotation) || 0,
            cropLeft: Number(data.cropLeft) || 0,
            cropRight: Number(data.cropRight) || 0,
            cropTop: Number(data.cropTop) || 0,
            cropBottom: Number(data.cropBottom) || 0,
            width: nat.w,
            height: nat.h
        }
    };
    $('#img-to-edit').src = data.src;
    syncSliders();
    openModal('image-editor-modal');
    requestAnimationFrame(() => requestAnimationFrame(render));
}
