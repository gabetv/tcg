/** Petits outils DOM pour les panneaux du hub (boîtes grises). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; text?: string; html?: string; onClick?: () => void; disabled?: boolean; title?: string } = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (props.class) e.className = props.class;
  if (props.text !== undefined) e.textContent = props.text;
  if (props.html !== undefined) e.innerHTML = props.html;
  if (props.title) e.title = props.title;
  if (props.onClick) e.addEventListener('click', props.onClick);
  if (props.disabled !== undefined && 'disabled' in e) (e as HTMLButtonElement).disabled = props.disabled;
  for (const c of children) if (c) e.append(c);
  return e;
}

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export const fmt = (n: number) => nf.format(Math.floor(n));
export const fmt1 = (n: number) => nf1.format(n);

export function fmtDuration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m.toString().padStart(2, '0')}` : `${m} min`;
}

export const STARS = (n: number) => '★'.repeat(n + 1);
