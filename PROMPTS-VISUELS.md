# PROMPTS DE TEST VISUEL — Phase 0 · Stable Diffusion / ComfyUI

**But** : choisir l'univers et le style **avant** d'écrire du code.
**Méthode** : 4 directions × 4 assets = 16 prompts. Pour chaque prompt, tu génères **les 4 mêmes seeds**, puis tu ranges la meilleure image dans `refs/tests-visuels/<direction>/<asset>.png` (ex. `refs/tests-visuels/B/booster.png`).

> Règle : univers 100 % original. Pas de nom de franchise ni de créature connue dans les prompts.

---

## Réglages communs (pour que la comparaison soit honnête)

| Réglage | Valeur |
|---|---|
| Base | **SDXL** (checkpoint de ton choix ; par ex. un checkpoint photo pour A3/A4, un checkpoint illustration pour A1/A2). **Même checkpoint pour un même type d'asset dans les 4 directions** |
| Sampler | `dpmpp_2m` + scheduler `karras` |
| Steps / CFG | 30 / 6 |
| Seeds fixes | `11`, `222`, `3333`, `44444` (les mêmes partout) |
| Carte (5:7) | **896 × 1152** |
| Booster (portrait) | **832 × 1216** |
| Classeur (paysage) | **1216 × 832** |
| Option | Hires fix ×1.5, denoise 0.35, seulement sur l'image gagnante |

Syntaxe : `(mot:1.2)` renforce un mot, `(mot:0.8)` l'atténue. Dans ComfyUI, positif dans `CLIP Text Encode (Positive)` et négatif dans `CLIP Text Encode (Negative)`.

### Négatif commun (à coller partout)
```
text, letters, words, watermark, signature, logo, brand name, username, blurry, lowres, jpeg artifacts, deformed, extra limbs, extra eyes, bad anatomy, disfigured, mutated, cropped, out of frame, duplicate, oversaturated, noisy background, cluttered
```
> Le texte des cartes (nom, stats) sera affiché par le code three.js, pas par l'IA. On demande donc des bandeaux **vides**.

### Négatif en plus pour les cartes complètes (A2, B2, C2, D2)
```
tilted, perspective, angled view, hands holding card, table, multiple cards
```

---

## Direction A — « Élémentaires » · fantasy peinte, chaude

**A1 · Illustration** — 896×1152
```
trading card illustration, original creature, (small fox spirit made of glowing embers:1.3), cooled lava cracks on fur, curled on a mossy rock, golden hour rim light, (thick gouache painting:1.2), visible brushstrokes, warm palette, clear silhouette, soft blurred background, centered composition, masterpiece, best quality
```
**A2 · Carte légendaire** — 896×1152
```
(full trading card design:1.3), front view, flat, ornate gold filigree frame, gem slots, (storm dragon made of clouds and lightning bursting out of the art window:1.2), empty name banner, empty text box, gouache fantasy painting, rich warm colors, highly detailed, best quality
```
**A3 · Booster** — 832×1216
```
product photography, (sealed foil booster pack:1.3), crimped top and bottom edges, metallic foil wrapper, painterly fantasy creature artwork on wrapper, iridescent sheen, slightly crinkled, standing upright on dark wooden table, soft studio light, shallow depth of field, photorealistic, 85mm
```
**A4 · Page de classeur** — 1216×832
```
top-down photo, open collector binder page, (3x3 grid of clear plastic sleeve pockets:1.3), six pockets filled with painterly fantasy creature cards, (three empty pockets with faint grey silhouettes:1.1), leather binder edges, plastic reflections, warm lamp light, cozy desk, photorealistic
```

---

## Direction B — « Astres vivants » · sci-fi néon holographique

**B1** — 896×1152
```
trading card illustration, original creature, (translucent jellyfish made of pink and cyan nebula:1.3), tiny stars inside its bell, trailing tendrils of light, deep space background, soft bokeh, bioluminescent glowing edges, clean digital painting, strong silhouette, centered, best quality
```
**B2** — 896×1152
```
(full trading card design:1.3), front view, flat, sleek chrome holographic frame, geometric circuit lines, (cosmic whale made of comet tail and constellations breaking out of the art window:1.2), empty title bar, empty stat panel, (iridescent rainbow foil accents:1.1), sci-fi neon aesthetic, best quality
```
**B3** — 832×1216
```
product photography, (sealed holographic booster pack:1.3), crimped edges, chrome iridescent wrapper shifting cyan to magenta, cosmic creature artwork, dark glossy surface, neon rim lights, reflections, cinematic lighting, photorealistic
```
**B4** — 1216×832
```
top-down photo, open black matte collector binder, (3x3 page of clear plastic sleeves:1.3), six filled with glowing cosmic creature cards, (three empty pockets with faint neon outline silhouettes:1.1), dark room lit by the cards glow, photorealistic
```

---

## Direction C — « Poche douce » · mignon pastel, figurine vinyle

**C1** — 896×1152
```
trading card illustration, original cute round creature, (chubby mochi bunny with tiny leaf sprout on head:1.3), big shiny eyes, (soft 3d vinyl toy render:1.2), pastel mint and peach palette, soft studio lighting, simple gradient background, bold readable silhouette, centered, best quality
```
**C2** — 896×1152
```
(full trading card design:1.3), front view, flat, rounded candy-colored frame, glossy enamel, tiny star sparkles, (cute cloud whale creature popping out of the art window:1.2), empty name pill, empty text box, pastel rainbow holographic accents, soft 3d vinyl toy style, best quality
```
**C3** — 832×1216
```
product photography, (sealed booster pack:1.3), glossy pastel foil wrapper, crimped edges, cute round creatures artwork, soft pearlescent shimmer, on a pastel desk, soft shadows, bright daylight, playful, photorealistic
```
**C4** — 1216×832
```
top-down photo, open pastel pink collector binder, (3x3 page of clear sleeves:1.3), six filled with cute round creature cards, (three empty pockets with soft dotted silhouettes:1.1), stickers on binder edge, bright daylight, cozy, photorealistic
```

---

## Direction D — « Yokai d'encre » · estampe japonaise + feuille d'or

**D1** — 896×1152
```
trading card illustration, original spirit creature, (old paper lantern come alive with one large eye and a long tongue of flame:1.3), (ukiyo-e woodblock print:1.2), bold ink outlines, flat muted indigo and vermilion, washi paper texture, swirling wave pattern background, centered, best quality
```
**D2** — 896×1152
```
(full trading card design:1.3), front view, flat, black lacquer frame with gold leaf cloud patterns, (nine-tailed spirit made of ink smoke bursting out of the art window:1.2), empty vertical name cartouche, empty text box, ukiyo-e woodblock style, gold foil accents, best quality
```
**D3** — 832×1216
```
product photography, (sealed booster pack:1.3), textured washi paper look foil wrapper, indigo with gold leaf cloud pattern, crimped edges, ink spirit artwork, on dark tatami surface, soft window light, elegant, photorealistic
```
**D4** — 1216×832
```
top-down photo, open indigo cloth covered collector binder, (3x3 page of clear sleeves:1.3), six filled with ukiyo-e spirit cards, (three empty pockets with faint ink brush silhouettes:1.1), soft window light on tatami, photorealistic
```

---

## Grille de jugement
| Critère | Question | /5 |
|---|---|---|
| Lisibilité mobile | Réduite à **300 px de haut**, on reconnaît la créature en moins d'une seconde ? | |
| Potentiel foil | Y a-t-il des zones (fond, cadre, aura) où le holo peut briller sans salir l'illustration ? | |
| Lisibilité des raretés | Commune et légendaire se distinguent-elles d'un coup d'œil ? | |
| Envie de collection | Est-ce que tu veux voir les 59 autres ? | |
| Faisabilité | Peut-on produire 60 cartes cohérentes dans ce style (même seed, même LoRA) ? | |
| Pas « fait IA » | Pattes, symétries, détails parasites ? | |

---

## Test bonus — la direction gagnante (après le choix)

**Échelle des raretés.** Même créature, même seed, 5 passes. Tu changes uniquement le bloc de rareté :
```
<prompt X1 gagnant>, <BLOC>
```
| Rareté | `<BLOC>` |
|---|---|
| Commune | `plain simple background, matte` |
| Peu commune | `subtle silver glow background` |
| Rare | `(holographic rainbow background:1.2)` |
| Épique | `(textured gold foil background:1.2), radiant` |
| Légendaire | `(dynamic pose:1.2), (glowing aura:1.3), sparkles, epic lighting` |

> En jeu, le cadre et le holo viennent des shaders three.js. L'IA fournit **seulement l'illustration**. Ce test sert à voir si l'illustration seule peut déjà « monter » en rareté.

**Dos de carte** — 896×1152
```
trading card back design, front view, flat, symmetrical emblem in the center, subtle repeating pattern, clean border, <palette de la direction gagnante>, readable at small size, best quality
```

**Cohérence sur 60 cartes** (à faire après) : un **LoRA de style** entraîné sur les 10 à 15 meilleures images, ou IP-Adapter avec l'illustration X1 gagnante comme référence de style.

---

## Après la génération
1. Range les 16 images dans `refs/tests-visuels/A…D/`.
2. Je lance **un critique Haiku neuf**. Il voit les images mélangées, sans savoir laquelle tu préfères, et les note avec la grille.
3. Tu tranches. Je note la décision dans `DECISIONS.md`.
4. La direction gagnante donne la palette et les matériaux (mat / holo / foil) des shaders de la phase 3.
