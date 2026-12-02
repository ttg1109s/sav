/**
 * service/google-drive.js — isolated browser-only Google Drive metadata scan.
 * OAuth token and metadata index are RAM-only. This service is not wired into Playlist.
 */
const googleDriveService = (() => {
    const SCOPE = 'https://www.googleapis.com/auth/drive.metadata.readonly';
    // Configure once in source for the SAV deployment. Web Client ID is public app identity, not a secret.
    const GOOGLE_OAUTH_CLIENT_ID = ''; // TODO: set the OAuth Web Client ID owned by SAV

    let accessToken = null;
    let tokenExpiresAt = 0;
    let grantedScopes = '';
    let tokenClient = null;
    const metadataIndex = new Map();

    function getClientId() { return GOOGLE_OAUTH_CLIENT_ID.trim(); }
    function isConnected() { return Boolean(accessToken && Date.now() < tokenExpiresAt); }
    function hasMetadataPermission() { return grantedScopes.split(/\s+/).includes(SCOPE); }
    function getStatus() {
        return { status: isConnected() && hasMetadataPermission() ? 'connected_authorized' : 'not_connected',
            connected: isConnected(), authorized: isConnected() && hasMetadataPermission(), scope: grantedScopes,
            expiresAt: tokenExpiresAt || null, indexedInMemory: metadataIndex.size };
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
            script.src = 'https://accounts.google.com/gsi/client'; script.async = true; script.defer = true;
            script.dataset.googleIdentityServices = 'true'; script.onload = resolve;
            script.onerror = () => reject(new Error('Google Identity Services failed to load.'));
            document.head.appendChild(script);
        });
    }
    async function connect() {
        const normalized = getClientId();
        if (!normalized) throw new Error('Google Drive OAuth is not configured in this SAV build.');
        await loadGIS();
        return new Promise((resolve, reject) => {
            tokenClient = google.accounts.oauth2.initTokenClient({ client_id: normalized, scope: SCOPE,
                callback: (response) => {
                    if (response.error) { accessToken = null; tokenExpiresAt = 0; grantedScopes = '';
                        reject(new Error(response.error_description || response.error)); return; }
                    if (!response.access_token) { reject(new Error('Google returned no access token.')); return; }
                    accessToken = response.access_token;
                    tokenExpiresAt = Date.now() + Math.max(0, Number(response.expires_in || 0) - 60) * 1000;
                    grantedScopes = response.scope || SCOPE;
                    if (!hasMetadataPermission()) { accessToken = null; tokenExpiresAt = 0;
                        reject(new Error('Drive metadata permission was not granted.')); return; }
                    resolve(getStatus());
                },
                error_callback: (error) => reject(new Error(error && error.message ? error.message : 'OAuth popup failed.')),
            });
            tokenClient.requestAccessToken();
        });
    }
    function disconnect() {
        if (accessToken && window.google && google.accounts && google.accounts.oauth2) google.accounts.oauth2.revoke(accessToken, () => {});
        accessToken = null; tokenExpiresAt = 0; grantedScopes = ''; tokenClient = null;
        return { status: 'disconnected', connected: false, authorized: false, indexedInMemory: metadataIndex.size };
    }
    function getIndex() { return Array.from(metadataIndex.values()); }
    function queryIndex(mediaType) {
        const values = getIndex();
        return mediaType ? values.filter(item => item.mediaType === mediaType) : values;
    }
    async function scan() {
        if (!isConnected() || !hasMetadataPermission()) throw new Error('Connect Google Drive and grant metadata read permission before scanning.');
        const records = []; let pageToken = null; let pages = 0;
        do {
            const params = new URLSearchParams({
                q: "trashed = false and (mimeType contains 'audio/' or mimeType contains 'video/' or mimeType contains 'image/')",
                pageSize: '1000', fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,thumbnailLink,parents)',
            });
            if (pageToken) params.set('pageToken', pageToken);
            const response = await fetch('https://www.googleapis.com/drive/v3/files?' + params.toString(),
                { headers: { Authorization: 'Bearer ' + accessToken } });
            if (!response.ok) {
                let detail = '';
                try { detail = await response.json().then(data => data.error && data.error.message || ''); } catch (_) {}
                throw new Error('Drive scan failed (' + response.status + ')' + (detail ? ': ' + detail : '.'));
            }
            const data = await response.json(); pages++;
            for (const file of data.files || []) {
                const mime = String(file.mimeType || '').toLowerCase();
                const mediaType = mime.startsWith('audio/') ? 'song' : mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'photo' : 'other';
                if (mediaType === 'other') continue;
                records.push({ id: 'drive:' + file.id, source: 'drive', sourceId: file.id, mediaType,
                    title: file.name || file.id, mimeType: file.mimeType || '', size: Number(file.size || 0),
                    modifiedTime: file.modifiedTime || null, thumbnail: file.thumbnailLink || null,
                    parentIds: file.parents || [], indexedAt: Date.now() });
            }
            pageToken = data.nextPageToken || null;
        } while (pageToken);
        // Reconcile only after every page succeeded: a failed/partial scan must never erase the prior index.
        const seenIds = new Set(records.map((record) => record.id));
        let removed = 0;
        for (const [id, oldRecord] of metadataIndex) {
            if (oldRecord.source === 'drive' && !seenIds.has(id)) {
                metadataIndex.delete(id);
                removed++;
            }
        }

        let added = 0, updated = 0, skipped = 0;
        for (const record of records) {
            const oldRecord = metadataIndex.get(record.id);
            if (!oldRecord) added++;
            else {
                const same = oldRecord.title === record.title && oldRecord.mimeType === record.mimeType
                    && oldRecord.size === record.size && oldRecord.modifiedTime === record.modifiedTime
                    && JSON.stringify(oldRecord.parentIds || []) === JSON.stringify(record.parentIds || []);
                if (same) skipped++; else updated++;
            }
            metadataIndex.set(record.id, record);
        }
        return { status: 'scan_complete', provider: 'google_drive', storage: 'memory', pages, scanned: records.length,
            added, updated, skipped, removed, ignored: 0,
            byMediaType: { song: records.filter(x => x.mediaType === 'song').length,
                video: records.filter(x => x.mediaType === 'video').length, photo: records.filter(x => x.mediaType === 'photo').length },
            indexedAt: new Date().toISOString(),
            message: 'Metadata scan complete. Index is RAM-only; media content was not downloaded.' };
    }
    function clearIndex() { metadataIndex.clear(); return { cleared: true, indexedInMemory: 0 }; }
    return { getClientId, getStatus, connect, disconnect, scan, getIndex, queryIndex, clearIndex };
})();