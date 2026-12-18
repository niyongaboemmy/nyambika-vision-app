/** Classify a variant colour into the Muse's canonical colour words by hue. */
export function colourWords(hex: string): string[] {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  if (s < 0.18) return l < 0.3 ? ["black"] : l > 0.8 ? ["white"] : ["black", "white"];
  if (h < 8 || h >= 345) return ["red"];
  if (h < 20) return ["red", "orange"];
  if (h < 40) return l < 0.35 ? ["brown", "orange"] : ["orange", "red"];
  if (h < 65) return ["yellow", "gold"];
  if (h < 165) return ["green"];
  if (h < 200) return ["green", "blue"];
  if (h < 250) return ["blue", "indigo"];
  if (h < 290) return ["purple", "indigo"];
  return ["pink", "purple"];
}

/**
 * The families a shopper's own colours are grouped by: the Muse's words, except that a muted mid-tone (which
 * colourWords calls both black and white, for search) is one family of its own, "neutral".
 */
export function colourFamilies(hex: string): string[] {
  const w = colourWords(hex);
  return w.length === 2 && w[0] === "black" && w[1] === "white" ? ["neutral"] : w;
}
