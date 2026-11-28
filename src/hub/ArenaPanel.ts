import gsap from 'gsap';
import {
  ARENA_STAGES,
  ELEMENT_LABEL,
  arenaReward,
  makeFighter,
  opponent,
  simulate,
  statsOf,
  type Element,
  type Fighter,
} from '../game/battle';
import { cardByNum } from '../game/catalog';
import { ECO, nextTicketIn, useTicket } from '../game/economy';
import type { Game } from '../game/Game';
import type { ArenaScene } from '../scene/ArenaScene';
import { ui } from '../ui';
import { STARS, el, fmt, fmtDuration } from './dom';

const ICON: Record<Element, string> = { braise: '🔥', maree: '💧', feuille: '🍃' };

/** Arène en boîte grise : choix d'équipe, combat rejoué depuis le journal, récompenses. */
export class ArenaPanel {
  readonly root = el('section', { class: 'panel' });
  private team: number[] = [];
  private fighting = false;
  private speed = 1;
  private ticketEl = el('div', { class: 'small muted' });
  private fightBtn: HTMLButtonElement | null = null;

  constructor(
    private game: Game,
    private onChange: () => void,
    private fx: { scene: ArenaScene; mood: (deep: boolean) => void },
  ) {}

  private power(num: number) {
    const s = statsOf(cardByNum(num), this.game.collection.count(num));
    return s.hp * s.atk;
  }

  /** Les 3 cartes les plus fortes possédées. */
  private bestTeam() {
    return this.game.collection
      .nums()
      .sort((a, b) => this.power(b) - this.power(a))
      .slice(0, 3);
  }

  get busy() {
    return this.fighting;
  }

  /** Tickets de combat (appelé régulièrement) : compteur et temps avant le prochain. */
  tick() {
    const e = this.game.economy;
    const wait = nextTicketIn(e, Date.now());
    this.ticketEl.textContent = `🎟️ Combats : ${e.arena.tickets}/${ECO.arenaTickets}${wait ? ` · prochain dans ${fmtDuration(wait / 1000)}` : ''}`;
    if (this.fightBtn && !this.fighting) this.fightBtn.disabled = e.arena.tickets < 1 || !this.team.length;
  }

  render() {
    if (this.fighting) return;
    queueMicrotask(() => this.tick());
    const c = this.game.collection;
    this.team = this.team.filter((n) => c.count(n) > 0);
    if (!this.team.length) this.team = this.bestTeam();
    const arena = this.game.economy.arena;
    const stage = Math.min(arena.cleared, ARENA_STAGES - 1);
    const done = arena.cleared >= ARENA_STAGES;
    const foes = opponent(stage);
    const reward = arenaReward(stage, !done && stage === arena.cleared);

    const fighterChip = (f: Fighter) =>
      el(
        'div',
        { class: `chip r${f.rarity}` },
        el('strong', { text: f.name }),
        el('div', { class: 'small', text: `${STARS(f.rarity)} ${ICON[f.element]} ${ELEMENT_LABEL[f.element]}` }),
        el('div', { class: 'small muted', text: `PV ${f.maxHp} · ATQ ${f.atk} · VIT ${f.spd}` }),
      );

    const mine = this.team.map((n, i) => makeFighter(cardByNum(n), c.count(n), 0, i));
    const list = c
      .nums()
      .sort((a, b) => this.power(b) - this.power(a))
      .map((n) => {
        const def = cardByNum(n);
        const s = statsOf(def, c.count(n));
        const on = this.team.includes(n);
        return el(
          'button',
          {
            class: `pick r${def.rarity}${on ? ' on' : ''}`,
            onClick: () => {
              if (on) this.team = this.team.filter((x) => x !== n);
              else if (this.team.length < 3) this.team.push(n);
              this.render();
            },
          },
          el('strong', { text: `${def.name}${c.count(n) > 1 ? ` ×${c.count(n)}` : ''}` }),
          el('div', { class: 'small', text: `${STARS(def.rarity)} ${ICON[s.element]} PV ${s.hp} · ATQ ${s.atk} · VIT ${s.spd}` }),
        );
      });

    this.root.replaceChildren(
      el(
        'div',
        { class: 'card' },
        el('h2', { text: done ? 'Arène terminée ! (dernier palier rejouable)' : `Arène · palier ${stage + 1}/${ARENA_STAGES}` }),
        el('div', { class: 'muted small', text: 'Braise 🔥 bat Feuille 🍃 · Feuille 🍃 bat Marée 💧 · Marée 💧 bat Braise 🔥 (×1,5)' }),
        el('h3', { text: 'Adversaires' }),
        el('div', { class: 'chips' }, ...foes.map(fighterChip)),
        el('h3', { text: 'Ton équipe' }),
        el('div', { class: 'chips' }, ...(mine.length ? mine.map(fighterChip) : [el('div', { class: 'muted', text: 'Ouvre des boosters pour avoir des combattants.' })])),
        el(
          'div',
          { class: 'row' },
          el('button', { text: 'Meilleure équipe', onClick: () => ((this.team = this.bestTeam()), this.render()) }),
          (this.fightBtn = el('button', {
            class: 'primary',
            text: `Combattre · 🪙 ${fmt(reward.coins)}${reward.boosters ? ' + 1 booster' : ''}`,
            disabled: !mine.length || this.game.economy.arena.tickets < 1,
            onClick: () => this.fight(stage),
          })),
        ),
        this.ticketEl,
      ),
      el('div', { class: 'card' }, el('h3', { text: `Tes cartes (${c.owned}) — touche pour choisir 3 combattants` }), el('div', { class: 'picks' }, ...list)),
    );
  }

  private async fight(stage: number) {
    if (!useTicket(this.game.economy)) return;
    this.game.persist();
    this.onChange();
    const c = this.game.collection;
    const mine = this.team.map((n, i) => makeFighter(cardByNum(n), c.count(n), 0, i));
    const foes = opponent(stage);
    const result = simulate(mine, foes, Date.now() >>> 0);
    this.fighting = true;
    this.root.hidden = true;
    this.fx.mood(true);

    const controls = () =>
      ui.actions([
        {
          label: `Vitesse ×${this.speed}`,
          onClick: () => {
            this.speed = this.speed === 1 ? 2 : 1;
            gsap.globalTimeline.timeScale(this.speed);
            controls();
          },
        },
        { label: 'Passer', onClick: () => this.fx.scene.skip() },
      ]);
    controls();
    ui.hint(`Palier ${stage + 1} · combat !`);
    gsap.globalTimeline.timeScale(this.speed);
    await this.fx.scene.play(mine, foes, result, (t) => ui.hint(t));
    gsap.globalTimeline.timeScale(1);

    // Résultat et récompenses
    const eco = this.game.economy;
    const firstClear = stage === eco.arena.cleared && eco.arena.cleared < ARENA_STAGES;
    let text = 'Défaite… Change ton équipe ou renforce-la avec des doublons.';
    if (result.winner === 0) {
      const r = arenaReward(stage, firstClear);
      eco.coins += r.coins;
      eco.packs.standard += r.boosters;
      if (firstClear) eco.arena.cleared++;
      text = `Victoire ! +🪙 ${fmt(r.coins)}${r.boosters ? ' + 1 booster' : ''}${firstClear ? ' · palier suivant débloqué' : ''}`;
      this.game.persist();
      this.onChange();
    } else if (result.winner === -1) {
      text = 'Égalité.';
    }
    ui.hint(text);
    ui.actions([
      {
        label: 'Continuer',
        primary: true,
        onClick: () => {
          this.fx.scene.show(false);
          this.fx.scene.reset();
          this.fx.mood(false);
          this.fighting = false;
          this.root.hidden = false;
          ui.hint('');
          ui.actions([]);
          this.render();
        },
      },
    ]);
  }
}
