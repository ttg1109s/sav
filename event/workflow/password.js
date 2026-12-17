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
            ? t('password.prompt.pin')
            : method === 'pattern'
                ? tFormat('password.prompt.pattern', { max: gridSize * gridSize })
                : t('password.prompt.password');
        const raw = window.prompt(label);
        if (raw === null) return null;
        const secret = method === 'pattern' ? this._parsePatternInput(raw, gridSize) : raw;
        if (secret === null) return null;
        if (confirm) {
            const again = window.prompt(t('password.prompt.confirmSecret'));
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
                await alertModal(t('password.error.credentialMissing'));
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
            await alertModal(verified.valid ? t('password.error.invalidSecret') : tFormat('password.error.verificationFailed', { error: verified.error }));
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
            await alertModal(t('password.error.alreadyProtected'));
            return;
        }
        const methodInput = window.prompt(t('password.prompt.method'), 'password');
        if (methodInput === null) return;
        const method = methodInput.trim().toLowerCase();
        if (!['password', 'pin', 'pattern'].includes(method)) {
            await alertModal(t('password.error.invalidMethod'));
            return;
        }
        let patternGridSize = null;
        if (method === 'pattern') {
            const gridInput = window.prompt(t('password.prompt.patternGridSize'), '3');
            if (gridInput === null) return;
            patternGridSize = Number(gridInput);
            if (![3, 9].includes(patternGridSize)) {
                await alertModal(t('password.error.invalidPatternGridSize'));
                return;
            }
        }
        const entered = this._promptSecret(method, patternGridSize, true);
        if (!entered) return;
        if (entered.mismatch) {
            await alertModal(t('password.error.secretMismatch'));
            return;
        }
        const policyMode = window.prompt(t('password.prompt.sessionPolicy'), 'until-close');
        if (policyMode === null) return;
        let sessionPolicy = { mode: policyMode.trim().toLowerCase() };
        if (!['until-close', 'timed', 'every-open'].includes(sessionPolicy.mode)) {
            await alertModal(t('password.error.invalidSessionPolicy'));
            return;
        }
        if (sessionPolicy.mode === 'timed') {
            const minutesInput = window.prompt(t('password.prompt.sessionDuration'), '15');
            if (minutesInput === null) return;
            const minutes = Number(minutesInput);
            if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
                await alertModal(t('password.error.invalidSessionDuration'));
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
            await alertModal(tFormat('password.error.credentialCreationFailed', { error: generated.error }));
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
            await alertModal(tFormat('password.error.invalidCredential', { errors: built.errors.join(', ') }));
            return;
        }
        const protectedState = buildProtectedFolderState(folder);
        const saved = await saveStoredPasswordCredential(
            resource, built.record, protectedState.protectionSnapshot, sessionPolicy
        );
        if (saved.status !== 'ok') {
            await alertModal(tFormat('password.error.saveFailed', { status: saved.status }));
            return;
        }
        if (sessionPolicy.mode !== 'every-open') passwordSessionManager.create(resource, sessionPolicy);
        if (appState.get('activePlayListFolder')[folder.type || 'song'] === folderId) {
            appState.set('isActiveFolderReadOnly', true);
        }
        await alertModal(t('password.success.protectionEnabled'));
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
            const result = await withLoadingShield(t('password.status.expiringSession'), async () => {
                await workflowPlaylistScope.applyAllSongsScope(mediaType);
            });
            if (result === LOADING_SHIELD_BUSY) {
                taskManager.once(() => this.handleSessionExpired(normalized), 1000, 'passwordSessionExpiryRetry:' + normalized.id);
                return;
            }
        }
        const visualBgCleared = await workflowVisualBg.clearSourceForProtectedFolder(normalized.id);
        if (isActiveScope || visualBgCleared) {
            await alertModal(t('password.notice.sessionExpired'));
        }
    },

    async disableFolderPassword(folderId) {
        const credential = await this._readCredential(folderId);
        if (!credential) {
            await alertModal(t('password.error.credentialMissing'));
            return;
        }
        const input = this._promptSecret(credential.method, credential.patternGridSize, false);
        if (!input) return;
        const resource = { type: 'folder', id: folderId };
        const verified = await verifyPasswordSecret({ record: credential, resource, secret: input.secret });
        if (!verified.valid || !verified.authenticated) {
            await alertModal(t('password.error.invalidSecretOrCredential'));
            return;
        }
        const removed = await deleteStoredPasswordCredential(resource);
        if (removed.status !== 'ok') {
            await alertModal(tFormat('password.error.removeFailed', { status: removed.status }));
            return;
        }
        if (appState.get('activePlayListFolder')[removed.folder && removed.folder.type || 'song'] === folderId) {
            appState.set('isActiveFolderReadOnly', removed.folder.isReadOnly === true);
        }
        passwordSessionManager.clear(resource);
        await alertModal(t('password.success.protectionDisabled'));
        await workflowFileManagerFolderBrowser.openList();
    },
};
