import { SET_NAME, SET_SIZE, type Rarity } from '../config';

export interface FaceInfo {
  name: string;
  num: number;
  text: string;
}

export const FACE_W = 1024;
export const FACE_H = 1434; // 5:7

const RADIUS = 56;
const INK = '#4d3c52';

export interface FaceCanvases {
  face: HTMLCanvasElement;
  mask: HTMLCanvasElement; // R = cadre (holo), G = illustration, B = métal
  /** Rectangle où l'illustration a été dessinée, en uv de carte (x, y bas-gauche, largeur, hauteur) */
  artRect: [number, number, number, number];
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = FACE_W;
  c.height = FACE_H;
  return [c, c.getContext('2d')!];
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.48;
    ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  let line = '';
  for (const w of text.split(' ')) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = w;
      y += lh;
    } else line = t;
  }
  ctx.fillText(line, x, y);
}

// Zones de la carte (en px du canvas)
const BANNER = { x: 48, y: 44, w: FACE_W - 96, h: 100 };
const ART = { x: 48, y: 164, w: FACE_W - 96, h: 830 };
const TEXT = { x: 48, y: 1018, w: FACE_W - 96, h: 370 };

export function drawFace(art: HTMLImageElement | null, c: FaceInfo, r: Rarity): FaceCanvases {
  const [face, ctx] = canvas();
  const [mask, m] = canvas();

  // Fond du cadre
  ctx.save();
  rr(ctx, 0, 0, FACE_W, FACE_H, RADIUS);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, FACE_W, FACE_H);
  g.addColorStop(0, r.frame[0]);
  g.addColorStop(1, r.frame[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FACE_W, FACE_H);

  // Petits pois discrets
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let y = 20; y < FACE_H; y += 44)
    for (let x = (y / 44) % 2 ? 20 : 42; x < FACE_W; x += 44) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

  // Bandeau du nom
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  rr(ctx, BANNER.x, BANNER.y, BANNER.w, BANNER.h, 50);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = '700 60px Fredoka, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(c.name, BANNER.x + 40, BANNER.y + BANNER.h / 2 + 3);
  ctx.fillStyle = r.accent;
  for (let i = 0; i < r.stars; i++) {
    star(ctx, BANNER.x + BANNER.w - 50 - i * 46, BANNER.y + BANNER.h / 2, 20);
    ctx.fill();
  }

  // Illustration (recadrage « cover », légèrement vers le haut)
  let artRect: [number, number, number, number] = [0, 0, 1, 1];
  ctx.save();
  rr(ctx, ART.x, ART.y, ART.w, ART.h, 40);
  ctx.clip();
  if (art) {
    // Un peu plus grand que la fenêtre : marge pour la parallaxe
    const s = Math.max(ART.w / art.width, ART.h / art.height) * 1.06;
    const dw = art.width * s;
    const dh = art.height * s;
    const dx = ART.x + (ART.w - dw) / 2;
    const dy = ART.y - (dh - ART.h) * 0.4;
    ctx.drawImage(art, dx, dy, dw, dh);
    artRect = [dx / FACE_W, 1 - (dy + dh) / FACE_H, dw / FACE_W, dh / FACE_H];
  } else {
    // Illustration à venir : silhouette grise
    const pg = ctx.createLinearGradient(0, ART.y, 0, ART.y + ART.h);
    pg.addColorStop(0, '#e7e0ea');
    pg.addColorStop(1, '#d2c9d6');
    ctx.fillStyle = pg;
    ctx.fillRect(ART.x, ART.y, ART.w, ART.h);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(ART.x + ART.w / 2, ART.y + ART.h * 0.56, 230, 200, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(77,60,82,0.28)';
    ctx.font = '700 230px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', ART.x + ART.w / 2, ART.y + ART.h * 0.58);
    ctx.textAlign = 'left';
  }
  ctx.restore();
  // Bordure de l'illustration : blanche pour les communes, métal (teinté par le shader) au-dessus
  ctx.strokeStyle = r.metal > 0 ? '#e8e2ea' : 'rgba(255,255,255,0.95)';
  ctx.lineWidth = r.border;
  rr(ctx, ART.x, ART.y, ART.w, ART.h, 40);
  ctx.stroke();
  if (r.metal > 0) {
    // Liseré du bandeau du nom
    ctx.lineWidth = 6;
    rr(ctx, BANNER.x, BANNER.y, BANNER.w, BANNER.h, 50);
    ctx.stroke();
  }

  // Boîte de texte
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  rr(ctx, TEXT.x, TEXT.y, TEXT.w, TEXT.h, 40);
  ctx.fill();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = r.accent;
  ctx.font = '600 36px Fredoka, sans-serif';
  ctx.fillText(r.label.toUpperCase(), TEXT.x + 44, TEXT.y + 70);
  ctx.fillStyle = INK;
  ctx.font = '400 42px Fredoka, sans-serif';
  wrap(ctx, c.text, TEXT.x + 44, TEXT.y + 140, TEXT.w - 88, 54);
  ctx.font = '600 30px Fredoka, sans-serif';
  ctx.fillStyle = 'rgba(77,60,82,0.6)';
  ctx.fillText(`${String(c.num).padStart(3, '0')}/${SET_SIZE}`, TEXT.x + 44, TEXT.y + TEXT.h - 36);
  ctx.textAlign = 'right';
  ctx.fillText(SET_NAME, TEXT.x + TEXT.w - 44, TEXT.y + TEXT.h - 36);
  ctx.textAlign = 'left';
  ctx.restore();

  // Masque : R = cadre visible, G = illustration, noir = bandeau et texte
  m.fillStyle = '#000';
  m.fillRect(0, 0, FACE_W, FACE_H);
  m.save();
  rr(m, 0, 0, FACE_W, FACE_H, RADIUS);
  m.clip();
  m.fillStyle = '#f00';
  m.fillRect(0, 0, FACE_W, FACE_H);
  m.fillStyle = '#0f0';
  rr(m, ART.x, ART.y, ART.w, ART.h, 40);
  m.fill();
  m.fillStyle = '#000';
  rr(m, BANNER.x, BANNER.y, BANNER.w, BANNER.h, 50);
  m.fill();
  rr(m, TEXT.x, TEXT.y, TEXT.w, TEXT.h, 40);
  m.fill();
  // Métal : la bordure de l'illustration et le liseré du bandeau
  m.strokeStyle = r.metal > 0 ? '#00f' : '#000';
  m.lineWidth = r.border;
  rr(m, ART.x, ART.y, ART.w, ART.h, 40);
  m.stroke();
  if (r.metal > 0) {
    m.lineWidth = 6;
    rr(m, BANNER.x, BANNER.y, BANNER.w, BANNER.h, 50);
    m.stroke();
  }
  m.restore();

  return { face, mask, artRect };
}

export function drawBack(): FaceCanvases {
  const [face, ctx] = canvas();
  const [mask, m] = canvas();
  ctx.save();
  rr(ctx, 0, 0, FACE_W, FACE_H, RADIUS);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, FACE_W, FACE_H);
  g.addColorStop(0, '#bfe8d8');
  g.addColorStop(1, '#ffd2c2');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FACE_W, FACE_H);

  // Motif de petites étoiles
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let y = 40; y < FACE_H; y += 90)
    for (let x = (y / 90) % 2 ? 40 : 85; x < FACE_W; x += 90) {
      star(ctx, x, y, 12);
      ctx.fill();
    }

  // Bordure intérieure
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 14;
  rr(ctx, 44, 44, FACE_W - 88, FACE_H - 88, 40);
  ctx.stroke();

  // Emblème : un mochi avec sa pousse
  const cx = FACE_W / 2;
  const cy = FACE_H / 2 - 40;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(cx, cy, 230, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6f0';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 40, 150, 120, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e9cfc4';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.fillStyle = '#7cc49b';
  ctx.beginPath();
  ctx.ellipse(cx - 34, cy - 110, 50, 24, -0.6, 0, Math.PI * 2);
  ctx.ellipse(cx + 34, cy - 110, 50, 24, 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5aa47c';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 80);
  ctx.lineTo(cx, cy - 115);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(cx - 45, cy + 30, 12, 0, Math.PI * 2);
  ctx.arc(cx + 45, cy + 30, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(77,60,82,0.85)';
  ctx.font = '700 84px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(SET_NAME.toUpperCase(), cx, cy + 340);
  ctx.restore();

  // Masque du dos : holo partout sauf dans l'emblème et le nom
  m.fillStyle = '#000';
  m.fillRect(0, 0, FACE_W, FACE_H);
  m.save();
  rr(m, 0, 0, FACE_W, FACE_H, RADIUS);
  m.clip();
  m.fillStyle = '#f00';
  m.fillRect(0, 0, FACE_W, FACE_H);
  m.fillStyle = '#000';
  m.beginPath();
  m.arc(cx, cy, 240, 0, Math.PI * 2);
  m.fill();
  m.restore();
  return { face, mask, artRect: [0, 0, 1, 1] };
}
