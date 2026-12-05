import { curveAt } from './control/law';
import { MODE_IDS, PRESETS } from './engine/presets';

export interface Track {
  id: string;
  title: string;
  artist: string;
  file: string;
  durationSeconds: number;
  tempoBpm: number;
  pulseClarity: number;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  dateChecked: string;
}

export interface TrackManifest {
  tracks: Track[];
}

export interface Measurement {
  mode: string;
  track: string;
  rateHz: number;
  /** The music's own envelope movement at the rate, with nothing applied. */
  music: number;
  bypass: number;
  on: number;
  exaggerated: number;
}

export interface MeasurementFile {
  rendered: string;
  seconds: number;
  method: string;
  rows: Measurement[];
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const fmtTime = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const pct = (m: number): string => `${(m * 100).toFixed(1)} %`;
const swing = (m: number): string => `${(20 * Math.log10((1 + m) / (1 - Math.min(m, 0.999)))).toFixed(2)} dB`;

/** Tempo is shown only where the beat tracker found a steady pulse. */
export function tempoText(t: Track): string {
  return t.pulseClarity >= 0.5 ? `about ${Math.round(t.tempoBpm)} BPM` : 'no steady beat';
}

export function renderLawTable(table: HTMLElement): void {
  const body = table.querySelector('tbody');
  if (!body) return;
  body.innerHTML = MODE_IDS.map((id) => {
    const p = PRESETS[id];
    const c = p.control;
    const first = c.anchors[0]!;
    const last = c.anchors[c.anchors.length - 1]!;
    const deep = Math.min(p.depth * curveAt(c, first.x - 1).depthMul, c.maxDepth);
    const light = p.depth * curveAt(c, last.x + 1).depthMul;
    return `<tr><th scope="row">${p.name}</th><td>${p.rateHz} Hz</td><td>${p.band[0]}–${p.band[1]} Hz</td>`
      + `<td>${c.metricLabel}, ${esc(c.metricFormula)}</td>`
      + `<td>${first.depthMul > last.depthMul ? `≤ ${first.x.toFixed(2)}` : '–'}</td>`
      + `<td>≥ ${last.x.toFixed(2)}</td>`
      + `<td>${(light * 100).toFixed(1)} to ${(Math.max(deep, p.depth) * 100).toFixed(1)} %</td>`
      + `<td>±${c.hysteresis.toFixed(3)}</td></tr>`;
  }).join('');
}

export function renderCredits(list: HTMLElement, tracks: Track[]): void {
  list.innerHTML = tracks.map((t) =>
    `<li><div class="c-title">${esc(t.title)}</div>`
    + `<div>${esc(t.artist)}, <a href="${esc(t.licenseUrl)}">${esc(t.license)}</a></div>`
    + `<div class="c-meta">${fmtTime(t.durationSeconds)}, ${tempoText(t)} · <a href="${esc(t.sourceUrl)}">source</a></div></li>`).join('');
}

export async function renderMeasurements(table: HTMLElement): Promise<void> {
  const body = table.querySelector('tbody');
  if (!body) return;
  try {
    const res = await fetch('/measurements.json');
    if (!res.ok) throw new Error(String(res.status));
    const m = (await res.json()) as MeasurementFile;
    body.innerHTML = m.rows.map((r) =>
      `<tr><th scope="row">${esc(r.mode)} ${r.rateHz} Hz</th><td>${esc(r.track)}</td><td>${pct(r.music)}</td>`
      + `<td>${pct(r.bypass)}</td><td>${pct(r.on)} (${swing(r.on)})</td><td>${pct(r.exaggerated)} (${swing(r.exaggerated)})</td></tr>`).join('');
    const lede = document.getElementById('measure-lede');
    if (lede) lede.textContent += ` ${m.method}`;
  } catch {
    table.closest('.table-wrap')?.remove();
    document.getElementById('measure-lede')?.remove();
  }
}
