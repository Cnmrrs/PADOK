import { t } from '../i18n/i18n';
import { h, type Child } from './dom';

export interface DialogAction<T extends string> {
  id: T;
  label: string;
  tone?: 'primary' | 'danger';
}

/** Seçilen eylemin kimliğini, vazgeçilirse null döndürür. */
export function openDialog<T extends string>(opts: {
  title: string;
  body: Child;
  actions: DialogAction<T>[];
}): Promise<T | null> {
  return new Promise((resolve) => {
    const title = h('h2', { id: 'dialog-title' }, opts.title);
    const dialog = h(
      'dialog',
      { class: 'dialog', 'aria-labelledby': 'dialog-title' },
      h(
        'form',
        {
          method: 'dialog',
          onsubmit: (e: Event) => {
            e.preventDefault();
            finish(((e as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? '');
          },
        },
        title,
        h('div', { class: 'dialog-body' }, opts.body),
        h(
          'div',
          { class: 'actions' },
          opts.actions.map((a) =>
            h('button', { value: a.id, class: `btn ${a.tone ? `btn-${a.tone}` : ''}` }, a.label),
          ),
          h('button', { value: '', class: 'btn', formnovalidate: true }, t('common.cancel')),
        ),
      ),
    );
    // Sonuç düğmeye basıldığı anda verilir; 'close' olayı tarayıcıda gecikebiliyor.
    let finished = false;
    const finish = (value: string): void => {
      if (finished) return;
      finished = true;
      dialog.close();
      dialog.remove();
      resolve((value || null) as T | null);
    };
    // Esc ile kapanma "vazgeç" sayılır.
    dialog.addEventListener('close', () => finish(''));
    document.body.append(dialog);
    dialog.showModal();
  });
}

export async function askName(title: string, label: string, initial: string, maxLength: number): Promise<string | null> {
  const input = h('input', { type: 'text', value: initial, maxlength: maxLength, required: true, pattern: '.*\\S.*' });
  const answer = await openDialog({
    title,
    body: h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input),
    actions: [{ id: 'ok', label: t('common.save'), tone: 'primary' }],
  });
  return answer === 'ok' ? input.value.trim() : null;
}

let region: HTMLElement | null = null;

export function toast(message: string, opts: { tone?: 'error'; action?: { label: string; run(): void } } = {}): void {
  region ??= document.body.appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }));
  const el = h('div', { class: `toast ${opts.tone === 'error' ? 'toast-error' : ''}` }, h('span', null, message));
  if (opts.action) {
    const { label, run } = opts.action;
    el.append(h('button', { type: 'button', class: 'btn btn-small', onclick: run }, label));
  } else {
    setTimeout(() => el.remove(), opts.tone === 'error' ? 8000 : 3500);
  }
  region.append(el);
}
