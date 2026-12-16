import { t } from '../services/i18n.js';
import { escapeHtml } from '../utils/formatters.js';

const STEPS = [
  'pending',
  'confirmed',
  'preparing',
  'assigned',
  'picked_up',
  'out_for_delivery',
  'delivered',
];

export function renderOrderTimeline(status) {
  if (['rejected', 'cancelled', 'failed'].includes(status)) {
    return `
      <div class="state-box state-error" style="padding:1rem;text-align:left;">
        <strong>${escapeHtml(t(`status.${status}`, status))}</strong>
        <p style="margin:0.25rem 0 0;font-size:0.84rem;">This order ended before delivery.</p>
      </div>
    `;
  }

  const idx = STEPS.indexOf(status);
  return `
    <ol class="timeline-steps">
      ${STEPS.map((step, i) => {
        const done = idx >= i;
        return `<li class="timeline-step ${done ? 'done' : ''}">${done ? '✓ ' : ''}${escapeHtml(t(`status.${step}`, step))}</li>`;
      }).join('')}
    </ol>
  `;
}
