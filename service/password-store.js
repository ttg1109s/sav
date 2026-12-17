/**
 * service/password-store.js — persistence adapter cho credential.
 * Credential + Folder protection flags được ghi/xoá nguyên tử bởi service/db.js.
 * Không lưu plaintext secret; session không thuộc lớp này.
 */
const PASSWORD_STORE_RESOURCE_KEY = (resource) => {
    const normalized = normalizePasswordResource(resource);
    return normalized.type + ':' + normalized.id;
};
async function getStoredPasswordCredentialState(resource) {
    const validation = validatePasswordResource(resource);
    if (!validation.valid) return { status: 'invalidResource', credential: null };
    const record = await getPasswordCredentialRecord(PASSWORD_STORE_RESOURCE_KEY(validation.resource));
    if (!record) return { status: 'missing', credential: null };
    const checked = validatePasswordCredentialRecord(record);
    if (!checked.valid || checked.record.resource.type !== validation.resource.type
        || checked.record.resource.id !== validation.resource.id) return { status: 'invalid', credential: null };
    return { status: 'valid', credential: record };
}
async function getStoredPasswordCredential(resource) {
    const state = await getStoredPasswordCredentialState(resource);
    return state.status === 'valid' ? state.credential : null;
}
async function saveStoredPasswordCredential(resource, record, protectionSnapshot, sessionPolicy) {
    const validation = validatePasswordResource(resource);
    if (!validation.valid) return { status: 'invalidResource' };
    const checked = validatePasswordCredentialRecord(record);
    if (!checked.valid || checked.record.resource.type !== validation.resource.type
        || checked.record.resource.id !== validation.resource.id) return { status: 'invalidCredential' };
    const stored = {
        ...checked.record,
        sessionPolicy: normalizePasswordSessionPolicy(sessionPolicy),
        protectionSnapshot: protectionSnapshot && typeof protectionSnapshot === 'object'
            ? { excludeFromMainPlaylist: protectionSnapshot.excludeFromMainPlaylist === true, isReadOnly: protectionSnapshot.isReadOnly === true }
            : null,
    };
    if (validation.resource.type === 'folder') {
        if (!stored.protectionSnapshot) return { status: 'invalidSnapshot' };
        return saveFolderPasswordCredentialAtomic(validation.resource.id, stored);
    }
    await setMeta('passwordCredential:' + PASSWORD_STORE_RESOURCE_KEY(validation.resource), stored);
    return { status: 'ok', credential: stored };
}
async function deleteStoredPasswordCredential(resource) {
    const validation = validatePasswordResource(resource);
    if (!validation.valid) return { status: 'invalidResource' };
    if (validation.resource.type === 'folder') return removeFolderPasswordCredentialAtomic(validation.resource.id);
    await removePasswordCredential(PASSWORD_STORE_RESOURCE_KEY(validation.resource));
    return { status: 'ok' };
}
