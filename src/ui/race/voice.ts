import * as i18n from '../../i18n/i18n';

/**
 * Telsizi okuyan ses. Yalnızca bilgisayarda kurulu seslerle çalışır;
 * internetteki sese metin gönderen sesler (localService: false) hiç kullanılmaz.
 */
function localVoice(): SpeechSynthesisVoice | undefined {
  if (!('speechSynthesis' in window)) return undefined;
  const lang = i18n.getLanguage();
  return speechSynthesis.getVoices().find((v) => v.localService && v.lang.toLowerCase().startsWith(lang));
}
export const voiceReady = (): boolean => localVoice() !== undefined;
/** Sesler geç yüklenebilir. */
export function onVoices(run: () => void): void {
  if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', run, { once: true });
}
export function speak(text: string, pitch: number): void {
  const voice = localVoice();
  if (!voice || speechSynthesis.pending) return;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 1.12;
  u.pitch = pitch;
  speechSynthesis.speak(u);
}
export const hush = (): void => {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
};
