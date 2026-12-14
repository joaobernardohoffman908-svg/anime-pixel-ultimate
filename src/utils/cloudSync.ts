import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SaveState } from '../types/game';
import { createInitialSaveState, uid } from './gameMath';

export const SERVER_SAVE_VERSION = 4;
const DEVICE_ACCOUNT_ID_KEY = 'anime_pixel_legends_device_account_id';
const LAST_MODIFIED_KEY = 'anime_pixel_legends_last_modified_ms';

export function getOrCreateDeviceAccountId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ACCOUNT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,80}$/.test(existing)) {
      return existing;
    }
    const created = uid('apl_dev');
    localStorage.setItem(DEVICE_ACCOUNT_ID_KEY, created);
    return created;
  } catch {
    return uid('apl_dev');
  }
}

export function markLocalSaveModified(ms = Date.now()): number {
  try {
    localStorage.setItem(LAST_MODIFIED_KEY, String(ms));
  } catch {
    // Ignore storage issues
  }
  return ms;
}

export function getLocalSaveModifiedMs(): number {
  try {
    const val = Number(localStorage.getItem(LAST_MODIFIED_KEY) || '0');
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return value;
}

export function migrateSaveState(raw: Partial<SaveState> | null | undefined): SaveState {
  const base = createInitialSaveState();
  if (!raw || typeof raw !== 'object') return base;

  const unlockedSlots = Math.min(
    6,
    Math.max(4, raw.progress?.unlockedSquadSlots ?? (Array.isArray(raw.squad) ? raw.squad.length : 4))
  );
  const squadRaw = Array.isArray(raw.squad) ? raw.squad : base.squad;
  const squad = Array.from({ length: unlockedSlots }, (_, i) => squadRaw[i] ?? null);

  return {
    ...base,
    ...raw,
    resources: {
      ...base.resources,
      ...(raw.resources || {}),
      fragments: {
        ...base.resources.fragments,
        ...((raw.resources && raw.resources.fragments) || {}),
      },
    },
    heroes: Array.isArray(raw.heroes) && raw.heroes.length > 0 ? raw.heroes : base.heroes,
    squad,
    gearInventory: Array.isArray(raw.gearInventory) ? raw.gearInventory : base.gearInventory,
    crestInventory: Array.isArray(raw.crestInventory) ? raw.crestInventory : base.crestInventory,
    pets: (Array.isArray(raw.pets) ? raw.pets : base.pets).map((p) => ({
      ...p,
      evolutionStage: p.evolutionStage || 1,
    })),
    equippedPetId: raw.equippedPetId || null,
    progress: {
      ...base.progress,
      ...(raw.progress || {}),
      unlockedSquadSlots: unlockedSlots,
      stats: {
        ...base.progress.stats,
        ...((raw.progress && raw.progress.stats) || {}),
      },
    },
    discoveredHeroIds: Array.isArray(raw.discoveredHeroIds)
      ? raw.discoveredHeroIds
      : base.discoveredHeroIds,
    discoveredPetIds: Array.isArray(raw.discoveredPetIds)
      ? raw.discoveredPetIds
      : base.discoveredPetIds,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : base.soundEnabled,
  };
}

function scoreSaveProgress(save: SaveState): number {
  return (
    (save.progress.highestStoryStage || 0) * 500 +
    (save.progress.infiniteBestWave || 0) * 200 +
    (save.progress.playerLevel || 1) * 150 +
    (save.progress.stats.battlesWon || 0) * 30 +
    (save.heroes.length || 0) * 120 +
    (save.pets.length || 0) * 60 +
    (save.resources.gems || 0) * 0.1
  );
}

export function pickBestSaveState(
  localSave: SaveState,
  localMs: number,
  remoteSave: SaveState,
  remoteMs: number
): SaveState {
  const localScore = scoreSaveProgress(localSave);
  const remoteScore = scoreSaveProgress(remoteSave);

  // Protect real progress if one side is just a fresh starter save
  if (remoteScore > localScore + 250) return remoteSave;
  if (localScore > remoteScore + 250) return localSave;
  return remoteMs >= localMs ? remoteSave : localSave;
}

export interface LoadedCloudAccount {
  exists: boolean;
  saveState: SaveState | null;
  bgmEnabled: boolean;
  clientUpdatedAtMs: number;
  serverVersion: number;
}

export async function loadCloudPlayerAccount(userUid: string): Promise<LoadedCloudAccount> {
  const path = `playerAccounts/${userUid}`;
  try {
    const ref = doc(db, 'playerAccounts', userUid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return {
        exists: false,
        saveState: null,
        bgmEnabled: true,
        clientUpdatedAtMs: 0,
        serverVersion: SERVER_SAVE_VERSION,
      };
    }

    const data = snap.data() as Record<string, unknown>;
    const migrated = migrateSaveState({
      resources: data.resources as SaveState['resources'],
      heroes: data.heroes as SaveState['heroes'],
      squad: data.squad as SaveState['squad'],
      gearInventory: data.gearInventory as SaveState['gearInventory'],
      crestInventory: data.crestInventory as SaveState['crestInventory'],
      pets: data.pets as SaveState['pets'],
      equippedPetId: typeof data.equippedPetId === 'string' && data.equippedPetId ? data.equippedPetId : null,
      progress: data.progress as SaveState['progress'],
      discoveredHeroIds: data.discoveredHeroIds as string[],
      discoveredPetIds: data.discoveredPetIds as string[],
      soundEnabled: typeof data.soundEnabled === 'boolean' ? data.soundEnabled : true,
    });

    return {
      exists: true,
      saveState: migrated,
      bgmEnabled: typeof data.bgmEnabled === 'boolean' ? data.bgmEnabled : true,
      clientUpdatedAtMs: typeof data.clientUpdatedAtMs === 'number' ? data.clientUpdatedAtMs : 0,
      serverVersion: typeof data.serverVersion === 'number' ? data.serverVersion : 1,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudPlayerAccount(
  user: User,
  saveState: SaveState,
  bgmEnabled: boolean,
  hasExistingCloudDoc: boolean
): Promise<void> {
  const path = `playerAccounts/${user.uid}`;
  const docRef = doc(db, 'playerAccounts', user.uid);
  const nowMs = Date.now();

  const unlockedSlots = Math.min(6, Math.max(4, saveState.progress.unlockedSquadSlots || saveState.squad.length || 4));
  const normalizedSquad = Array.from({ length: unlockedSlots }, (_, idx) => saveState.squad[idx] ?? null);
  const cleanSave = stripUndefinedDeep({
    resources: saveState.resources,
    heroes: saveState.heroes.slice(0, 200),
    squad: normalizedSquad,
    gearInventory: saveState.gearInventory.slice(0, 300),
    crestInventory: saveState.crestInventory.slice(0, 300),
    pets: saveState.pets.slice(0, 250),
    equippedPetId: (saveState.equippedPetId || '').slice(0, 80),
    progress: {
      ...saveState.progress,
      unlockedSquadSlots: unlockedSlots,
      redeemedCodes: saveState.progress.redeemedCodes.slice(0, 50),
      claimedQuests: saveState.progress.claimedQuests.slice(0, 50),
      claimedIndexMilestones: saveState.progress.claimedIndexMilestones.slice(0, 50),
    },
    discoveredHeroIds: saveState.discoveredHeroIds.slice(0, 100),
    discoveredPetIds: saveState.discoveredPetIds.slice(0, 50),
    soundEnabled: Boolean(saveState.soundEnabled),
  });

  const displayName = (user.displayName || user.email || 'Jogador Pixel').slice(0, 80);

  try {
    if (!hasExistingCloudDoc) {
      await setDoc(docRef, {
        ownerUid: user.uid,
        displayName,
        serverVersion: SERVER_SAVE_VERSION,
        ...cleanSave,
        bgmEnabled: Boolean(bgmEnabled),
        clientUpdatedAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        displayName,
        serverVersion: SERVER_SAVE_VERSION,
        ...cleanSave,
        bgmEnabled: Boolean(bgmEnabled),
        clientUpdatedAtMs: nowMs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      hasExistingCloudDoc ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function fetchServerVersionInfo(): Promise<{ serverVersion: number } | null> {
  try {
    const res = await fetch('/api/server-version');
    if (!res.ok) return null;
    return (await res.json()) as { serverVersion: number };
  } catch {
    return null;
  }
}

export async function syncGuestAccountToServer(accountId: string, saveState: SaveState): Promise<boolean> {
  try {
    const res = await fetch(`/api/guest-save/${encodeURIComponent(accountId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        saveState,
        updatedAt: Date.now(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function loadGuestAccountFromServer(
  accountId: string
): Promise<{ saveState: SaveState; updatedAt: number } | null> {
  try {
    const res = await fetch(`/api/guest-save/${encodeURIComponent(accountId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { saveState?: Partial<SaveState>; updatedAt?: number };
    if (!data.saveState) return null;
    return {
      saveState: migrateSaveState(data.saveState),
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
    };
  } catch {
    return null;
  }
}
