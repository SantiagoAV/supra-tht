export const PAYIN_STORAGE_KEY = "supra-payin-status-proof";

type SessionStorageReader = Pick<Storage, "getItem">;

export function readStoredPayinProof(storage: SessionStorageReader): string | null {
  return storage.getItem(PAYIN_STORAGE_KEY)?.trim() || null;
}
