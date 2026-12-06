/**
 * What the visual pieces read from the audio graph each frame: the swing the
 * engine applies to the middle band (in dB, from the modulation analyser) and
 * the music's output level (RMS, 0 to 1). Both are zero while no music sounds.
 */
export function readAudio(audio, bed, buf, lvl) {
  // A suspended graph's analysers hold their last frame; with no music sounding there is nothing to read.
  if (!audio || (audio.playback && !audio.playback.sounding)) return { swingDb: 0, level: 0 };
  audio.modAnalyser.getFloatTimeDomainData(buf);
  let mn = Infinity;
  let mx = -Infinity;
  for (let i = 0; i < buf.length; i += 4) {
    const g = 1 + bed + buf[i];
    if (g < mn) mn = g;
    if (g > mx) mx = g;
  }
  const swingDb = 20 * Math.log10(Math.max(mx, 1e-4) / Math.max(mn, 1e-4));
  audio.outAnalyser.getFloatTimeDomainData(lvl);
  let sum = 0;
  for (let i = 0; i < lvl.length; i += 2) sum += lvl[i] * lvl[i];
  return { swingDb, level: Math.min(1, Math.sqrt(sum / (lvl.length / 2)) * 5) };
}
