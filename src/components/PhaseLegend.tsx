import { PHASE_LABEL, PHASES } from '../types';

export function PhaseLegend() {
  return (
    <div class="legend" aria-label="時程圖例">
      {PHASES.map((phase) => (
        <span key={phase} class="legend-item">
          <i class={`mk mk-${phase}`} aria-hidden="true" />
          {PHASE_LABEL[phase]}
        </span>
      ))}
      <span class="legend-item">
        <i class="mk mk-register tentative" aria-hidden="true" />
        暫定
      </span>
      <span class="legend-item">
        <i class="mk mk-today" aria-hidden="true" />
        今天
      </span>
    </div>
  );
}
