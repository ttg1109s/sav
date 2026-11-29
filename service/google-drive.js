/**
 * service/google-drive.js — Browser-only Google Drive OAuth + metadata scan.
 * Access token is kept in memory only. OAuth scope is metadata read-only.
 */
const googleDriveService = (() => {
    const SCOPE = 'https://www.googleapis.com/auth/drive.metadata.readonly';
    const CLIENT_ID_KEY = 'audivis.googleDrive.clientId';
    const INDEX_DB = 'audivis-google-drive-index';
    const INDEX_STORE = 'files';
    let accessToken = null;
    let tokenExpiresAt = 0;
    let grantedScopes = '';
    let tokenClient = null;

    function getClientId() {
        try { return localStorage.getItem(CLIENT_ID_KEY) || ''; } catch (_) { return ''; }
    }

    function setClientId(value) {
        const normalized = String(value || '').trim();
        try {
            if (normalized) localStorage.setItem(CLIENT_ID_KEY, normalized);
            else localStorage.removeItem(CLIENT_ID_KEY);
        } catch (_) {}
        return normalized;
    }

    function isConnected() {
        return Boolean(accessToken && Date.now() < tokenExpiresAt);
    }

    function hasMetadataPermission() {
        return grantedScopes.split(/\s+/).includes(SCOPE);
    }

    function getStatus() {
        return {
            status: isConnected() && hasMetadataPermission() ? 'connected_authorized' : 'not_connected',
            connected: isConnected(),
            authorized: isConnected() && hasMetadataPermission(),
            scope: grantedScopes,
            expiresAt: tokenExpiresAt || null,
        };
    }

    function loadGIS() {
        if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-google-identity-services]');
            if (existing) {
                existing.addEventListener('load', resolve, { once: true });
                existing.addEventListener('error', () => reject(new Error('Google Identity Services failed to load.')), { once: true });
                return;
            }
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.defer = true;
            script.dataset.googleIdentityServices = 'true';
            script.onload = resolve;
            script.onerror = () => reject(new Error('Google Identity Services failed to load.'));
            document.head.appendChild(script);
        });
    }

    async function connect(clientId) {
        const normalized = setClientId(clientId);
        if (!normalized) throw new Error('Enter a Google OAuth Web Client ID first.');
        await loadGIS();
        return new Promise((resolve, reject) => {
            tokenClient = google.accounts.oauth2.initTokenClient({
                client_id: normalized,
                scope: SCOPE,
                callback: (response) => {
                    if (response.error) {
                        accessToken = null;
                        tokenExpiresAt = 0;
                        grantedScopes = '';
                        reject(new Error(response.error_description || response.error));
                        return;
                    }
                    if (!response.access_token) {
                        reject(new Error('Google returned no access token.'));
                        return;
                    }
                    accessToken = response.access_token;
                    tokenExpiresAt = Date.now() + Math.max(0, Number(response.expires_in || 0) - 60) * 1000;
                    grantedScopes = response.scope || SCOPE;
                    if (!hasMetadataPermission()) {
                        accessToken = null;
                        tokenExpiresAt = 0;
                        reject(new Error('Drive metadata permission was not granted.'));
                        return;
                    }
                    resolve(getStatus());
                },
                error_callback: (error) => reject(new Error(error && error.message ? error.message : 'OAuth popup failed.')),
            });
            tokenClient.requestAccessToken();
        });
    }

    function disconnect() {
        if (accessToken && window.google && google.accounts && google.accounts.oauth2) {
            google.accounts.oauth2.revoke(accessToken, () => {});
        }
        accessToken = null;
        tokenExpiresAt = 0;
        grantedScopes = '';
        tokenClient = null;
        return { status: 'disconnected', connected: false, authorized: false };
    }

    function openIndexDb() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(INDEX_DB, 1);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(INDEX_STORE)) db.createObjectStore(INDEX_STORE, { keyPath: 'id' });
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('Failed to open Drive index database.'));
        });
    }

    async function readIndex() {
        const db = await openIndexDb();
        const records = await new Promise((resolve, reject) => {
            const tx = db.transaction(INDEX_STORE, 'readonly');
            const request = tx.objectStore(INDEX_STORE).getAll();
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error || new Error('Drive index read failed.'));
        });
        db.close();
        return records;
    }

    async function upsertIndex(records) {
        const db = await openIndexDb();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(INDEX_STORE, 'readwrite');
            const store = tx.objectStore(INDEX_STORE);
            records.forEach(record => store.put(record));
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error || new Error('Drive index transaction failed.'));
            tx.onabort = () => reject(tx.error || new Error('Drive index transaction aborted.'));
        });
        db.close();
    }

    async function scan() {
        if (!isConnected() || !hasMetadataPermission()) throw new Error('Connect Google Drive and grant metadata read permission before scanning.');
        const records = [];
        let pageToken = null;
        let pages = 0;
        do {
            const params = new URLSearchParams({
                q: "trashed = false and (mimeType contains 'audio/' or mimeType contains 'video/' or mimeType contains 'image/')",
                pageSize: '1000',
                fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,thumbnailLink,parents)',
            });
            if (pageToken) params.set('pageToken', pageToken);
            const response = await fetch('https://www.googleapis.com/drive/v3/files?' + params.toString(), {
                headers: { Authorization: 'Bearer ' + accessToken },
            });
            if (!response.ok) {
                let detail = '';
                try { detail = await response.json().then(data => data.error && data.error.message || ''); } catch (_) {}
                throw new Error('Drive scan failed (' + response.status + ')' + (detail ? ': ' + detail : '.'));
            }
            const data = await response.json();
            pages++;
            for (const file of data.files || []) {
                const mime = String(file.mimeType || '').toLowerCase();
                const mediaType = mime.startsWith('audio/') ? 'song' : mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'photo' : 'other';
                if (mediaType === 'other') continue;
                records.push({
                    id: 'drive:' + file.id,
                    source: 'drive',
                    sourceId: file.id,
                    mediaType,
                    title: file.name || file.id,
                    mimeType: file.mimeType || '',
                    size: Number(file.size || 0),
                    modifiedTime: file.modifiedTime || null,
                    thumbnail: file.thumbnailLink || null,
                    parentIds: file.parents || [],
                    indexedAt: Date.now(),
                });
            }
            pageToken = data.nextPageToken || null;
        } while (pageToken);

        const previous = await readIndex();
        const previousById = new Map(previous.map(item => [item.sourceId, item]));
        let added = 0;
        let updated = 0;
        let skipped = 0;
        for (const record of records) {
            const oldRecord = previousById.get(record.sourceId);
            if (!oldRecord) {
                added++;
                continue;
            }
            const same = oldRecord.title === record.title
                && oldRecord.mimeType === record.mimeType
                && oldRecord.size === record.size
                && oldRecord.modifiedTime === record.modifiedTime
                && JSON.stringify(oldRecord.parentIds || []) === JSON.stringify(record.parentIds || []);
            if (same) skipped++;
            else updated++;
        }
        await upsertIndex(records);
        return {
            status: 'scan_complete',
            provider: 'google_drive',
            pages,
            scanned: records.length,
            added,
            updated,
            skipped,
            ignored: 0,
            byMediaType: {
                song: records.filter(item => item.mediaType === 'song').length,
                video: records.filter(item => item.mediaType === 'video').length,
                photo: records.filter(item => item.mediaType === 'photo').length,
            },
            indexedAt: new Date().toISOString(),
            message: 'Metadata scan complete. Files were indexed; media content was not downloaded.',
        };
    }

    return { getClientId, setClientId, getStatus, connect, disconnect, scan };
})();
