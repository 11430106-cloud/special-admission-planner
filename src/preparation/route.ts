import { signal } from '@preact/signals';
export const plannerView = signal<'applications' | 'compare' | null>(null);
export const plannerProgram = signal('');
export const plannerItem = signal('');
export const plannerDirty = signal(false);
export const plannerFocus = signal('');
export function openPlanner(programId = '', itemId = '') {
  plannerProgram.value = programId;
  plannerItem.value = itemId;
  plannerView.value = 'applications';
}

export const restoredDraft = signal<Record<string, any> | null>(null);
