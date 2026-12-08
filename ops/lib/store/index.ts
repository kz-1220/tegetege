import { MemoryStore } from "./memory";
import { seedData } from "./seed";
import { SupabaseStore } from "./supabase";
import type { Store } from "./types";

export const isDemoMode = () => !(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

const g = globalThis as unknown as { __opsStore?: Store };
export function getStore(): Store {
  if (!g.__opsStore) g.__opsStore = isDemoMode() ? new MemoryStore(seedData()) : new SupabaseStore();
  return g.__opsStore;
}
/** デモデータを初期状態に戻す（デモモードのみ） */
export function resetDemoStore() {
  if (isDemoMode()) g.__opsStore = new MemoryStore(seedData());
}
export type { Store };
