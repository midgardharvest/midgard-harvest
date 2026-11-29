// What a farmer can wear and who walks with them. Cosmetic only. Some looks unlock with a Saga (game/social.js),
// so the server checks them; the list is sent to the game with /api/world so both sides use the same table.
export const HATS = [
  { id: 0, name: "Bare head" },
  { id: 1, name: "Iron helm" },
  { id: 2, name: "Fur hood" },
  { id: 3, name: "Flower crown" },
  { id: 4, name: "Horned helm", saga: "first-harvest" },
  { id: 5, name: "Golden circlet", saga: "rare-find" },
  { id: 6, name: "Valkyrie helm", saga: "boar-5" },
];
export const PETS = [
  { id: 0, name: "No companion" },
  { id: 1, name: "Freyja's cat" },
  { id: 2, name: "Ratatoskr the squirrel" },
  { id: 3, name: "Odin's raven", saga: "ravens" },
  { id: 4, name: "Fenrir pup", saga: "rune-stone" },
  { id: 5, name: "Níðhöggr hatchling", saga: "master-brewer" },
];
// what two farmers can do to each other in Asgard (emote shown over both); high-five needs them side by side
export const GREETINGS = { wave: { e: 5, label: "waved at" }, cheer: { e: 3, label: "cheered for" }, heart: { e: 18, label: "sent a heart to" }, highfive: { e: 1, label: "high-fived", near: 2.2 } };

/** Is this look allowed for a farmer with these sagas? */
export function lookAllowed(list, id, sagas) {
  const it = list.find((x) => x.id === id); if (!it) return false;
  return !it.saga || sagas.has(it.saga);
}
