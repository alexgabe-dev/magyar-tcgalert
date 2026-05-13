import type { StoreAdapter } from "./StoreAdapter.js";
import { CardempireAdapter } from "./cardempire/CardempireAdapter.js";
import { CobracardAdapter } from "./cobracard/CobracardAdapter.js";
import { GamerunnerAdapter } from "./gamerunner/GamerunnerAdapter.js";
import { MetagamesAdapter } from "./metagames/MetagamesAdapter.js";
import { PokekaAdapter } from "./pokeka/PokekaAdapter.js";
import { PottyoszebraAdapter } from "./pottyoszebra/PottyoszebraAdapter.js";
import { ReflexshopAdapter } from "./reflexshop/ReflexshopAdapter.js";
import { TcgboltAdapter } from "./tcgbolt/TcgboltAdapter.js";

const allAdapters: StoreAdapter[] = [
  new TcgboltAdapter(),
  new CobracardAdapter(),
  new GamerunnerAdapter(),
  new ReflexshopAdapter(),
  new MetagamesAdapter(),
  new CardempireAdapter(),
  new PokekaAdapter(),
  new PottyoszebraAdapter()
];

export function getEnabledAdapters(enabledStoreIds: string[]): StoreAdapter[] {
  const enabled = new Set(enabledStoreIds);
  return allAdapters.filter((adapter) => enabled.has(adapter.id));
}

export function getKnownStoreIds(): string[] {
  return allAdapters.map((adapter) => adapter.id);
}
