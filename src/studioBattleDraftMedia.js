const DB_NAME = "taly-studio-battle-draft-media";
const STORE_NAME = "files";
export const STUDIO_BATTLE_PRIMARY_FILE_KEY = "creator-studio-primary-file";
export const TALY_BATTLE_DRAFT_STORAGE_KEY = "taly_battle_submission_draft_v2";
export const TALY_BATTLE_DRAFT_LEGACY_STORAGE_KEYS = ["taly_battle_submission_draft_v1"];

function openDraftMediaDatabase() {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Draft media database could not be opened."));
  });
}

export async function saveStudioBattleDraftFile(file, key = STUDIO_BATTLE_PRIMARY_FILE_KEY) {
  if (!(file instanceof File)) {
    return false;
  }

  const database = await openDraftMediaDatabase();
  if (!database) {
    return false;
  }

  return await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    store.put(file, key);
    transaction.oncomplete = () => {
      database.close();
      resolve(true);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error("Draft media could not be saved."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("Draft media save was aborted."));
    };
  });
}

export async function loadStudioBattleDraftFile(key = STUDIO_BATTLE_PRIMARY_FILE_KEY) {
  const database = await openDraftMediaDatabase();
  if (!database) {
    return null;
  }

  return await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(key);
    request.onsuccess = () => {
      database.close();
      resolve(request.result instanceof File ? request.result : null);
    };
    request.onerror = () => {
      database.close();
      reject(request.error || new Error("Draft media could not be loaded."));
    };
  });
}

export async function clearStudioBattleDraftFile(key = STUDIO_BATTLE_PRIMARY_FILE_KEY) {
  const database = await openDraftMediaDatabase();
  if (!database) {
    return false;
  }

  return await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    store.delete(key);
    transaction.oncomplete = () => {
      database.close();
      resolve(true);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error("Draft media could not be cleared."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("Draft media clear was aborted."));
    };
  });
}
