/**
 * IndexedDB offline draft store for BDM visits.
 * Never marks an offline visit as completed/submitted until backend confirmation succeeds.
 */
const DB_NAME = 'microsystems_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'visit_drafts';

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'local_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineDraft(draft) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record = {
      ...draft,
      sync_status: draft.sync_status || 'pending_sync',
      updated_at: new Date().toISOString(),
    };
    store.put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllOfflineDrafts() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getOfflineDraft(localId) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(localId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteOfflineDraft(localId) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(localId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

/**
 * Attempt safe idempotent sync of any queued offline drafts to the FastAPI backend.
 * Removes a draft from IndexedDB ONLY after the backend confirms submission.
 */
export async function syncPendingDrafts(api) {
  if (!navigator.onLine) {
    return { synced: 0, remaining: (await getAllOfflineDrafts()).length, offline: true };
  }
  const drafts = await getAllOfflineDrafts();
  const pending = drafts.filter((d) => d.sync_status === 'pending_sync' && d.ready_to_submit);
  let synced = 0;

  for (const draft of pending) {
    try {
      let visitId = draft.server_visit_id;
      if (!visitId) {
        const startRes = await api.post('/visits/start', {
          outlet_code: draft.outlet_code,
          purpose: draft.purpose || 'Planned visit',
          beat_plan_id: draft.beat_plan_id || null,
          check_in_lat: draft.check_in_lat ?? null,
          check_in_lng: draft.check_in_lng ?? null,
          gps_accuracy_m: draft.gps_accuracy_m ?? null,
          location_status: draft.location_status || 'unavailable',
          location_note: draft.location_note || 'Synced from offline IndexedDB draft',
          client_sync_id: draft.local_id,
        });
        visitId = startRes.data.id;
      }

      if (draft.otp_code && draft.verification_status !== 'demo_verified') {
        await api.post(`/visits/${visitId}/verify-otp`, { otp_code: draft.otp_code });
      }

      if (draft.evidence_blob && !draft.evidence_uploaded) {
        const fd = new FormData();
        fd.append('file', draft.evidence_blob, draft.evidence_filename || 'evidence.jpg');
        await api.post(`/visits/${visitId}/evidence`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      await api.post(`/visits/${visitId}/submit`, {
        responses: draft.responses || [],
        agreed_next_action: draft.agreed_next_action,
        next_action_due_date: draft.next_action_due_date || null,
        purpose: draft.purpose || 'Planned visit',
      });

      await deleteOfflineDraft(draft.local_id);
      synced += 1;
    } catch {
      // Keep draft safely in IndexedDB with Pending Sync status
      await saveOfflineDraft({ ...draft, last_sync_error: 'Will retry automatically when connected.' });
    }
  }

  const remaining = (await getAllOfflineDrafts()).filter((d) => d.sync_status === 'pending_sync').length;
  return { synced, remaining, offline: false };
}
