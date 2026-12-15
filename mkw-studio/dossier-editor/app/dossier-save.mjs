import { readDossier } from "./dossier-model.mjs";

function bareName(input) {
  return input.trim().replace(/(?:\.dossier)+$/iu, "").trim();
}

export function projectFilename(input) {
  const clean = bareName(input)
    .replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, "-")
    .replace(/^\.+|[. ]+$/gu, "");
  const bounded = [...clean].slice(0, 110).join("").replace(/[. ]+$/gu, "");
  const safe = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(bounded)
    ? "Dossier " + bounded
    : bounded || "Dossier";
  return safe + ".dossier";
}

export function copyProject(model, filename, makeID = () => crypto.randomUUID()) {
  const name = bareName(filename) || "Dossier";
  const stem = name === projectFilename(model.title).slice(0, -8) || name === model.title
    ? name + " – Kopie"
    : name;
  return readDossier({ ...model, id: makeID(), title: stem });
}
