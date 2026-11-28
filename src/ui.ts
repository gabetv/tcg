import gsap from 'gsap';

const $ = (id: string) => document.getElementById(id)!;

export interface Action {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

/** Interface HTML par-dessus la scène : texte d'aide, boutons, compteur, badges, flash. */
export const ui = {
  hint(text: string) {
    $('hint').textContent = text;
  },
  counter(owned: number, total: number) {
    $('counter').innerHTML = `<i class="ico">📒</i>${owned}/${total}`;
  },
  actions(list: Action[]) {
    $('actions').replaceChildren(
      ...list.map((a) => {
        const b = document.createElement('button');
        b.textContent = a.label;
        if (a.primary) b.classList.add('primary');
        b.addEventListener('click', a.onClick);
        return b;
      }),
    );
  },
  badges(labels: string[]) {
    $('badges').replaceChildren(
      ...labels.map((l) => {
        const d = document.createElement('div');
        d.className = l === 'NOUVELLE' ? 'badge new' : 'badge';
        d.textContent = l;
        return d;
      }),
    );
  },
  placeBadge(i: number, x: number, y: number) {
    const b = $('badges').children[i] as HTMLElement | undefined;
    if (b) b.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  },
  /** Bandeau de rareté (étoiles + nom) centré en x, son haut en y. Les étoiles arrivent une à une. */
  rarity(r: number, stars: number, label: string, x: number, y: number) {
    const el = $('rarity');
    el.dataset.r = String(r);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    const row = el.querySelector('.stars')!;
    row.replaceChildren(
      ...Array.from({ length: stars }, () => {
        const s = document.createElement('span');
        s.textContent = '★';
        return s;
      }),
    );
    el.querySelector('.label')!.textContent = label.toUpperCase();
    gsap.killTweensOf(el);
    const big = r >= 3;
    gsap.fromTo(el, { opacity: 0, scale: big ? 1.6 : 0.85, y: big ? 0 : 8 }, { opacity: 1, scale: 1, y: 0, duration: big ? 0.45 : 0.25, ease: big ? 'back.out(2.2)' : 'power2.out' });
    gsap.fromTo(row.children, { scale: 0, rotate: -40 }, { scale: 1, rotate: 0, duration: 0.3, stagger: big ? 0.08 : 0.04, delay: 0.08, ease: 'back.out(3)' });
  },
  rarityHide() {
    const el = $('rarity');
    gsap.killTweensOf(el);
    gsap.to(el, { opacity: 0, duration: 0.15 });
  },
  /** Flash en couronne : le centre (la carte) reste lisible, la lumière éclate autour. */
  flash(color = '#fff8e0', peak = 0.85, duration = 0.5) {
    const el = $('flash');
    el.style.background = `radial-gradient(ellipse 70% 60% at 50% 45%, transparent 0%, transparent 72%, ${color} 100%)`;
    gsap.fromTo(el, { opacity: peak }, { opacity: 0, duration, ease: 'power2.out' });
  },
};
