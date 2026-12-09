// Strong acid + strong base at 25 °C. Volumes in mL, concentrations in mol/L.
export const ACID_M = 0.1, BASE_M = 0.1, ACID_ML = 50;
export const DOSES_ML = [25, 20, 4, 1];   // reaches equivalence at 50 mL
export const OVERSHOOT_ML = 1;

export function pH(acidMl, baseMl) {
  const total = acidMl + baseMl;
  if (total === 0) return 7;
  const excess = (ACID_M * acidMl - BASE_M * baseMl) / total; // mol/L of H+ (+) or OH- (-)
  if (Math.abs(excess) < 1e-9) return 7;
  return excess > 0 ? -Math.log10(excess) : 14 + Math.log10(-excess);
}

// Approximate universal-indicator colours, one per whole pH unit 0..14.
const SCALE = ['#c4001a','#e0102a','#ee2b24','#f4561f','#f98a1b','#fbb815','#f2e01c','#35b848',
               '#0f9f8f','#1479c9','#3454c4','#5a37b0','#6d259e','#5c1a86','#47106b'];
export function indicatorColor(v) {
  const x = Math.min(14, Math.max(0, v)), i = Math.min(13, Math.floor(x)), t = x - i;
  const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
  const a = rgb(SCALE[i]), b = rgb(SCALE[i + 1]);
  return '#' + a.map((c, k) => Math.round(c + (b[k] - c) * t).toString(16).padStart(2, '0')).join('');
}
export const nature = v => v < 6.5 ? 'ACIDIC' : v > 7.5 ? 'BASIC' : 'NEUTRAL';
