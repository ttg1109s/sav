/**
 * event/workflow/password.js — điều phối bật/tắt/xác thực Password cho Folder.
 * UI hiện dùng hộp thoại prompt của trình duyệt; secret chỉ tồn tại trong stack của thao tác.
 */
const workflowPassword = {
    _oneShotAuthorizations: new Map(),
    async _readCredential(folderId) {
        return getStoredPasswordCredential({ type: 'folder', id: folderId });
    },

    cancelPreflight(folderId) {
        this._oneShotAuthorizations.delete('folder:' + folderId);
    },

    _parsePatternInput(raw, gridSize) {
        if (typeof raw !== 'string') return null;
        const parts = raw.trim().split(/[\\s,;]+/).filter(Boolean);
        if (parts.length < 4 || parts.some((part) => !/^\\d+$/.test(part))) return null;
        return parts.map((part) => Number(part) - 1);
    },

    _promptSecret(method, gridSize, confirm) {
        const label = method === 'pin'
            ? 'PIN (4–64 chữ số):'
            : method === 'pattern'
                ? 'Nhập thứ tự ô Pattern theo số 1–' + (gridSize * gridSize) + ', cách nhau bằng dấu phẩy (tối thiểu 4 ô):'
                : 'Mật khẩu (ít nhất 8 ký tự):';
        const raw = window.prompt(label);
        if (raw === null) return null;
        const secret = method === 'pattern' ? this._parsePatternInput(raw, gridSize) : raw;
        if (secret === null) return null;
        if (confirm) {
            const again = window.prompt('Nhập lại để xác nhận:');
            if (again === null) return null;
            const second = method === 'pattern' ? this._parsePatternInput(again, gridSize) : again;
            if (JSON.stringify(secret) !== JSON.stringify(second)) return { mismatch: true };
        }
        return { secret };
    },

    async ensureFolderAccess(folderId, options) {
        const resourceKey = 'folder:' + folderId;
        if (this._oneShotAuthorizations.has(resourceKey)) {
            const expiresAt = this._oneShotAuthorizations.get(resourceKey);
            this._oneShotAuthorizations.delete(resourceKey);
            if (Date.now() <= expiresAt) return true;
        }
        const folder = await getFolderRecord(folderId);
        if (!folder) return false;
        const resource = { type: 'folder', id: folderId };
        const credential = await this._readCredential(folderId);
        if (!credential) {
            if (folder.passwordProtected === true) {
                await alertModal('Không tìm thấy thông tin xác thực của thư mục này. Dữ liệu chưa được nạp.');
                return false;
            }
            return true;
        }
        const policy = credential.sessionPolicy || { mode: 'until-close' };
        if (passwordSessionManager.isValid(resource, policy)) return true;
        const input = this._promptSecret(credential.method, credential.patternGridSize, false);
        if (!input) return false;
        const verified = await verifyPasswordSecret({ record: credential, resource, secret: input.secret });
        if (!verified.valid || !verified.authenticated) {
            await alertModal(verified.valid ? 'Mật khẩu không chính xác.' : 'Không thể xác minh: ' + verified.error);
            return false;
        }
        if (policy.mode === 'every-open') {
            if (options && options.preflight === true) this._oneShotAuthorizations.set(resourceKey, Date.now() + 3000);
            return true;
        }
        return passwordSessionManager.create(resource, policy).valid;
    },

    async enableFolderPassword(folderId) {
        const folder = await getFolderRecord(folderId);
        if (!folder) return;
        if (folder.passwordProtected === true) {
            await alertModal('Thư mục đã được bảo vệ bằng mật khẩu.');
            return;
        }
        const methodInput = window.prompt('Chọn phương thức: password, pin hoặc pattern', 'password');
        if (methodInput === null) return;
        const method = methodInput.trim().toLowerCase();
        if (!['password', 'pin', 'pattern'].includes(method)) {
            await alertModal('Phương thức không hợp lệ.');
            return;
        }
        let patternGridSize = null;
        if (method === 'pattern') {
            const gridInput = window.prompt('Kích thước lưới Pattern: 3 hoặc 9', '3');
            if (gridInput === null) return;
            patternGridSize = Number(gridInput);
            if (![3, 9].includes(patternGridSize)) {
                await alertModal('Kích thước lưới không hợp lệ.');
                return;
            }
        }
        const entered = this._promptSecret(method, patternGridSize, true);
        if (!entered) return;
        if (entered.mismatch) {
            await alertModal('Hai lần nhập không khớp.');
            return;
        }
        const policyMode = window.prompt('Chính sách phiên: until-close, timed hoặc every-open', 'until-close');
        if (policyMode === null) return;
        let sessionPolicy = { mode: policyMode.trim().toLowerCase() };
        if (!['until-close', 'timed', 'every-open'].includes(sessionPolicy.mode)) {
            await alertModal('Chính sách phiên không hợp lệ.');
            return;
        }
        if (sessionPolicy.mode === 'timed') {
            const minutesInput = window.prompt('Thời hạn phiên (phút, 1–1440)', '15');
            if (minutesInput === null) return;
            const minutes = Number(minutesInput);
            if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
                await alertModal('Thời hạn phiên không hợp lệ.');
                return;
            }
            sessionPolicy.timeoutMs = Math.round(minutes * 60000);
        }
        sessionPolicy = normalizePasswordSessionPolicy(sessionPolicy);
        const resource = { type: 'folder', id: folderId };
        const generated = await createPasswordVerifier({
            method,
            secret: entered.secret,
            patternGridSize,
        });
        if (!generated.valid) {
            await alertModal('Không thể tạo credential: ' + generated.error);
            return;
        }
        const built = buildPasswordCredentialRecord({
            resource,
            method: generated.method,
            patternGridSize: generated.patternGridSize,
            kdf: generated.kdf,
            salt: generated.salt,
            verifier: generated.verifier,
            createdAt: Date.now(),
        });
        if (!built.valid) {
            await alertModal('Credential không hợp lệ: ' + built.errors.join(', '));
            return;
        }
        const protectedState = buildProtectedFolderState(folder);
        const saved = await saveStoredPasswordCredential(
            resource, built.record, protectedState.protectionSnapshot, sessionPolicy
        );
        if (saved.status !== 'ok') {
            await alertModal('Không thể lưu mật khẩu: ' + saved.status);
            return;
        }
        if (sessionPolicy.mode !== 'every-open') passwordSessionManager.create(resource, sessionPolicy);
        if (appState.get('activePlayListFolder')[folder.type || 'song'] === folderId) {
            appState.set('isActiveFolderReadOnly', true);
        }
        await alertModal('Đã bật bảo vệ mật khẩu. Folder được đặt Hidden và Read-only.');
        await workflowFileManagerFolderBrowser.openList();
    },

    async handleSessionExpired(resource) {
        const normalized = normalizePasswordResource(resource);
        if (normalized.type !== 'folder') return;
        const folder = await getFolderRecord(normalized.id);
        if (!folder) return;
        const mediaType = folder.type || 'song';
        const state = appState.get(['activeMediaSource', 'activePlayListFolder']);
        const isActiveScope = state.activeMediaSource === mediaType
            && state.activePlayListFolder[mediaType] === normalized.id;
        if (isActiveScope) {
            const result = await withLoadingShield('Đang khóa thư mục hết hạn phiên...', async () => {
                await workflowPlaylistScope.applyAllSongsScope(mediaType);
            });
            if (result === LOADING_SHIELD_BUSY) {
                taskManager.once(() => this.handleSessionExpired(normalized), 1000, 'passwordSessionExpiryRetry:' + normalized.id);
                return;
            }
        }
        const visualBgCleared = await workflowVisualBg.clearSourceForProtectedFolder(normalized.id);
        if (isActiveScope || visualBgCleared) {
            await alertModal('Phiên mở thư mục đã hết hạn. Các nội dung đang dùng Folder này đã được khóa lại.');
        }
    },

    async disableFolderPassword(folderId) {
        const credential = await this._readCredential(folderId);
        if (!credential) {
            await alertModal('Không tìm thấy credential hợp lệ của thư mục.');
            return;
        }
        const input = this._promptSecret(credential.method, credential.patternGridSize, false);
        if (!input) return;
        const resource = { type: 'folder', id: folderId };
        const verified = await verifyPasswordSecret({ record: credential, resource, secret: input.secret });
        if (!verified.valid || !verified.authenticated) {
            await alertModal('Mật khẩu không chính xác hoặc credential không hợp lệ.');
            return;
        }
        const removed = await deleteStoredPasswordCredential(resource);
        if (removed.status !== 'ok') {
            await alertModal('Không thể gỡ bảo vệ: ' + removed.status);
            return;
        }
        if (appState.get('activePlayListFolder')[removed.folder && removed.folder.type || 'song'] === folderId) {
            appState.set('isActiveFolderReadOnly', removed.folder.isReadOnly === true);
        }
        passwordSessionManager.clear(resource);
        await alertModal('Đã tắt mật khẩu và khôi phục Hidden/Read-only theo snapshot trước đó.');
        await workflowFileManagerFolderBrowser.openList();
    },
};
