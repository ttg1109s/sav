/**
 * event/workflow/password.js — Password helper dùng chung cho mọi resource.
 *
 * Không đọc Folder/Playlist/Visual Background state và không tự điều hướng khi quyền truy cập bị từ chối.
 * Resource-specific protection metadata được cung cấp qua adapter do miền tiêu thụ đăng ký.
 */
const workflowPassword = (() => {
    const resourceAdapters = new Map();
    const sessionExpiredSubscribers = new Map();
    const authorizationRecords = new WeakMap();
    const AUTHORIZATION_TTL_MS = 60000;

    // Credential persistence thuộc nghiệp vụ Password Workflow; db.js chỉ cung cấp CRUD/transaction.
    function _credentialKey(resource) { return 'passwordCredential:' + resourceKey(resource); }

    async function _getStoredCredentialState(resource) {
        const record = await getMeta(_credentialKey(resource));
        if (!record) return { status: 'missing', credential: null };
        const checked = validatePasswordCredentialRecord(record);
        if (!checked.valid || checked.record.resource.type !== resource.type || checked.record.resource.id !== resource.id) {
            return { status: 'invalid', credential: null };
        }
        return { status: 'valid', credential: record };
    }

    async function _saveCredential(resource, record, protectionSnapshot, sessionPolicy) {
        const stored = {
            ...record,
            sessionPolicy: normalizePasswordSessionPolicy(sessionPolicy),
            protectionSnapshot: protectionSnapshot && typeof protectionSnapshot === 'object'
                ? { excludeFromMainPlaylist: protectionSnapshot.excludeFromMainPlaylist === true, isReadOnly: protectionSnapshot.isReadOnly === true }
                : null,
        };
        if (resource.type !== 'folder') {
            await setMeta(_credentialKey(resource), stored);
            return { status: 'ok', credential: stored };
        }
        if (!stored.protectionSnapshot) return { status: 'invalidSnapshot' };
        return runDbTransaction(['folders', 'meta'], 'readwrite', (tx) => {
            const folders = tx.objectStore('folders');
            const meta = tx.objectStore('meta');
            const result = { status: 'notFound', folderId: resource.id };
            const request = folders.get(resource.id);
            request.onerror = () => tx.abort();
            request.onsuccess = () => {
                const folder = request.result;
                if (!folder) return;
                if (folder.passwordProtected === true) { result.status = 'alreadyProtected'; return; }
                const nextFolder = { ...folder, excludeFromMainPlaylist: true, isReadOnly: true, passwordProtected: true };
                folders.put(nextFolder, resource.id);
                meta.put(stored, _credentialKey(resource));
                result.status = 'ok';
                result.folder = nextFolder;
                result.credential = stored;
            };
            return result;
        });
    }

    async function _deleteCredential(resource) {
        if (resource.type !== 'folder') {
            await delMeta(_credentialKey(resource));
            return { status: 'ok' };
        }
        return runDbTransaction(['folders', 'meta'], 'readwrite', (tx) => {
            const folders = tx.objectStore('folders');
            const meta = tx.objectStore('meta');
            const result = { status: 'notFound', folderId: resource.id };
            const folderRequest = folders.get(resource.id);
            const credentialRequest = meta.get(_credentialKey(resource));
            let folderReady = false, credentialReady = false, folder, credential;
            const finish = () => {
                if (!folderReady || !credentialReady) return;
                if (!folder) { result.status = 'notFound'; return; }
                if (!credential) { result.status = 'notProtected'; return; }
                if (credential.schemaVersion !== 1 || !credential.resource
                    || credential.resource.type !== 'folder' || credential.resource.id !== resource.id) {
                    result.status = 'invalidCredential'; return;
                }
                if (!credential.protectionSnapshot) { result.status = 'invalidSnapshot'; return; }
                const snapshot = credential.protectionSnapshot;
                const nextFolder = { ...folder, excludeFromMainPlaylist: snapshot.excludeFromMainPlaylist === true, isReadOnly: snapshot.isReadOnly === true };
                delete nextFolder.passwordProtected;
                folders.put(nextFolder, resource.id);
                meta.delete(_credentialKey(resource));
                result.status = 'ok';
                result.folder = nextFolder;
            };
            folderRequest.onerror = () => tx.abort();
            credentialRequest.onerror = () => tx.abort();
            folderRequest.onsuccess = () => { folder = folderRequest.result; folderReady = true; finish(); };
            credentialRequest.onsuccess = () => { credential = credentialRequest.result; credentialReady = true; finish(); };
            return result;
        });
    }


    function resourceKey(resource) {
        const normalized = normalizePasswordResource(resource);
        return normalized.type + ':' + normalized.id;
    }

    function registerResourceAdapter(type, adapter) {
        const getAdapterStatus = typeof adapter === 'function' ? adapter : adapter && adapter.getStatus;
        if (!PASSWORD_CORE_RESOURCE_TYPES.includes(type) || typeof getAdapterStatus !== 'function') {
            throw new TypeError('[workflowPassword] Resource adapter không hợp lệ.');
        }
        resourceAdapters.set(type, { getStatus: getAdapterStatus });
    }

    function subscribeSessionExpired(type, handler) {
        if (!PASSWORD_CORE_RESOURCE_TYPES.includes(type) || typeof handler !== 'function') {
            throw new TypeError('[workflowPassword] Session-expired subscriber không hợp lệ.');
        }
        if (!sessionExpiredSubscribers.has(type)) sessionExpiredSubscribers.set(type, new Set());
        sessionExpiredSubscribers.get(type).add(handler);
        return () => sessionExpiredSubscribers.get(type)?.delete(handler);
    }

    async function getStatus(resource) {
        const validation = validatePasswordResource(resource);
        if (!validation.valid) return { status: 'invalidResource', protected: false, credential: null, errors: validation.errors };
        const normalized = validation.resource;
        const adapter = resourceAdapters.get(normalized.type);
        const resourceState = adapter ? await adapter.getStatus(normalized) : { exists: true, protected: false };
        if (!resourceState || resourceState.exists === false) {
            return { status: 'notFound', resource: normalized, protected: false, credential: null };
        }
        const stored = await _getStoredCredentialState(normalized);
        const credential = stored.credential;
        const protectedResource = resourceState.protected === true || stored.status !== 'missing';
        return {
            status: protectedResource ? 'protected' : 'unprotected',
            resource: normalized,
            protected: protectedResource,
            credential,
            credentialStatus: stored.status,
        };
    }

    function _createAuthorization(resource) {
        const token = Object.freeze({});
        authorizationRecords.set(token, {
            resourceKey: resourceKey(resource),
            expiresAt: Date.now() + AUTHORIZATION_TTL_MS,
            active: true,
        });
        return token;
    }

    function _isAuthorizationValid(resource, token) {
        if (!token || typeof token !== 'object') return false;
        const record = authorizationRecords.get(token);
        return !!record && record.active && record.resourceKey === resourceKey(resource) && Date.now() <= record.expiresAt;
    }

    function releaseAuthorization(resultOrToken) {
        const token = resultOrToken && resultOrToken.authorization ? resultOrToken.authorization : resultOrToken;
        const record = token && typeof token === 'object' ? authorizationRecords.get(token) : null;
        if (record) record.active = false;
    }

    async function requestAccess(resource, options) {
        const validation = validatePasswordResource(resource);
        if (!validation.valid) return { authorized: false, status: 'invalidResource', errors: validation.errors };
        const normalized = validation.resource;
        const opts = options || {};
        if (_isAuthorizationValid(normalized, opts.authorization)) {
            return { authorized: true, status: 'authorized', reason: 'sharedAuthorization', authorization: opts.authorization };
        }

        const state = await getStatus(normalized);
        if (state.status === 'notFound') return { authorized: false, status: 'notFound', reason: 'resourceMissing' };
        if (!state.protected) return { authorized: true, status: 'authorized', reason: 'notProtected', authorization: null };
        if (state.credentialStatus !== 'valid' || !state.credential) {
            const reason = state.credentialStatus === 'invalid' ? 'invalidSecretOrCredential' : 'credentialMissing';
            await passwordPromptUI.showError(reason);
            return { authorized: false, status: 'denied', reason };
        }

        const policy = state.credential.sessionPolicy || { mode: 'until-close' };
        if (!passwordSessionManager.isValid(normalized, policy)) {
            const entered = passwordPromptUI.requestSecret(state.credential);
            if (entered.status === 'cancelled') return { authorized: false, status: 'cancelled', reason: 'cancelled' };
            if (entered.status !== 'ok') {
                await passwordPromptUI.showError(entered.error || 'invalidSecret');
                return { authorized: false, status: 'denied', reason: entered.error || 'invalidSecret' };
            }
            const verified = await verifyPasswordSecret({ record: state.credential, resource: normalized, secret: entered.secret });
            if (!verified.valid || !verified.authenticated) {
                const error = verified.valid ? 'invalidSecret' : 'verificationFailed';
                await passwordPromptUI.showError(error, { error: verified.error });
                return { authorized: false, status: 'denied', reason: error };
            }
            if (policy.mode !== 'every-open') {
                const created = passwordSessionManager.create(normalized, policy, Date.now(), () => notifySessionExpired(normalized));
                if (!created.valid) return { authorized: false, status: 'denied', reason: 'sessionCreationFailed' };
            }
        }
        return {
            authorized: true,
            status: 'authorized',
            reason: 'authenticated',
            authorization: _createAuthorization(normalized),
        };
    }

    async function verify(resource, secret) {
        const state = await getStatus(resource);
        if (state.status === 'notFound') return { valid: false, authenticated: false, error: 'resourceNotFound' };
        if (state.credentialStatus === 'invalid') return { valid: false, authenticated: false, error: 'invalidCredential' };
        if (!state.credential) return { valid: false, authenticated: false, error: 'credentialMissing' };
        return verifyPasswordSecret({ record: state.credential, resource: state.resource, secret });
    }

    async function configure(resource, options) {
        const validation = validatePasswordResource(resource);
        if (!validation.valid) return { status: 'invalidResource', errors: validation.errors };
        const normalized = validation.resource;
        const state = await getStatus(normalized);
        if (state.status === 'notFound') return { status: 'notFound' };
        if (state.protected) {
            await passwordPromptUI.showError('alreadyProtected');
            return { status: 'alreadyProtected' };
        }

        const setup = passwordPromptUI.requestConfiguration();
        if (setup.status === 'cancelled') return { status: 'cancelled' };
        if (setup.status !== 'ok') {
            await passwordPromptUI.showError(setup.error);
            return { status: 'invalidConfiguration', reason: setup.error };
        }
        const generated = await createPasswordVerifier({
            method: setup.method,
            secret: setup.secret,
            patternGridSize: setup.patternGridSize,
        });
        if (!generated.valid) {
            await passwordPromptUI.showError('credentialCreationFailed', { error: generated.error });
            return { status: 'credentialCreationFailed', reason: generated.error };
        }
        const built = buildPasswordCredentialRecord({
            resource: normalized,
            method: generated.method,
            patternGridSize: generated.patternGridSize,
            kdf: generated.kdf,
            salt: generated.salt,
            verifier: generated.verifier,
            createdAt: Date.now(),
        });
        if (!built.valid) {
            await passwordPromptUI.showError('invalidCredential', { errors: built.errors.join(', ') });
            return { status: 'invalidCredential', errors: built.errors };
        }
        const opts = options || {};
        const saved = await _saveCredential(normalized, built.record, opts.protectionSnapshot || null, setup.sessionPolicy);
        if (saved.status !== 'ok') {
            await passwordPromptUI.showError('saveFailed', { status: saved.status });
            return { status: saved.status };
        }
        if (setup.sessionPolicy.mode !== 'every-open') passwordSessionManager.create(normalized, setup.sessionPolicy, Date.now(), () => notifySessionExpired(normalized));
        return { status: 'ok', resource: normalized, credential: saved.credential || built.record, sessionPolicy: setup.sessionPolicy };
    }

    async function revoke(resource) {
        const validation = validatePasswordResource(resource);
        if (!validation.valid) return { status: 'invalidResource', errors: validation.errors };
        const normalized = validation.resource;
        const state = await getStatus(normalized);
        if (state.status === 'notFound') return { status: 'notFound' };
        if (state.credentialStatus !== 'valid' || !state.credential) {
            const reason = state.credentialStatus === 'invalid' ? 'invalidSecretOrCredential' : 'credentialMissing';
            await passwordPromptUI.showError(reason);
            return { status: reason };
        }
        const entered = passwordPromptUI.requestSecret(state.credential);
        if (entered.status === 'cancelled') return { status: 'cancelled' };
        if (entered.status !== 'ok') {
            await passwordPromptUI.showError(entered.error || 'invalidSecret');
            return { status: 'denied', reason: entered.error || 'invalidSecret' };
        }
        const verified = await verifyPasswordSecret({ record: state.credential, resource: normalized, secret: entered.secret });
        if (!verified.valid || !verified.authenticated) {
            await passwordPromptUI.showError('invalidSecretOrCredential');
            return { status: 'denied', reason: 'invalidSecretOrCredential' };
        }
        const removed = await _deleteCredential(normalized);
        if (removed.status !== 'ok') {
            await passwordPromptUI.showError('removeFailed', { status: removed.status });
            return removed;
        }
        passwordSessionManager.clear(normalized);
        return { status: 'ok', resource: normalized, ...removed };
    }

    async function notifySessionExpired(resource) {
        const normalized = normalizePasswordResource(resource);
        const subscribers = Array.from(sessionExpiredSubscribers.get(normalized.type) || []);
        if (!subscribers.length) return { handled: false };
        const results = await Promise.all(subscribers.map(async (handler) => {
            try { return await handler(normalized); }
            catch (error) {
                console.error('[workflowPassword] Session-expired subscriber thất bại:', error);
                return false;
            }
        }));
        const handled = results.some((result) => result === true);
        if (handled) await passwordPromptUI.showMessage('password.notice.sessionExpired');
        return { handled };
    }

    function clearSession(resource) {
        passwordSessionManager.clear(resource);
    }

    function clearAllSessions() {
        passwordSessionManager.clearAll();
    }

    if (typeof window !== 'undefined') {
        window.addEventListener('pagehide', clearAllSessions);
    }

    return Object.freeze({
        registerResourceAdapter,
        subscribeSessionExpired,
        getStatus,
        requestAccess,
        releaseAuthorization,
        verify,
        configure,
        revoke,
        notifySessionExpired,
        clearSession,
        clearAllSessions,
    });
})();
