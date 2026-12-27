/**
 * Central per-user client storage helper for AgroSpace Nexus.
 *
 * Every user-owned localStorage entry is strictly namespaced under:
 *   `agrospace:v1:user:${userId}:${domain}`
 *
 * Legacy un-scoped keys are intentionally never read or migrated so data
 * from a prior user session can never leak into a newly created account.
 */

export type UserStorageDomain =
  | "crops"
  | "active_crop"
  | "my_crop"
  | "checklists"
  | "location"
  | "theme"
  | "settings"
  | "language";

export const USER_STORAGE_PREFIX = "agrospace:v1:user:";
export const USER_STORAGE_CHANGED_EVENT = "agrospace-active-user-changed";

let activeUserId: string | null = null;
const userChangeListeners = new Set<(userId: string | null, prevUserId: string | null) => void>();

/**
 * Sets the active authenticated user id (from Supabase `user.id`).
 * Notifies all subscribers whenever the active account changes (sign-in, switch, or sign-out).
 */
export function setActiveUserId(userId: string | null): void {
  const normalized = typeof userId === "string" && userId.trim().length > 0 ? userId.trim() : null;
  if (normalized === activeUserId) return;
  const prev = activeUserId;
  activeUserId = normalized;

  for (const listener of userChangeListeners) {
    try {
      listener(normalized, prev);
    } catch {
      // Never block auth transitions on listener errors
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(USER_STORAGE_CHANGED_EVENT, {
        detail: { userId: normalized, prevUserId: prev },
      }),
    );
  }
}

/** Returns the active authenticated user id, or null when signed out. */
export function getActiveUserId(): string | null {
  return activeUserId;
}

/** Subscribes to active-user changes (sign-in, switch account, sign-out). */
export function onActiveUserChange(
  listener: (userId: string | null, prevUserId: string | null) => void,
): () => void {
  userChangeListeners.add(listener);
  return () => {
    userChangeListeners.delete(listener);
  };
}

/**
 * Resolves the effective user id for a storage call: explicit userId wins,
 * otherwise falls back to the currently authenticated active user.
 */
export function resolveScopedUserId(explicitUserId?: string | null): string | null {
  if (typeof explicitUserId === "string" && explicitUserId.trim().length > 0) {
    return explicitUserId.trim();
  }
  if (explicitUserId === null) return null;
  return activeUserId;
}

/** Returns the namespaced localStorage key, or null when no user is active. */
export function userStorageKey(
  domain: UserStorageDomain,
  explicitUserId?: string | null,
): string | null {
  const uid = resolveScopedUserId(explicitUserId);
  if (!uid) return null;
  return `${USER_STORAGE_PREFIX}${encodeURIComponent(uid)}:${domain}`;
}

export function readUserStorageRaw(
  domain: UserStorageDomain,
  explicitUserId?: string | null,
): string | null {
  if (typeof window === "undefined") return null;
  const key = userStorageKey(domain, explicitUserId);
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readUserStorageJson<T>(
  domain: UserStorageDomain,
  explicitUserId?: string | null,
): T | null {
  const raw = readUserStorageRaw(domain, explicitUserId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeUserStorageRaw(
  domain: UserStorageDomain,
  value: string,
  explicitUserId?: string | null,
): boolean {
  if (typeof window === "undefined") return false;
  const key = userStorageKey(domain, explicitUserId);
  if (!key) return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function writeUserStorageJson<T>(
  domain: UserStorageDomain,
  value: T,
  explicitUserId?: string | null,
): boolean {
  try {
    return writeUserStorageRaw(domain, JSON.stringify(value), explicitUserId);
  } catch {
    return false;
  }
}

export function removeUserStorage(
  domain: UserStorageDomain,
  explicitUserId?: string | null,
): void {
  if (typeof window === "undefined") return;
  const key = userStorageKey(domain, explicitUserId);
  if (!key) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}
