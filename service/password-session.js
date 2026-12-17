/**
 * service/password-session.js — RAM-only password sessions.
 * Không ghi session vào IndexedDB/localStorage; reload/đóng tab tự huỷ toàn bộ phiên.
 */
const passwordSessionManager = (() => {
    const sessions = new Map();
    if (typeof window !== 'undefined') {
        // A page restored from the back-forward cache must not revive an old authenticated session.
        window.addEventListener('pagehide', () => sessions.clear(), { once: true });
    }

    function key(resource) {
        const value = normalizePasswordResource(resource);
        return value.type + ':' + value.id;
    }

    function create(resource, policy, authenticatedAt) {
        const normalized = normalizePasswordResource(resource);
        const options = normalizePasswordSessionPolicy(policy);
        const built = buildPasswordSession(normalized, Number.isFinite(authenticatedAt) ? authenticatedAt : Date.now(), options);
        if (!built.valid) return built;
        sessions.set(key(normalized), {
            ...built.session,
            policy: options,
        });
        return { valid: true, session: { ...built.session, policy: options } };
    }

    function isValid(resource, policy, now) {
        const normalized = normalizePasswordResource(resource);
        const options = normalizePasswordSessionPolicy(policy);
        const session = sessions.get(key(normalized));
        if (!session) return false;
        const valid = isPasswordSessionValid(session, normalized, Number.isFinite(now) ? now : Date.now(), options);
        if (!valid) sessions.delete(key(normalized));
        return valid;
    }

    function clear(resource) {
        sessions.delete(key(resource));
    }

    function clearAll() {
        sessions.clear();
    }

    return Object.freeze({ create, isValid, clear, clearAll });
})();
