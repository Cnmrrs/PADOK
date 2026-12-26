import { t } from '../i18n/i18n';
import { toast } from '../ui/dialog';

export type OfflineStatus = 'ready' | 'pending' | 'dev' | 'single' | 'unsupported';

/** Tek dosyalık sürümde her şey sayfanın içinde; önbellek gerekmez. */
const SINGLE = import.meta.env.MODE === 'tek';

export async function offlineStatus(): Promise<OfflineStatus> {
  if (import.meta.env.DEV) return 'dev';
  if (SINGLE) return 'single';
  if (!('serviceWorker' in navigator)) return 'unsupported';
  return (await navigator.serviceWorker.getRegistration())?.active ? 'ready' : 'pending';
}

export async function setupOffline(beforeReload: () => Promise<boolean>): Promise<void> {
  if (SINGLE || !('serviceWorker' in navigator)) return;

  if (import.meta.env.DEV) {
    // Derlenmiş sürüm aynı portu kullanır; eski önbellek geliştirmeyi gölgelemesin.
    const regs = await navigator.serviceWorker.getRegistrations();
    if (regs.length === 0) return;
    await Promise.all(regs.map((r) => r.unregister()));
    for (const key of await caches.keys()) await caches.delete(key);
    location.reload();
    return;
  }

  const registration = await navigator.serviceWorker.register('./sw.js');
  const offer = (worker: ServiceWorker): void =>
    toast(t('app.updateReady'), {
      action: {
        label: t('app.updateNow'),
        run: async () => {
          if (!(await beforeReload())) return;
          navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
          worker.postMessage('skip-waiting');
        },
      },
    });
  if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
    });
  });
}
