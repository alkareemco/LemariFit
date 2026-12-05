import type { BodyProfile, TryOnCritique, WardrobeItem } from '../types/wardrobe';

function loadCanvasImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  let drawX = x;
  let drawY = y;

  if (imgRatio > boxRatio) {
    drawH = h;
    drawW = h * imgRatio;
    drawX = x - (drawW - w) / 2;
  } else {
    drawW = w;
    drawH = w / Math.max(0.01, imgRatio);
    drawY = y - (drawH - h) / 4;
  }

  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
) {
  const words = text.split(/\s+/).filter(Boolean);
  let line = '';
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, y + lineCount * lineHeight);
      line = words[i];
      lineCount++;
      if (lineCount >= maxLines - 1) {
        const remaining = [line, ...words.slice(i + 1)].join(' ');
        let truncated = remaining;
        while (ctx.measureText(`${truncated}...`).width > maxWidth && truncated.length > 4) {
          truncated = truncated.slice(0, -1);
        }
        ctx.fillText(truncated === remaining ? truncated : `${truncated}...`, x, y + lineCount * lineHeight);
        return;
      }
    } else {
      line = testLine;
    }
  }
  if (line && lineCount < maxLines) {
    ctx.fillText(line, x, y + lineCount * lineHeight);
  }
}

function sortItemsHeadToToe(items: WardrobeItem[]): WardrobeItem[] {
  const rank = (item: WardrobeItem): number => {
    if (item.isHijabOrHeadwear) return 0;
    if (item.locker === 'outerwear') return 1;
    if (item.locker === 'tops' || (item.locker === 'modest' && item.isOnePiece)) return 2;
    if (item.locker === 'bottoms') return 3;
    if (item.locker === 'footwear') return 4;
    return 5;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

export async function renderStudioTryOnComposite(
  profile: BodyProfile,
  items: WardrobeItem[],
  critique: TryOnCritique,
): Promise<string | null> {
  if (typeof document === 'undefined') return null;

  const width = 900;
  const height = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const orderedItems = sortItemsHeadToToe(items).slice(0, 6);
  const [profileImg, ...itemImgs] = await Promise.all([
    loadCanvasImage(profile.photoDataUrl),
    ...orderedItems.map((it) => loadCanvasImage(it.imageUrl)),
  ]);

  // Background
  ctx.fillStyle = '#FAFAFA';
  ctx.fillRect(0, 0, width, height);

  // Subtle top studio header card
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 36, 36, width - 72, 108, 28);
  ctx.fill();
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.font = '700 32px sans-serif';
  ctx.fillText(`${profile.name} — Studio Fit Board`, 64, 86);

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 20px sans-serif';
  ctx.fillText(`${profile.skinUndertone} · ${orderedItems.length} layered pieces`, 64, 120);

  // Match score pill
  drawRoundedRect(ctx, width - 226, 56, 162, 66, 20);
  ctx.fillStyle = '#BEF264';
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.font = '800 28px monospace';
  ctx.fillText(`${critique.matchScore}%`, width - 202, 96);
  ctx.font = '700 14px sans-serif';
  ctx.fillText('MATCH', width - 122, 94);

  // Left Column: Model Full-Body Portrait + Palette Swatches
  const colLeftX = 36;
  const colLeftW = 472;
  const portraitY = 168;
  const portraitH = 736;

  ctx.fillStyle = '#F3F4F6';
  drawRoundedRect(ctx, colLeftX, portraitY, colLeftW, portraitH, 28);
  ctx.fill();

  if (profileImg) {
    drawCoverImage(ctx, profileImg, colLeftX, portraitY, colLeftW, portraitH, 28);
  } else {
    ctx.fillStyle = '#6B7280';
    ctx.font = '600 24px sans-serif';
    ctx.fillText(profile.name, colLeftX + 180, portraitY + 360);
  }

  // Palette swatches bar under portrait
  const swatchCardY = portraitY + portraitH + 20;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, colLeftX, swatchCardY, colLeftW, 88, 22);
  ctx.fill();
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.font = '700 16px sans-serif';
  ctx.fillText('PALETTE HARMONY', colLeftX + 20, swatchCardY + 30);

  orderedItems.forEach((item, idx) => {
    const sx = colLeftX + 20 + idx * 72;
    const sy = swatchCardY + 42;
    ctx.fillStyle = /^#[0-9A-Fa-f]{6}$/.test(item.colorHex) ? item.colorHex : '#3F6212';
    drawRoundedRect(ctx, sx, sy, 56, 28, 8);
    ctx.fill();
    ctx.strokeStyle = '#D1D5DB';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // Right Column: Head-to-Toe Layered Pieces Stack
  const colRightX = 532;
  const colRightW = width - colRightX - 36;
  const stackTop = 168;
  const cardGap = 16;
  const slotCount = Math.max(orderedItems.length, 1);
  const availableH = 844;
  const itemCardH = Math.min(144, Math.floor((availableH - cardGap * (slotCount - 1)) / slotCount));

  orderedItems.forEach((item, idx) => {
    const cy = stackTop + idx * (itemCardH + cardGap);
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, colRightX, cy, colRightW, itemCardH, 22);
    ctx.fill();
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 2;
    ctx.stroke();

    const thumbSize = itemCardH - 24;
    const thumbX = colRightX + 12;
    const thumbY = cy + 12;
    const img = itemImgs[idx];

    if (img) {
      drawCoverImage(ctx, img, thumbX, thumbY, thumbSize, thumbSize, 14);
    } else {
      ctx.fillStyle = /^#[0-9A-Fa-f]{6}$/.test(item.colorHex) ? item.colorHex : '#E5E7EB';
      drawRoundedRect(ctx, thumbX, thumbY, thumbSize, thumbSize, 14);
      ctx.fill();
    }

    const textX = thumbX + thumbSize + 16;
    const textMaxW = colRightW - thumbSize - 40;
    ctx.fillStyle = '#3F6212';
    ctx.font = '700 14px sans-serif';
    ctx.fillText(item.locker.toUpperCase(), textX, cy + 38);

    ctx.fillStyle = '#111827';
    ctx.font = '700 19px sans-serif';
    wrapText(ctx, item.name, textX, cy + 66, textMaxW, 24, 2);

    ctx.fillStyle = '#6B7280';
    ctx.font = '500 15px sans-serif';
    wrapText(ctx, `${item.subCategory} · ${item.colorPalette}`, textX, cy + itemCardH - 22, textMaxW, 18, 1);
  });

  // Bottom Verdict Strip
  const footerY = 1036;
  const footerH = 128;
  ctx.fillStyle = '#111827';
  drawRoundedRect(ctx, 36, footerY, width - 72, footerH, 24);
  ctx.fill();

  ctx.fillStyle = '#BEF264';
  ctx.font = '700 15px sans-serif';
  ctx.fillText('AI STYLIST SUMMARY · STANDALONE STUDIO CARD', 62, footerY + 32);

  ctx.fillStyle = '#F9FAFB';
  ctx.font = '500 19px sans-serif';
  wrapText(
    ctx,
    critique.stylistAdvice || critique.skinToneHarmony || 'Cohesive layered silhouette ready for the lookbook.',
    62,
    footerY + 66,
    width - 124,
    26,
    2,
  );

  return canvas.toDataURL('image/jpeg', 0.88);
}
