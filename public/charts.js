// Small SVG charts for the dashboard. No dependencies.

const niceMax = (v) => {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 10].map((m) => m * p).find((m) => m >= v);
};
const dayLabel = (d, opts) => new Date(d + "T12:00:00").toLocaleDateString(undefined, opts);

export function sparkline(values, color) {
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${((i / Math.max(values.length - 1, 1)) * 100).toFixed(1)},${(27 - (v / max) * 24).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
    <polygon points="0,28 ${pts.join(" ")} 100,28" fill="${color}" opacity=".1"/>
    <polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}

// series: [{ name, color, values }], one value per date
export function lineChart(el, { dates, series, label }) {
  const draw = () => {
    const W = Math.max(el.clientWidth, 260);
    const H = 250;
    const m = { t: 12, r: 14, b: 26, l: 36 };
    const max = niceMax(Math.max(...series.flatMap((s) => s.values)));
    const x = (i) => m.l + (i / Math.max(dates.length - 1, 1)) * (W - m.l - m.r);
    const y = (v) => H - m.b - (v / max) * (H - m.t - m.b);
    const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i).filter(Number.isInteger);
    const every = Math.ceil(dates.length / Math.max(2, Math.floor(W / 90)));
    el.innerHTML = `
      <svg width="${W}" height="${H}" role="img" aria-label="${label}" tabindex="0">
        ${ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${t.toLocaleString()}</text>`).join("")}
        ${dates.map((d, i) => ((dates.length - 1 - i) % every === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === dates.length - 1 ? "end" : x(i) < m.l + 20 ? "start" : "middle"}">${dayLabel(d, { day: "numeric", month: "short" })}</text>` : "")).join("")}
        ${series.map((s) => `<polyline points="${s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join("")}
        <g class="cursor" visibility="hidden"><line y1="${m.t}" y2="${H - m.b}"/>${series.map((s) => `<circle r="4.5" fill="${s.color}"/>`).join("")}</g>
      </svg><div class="tip" hidden></div>`;
    const svg = el.querySelector("svg");
    const cursor = el.querySelector(".cursor");
    const tip = el.querySelector(".tip");
    let at = dates.length - 1;
    const show = (i) => {
      at = Math.max(0, Math.min(dates.length - 1, i));
      cursor.setAttribute("visibility", "visible");
      const l = cursor.querySelector("line");
      l.setAttribute("x1", x(at));
      l.setAttribute("x2", x(at));
      cursor.querySelectorAll("circle").forEach((c, k) => {
        c.setAttribute("cx", x(at));
        c.setAttribute("cy", y(series[k].values[at]));
      });
      tip.innerHTML = `<div class="tip-day">${dayLabel(dates[at], { weekday: "short", day: "numeric", month: "short" })}</div>${series.map((s) => `<div class="tip-row"><i style="background:${s.color}"></i><b>${s.values[at].toLocaleString()}</b><span>${s.name}</span></div>`).join("")}`;
      tip.hidden = false;
      const left = x(at) + 14 + tip.offsetWidth > W ? x(at) - tip.offsetWidth - 14 : x(at) + 14;
      tip.style.left = Math.max(0, left) + "px";
    };
    const hide = () => {
      cursor.setAttribute("visibility", "hidden");
      tip.hidden = true;
    };
    svg.onpointermove = svg.onpointerdown = (e) => show(Math.round(((e.clientX - svg.getBoundingClientRect().left - m.l) / (W - m.l - m.r)) * (dates.length - 1)));
    svg.onpointerleave = hide;
    svg.onblur = hide;
    svg.onfocus = () => svg.matches(":focus-visible") && show(at);
    svg.onkeydown = (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      show(at + step);
    };
  };
  let w = 0;
  new ResizeObserver(() => {
    if (el.isConnected && el.clientWidth !== w) {
      w = el.clientWidth;
      draw();
    }
  }).observe(el);
}
