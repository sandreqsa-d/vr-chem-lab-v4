// js/chemicalMix.js — Stoichiometric ChemicalMix ported from ChemicalMix.cs
import * as THREE from "../vendor/three.module.min.js";

export const Reaction = {
  Neutralisation: "Neutralisation",
  IndicatorPink: "IndicatorPink",
  Precipitation: "Precipitation",
  Decomposition: "Decomposition",
};

export class ChemicalMix {
  constructor() {
    // Reactants (mmol)
    this.OH = 0;
    this.H = 0;
    this.Indicator = 0;
    this.Pb = 0;
    this.I = 0;
    this.H2O2 = 0;
    this.Soap = 0;

    // Products (mmol)
    this.NaCl = 0;
    this.KNO3 = 0;
    this.PbI2Suspended = 0;
    this.PbI2Settled = 0;
    this.O2Released = 0;
    this.Iodine = 0;

    this.VolumeML = 0;
    this.Pinkness = 0;
    this.O2Rate = 0;
  }

  get totalPbI2() {
    return this.PbI2Suspended + this.PbI2Settled;
  }

  get isEmpty() {
    return this.VolumeML < 0.05;
  }

  static sodiumHydroxide(ml) {
    const m = new ChemicalMix();
    m.VolumeML = ml;
    m.OH = 0.1 * ml;
    return m;
  }

  static hydrochloricAcid(ml) {
    const m = new ChemicalMix();
    m.VolumeML = ml;
    m.H = 0.1 * ml;
    return m;
  }

  static phenolphthalein(ml) {
    const m = new ChemicalMix();
    m.VolumeML = ml;
    m.Indicator = 0.004 * ml;
    return m;
  }

  static leadNitrate(ml) {
    const m = new ChemicalMix();
    m.VolumeML = ml;
    m.Pb = 0.1 * ml;
    return m;
  }

  static potassiumIodide(ml) {
    const m = new ChemicalMix();
    m.VolumeML = ml;
    m.I = 0.2 * ml;
    return m;
  }

  static peroxideWithSoap(ml) {
    const m = new ChemicalMix();
    m.VolumeML = ml;
    m.H2O2 = 8.8 * ml;
    m.Soap = 1.0;
    return m;
  }

  static empty() {
    return new ChemicalMix();
  }

  take(ml) {
    const part = new ChemicalMix();
    if (this.VolumeML <= 1e-6 || ml <= 0) return part;
    const f = Math.min(1, Math.max(0, ml / this.VolumeML));
    const move = (key) => {
      const moved = this[key] * f;
      this[key] -= moved;
      return moved;
    };
    part.VolumeML = this.VolumeML * f;
    part.OH = move("OH");
    part.H = move("H");
    part.Indicator = move("Indicator");
    part.Pb = move("Pb");
    part.I = move("I");
    part.H2O2 = move("H2O2");
    part.Soap = move("Soap");
    part.NaCl = move("NaCl");
    part.KNO3 = move("KNO3");
    part.PbI2Suspended = move("PbI2Suspended"); // settled solid stays at bottom
    part.Iodine = move("Iodine");
    part.Pinkness = this.Pinkness;
    this.VolumeML -= part.VolumeML;
    return part;
  }

  add(other) {
    const before = this.VolumeML;
    this.VolumeML += other.VolumeML;
    this.OH += other.OH;
    this.H += other.H;
    this.Indicator += other.Indicator;
    this.Pb += other.Pb;
    this.I += other.I;
    this.H2O2 += other.H2O2;
    this.Soap += other.Soap;
    this.NaCl += other.NaCl;
    this.KNO3 += other.KNO3;
    this.PbI2Suspended += other.PbI2Suspended + other.PbI2Settled;
    this.Iodine += other.Iodine;
    if (this.VolumeML > 1e-6) {
      this.Pinkness =
        (this.Pinkness * before + other.Pinkness * other.VolumeML) /
        this.VolumeML;
    }
  }

  step(dt) {
    const happened = [];
    if (this.VolumeML <= 1e-6) {
      this.O2Rate = 0;
      return happened;
    }

    // 1. Neutralisation: H+ + OH- -> H2O
    const n = Math.min(this.H, this.OH);
    if (n > 0) {
      this.H -= n;
      this.OH -= n;
      this.NaCl += n;
      if (n > 0.005) happened.push(Reaction.Neutralisation);
    }

    // 2. Phenolphthalein indicator (pink when excess OH-, pH > ~8.2)
    const litres = this.VolumeML / 1000;
    const basic = this.OH / litres > 0.002;
    const pinkTarget = this.Indicator > 1e-4 && basic ? 1 : 0;
    const beforePink = this.Pinkness;
    const stepPink = dt * 2.5;
    this.Pinkness +=
      Math.sign(pinkTarget - this.Pinkness) *
      Math.min(Math.abs(pinkTarget - this.Pinkness), stepPink);
    if (pinkTarget > 0 && beforePink < 0.05 && this.Pinkness >= 0.05) {
      happened.push(Reaction.IndicatorPink);
    }

    // 3. Precipitation: Pb2+ + 2 I- -> PbI2(s)
    const possible = Math.min(this.Pb, this.I * 0.5);
    if (possible > 0) {
      let formed = possible * (1 - Math.exp(-dt * 6));
      if (possible < 1e-4) formed = possible;
      this.Pb -= formed;
      this.I -= 2 * formed;
      this.KNO3 += 2 * formed;
      this.PbI2Suspended += formed;
      if (formed > 0.002) happened.push(Reaction.Precipitation);
    }

    // Yellow PbI2 slowly settles
    const settle = this.PbI2Suspended * (1 - Math.exp(-dt / 6));
    this.PbI2Suspended -= settle;
    this.PbI2Settled += settle;

    // 4. Catalytic decomposition of H2O2 by I-
    this.O2Rate = 0;
    if (this.H2O2 > 0 && this.I > 0.01) {
      const iodideMolar = this.I / litres / 1000;
      const speed = Math.min(2.0, 13.5 * iodideMolar);
      let broken = this.H2O2 * (1 - Math.exp(-dt * speed));
      if (this.H2O2 < 0.01) broken = this.H2O2;
      this.H2O2 -= broken;
      this.O2Released += 0.5 * broken;
      this.O2Rate = (0.5 * broken) / Math.max(dt, 1e-4);
      this.Iodine += broken * 0.0005;
      if (broken > 0.05) happened.push(Reaction.Decomposition);
    }

    return happened;
  }

  get foamRate() {
    return this.O2Rate * 24 * (this.Soap > 0.01 ? 1 : 0.05);
  }

  getLiquidVisual() {
    const color = new THREE.Color(0.75, 0.88, 1.0);
    let opacity = 0.36;

    if (this.Pinkness > 0.01) {
      color.lerp(new THREE.Color(0.92, 0.1, 0.55), this.Pinkness);
      opacity = THREE.MathUtils.lerp(opacity, 0.85, this.Pinkness);
    }

    const litres = Math.max(this.VolumeML, 0.5) / 1000;
    const cloud = Math.min(1, Math.max(0, this.PbI2Suspended / litres / 30));
    if (cloud > 0.01) {
      color.lerp(new THREE.Color(1.0, 0.82, 0.08), cloud);
      opacity = THREE.MathUtils.lerp(opacity, 0.92, cloud);
    }

    const iodine = Math.min(1, Math.max(0, this.Iodine / litres / 0.5));
    if (iodine > 0.01) {
      color.lerp(new THREE.Color(0.85, 0.6, 0.25), iodine * 0.6);
      opacity = THREE.MathUtils.lerp(opacity, 0.72, iodine * 0.6);
    }

    if (this.O2Rate > 0.5) {
      color.lerp(new THREE.Color(1.0, 0.95, 0.85), 0.5);
      opacity = 0.92;
    }

    return { color, opacity };
  }

  get shortLabel() {
    if (this.isEmpty && this.totalPbI2 < 0.01) return "empty";
    const parts = [];
    if (this.OH > 0.01) parts.push("NaOH");
    if (this.H > 0.01) parts.push("HCl");
    if (this.Indicator > 1e-4) parts.push("phenolph.");
    if (this.Pb > 0.01) parts.push("Pb(NO3)2");
    if (this.I > 0.01) parts.push("KI");
    if (this.H2O2 > 0.5) parts.push("H2O2");
    if (this.totalPbI2 > 0.01) parts.push("PbI2");
    if (parts.length === 0) {
      parts.push(
        this.NaCl > 0.01 ? "NaCl(aq)" : this.KNO3 > 0.01 ? "KNO3(aq)" : "water",
      );
    }
    return parts.join(" + ");
  }

  describe() {
    if (this.isEmpty && this.totalPbI2 < 0.01) return "Empty";
    const lines = [];
    if (this.OH > 0.01) lines.push("sodium hydroxide, NaOH (base)");
    if (this.H > 0.01) lines.push("hydrochloric acid, HCl (acid)");
    if (this.Indicator > 1e-4)
      lines.push(
        "phenolphthalein indicator" + (this.Pinkness > 0.5 ? " (pink)" : ""),
      );
    if (this.Pb > 0.01) lines.push("lead(II) nitrate, Pb(NO3)2");
    if (this.I > 0.01) lines.push("potassium iodide, KI");
    if (this.H2O2 > 0.5)
      lines.push(
        "hydrogen peroxide, H2O2" + (this.Soap > 0.01 ? " + soap" : ""),
      );
    if (this.totalPbI2 > 0.01)
      lines.push("lead(II) iodide, PbI2 (yellow solid)");
    if (this.NaCl > 0.01) lines.push("sodium chloride, NaCl (dissolved)");
    if (this.KNO3 > 0.01) lines.push("potassium nitrate, KNO3 (dissolved)");
    if (lines.length === 0) lines.push("water");
    return `${this.VolumeML.toFixed(1)} mL: ` + lines.join(", ");
  }

  static info(r) {
    switch (r) {
      case Reaction.Neutralisation:
        return {
          title: "Neutralisation",
          eq: "HCl(aq) + NaOH(aq) → NaCl(aq) + H2O(l)",
          body: "H+ ions from the acid and OH- ions from the base combine to form neutral water. Phenolphthalein stays pink only while OH- is in excess (pH > 8.2), so adding enough HCl turns the pink solution colourless again.",
        };
      case Reaction.IndicatorPink:
        return {
          title: "Indicator colour change",
          eq: "HIn (colourless) + OH- → In- (pink) + H2O",
          body: "Phenolphthalein is a weak acid indicator. In an alkaline (basic) solution it loses an H+ ion and turns bright magenta-pink above pH 8.2.",
        };
      case Reaction.Precipitation:
        return {
          title: "Precipitation: Golden Rain",
          eq: "Pb(NO3)2(aq) + 2 KI(aq) → PbI2(s) + 2 KNO3(aq)",
          body: "Lead(II) ions and iodide ions form insoluble lead(II) iodide (PbI2), appearing immediately as a bright yellow precipitate that slowly settles to the bottom.",
        };
      default:
        return {
          title: "Catalytic decomposition",
          eq: "2 H2O2(aq) → 2 H2O(l) + O2(g)   [catalyst: I-]",
          body: "Iodide ions catalyse the rapid breakdown of hydrogen peroxide into water and oxygen gas. Soap traps the oxygen in billions of bubbles, erupting as warm, steaming foam.",
        };
    }
  }
}
