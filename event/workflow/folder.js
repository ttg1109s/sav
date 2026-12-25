/**
 * event/workflow/folder.js — `workflowFolder`: tầng CHUẨN BỊ + ĐIỀU PHỐI của nghiệp vụ Folder (Song/Video/Photo).
 *
 * Mọi việc ĐỌC DB của miền Folder (record `folders`, `folder_song`, `meta.folderIndex`/`deletedFolderIds`, meta media) nằm
 * ở đây; core/file-manager/folder.js chỉ tính thuần hoặc ghi (Rule 3b). Dùng chung cho Folder Browser
 * (workflowFileManagerFolderBrowser), picker "Thêm vào thư mục" (workflowPlaylist), Playlist Scope (workflowPlaylistScope),
 * Visual Background, Storage, Restore default và boot.
 *
 * Không có Router riêng — các Workflow khác gọi thẳng (TH2, readme/event-bus-flow.md mục 3a).
 *
 * Cũng giữ phiên chạm/giữ tay tile của 2 lưới Folder (Folder Browser, picker "Thêm vào thư mục"): giữ FOLDER_TILE_HOLD_MS
 * -> `${msgPrefix}.tile.longpress`, chạm thường -> `${msgPrefix}.tile.tap`, click tự phát ngay sau khi giữ bị nuốt. Router
 * của lưới quyết định làm gì với 2 message đó.
 *
 * NẠP SAU: service/db.js, core/file-manager/folder.js. Gọi lúc chạy: event/workflow/playlist-scope.js (badge),
 * service/task-manager.js, event/bus.js, core/file-manager/folder-picker-ui.js.
 */

// Ngưỡng giữ tay mở menu hành động của 1 folder tile.
const FOLDER_TILE_HOLD_MS = 1000;
const FOLDER_TILE_HOLD_TASK = 'folderTileLongPress';

// Click tới sau pointerup: vừa giữ đủ lâu -> nuốt (click tự phát của long-press); không -> chạm thường.
const FOLDER_TILE_CLICK_BY_HOLD_FIRED = {
    true: () => workflowFolder._clearTileHoldFired(),
    false: (routerName, msgPrefix, folderId) => eventBus.send({ router: routerName, type: `${msgPrefix}.tile.tap`, payload: { folderId } }),
};

// Ghi 1 trường cài đặt của folder — khoá = tên trường phía Workflow gọi.
const FOLDER_SETTING_WRITER_BY_FIELD = { // core/file-manager/folder.js
    readOnly: (folderId, value) => setFolderReadOnlyFlag(folderId, value),
    hidden: (folderId, value) => setFolderExcludeFlag(folderId, value),
    applyFilter: (folderId, value) => setFolderApplyFilterFlag(folderId, value),
    filterConfig: (folderId, value) => setFolderFilterConfig(folderId, value),
};

const workflowFolder = {
    /** One-time cleanup of legacy Folder Password records and restoration of saved Folder flags. */
    async removeLegacyPasswordProtection() {
        return runDbTransaction(['folders', 'meta'], 'readwrite', (tx) => {
            const folders = tx.objectStore('folders');
            const meta = tx.objectStore('meta');
            const result = { status: 'ok', skipped: false, restoredCount: 0, removedCredentialCount: 0 };
            const markerRequest = meta.get('folderPasswordRemovalV1');
            markerRequest.onerror = () => tx.abort();
            markerRequest.onsuccess = () => {
                if (markerRequest.result === true) {
                    result.skipped = true;
                    return;
                }
                const metaCursorRequest = () => {
                    const request = meta.openCursor();
                    request.onerror = () => tx.abort();
                    request.onsuccess = () => {
                        const cursor = request.result;
                        if (!cursor) {
                            meta.put(true, 'folderPasswordRemovalV1');
                            return;
                        }
                        if (typeof cursor.key === 'string' && cursor.key.startsWith('passwordCredential:folder:')) {
                            cursor.delete();
                            result.removedCredentialCount++;
                        }
                        cursor.continue();
                    };
                };
                const folderCursorRequest = folders.openCursor();
                folderCursorRequest.onerror = () => tx.abort();
                folderCursorRequest.onsuccess = () => {
                    const cursor = folderCursorRequest.result;
                    if (!cursor) {
                        metaCursorRequest();
                        return;
                    }
                    const folder = cursor.value || {};
                    const credentialKey = 'passwordCredential:folder:' + cursor.key;
                    const credentialRequest = meta.get(credentialKey);
                    credentialRequest.onerror = () => tx.abort();
                    credentialRequest.onsuccess = () => {
                        const credential = credentialRequest.result;
                        const next = { ...folder };
                        let changed = false;
                        if (Object.prototype.hasOwnProperty.call(next, 'passwordProtected')) {
                            delete next.passwordProtected;
                            changed = true;
                        }
                        const snapshot = credential && credential.protectionSnapshot;
                        if (snapshot && typeof snapshot === 'object') {
                            next.excludeFromMainPlaylist = snapshot.excludeFromMainPlaylist === true;
                            next.isReadOnly = snapshot.isReadOnly === true;
                            changed = true;
                            result.restoredCount++;
                        }
                        if (changed) cursor.update(next);
                        cursor.continue();
                    };
                };
            };
            return result;
        });
    },

    // ============================== Đọc ==============================

    /** Danh sách record folder theo type; không truyền `type` -> cả 3 loại.
     * @param {'song'|'video'|'photo'} [type] @returns {Promise<object[]>} */
    async list(type) {
        const folderIndex = await getMeta('folderIndex'); // service/db.js
        return this._readFolders(resolveFolderIndexIds(folderIndex, type)); // core/file-manager/folder.js
    },

    /** Folder đúng type có ≥1 item (picker "Thư mục" của Visual Background — folder rỗng không làm nguồn được).
     * @param {'song'|'video'|'photo'} type @returns {Promise<object[]>} */
    async listNonEmpty(type) {
        const folders = await this.list(type);
        const folderMaps = await Promise.all(folders.map((f) => getFolderSongMap(f.id))); // service/db.js
        return pickNonEmptyFolders(folders, folderMaps); // core/file-manager/folder.js
    },

    /** Hợp key thuộc MỌI folder Hidden của đúng `mediaType` (key 3 loại có thể trùng slug nên không gộp chéo loại) — view
     * "Tất cả" và picker chọn ảnh/video. @param {'song'|'video'|'photo'} mediaType @returns {Promise<Set<string>>} */
    async readExcludedKeys(mediaType) {
        const folderIndex = await getMeta('folderIndex'); // service/db.js
        const records = await this._readFolders(pickFolderIndexIdsOfType(folderIndex, mediaType)); // core/file-manager/folder.js
        const folderMaps = await Promise.all(pickExcludedFolderIds(records).map((id) => getFolderSongMap(id))); // core + service/db.js
        return collectFolderItemKeySet(folderMaps); // core/file-manager/folder.js
    },

    /** @param {string[]} ids @returns {Promise<object[]>} record còn tồn tại, đúng thứ tự `ids`. */
    async _readFolders(ids) {
        const records = await Promise.all(ids.map((id) => getFolderRecord(id))); // service/db.js
        return pickExistingFolderRecords(records); // core/file-manager/folder.js
    },

    // ============================== Tạo / đổi tên / xoá ==============================

    /** Tạo folder rỗng (id sinh từ tên + type). Trùng tên (case-sensitive) trong cùng type -> 'duplicateName'.
     * @param {string} name @param {'song'|'video'|'photo'} type
     * @returns {Promise<{status: 'duplicateName'|'duplicateId'|'idConflict'|'ok', folderId?: string}>} */
    async create(name, type) {
        // Atomic transaction handles duplicate name. Retry only ID collisions caused by concurrent create.
        for (let attempt = 0; attempt < 4; attempt++) {
            const [folderIds, deletedIds] = await Promise.all([getAllFolderKeys(), getMeta('deletedFolderIds')]); // service/db.js
            const folderId = computeUniqueFolderId(name, type, folderIds, deletedIds); // core/file-manager/folder.js
            const result = await createFolder(folderId, name, type); // core/file-manager/folder.js — atomic DB transaction
            if (result.status !== 'duplicateId') return result;
        }
        return { status: 'idConflict' };
    },

    /** Đổi tên. Trùng tên với folder KHÁC cùng type -> 'duplicateName'. Đổi được thì badge "đang xem folder" trong ô tìm
     * kiếm Playlist cập nhật theo (folder đổi tên có thể chính là folder đang Scope).
     * @param {string} folderId @param {string} name
     * @returns {Promise<{status: 'notFound'|'duplicateName'|'ok'}>} */
    async rename(folderId, name) {
        const result = await renameFolder(folderId, name); // core/file-manager/folder.js — atomic uniqueness + existence
        if (result.status === 'ok') await workflowPlaylistScope.syncActiveFolderBadge(); // event/workflow/playlist-scope.js
        return result;
    },

    /** Xoá folder; DB transaction từ chối nếu record đang Read-only, trước khi dọn bất kỳ dữ liệu liên quan nào.
     * @param {string} folderId @param {'song'|'video'|'photo'} mediaType
     * @returns {Promise<{status: 'ok'|'notFound'|'typeMismatch'|'readOnly', deletedCount?: number}>} */
    async remove(folderId, mediaType) {
        return deleteFolder(folderId, mediaType); // core/file-manager/folder.js — transaction tự đọc và dọn toàn bộ store liên quan
    },

    // ============================== Cài đặt folder ==============================

    /** Ghi 1 trường cài đặt (`readOnly` | `hidden` | `applyFilter` | `filterConfig`) bằng patch atomic; không resurrect folder đã xoá.
     * @param {string} folderId @param {'readOnly'|'hidden'|'applyFilter'|'filterConfig'} field @param {*} value */
    async writeSetting(folderId, field, value) {
        const writer = FOLDER_SETTING_WRITER_BY_FIELD[field];
        if (!writer) return { status: 'invalidField' };
        return writer(folderId, value); // core/file-manager/folder.js + atomic DB update
    },

    // ============================== Thành viên ==============================

    /** Gỡ các key khỏi 1 folder (không đụng thư viện).
     * @param {string[]} keys @param {string} folderId @param {'song'|'video'|'photo'} mediaType
     * @returns {Promise<object|null>} folder_song SAU khi gỡ (null = folder không còn) */
    async removeItems(keys, folderId, mediaType) {
        const result = await removeSongsFromFolder(keys, folderId, mediaType); // core/file-manager/folder.js — atomic read/update
        if (result.status === 'invalidFolderMap' || result.status === 'typeMismatch') throw new Error(`[workflowFolder.removeItems] folder "${folderId}" có map/type không hợp lệ.`);
        return result.status === 'notFound' ? null : result.map;
    },

    // ============================== Chạm / giữ tay tile ==============================

    _tileHoldFired: false,

    /** `${msgPrefix}.tile.pointerdown` — bắt đầu đếm giữ tay. Giữ đủ FOLDER_TILE_HOLD_MS -> `${msgPrefix}.tile.longpress`.
     * @param {string} routerName @param {string} msgPrefix @param {string} folderId @param {HTMLElement} anchorEl */
    beginTileHold(routerName, msgPrefix, folderId, anchorEl) {
        this._tileHoldFired = false;
        taskManager.once(() => {
            this._tileHoldFired = true;
            eventBus.send({ router: routerName, type: `${msgPrefix}.tile.longpress`, payload: { folderId, anchorEl } });
        }, FOLDER_TILE_HOLD_MS, FOLDER_TILE_HOLD_TASK);
    },

    /** `${msgPrefix}.tile.pointerup` — thả tay: dừng đếm, giữ cờ "vừa long-press" để nuốt click tự phát ngay sau. */
    endTileHold() {
        taskManager.kill(FOLDER_TILE_HOLD_TASK);
    },

    /** `${msgPrefix}.tile.pointercancel` (cả pointerleave) — huỷ cử chỉ: dừng đếm + bỏ cờ. */
    cancelTileHold() {
        taskManager.kill(FOLDER_TILE_HOLD_TASK);
        this._tileHoldFired = false;
    },

    /** `${msgPrefix}.tile.click` — chạm thường -> `${msgPrefix}.tile.tap`; click ngay sau long-press -> nuốt. */
    resolveTileClick(routerName, msgPrefix, folderId) {
        FOLDER_TILE_CLICK_BY_HOLD_FIRED[this._tileHoldFired](routerName, msgPrefix, folderId);
    },

    _clearTileHoldFired() {
        this._tileHoldFired = false;
    },

    /** `${msgPrefix}.rename.keydown` — Enter bỏ focus ô sửa tên (blur tự bắn `.rename.commit`). @param {string} key */
    handleTileRenameKeydown(key) {
        if (key !== 'Enter') return; // guard: chỉ Enter
        blurFolderTileRenameInput(); // core/file-manager/folder-picker-ui.js
    },


};
