export type Child = Node | string | number | null | undefined | false | Child[];

type Props = {
  class?: string | undefined;
  /** CSS özel değişkenleri, ör. { '--team': '#c8102e' } */
  vars?: Record<string, string>;
  [attr: string]: unknown;
};

/**
 * Küçük DOM kurucusu. Metinler her zaman metin düğümü olarak eklenir,
 * bu yüzden yedek dosyasından gelen adlar HTML olarak çalışamaz.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value as string;
    else if (key === 'vars') {
      for (const [name, v] of Object.entries(value as Record<string, string>)) el.style.setProperty(name, v);
    } else if (key.startsWith('on')) {
      el.addEventListener(key.slice(2), value as EventListener);
    } else if (key === 'value') (el as HTMLInputElement).value = String(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

function append(parent: Node, children: Child[]): void {
  for (const c of children) {
    if (Array.isArray(c)) append(parent, c);
    else if (c instanceof Node) parent.appendChild(c);
    else if (c !== null && c !== undefined && c !== false) parent.appendChild(document.createTextNode(String(c)));
  }
}
