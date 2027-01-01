/**
 * Vibrun Offline-First Local Database (IndexedDB)
 * Mirrors SQLite WAL design: active_session, runs, trash, pbs, media_blobs, posts, runners, clubs, sync_outbox
 */

const DB_NAME = 'vibrun_local_v1';
const DB_VERSION = 2;

const STORES = [
  'meta',
  'runs',
  'trash',
  'pbs',
  'media_blobs',
  'posts',
  'runners',
  'clubs',
  'wearables',
  'sync_outbox',
];

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const keyPath = name === 'meta' ? 'key' : name === 'pbs' ? 'category' : name === 'sync_outbox' ? 'outbox_id' : 'id';
          db.createObjectStore(name, { keyPath });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function runTx(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error || (req && req.error));
  });
}

export const localDB = {
  async getMeta(key) {
    const row = await runTx('meta', 'readonly', (s) => s.get(key));
    return row ? row.value : null;
  },
  async setMeta(key, value) {
    return runTx('meta', 'readwrite', (s) => s.put({ key, value }));
  },
  async deleteMeta(key) {
    return runTx('meta', 'readwrite', (s) => s.delete(key));
  },

  async getAll(storeName) {
    return (await runTx(storeName, 'readonly', (s) => s.getAll())) || [];
  },
  async put(storeName, record) {
    return runTx(storeName, 'readwrite', (s) => s.put(record));
  },
  async putMany(storeName, records) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const rec of records) store.put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  async get(storeName, id) {
    return runTx(storeName, 'readonly', (s) => s.get(id));
  },
  async remove(storeName, id) {
    return runTx(storeName, 'readwrite', (s) => s.delete(id));
  },

  async saveActiveDraft(draft) {
    return this.setMeta('pending_draft', draft);
  },
  async getActiveDraft() {
    return this.getMeta('pending_draft');
  },
  async clearActiveDraft() {
    return this.deleteMeta('pending_draft');
  },

  async saveActiveSession(session) {
    return this.setMeta('active_session', session);
  },
  async getActiveSession() {
    return this.getMeta('active_session');
  },
  async clearActiveSession() {
    return this.deleteMeta('active_session');
  },

  async savePairedWearable(deviceRecord) {
    await this.put('wearables', deviceRecord);
    return this.setMeta('paired_wearable', deviceRecord);
  },
  async getPairedWearable() {
    return this.getMeta('paired_wearable');
  },
  async clearPairedWearable() {
    return this.deleteMeta('paired_wearable');
  },

  async enqueueOutbox(entityType, clientId, payload) {
    const item = {
      outbox_id: `ob-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      entity_type: entityType,
      client_id: clientId,
      payload,
      status: 'pending',
      retry_count: 0,
      created_at: new Date().toISOString(),
    };
    await this.put('sync_outbox', item);
    return item;
  },

  async getPendingOutbox() {
    const all = await this.getAll('sync_outbox');
    return all.filter((x) => x.status === 'pending').sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async seedIfEmpty() {
    const existingPosts = await this.getAll('posts');
    if (existingPosts.length === 0) {
      await this.putMany('posts', DEFAULT_SEED_POSTS);
    }
    const existingRunners = await this.getAll('runners');
    if (existingRunners.length === 0) {
      await this.putMany('runners', DEFAULT_SEED_RUNNERS);
    }
    const existingClubs = await this.getAll('clubs');
    if (existingClubs.length === 0) {
      await this.putMany('clubs', DEFAULT_SEED_CLUBS);
    }
    const existingPBs = await this.getAll('pbs');
    if (existingPBs.length === 0) {
      await this.putMany('pbs', DEFAULT_SEED_PBS);
    }
    // Purge trash older than 7 days
    const trash = await this.getAll('trash');
    const now = Date.now();
    for (const item of trash) {
      if (item.deleted_at && now - new Date(item.deleted_at).getTime() > 7 * 24 * 3600 * 1000) {
        await this.remove('trash', item.id);
      }
    }
  },
};

export const DEFAULT_SEED_RUNNERS = [
  { id: 'r-nadia', username: 'nadia.strides', display_name: 'Nadia Pratama', city: 'Bali', primary_tier: '5K', pace_label: "4'32\"/km", weekly_km: 38, bio: 'Chasing sub-20 5K with sunrise track vibes.', initials: 'NP', accent: '#D7FF2F', is_following: true },
  { id: 'r-rafa', username: 'rafa.tempo', display_name: 'Rafa Wijaya', city: 'Bandung', primary_tier: '10K', pace_label: "4'48\"/km", weekly_km: 56, bio: 'Rolling hills, cold coffee, 10K threshold blocks.', initials: 'RW', accent: '#2CE5C2', is_following: false },
  { id: 'r-claire', username: 'claire.long', display_name: 'Claire Santoso', city: 'Jakarta', primary_tier: '20K', pace_label: "5'12\"/km", weekly_km: 68, bio: 'Sunday 20K progression crew. Zero skips.', initials: 'CS', accent: '#FF5722', is_following: true },
  { id: 'r-bima', username: 'bima.ultra', display_name: 'Bima Mahendra', city: 'Lombok', primary_tier: '50K_PLUS', pace_label: "6'05\"/km", weekly_km: 94, bio: 'Rinjani ridgelines & 50K+ off-grid OSM tracks.', initials: 'BM', accent: '#A78BFA', is_following: false },
  { id: 'r-kenji', username: 'kenji.cadence', display_name: 'Kenji Takahashi', city: 'Tokyo', primary_tier: '5K', pace_label: "4'08\"/km", weekly_km: 44, bio: '180 spm minimalist running & night street reels.', initials: 'KT', accent: '#38BDF8', is_following: false },
  { id: 'r-sora', username: 'sora.miles', display_name: 'Sora Kusuma', city: 'Yogyakarta', primary_tier: '20K', pace_label: "5'28\"/km", weekly_km: 52, bio: 'Easy miles, photo stops mid-run, good company.', initials: 'SK', accent: '#FACC15', is_following: false },
];

export const DEFAULT_SEED_CLUBS = [
  { id: 'c-volt5k', name: 'Volt Track 5K', city: 'Denpasar', focus_tier: '5K', schedule_label: 'Tue & Thu · 06:00', next_run: '5×1K Rhythm Intervals', member_count: 142, is_joined: true },
  { id: 'c-tempo10', name: 'Dawn Tempo 10K', city: 'Bandung', focus_tier: '10K', schedule_label: 'Wed · 05:30', next_run: '10K Coastal Cruise', member_count: 96, is_joined: false },
  { id: 'c-long20', name: 'Sunday 20K Collective', city: 'Jakarta', focus_tier: '20K', schedule_label: 'Sun · 05:15', next_run: '20K Negative Split Loop', member_count: 218, is_joined: false },
  { id: 'c-ultra50', name: 'Ridge Line 50K+', city: 'Lombok', focus_tier: '50K_PLUS', schedule_label: 'Sat · 04:30', next_run: '52K Back-to-Back Prep', member_count: 64, is_joined: false },
];

export const DEFAULT_SEED_POSTS = [
  {
    id: 'p-seed-1',
    client_post_id: 'seed-post-1',
    author_name: 'Nadia Pratama',
    author_handle: '@nadia.strides',
    author_initials: 'NP',
    author_accent: '#D7FF2F',
    post_type: 'RUN_ACTIVITY',
    category_tag: '5K',
    title: 'Golden Hour 5K PB',
    body: 'Auto-started right off the curb, shot a quick clip at km 3 without touching pause, and hit a new 5K PB even with airplane mode on. Zero lost data hits different.',
    stats: { distance_km: 5.04, pace: "4'26\"", time: '22:21', elev_m: 42, avg_hr_bpm: 164, cadence_spm: 178, wearable: 'Xiaomi Smart Band 9 Active', is_pb: true, pb_label: '5K PB' },
    media: [{ type: 'ROUTE_BADGE', label: '3D OSM · 42m gain · Band 9 Active' }],
    likes_count: 34,
    liked_by_me: false,
    replies: [{ id: 'rp-1', author: 'Rafa Wijaya', handle: '@rafa.tempo', body: 'Sub-4:30 splits!! Clean finish too.', created_at: '2026-12-31T10:12:00Z' }],
    visibility: 'public',
    sync_status: 'synced',
    created_at: '2026-12-31T09:45:00Z',
  },
  {
    id: 'p-seed-2',
    client_post_id: 'seed-post-2',
    author_name: 'Bima Mahendra',
    author_handle: '@bima.ultra',
    author_initials: 'BM',
    author_accent: '#A78BFA',
    post_type: 'RUN_ACTIVITY',
    category_tag: '50K_PLUS',
    title: 'Savanna Ridge 52K Ultra Block',
    body: 'Zero cell signal for 5 hours straight. Vibrun adaptive GPS + offline 3D terrain mesh tracked every ridge climb and reminded me to fuel every 45 min. Smart auto-stop cleanly trimmed the warung tail.',
    stats: { distance_km: 52.18, pace: "6'14\"", time: '5:25:19', elev_m: 1640, is_pb: true, pb_label: '50K Ultra' },
    media: [{ type: 'ROUTE_BADGE', label: '3D DEM · 1,640m gain' }],
    likes_count: 89,
    liked_by_me: true,
    replies: [{ id: 'rp-2', author: 'Claire Santoso', handle: '@claire.long', body: '1,640m gain offline without losing a single track point is wild.', created_at: '2026-12-30T19:02:00Z' }],
    visibility: 'public',
    sync_status: 'synced',
    created_at: '2026-12-30T18:15:00Z',
  },
  {
    id: 'p-seed-3',
    client_post_id: 'seed-post-3',
    author_name: 'Claire Santoso',
    author_handle: '@claire.long',
    author_initials: 'CS',
    author_accent: '#FF5722',
    post_type: 'TEXT_THREAD',
    category_tag: '20K',
    title: null,
    body: "Honest check-in: what's everyone fueling with on 20K+ long runs? Tried dates + sea salt water today and felt way smoother after km 14 than heavy gels.",
    stats: null,
    media: [],
    likes_count: 27,
    liked_by_me: false,
    replies: [
      { id: 'rp-3', author: 'Sora Kusuma', handle: '@sora.miles', body: 'Banana at km 10 + electrolytes works like magic for me.', created_at: '2026-12-29T13:18:00Z' },
      { id: 'rp-4', author: 'Bima Mahendra', handle: '@bima.ultra', body: 'Steamed sweet potato + pinch of salt for anything >= 50K.', created_at: '2026-12-29T13:40:00Z' },
    ],
    visibility: 'public',
    sync_status: 'synced',
    created_at: '2026-12-29T12:50:00Z',
  },
];

export const DEFAULT_SEED_PBS = [
  { category: '1K', run_id: 'seed-pb-1k', duration_sec: 248, achieved_at: '2026-11-12T06:20:00Z' },
  { category: '5K', run_id: 'seed-pb-5k', duration_sec: 1435, achieved_at: '2026-11-28T06:45:00Z' },
  { category: '10K', run_id: 'seed-pb-10k', duration_sec: 3120, achieved_at: '2026-12-08T07:10:00Z' },
  { category: '20K', run_id: 'seed-pb-20k', duration_sec: 6690, achieved_at: '2026-12-19T08:05:00Z' },
];
