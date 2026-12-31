/** Lore tablets hidden in the six biomes. Two in Verdant Wilds; one in each other biome. */

export interface ScriptureDef {
  id: string;
  biome: string;
  title: string;
  text: string;
}

export const SCRIPTURES: ScriptureDef[] = [
  {
    id: 's-first-echo', biome: 'verdant', title: 'The First Echo',
    text: 'Before the six lands had names, the sky let fall one clear note. Where it touched the sea, an island rose to listen. The island is Verdant Wilds, and its gate still hums that first note.',
  },
  {
    id: 's-coins', biome: 'verdant', title: 'Of Coins and Echoes',
    text: 'A wild creature is a song with feet. An Echo Prism folds that song into a coin, so it can travel with a keeper. A coin sleeps until it is called. A kind hand can wake it.',
  },
  {
    id: 's-ember', biome: 'ember', title: 'The Ember Oath',
    text: 'The Emberlands were forged when a falling shard struck the western shore. The creatures here are hot-blooded and proud. Meet them with calm, and they will test you with fire.',
  },
  {
    id: 's-frost', biome: 'frost', title: 'The Quiet Snow',
    text: 'In the Frostveil, sound falls with the snow. A keeper who slows their breath can hear a Frostkit before they see it. The old ones said patience is the warmest coat.',
  },
  {
    id: 's-crystal', biome: 'crystal', title: 'The Singing Deep',
    text: 'The Crystal Depths remember every echo that ever passed through them. A fractured coin brought here can be sung whole again. Bring crystals and a prism shard to the Soul Repairer.',
  },
  {
    id: 's-sky', biome: 'skyreach', title: 'The High Road',
    text: 'Skyreach has no shore. It floats on a road of wind. Those who climb its pillars learn that a strong creature can carry a tired keeper home.',
  },
  {
    id: 's-ancient', biome: 'ancient', title: 'The Last Keeper',
    text: 'The Ancient Expanse holds the halls of the keepers who came before. They did not seek to rule the creatures. They sought to understand them, one coin at a time.',
  },
  {
    id: 's-gate', biome: 'ancient', title: 'The Echo Gate',
    text: 'Each gate is a door with two sides. One side opens to the world outside. The other opens to the world within. The keepers built six gates and then let the island keep them.',
  },
];

export const SCRIPTURES_BY_ID: Record<string, ScriptureDef> = Object.fromEntries(SCRIPTURES.map((s) => [s.id, s]));
