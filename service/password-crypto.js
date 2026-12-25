/**
 * service/password-crypto.js — Credential Engine cho Password Core.
 *
 * Chỉ xử lý mật mã ở client bằng Web Crypto:
 * - Sinh salt độc lập cho mỗi credential bằng crypto.getRandomValues().
 * - PBKDF2-HMAC-SHA-256, verifier 256 bit.
 * - Không lưu/ghi secret, không truy cập DB, appState, DOM hay Event Bus.
 * - Không có fallback hash tự viết hoặc thuật toán yếu khi Web Crypto không khả dụng.
 *
 * API:
 *   createPasswordVerifier({ method, secret, patternGridSize, kdf? })
 *   verifyPasswordSecret({ record, resource, secret })
 *
 * Kết quả chỉ chứa salt/verifier và metadata; caller phải đưa record qua
 * core/password.js rồi lưu qua `service/db.js` do Password Workflow điều phối.
 */
const PASSWORD_CRYPTO_DEFAULT_KDF = Object.freeze({
    name: 'PBKDF2',
    hash: 'SHA-256',
    iterations: 600000,
});
const PASSWORD_CRYPTO_SALT_BYTES = 16;
const PASSWORD_CRYPTO_VERIFIER_BYTES = 32;
const PASSWORD_CRYPTO_MAX_ITERATIONS = 2000000;

function _passwordCryptoResultError(code) {
    return { valid: false, authenticated: false, error: code };
}

function _passwordCryptoEnvironment() {
    if (typeof isSecureContext === 'boolean' && !isSecureContext) return 'insecureContext';
    if (typeof crypto === 'undefined' || !crypto.subtle || typeof crypto.getRandomValues !== 'function') {
        return 'webCryptoUnavailable';
    }
    if (typeof TextEncoder === 'undefined') return 'textEncoderUnavailable';
    return null;
}

function _passwordCryptoNormalizeKdf(kdf) {
    const value = kdf && typeof kdf === 'object' ? kdf : PASSWORD_CRYPTO_DEFAULT_KDF;
    if (value.name !== 'PBKDF2' || value.hash !== 'SHA-256'
        || !Number.isInteger(value.iterations)
        || value.iterations < PASSWORD_CRYPTO_DEFAULT_KDF.iterations
        || value.iterations > PASSWORD_CRYPTO_MAX_ITERATIONS) return null;
    return { name: 'PBKDF2', hash: 'SHA-256', iterations: value.iterations };
}

function _passwordCryptoNormalizeSecret(method, secret, patternGridSize) {
    if (method === 'password') {
        if (typeof secret !== 'string' || secret.trim().length === 0) return { valid: false, error: 'emptySecret' };
        if (secret.length < 8) return { valid: false, error: 'secretTooShort' };
        if (secret.length > 1024) return { valid: false, error: 'secretTooLong' };
        return { valid: true, value: secret };
    }
    if (method === 'pin') {
        if (typeof secret !== 'string' || !/^\d+$/.test(secret)) return { valid: false, error: 'pinMustContainDigitsOnly' };
        if (secret.length < 4) return { valid: false, error: 'pinTooShort' };
        if (secret.length > 64) return { valid: false, error: 'pinTooLong' };
        return { valid: true, value: secret };
    }
    if (method === 'pattern') {
        if (patternGridSize !== 3 && patternGridSize !== 9) return { valid: false, error: 'invalidPatternGridSize' };
        if (!Array.isArray(secret)) return { valid: false, error: 'patternMustBeArray' };
        const nodeCount = patternGridSize * patternGridSize;
        if (secret.length < 4) return { valid: false, error: 'patternTooShort' };
        if (secret.some((node) => !Number.isInteger(node) || node < 0 || node >= nodeCount)) {
            return { valid: false, error: 'patternNodeOutOfRange' };
        }
        if (new Set(secret).size !== secret.length) return { valid: false, error: 'patternContainsRepeatedNode' };
        return { valid: true, value: 'grid:' + patternGridSize + '|nodes:' + secret.join(',') };
    }
    return { valid: false, error: 'unsupportedCredentialMethod' };
}

function _passwordCryptoEncodeBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function _passwordCryptoDecodeBase64Url(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
    try {
        let base64 = value.replace(/-/g, '+').replace(/_/g, '/');
        while (base64.length % 4) base64 += '=';
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes;
    } catch (error) {
        return null;
    }
}

async function _passwordCryptoDerive(secret, salt, kdf) {
    const material = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(secret),
        'PBKDF2',
        false,
        ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits({
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt,
        iterations: kdf.iterations,
    }, material, PASSWORD_CRYPTO_VERIFIER_BYTES * 8);
    return new Uint8Array(bits);
}

/** Soạn verifier mới. Không trả lại secret và không tự lưu credential. */
async function createPasswordVerifier(input) {
    const value = input && typeof input === 'object' ? input : {};
    const normalized = _passwordCryptoNormalizeSecret(value.method, value.secret, value.patternGridSize);
    if (!normalized.valid) return _passwordCryptoResultError(normalized.error);
    const kdf = _passwordCryptoNormalizeKdf(value.kdf);
    if (!kdf) return _passwordCryptoResultError('unsupportedOrWeakKdf');
    const environmentError = _passwordCryptoEnvironment();
    if (environmentError) return _passwordCryptoResultError(environmentError);
    try {
        const salt = crypto.getRandomValues(new Uint8Array(PASSWORD_CRYPTO_SALT_BYTES));
        const verifier = await _passwordCryptoDerive(normalized.value, salt, kdf);
        return {
            valid: true,
            method: value.method,
            patternGridSize: value.method === 'pattern' ? value.patternGridSize : null,
            kdf,
            salt: _passwordCryptoEncodeBase64Url(salt),
            verifier: _passwordCryptoEncodeBase64Url(verifier),
        };
    } catch (error) {
        return _passwordCryptoResultError('credentialDerivationFailed');
    }
}

/**
 * Xác minh secret với record đã đọc từ Password Workflow/service DB.
 * Không tin record đầu vào: kiểm tra resource binding, version, method, KDF và độ dài salt/verifier.
 */
async function verifyPasswordSecret(input) {
    const value = input && typeof input === 'object' ? input : {};
    const record = value.record && typeof value.record === 'object' ? value.record : {};
    const expectedResource = value.resource && typeof value.resource === 'object' ? value.resource : {};
    const storedResource = record.resource && typeof record.resource === 'object' ? record.resource : {};
    const expectedType = typeof expectedResource.type === 'string' ? expectedResource.type.trim().toLowerCase() : '';
    const expectedId = typeof expectedResource.id === 'string' ? expectedResource.id.trim() : '';
    const storedType = typeof storedResource.type === 'string' ? storedResource.type.trim().toLowerCase() : '';
    const storedId = typeof storedResource.id === 'string' ? storedResource.id.trim() : '';
    if (record.schemaVersion !== 1) return _passwordCryptoResultError('unsupportedCredentialSchema');
    if (!['folder', 'playlist', 'app'].includes(storedType) || !storedId) return _passwordCryptoResultError('invalidCredentialResource');
    if (!expectedType || !expectedId || expectedType !== storedType || expectedId !== storedId) {
        return _passwordCryptoResultError('credentialResourceMismatch');
    }
    if (!['password', 'pin', 'pattern'].includes(record.method)) return _passwordCryptoResultError('unsupportedCredentialMethod');
    const normalized = _passwordCryptoNormalizeSecret(record.method, value.secret, record.patternGridSize);
    if (!normalized.valid) return _passwordCryptoResultError(normalized.error);
    if (!record.kdf || typeof record.kdf !== 'object') return _passwordCryptoResultError('unsupportedOrWeakKdf');
    const kdf = _passwordCryptoNormalizeKdf(record.kdf);
    if (!kdf) return _passwordCryptoResultError('unsupportedOrWeakKdf');
    const salt = _passwordCryptoDecodeBase64Url(record.salt);
    const expected = _passwordCryptoDecodeBase64Url(record.verifier);
    if (!salt || salt.length < PASSWORD_CRYPTO_SALT_BYTES) return _passwordCryptoResultError('invalidCredentialSalt');
    if (!expected || expected.length !== PASSWORD_CRYPTO_VERIFIER_BYTES) return _passwordCryptoResultError('invalidCredentialVerifier');
    const environmentError = _passwordCryptoEnvironment();
    if (environmentError) return _passwordCryptoResultError(environmentError);
    try {
        const actual = await _passwordCryptoDerive(normalized.value, salt, kdf);
        // So sánh toàn bộ byte và gộp sai khác độ dài; không dừng ở byte sai đầu tiên.
        let difference = actual.length ^ expected.length;
        const length = Math.max(actual.length, expected.length);
        for (let i = 0; i < length; i++) difference |= (actual[i] || 0) ^ (expected[i] || 0);
        return { valid: true, authenticated: difference === 0, error: null };
    } catch (error) {
        return _passwordCryptoResultError('credentialVerificationFailed');
    }
}
