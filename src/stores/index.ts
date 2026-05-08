import type { StoreAdapter } from "./StoreAdapter.js";
import { CobracardAdapter } from "./cobracard/CobracardAdapter.js";
import { GamerunnerAdapter } from "./gamerunner/GamerunnerAdapter.js";
import { TcgboltAdapter } from "./tcgbolt/TcgboltAdapter.js";

const allAdapters: StoreAdapter[] = [
  new TcgboltAdapter(),
  new CobracardAdapter(),
  new GamerunnerAdapter()
];

export function getEnabledAdapters(enabledStoreIds: string[]): StoreAdapter[] {
  const enabled = new Set(enabledStoreIds);
  return allAdapters.filter((adapter) => enabled.has(adapter.id));
}

export function getKnownStoreIds(): string[] {
  return allAdapters.map((adapter) => adapter.id);
}
