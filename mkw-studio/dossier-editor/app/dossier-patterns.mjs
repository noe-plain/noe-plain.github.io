// Liang pattern matching. The unchanged pattern data and its MIT notice are
// loaded separately; none of the upstream TeX control sequences is executed.
const patternChars = /^[a-zàáâäçèéêëíïñóôöüß.0-9]{1,32}$/u;
const wordChars = /^[a-zàáâäçèéêëíïñóôöüß]{1,160}$/u;
export function prepareHyphenationPatterns(source) {
  if (typeof source !== "string" || source.length > 400_000) throw Error("Ungültige Trennmuster.");
  const contents = /\\patterns\{([^{}]+)\}\s*\\endinput/.exec(source)?.[1];
  if (!contents) throw Error("Trennmuster fehlen.");
  const tokens = contents.replace(/%[^\r\n]*/g, "").trim().split(/\s+/);
  if (tokens.length > 50_000) throw Error("Zu viele Trennmuster.");
  const root = { next: new Map() };
  for (const pattern of tokens) {
    if (!patternChars.test(pattern)) throw Error("Unzulässiges Zeichen in den Trennmustern.");
    let node = root, offset = 0;
    const weights = [0];
    for (const c of pattern) {
      if (c >= "0" && c <= "9") { weights[offset] = +c; continue; }
      ++offset;
      weights.push(0);
      if (!node.next.has(c)) node.next.set(c, { next: new Map() });
      node = node.next.get(c);
    }
    if (offset === 0) throw Error("Leeres Trennmuster.");
    if (node.weights) for (let i=0;i<weights.length;i++) weights[i] = Math.max(weights[i],node.weights[i]);
    node.weights = weights;
  }
  return {
    positions(word, { left = 2, right = 2 } = {}) {
      const base = word.normalize("NFC").toLocaleLowerCase("de-CH");
      if (!wordChars.test(base) || base.length !== word.length) return [];
      const dotted = "." + base + ".";
      const marked = new Uint8Array(dotted.length + 1);
      for (let i = 0; i < dotted.length; i++) {
        let node = root;
        for (let j = i; j < dotted.length; j++) {
          node = node.next.get(dotted[j]);
          if (!node) break;
          if (node.weights) for (const [k, weight] of node.weights.entries()) {
            if (weight > marked[i + k]) marked[i + k] = weight;
          }
        }
      }
      const cuts = [];
      for (let position = Math.max(2,left); position <= base.length - Math.max(2,right); position++)
        if (marked[position + 1] % 2) cuts.push(position);
      return cuts;
    },
  };
}
