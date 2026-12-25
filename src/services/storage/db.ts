const DB_NAME = 'pulsegrid-local';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

let databasePromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is not available in this browser context.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
      };
      resolve(database);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error ?? new Error('Could not open IndexedDB.'));
    };
    request.onblocked = () => {
      reject(new Error('IndexedDB upgrade is blocked by another tab.'));
    };
  });
  return databasePromise;
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        let request: IDBRequest<T>;
        let transaction: IDBTransaction;
        try {
          transaction = database.transaction(STORE_NAME, mode);
          const store = transaction.objectStore(STORE_NAME);
          request = operation(store);
        } catch (error) {
          reject(error instanceof Error ? error : new Error('IndexedDB operation failed.'));
          return;
        }
        let result: T;
        request.onsuccess = () => {
          result = request.result;
        };
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () =>
          reject(transaction.error ?? request.error ?? new Error('IndexedDB transaction failed.'));
        transaction.onabort = () =>
          reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'));
      }),
  );
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const value = await runTransaction<unknown>('readonly', (store) => store.get(key));
    return value as T | undefined;
  } catch (error) {
    console.warn('[PulseGrid] IndexedDB read failed', error);
    return undefined;
  }
}

export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  try {
    await runTransaction('readwrite', (store) => store.put(value, key));
    return true;
  } catch (error) {
    console.warn('[PulseGrid] IndexedDB write failed', error);
    return false;
  }
}

export async function idbDelete(key: string): Promise<boolean> {
  try {
    await runTransaction('readwrite', (store) => store.delete(key));
    return true;
  } catch (error) {
    console.warn('[PulseGrid] IndexedDB delete failed', error);
    return false;
  }
}

export async function idbKeys(prefix = ''): Promise<string[]> {
  try {
    const keys = await runTransaction<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
    return keys
      .filter((key): key is string => typeof key === 'string')
      .filter((key) => key.startsWith(prefix));
  } catch (error) {
    console.warn('[PulseGrid] IndexedDB key listing failed', error);
    return [];
  }
}
