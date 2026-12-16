import { escapeHtml } from '../utils/formatters.js';

function getContainer() {
  let el = document.getElementById('toast-container');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-container';
    el.className = 'toast-container no-print';
    document.body.appendChild(el);
  }
  return el;
}

export function showToast(message, type = 'success') {
  const container = getContainer();
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.setAttribute('role', 'status');
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3800);
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel' }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop no-print';
    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <h3 style="margin:0 0 0.5rem;font-size:1.1rem;">${escapeHtml(title)}</h3>
        <p style="margin:0 0 1.25rem;font-size:0.9rem;color:#475569;">${escapeHtml(message)}</p>
        <div style="display:flex;justify-content:flex-end;gap:0.6rem;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" data-action="cancel">${escapeHtml(cancelLabel)}</button>
          <button type="button" class="btn btn-accent btn-sm" data-action="ok">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;
    const cleanup = (ans) => {
      backdrop.remove();
      resolve(ans);
    };
    backdrop.querySelector('[data-action="cancel"]').addEventListener('click', () => cleanup(false));
    backdrop.querySelector('[data-action="ok"]').addEventListener('click', () => cleanup(true));
    document.body.appendChild(backdrop);
  });
}
