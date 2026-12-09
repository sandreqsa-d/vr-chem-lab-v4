// Chemistry engine: Acid-Base Neutralization + Effervescent Precipitation & Gas Evolution
export const ACID_M = 0.1,
  BASE_M = 0.1,
  ACID_ML = 50;
export const DOSES_ML = [25, 20, 4, 1];
export const OVERSHOOT_ML = 1;

export function pH(acidMl, baseMl) {
  const total = acidMl + baseMl;
  if (total === 0) return 7.0;
  const excess = (ACID_M * acidMl - BASE_M * baseMl) / total;
  if (Math.abs(excess) < 1e-9) return 7.0;
  return excess > 0 ? -Math.log10(excess) : 14 + Math.log10(-excess);
}

const SCALE = [
  "#c4001a",
  "#e0102a",
  "#ee2b24",
  "#f4561f",
  "#f98a1b",
  "#fbb815",
  "#f2e01c",
  "#35b848",
  "#0f9f8f",
  "#1479c9",
  "#3454c4",
  "#5a37b0",
  "#6d259e",
  "#5c1a86",
  "#47106b",
];

export function indicatorColor(v) {
  const x = Math.min(14, Math.max(0, v));
  const i = Math.min(13, Math.floor(x));
  const t = x - i;
  const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const a = rgb(SCALE[i]),
    b = rgb(SCALE[i + 1]);
  return (
    "#" +
    a
      .map((c, k) =>
        Math.round(c + (b[k] - c) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export const nature = (v) =>
  v < 6.5 ? "ACIDIC" : v > 7.5 ? "BASIC" : "NEUTRAL";

// Multi-reagent catalog on the lab table
export const REAGENTS = {
  hcl: {
    name: "Hydrochloric Acid",
    formula: "HCl",
    word: "0.1M ACID",
    color: "#ef4444",
    liquid: "#ffd6da",
    kind: "bottle",
  },
  naoh: {
    name: "Sodium Hydroxide",
    formula: "NaOH",
    word: "0.1M BASE",
    color: "#3b82f6",
    liquid: "#d6e8ff",
    kind: "bottle",
  },
  cuso4: {
    name: "Copper(II) Sulfate",
    formula: "CuSO₄",
    word: "0.2M SALT",
    color: "#0284c7",
    liquid: "#38bdf8",
    kind: "bottle",
  },
  na2co3: {
    name: "Sodium Carbonate",
    formula: "Na₂CO₃",
    word: "CARBONATE",
    color: "#10b981",
    liquid: "#d1fae5",
    kind: "bottle",
  },
  agno3: {
    name: "Silver Nitrate",
    formula: "AgNO₃",
    word: "HALIDE TEST",
    color: "#6366f1",
    liquid: "#e0e7ff",
    kind: "bottle",
  },
  h2so4: {
    name: "Sulfuric Acid",
    formula: "H₂SO₄",
    word: "CONC. ACID",
    color: "#f97316",
    liquid: "#ffedd5",
    kind: "bottle",
  },
  ind: {
    name: "Universal Indicator",
    formula: "pH IND",
    word: "DROPPER",
    color: "#8b5cf6",
    liquid: "#a855f7",
    kind: "dropper",
  },
  caco3: {
    name: "Calcium Carbonate",
    formula: "CaCO₃",
    word: "POWDER",
    color: "#cbd5e1",
    liquid: "#f8fafc",
    kind: "jar",
  },
};

// Guided multi-step synthesis & neutralization protocols
export const EXPERIMENTS = [
  {
    id: "synthesis",
    title: "Copper Carbonate Precipitation & Acid Effervescence",
    equation:
      "CuSO₄ + Na₂CO₃ → CuCO₃↓ (solid) + Na₂SO₄  |  + 2HCl → CO₂↑ + H₂O",
    steps: [
      {
        reagent: "cuso4",
        ml: 40,
        title: "Step 1 of 4: Pour Copper(II) Sulfate (CuSO₄)",
        hint: "Pick up the sky-blue CuSO₄ bottle and tilt it over the central 250 mL beaker.",
        liquidColor: "#29a8f5",
        pH: 5.4,
        temp: 22.4,
        bubbles: 0.1,
        precipitate: 0,
        vapor: 0,
      },
      {
        reagent: "na2co3",
        ml: 35,
        title: "Step 2 of 4: Add Sodium Carbonate (Na₂CO₃) to Precipitate",
        hint: "Pick up the green Na₂CO₃ bottle and pour it into the CuSO₄ solution to form solid CuCO₃ crystals.",
        liquidColor: "#16a388",
        pH: 9.2,
        temp: 26.8,
        bubbles: 0.35,
        precipitate: 0.85,
        vapor: 0.25,
      },
      {
        reagent: "ind",
        ml: 5,
        title: "Step 3 of 4: Add Universal Indicator Drops",
        hint: "Pick up the purple pH Indicator dropper bottle and add drops to monitor alkalinity.",
        liquidColor: "#2563eb",
        pH: 9.4,
        temp: 26.5,
        bubbles: 0.15,
        precipitate: 0.9,
        vapor: 0.15,
      },
      {
        reagent: "hcl",
        ml: 40,
        title: "Step 4 of 4: Dissolve Precipitate with Hydrochloric Acid (HCl)",
        hint: "Pour red HCl into the flask to trigger vigorous CO₂ gas fizzing and neutralize to green!",
        liquidColor: "#22c55e",
        pH: 7.0,
        temp: 34.2,
        bubbles: 1.0,
        precipitate: 0.12,
        vapor: 0.85,
      },
    ],
  },
  {
    id: "neutralization",
    title: "Precision HCl + NaOH Titration",
    equation:
      "HCl (aq) + NaOH (aq) → NaCl (aq) + H₂O (l)   [ΔH = -57.3 kJ/mol]",
    steps: [
      {
        reagent: "hcl",
        ml: 50,
        title: "Step 1 of 3: Pour 50 mL Hydrochloric Acid (HCl)",
        hint: "Grab the red HCl bottle and pour 50 mL into the central beaker.",
        liquidColor: "#ef4444",
        pH: 1.0,
        temp: 22.0,
        bubbles: 0.15,
        precipitate: 0,
        vapor: 0.1,
      },
      {
        reagent: "ind",
        ml: 5,
        title: "Step 2 of 3: Add Universal pH Indicator",
        hint: "Pick up the purple pH IND dropper so the acid turns deep crimson.",
        liquidColor: "#dc2626",
        pH: 1.0,
        temp: 22.1,
        bubbles: 0.1,
        precipitate: 0,
        vapor: 0.1,
      },
      {
        reagent: "naoh",
        ml: 55,
        title: "Step 3 of 3: Neutralize with Sodium Hydroxide (NaOH)",
        hint: "Pour the blue NaOH bottle into the beaker until pH hits 7.0 (emerald green).",
        liquidColor: "#22c55e",
        pH: 7.0,
        temp: 31.6,
        bubbles: 0.65,
        precipitate: 0.2,
        vapor: 0.65,
      },
    ],
  },
];
