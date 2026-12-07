import { createDefaultStudyState, StudyState } from '../types';

const LS_KEY = 'la_workbench_state_v1';
const IDB_NAME = 'la_workbench_db';
const IDB_STORE = 'kv';
const IDB_KEY = 'study_state_v1';
const LOCAL_API_BASE = 'http://127.0.0.1:8765';

export type SyncMode = 'server' | 'browser' | 'syncing' | 'error';

export interface SyncStatus {
  mode: SyncMode;
  message: string;
  lastSavedAt: number | null;
}

function normalizeState(raw: unknown): StudyState {
  const def = createDefaultStudyState();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<StudyState>;
  return {
    version: 1,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
    lastChapterId: typeof obj.lastChapterId === 'string' && obj.lastChapterId ? obj.lastChapterId : '00',
    chapterStatus: obj.chapterStatus && typeof obj.chapterStatus === 'object' ? obj.chapterStatus : {},
    attempts: obj.attempts && typeof obj.attempts === 'object' ? obj.attempts : {},
    uiPrefs: {
      theme: obj.uiPrefs?.theme === 'dark' ? 'dark' : 'light',
      practiceOpen: obj.uiPrefs?.practiceOpen ?? true,
      sidebarOpen: obj.uiPrefs?.sidebarOpen ?? true,
      practiceWidth:
        typeof obj.uiPrefs?.practiceWidth === 'number'
          ? Math.max(360, Math.min(680, obj.uiPrefs.practiceWidth))
          : 480,
    },
  };
}

export function mergeStudyStates(a: StudyState, b: StudyState): StudyState {
  if (!a.updatedAt) return b;
  if (!b.updatedAt) return a;
  const newer = b.updatedAt >= a.updatedAt ? b : a;
  const chapterStatus = { ...a.chapterStatus, ...b.chapterStatus };
  const attempts = { ...a.attempts };
  for (const [id, recB] of Object.entries(b.attempts)) {
    const recA = attempts[id];
    if (!recA || (recB.updatedAt || 0) >= (recA.updatedAt || 0)) {
      attempts[id] = recB;
    }
  }
  return {
    ...newer,
    chapterStatus,
    attempts,
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readFromIdb(): Promise<StudyState | null> {
  try {
    const db = await openIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve(req.result ? normalizeState(req.result) : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeToIdb(state: StudyState): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(state, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore IDB failure in private browsing
  }
}

export function readFromLocalStorage(): StudyState | null {
  try {
    const txt = localStorage.getItem(LS_KEY);
    return txt ? normalizeState(JSON.parse(txt)) : null;
  } catch {
    return null;
  }
}

export function writeToLocalStorage(state: StudyState): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function resolveLocalApiUrl(): string | null {
  const { protocol, hostname, port } = window.location;
  const isLocalHost = hostname === '127.0.0.1' || hostname === 'localhost';
  if (!isLocalHost && protocol !== 'file:') return null;
  if (protocol.startsWith('http') && isLocalHost && port !== '5173' && port !== '4173') {
    return './api/state';
  }
  if (port === '5173' || port === '4173') {
    return `${LOCAL_API_BASE}/api/state`;
  }
  return null;
}

export async function probeSyncServer(): Promise<{ available: boolean; remoteState: StudyState | null }> {
  const targetUrl = resolveLocalApiUrl();
  if (!targetUrl) {
    return { available: false, remoteState: null };
  }

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 650);
  try {
    const res = await fetch(targetUrl, { signal: ctrl.signal, cache: 'no-store' });
    window.clearTimeout(timer);
    if (!res.ok) return { available: false, remoteState: null };
    const data = await res.json();
    if (data && data.ok && 'state' in data) {
      return {
        available: true,
        remoteState: data.state ? normalizeState(data.state) : null,
      };
    }
    return { available: true, remoteState: null };
  } catch {
    window.clearTimeout(timer);
    return { available: false, remoteState: null };
  }
}

export async function pushStateToServer(state: StudyState): Promise<boolean> {
  const targetUrl = resolveLocalApiUrl();
  if (!targetUrl) return false;
  try {
    const res = await fetch(targetUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
    await res.text().catch(() => '');
    return res.ok;
  } catch {
    return false;
  }
}

export async function loadInitialStudyState(): Promise<{
  state: StudyState;
  serverConnected: boolean;
}> {
  const ls = readFromLocalStorage();
  const idb = await readFromIdb();
  let local = createDefaultStudyState();
  if (ls && idb) {
    local = mergeStudyStates(ls, idb);
  } else if (ls) {
    local = ls;
  } else if (idb) {
    local = idb;
  }

  const { available, remoteState } = await probeSyncServer();
  if (available) {
    const merged = remoteState ? mergeStudyStates(local, remoteState) : local;
    writeToLocalStorage(merged);
    await writeToIdb(merged);
    if (!remoteState || merged.updatedAt > (remoteState.updatedAt || 0)) {
      await pushStateToServer(merged);
    }
    return { state: merged, serverConnected: true };
  }

  return { state: local, serverConnected: false };
}

export async function persistStudyState(
  state: StudyState,
  serverConnected: boolean,
  fileHandle?: FileSystemFileHandle | null
): Promise<boolean> {
  writeToLocalStorage(state);
  await writeToIdb(state);

  if (fileHandle) {
    try {
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(state, null, 2));
      await writable.close();
    } catch {
      // Ignore permission revocation silently; LS/IDB still persisted
    }
  }

  if (serverConnected) {
    return await pushStateToServer(state);
  }
  return true;
}

export function exportStateAsDownload(state: StudyState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  a.href = url;
  a.download = `linear-algebra-study-backup-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedState(text: string): StudyState {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !('attempts' in parsed)) {
    throw new Error('备份文件缺少必要的练习与错题记录字段');
  }
  const normalized = normalizeState(parsed);
  normalized.updatedAt = Math.max(normalized.updatedAt, Date.now());
  return normalized;
}
