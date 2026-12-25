/**
 * service/password-session.js — RAM-only password sessions.
 * Không ghi session vào IndexedDB/localStorage; reload/đóng tab tự huỷ toàn bộ phiên.
 */
const passwordSessionManager = (() => {
    const sessions = new Map();
    const expiryTimers = new Map();
    function key(resource) {
        const value = normalizePasswordResource(resource);
        return value.type + ':' + value.id;
    }

    function create(resource, policy, authenticatedAt, onExpire) {
        const normalized = normalizePasswordResource(resource);
        const options = normalizePasswordSessionPolicy(policy);
        const built = buildPasswordSession(normalized, Number.isFinite(authenticatedAt) ? authenticatedAt : Date.now(), options);
        if (!built.valid) return built;
        const sessionKey = key(normalized);
        const existingTimer = expiryTimers.get(sessionKey);
        if (existingTimer) clearTimeout(existingTimer);
        sessions.set(sessionKey, {
            ...built.session,
            policy: options,
        });
        if (options.mode === 'timed') {
            const delay = Math.max(0, built.session.expiresAt - Date.now());
            const timer = setTimeout(() => {
                sessions.delete(sessionKey);
                expiryTimers.delete(sessionKey);
                if (typeof onExpire === 'function') {
                    try {
                        Promise.resolve(onExpire(normalized)).catch((error) => {
                            console.error('[passwordSessionManager] Session-expiry callback failed:', error);
                        });
                    } catch (error) {
                        console.error('[passwordSessionManager] Session-expiry callback failed:', error);
                    }
                }
            }, delay);
            expiryTimers.set(sessionKey, timer);
        }
        return { valid: true, session: { ...built.session, policy: options } };
    }

    function isValid(resource, policy, now) {
        const normalized = normalizePasswordResource(resource);
        const options = normalizePasswordSessionPolicy(policy);
        const session = sessions.get(key(normalized));
        if (!session) return false;
        const valid = isPasswordSessionValid(session, normalized, Number.isFinite(now) ? now : Date.now(), options);
        if (!valid) {
            sessions.delete(key(normalized));
            const timer = expiryTimers.get(key(normalized));
            if (timer) clearTimeout(timer);
            expiryTimers.delete(key(normalized));
        }
        return valid;
    }

    function clear(resource) {
        const sessionKey = key(resource);
        sessions.delete(sessionKey);
        const timer = expiryTimers.get(sessionKey);
        if (timer) clearTimeout(timer);
        expiryTimers.delete(sessionKey);
    }

    function clearAll() {
        sessions.clear();
        expiryTimers.forEach((timer) => clearTimeout(timer));
        expiryTimers.clear();
    }

    return Object.freeze({ create, isValid, clear, clearAll });
})();
