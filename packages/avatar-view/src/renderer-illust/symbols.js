// Manga symbols drawn over the head (blush, sweat drop, sparkles). The caller has already set the
// head transform on ctx, so coordinates here are illustration pixels.

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, q = i % 2 ? r * 0.28 : r;
    const px = x + Math.sin(a) * q, py = y - Math.cos(a) * q;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} LM pack landmarks @param {number} d eye-to-mouth distance in px
 * @param {{blush:number, sweat:number, sparkle:number, time:number}} p
 */
export function drawSymbols(ctx, LM, d, p) {
  const eL = LM.eyeL, eR = LM.eyeR;   // eyeL = character's left = screen right
  if (p.blush > 0.01) {
    for (const e of [eR, eL]) {
      const side = e === eL ? 1 : -1;
      const x = e.x + side * d * 0.12, y = e.y + d * 0.47, rx = d * 0.36, ry = d * 0.2;
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(255,110,120,${0.6 * p.blush})`); g.addColorStop(0.6, `rgba(255,120,130,${0.28 * p.blush})`); g.addColorStop(1, 'rgba(255,130,140,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // hatch lines
      ctx.strokeStyle = `rgba(235,90,105,${0.55 * p.blush})`; ctx.lineWidth = d * 0.018; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) { ctx.moveTo(x + i * d * 0.1 + d * 0.03, y - d * 0.05); ctx.lineTo(x + i * d * 0.1 - d * 0.03, y + d * 0.05); }
      ctx.stroke();
    }
  }
  if (p.sweat > 0.01) {
    const s = d * 0.2 * (0.6 + 0.4 * p.sweat);
    const x = eL.x + (eL.x - eR.x) * 0.5, y = eL.y - d * 0.62 + p.sweat * d * 0.1;
    ctx.globalAlpha = Math.min(1, p.sweat * 1.4);
    ctx.fillStyle = '#bfe6ff'; ctx.strokeStyle = '#4f9bd6'; ctx.lineWidth = d * 0.022; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - s * 1.5);
    ctx.bezierCurveTo(x + s * 0.9, y - s * 0.2, x + s * 0.8, y + s * 0.8, x, y + s * 0.8);
    ctx.bezierCurveTo(x - s * 0.8, y + s * 0.8, x - s * 0.9, y - s * 0.2, x, y - s * 1.5);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(x - s * 0.25, y + s * 0.15, s * 0.14, s * 0.3, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (p.sparkle > 0.01) {
    const tw = 0.85 + 0.15 * Math.sin(p.time * 6);
    ctx.globalAlpha = Math.min(1, p.sparkle * 1.2);
    ctx.fillStyle = '#fffbe0'; ctx.shadowColor = 'rgba(255,200,60,0.95)'; ctx.shadowBlur = d * 0.12;
    const r = d * 0.2 * p.sparkle * tw;
    star(ctx, eR.x - d * 0.62, eR.y - d * 0.38, r);
    star(ctx, eL.x + d * 0.62, eL.y - d * 0.38, r);
    star(ctx, eR.x - d * 0.86, eR.y + d * 0.02, r * 0.55);
    star(ctx, eL.x + d * 0.86, eL.y + d * 0.02, r * 0.55);
    // catch-lights in the eyes
    ctx.shadowBlur = d * 0.05; ctx.fillStyle = '#ffffff';
    star(ctx, eR.x + d * 0.07, eR.y - d * 0.02, r * 0.3);
    star(ctx, eL.x + d * 0.07, eL.y - d * 0.02, r * 0.3);
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.globalAlpha = 1;
  }
}
