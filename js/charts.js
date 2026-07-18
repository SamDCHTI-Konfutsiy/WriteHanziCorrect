/* charts.js — tiny dependency-free canvas charts (offline-safe). */

function setupCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 320, h = canvas.clientHeight || 160;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return { ctx, w, h };
}

/* Bar chart: data = [{label, value}] */
export function barChart(canvas, data, { color = '#B7392E', unit = '' } = {}) {
  const { ctx, w, h } = setupCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const max = Math.max(1, ...data.map(d => d.value));
  const iw = (w - pad.l - pad.r) / data.length;
  const bw = Math.min(30, iw * 0.62);
  ctx.font = '10.5px Inter, sans-serif';
  ctx.textAlign = 'center';
  data.forEach((d, i) => {
    const x = pad.l + i * iw + iw / 2;
    const bh = (h - pad.t - pad.b) * (d.value / max);
    const y = h - pad.b - bh;
    ctx.fillStyle = d.value ? color : '#E4E1D8';
    const r = Math.min(5, bw / 2);
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, y, bw, Math.max(bh, 3), [r, r, 0, 0]);
    ctx.fill();
    ctx.fillStyle = '#7A776D';
    ctx.fillText(d.label, x, h - 7);
    if (d.value) { ctx.fillStyle = '#26251F'; ctx.fillText(d.value + unit, x, y - 4); }
  });
}

/* Donut: value 0..1 */
export function donut(canvas, value, { color = '#2F7A63', track = '#E4E1D8', label = '' } = {}) {
  const { ctx, w, h } = setupCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 8;
  ctx.lineWidth = 10; ctx.lineCap = 'round';
  ctx.strokeStyle = track;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, value)); ctx.stroke();
  ctx.fillStyle = '#26251F';
  ctx.font = '700 20px Inter, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(Math.round(value * 100) + '%', cx, cy - (label ? 6 : 0));
  if (label) { ctx.font = '10.5px Inter'; ctx.fillStyle = '#7A776D'; ctx.fillText(label, cx, cy + 14); }
}
