// Held carts survive closing the POS or a power cut. Kept per cashier.
function store(owner, value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('payzina-pos-draft', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('drafts');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('drafts', 'readwrite', { durability: 'strict' });
        const drafts = tx.objectStore('drafts');
        const op = value === undefined ? drafts.get(owner) : drafts.put(value, owner);
        tx.oncomplete = () => resolve(op.result);
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}

export const loadCartDraft = owner => store(owner);
export const saveCartDraft = (owner, draft) => store(owner, draft);
