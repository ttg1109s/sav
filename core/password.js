/**
 * core/password.js — pure domain primitives for credential and access-policy rules.
 *
 * PHASE 1 FOUNDATION ONLY:
 * - No UI, DOM, eventBus, Workflow, appState, IndexedDB, localStorage, timers or WebCrypto.
 * - Every function is deterministic and side-effect free; callers provide time and all data.
 * - Credential hashing/random salt generation and persistence belong to later service/Workflow layers.
 *
 * Credential record (persisted later by Password Store):
 * {
 *   schemaVersion: 1,
 *   resource: { type: 'folder'|'playlist'|'app', id: string },
 *   method: 'password'|'pin'|'pattern',
 *   patternGridSize: 3|9|null,
 *   kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000 },
 *   salt: string, verifier: string, createdAt: number
 * }
 */

const PASSWORD_CORE_SCHEMA_VERSION = 1;
const PASSWORD_CORE_KDF = Object.freeze({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000 });
const PASSWORD_CORE_METHODS = Object.freeze(['password', 'pin', 'pattern']);
const PASSWORD_CORE_RESOURCE_TYPES = Object.freeze(['folder', 'playlist', 'app']);
const PASSWORD_CORE_SESSION_MODES = Object.freeze(['until-close', 'timed', 'every-open']);
const PASSWORD_CORE_PATTERN_GRID_SIZES = Object.freeze([3, 9]);

/** Pure — chuẩn hoá định danh tài nguyên; không dùng tên hiển thị làm ID. */
function normalizePasswordResource(resource) {
    const value = resource && typeof resource === 'object' ? resource : {};
    const type = typeof value.type === 'string' ? value.type.trim().toLowerCase() : '';
    const id = typeof value.id === 'string' ? value.id.trim() : '';
    return { type, id };
}

/** Pure — kiểm tra định danh resource có được Password Core hỗ trợ không. */
function validatePasswordResource(resource) {
    const normalized = normalizePasswordResource(resource);
    const errors = [];
    if (!PASSWORD_CORE_RESOURCE_TYPES.includes(normalized.type)) errors.push('invalidResourceType');
    if (!normalized.id) errors.push('missingResourceId');
    return { valid: errors.length === 0, errors, resource: normalized };
}

/** Pure — password giữ nguyên ký tự người dùng nhập; chỉ từ chối rỗng/toàn khoảng trắng và quá dài. */
function validatePasswordSecret(secret) {
    const errors = [];
    if (typeof secret !== 'string' || secret.length === 0 || secret.trim().length === 0) errors.push('emptySecret');
    if (typeof secret === 'string' && secret.length > 1024) errors.push('secretTooLong');
    return { valid: errors.length === 0, errors };
}

/** Pure — PIN chỉ gồm chữ số ASCII, không fixed length; mặc định 4–64 chữ số. */
function validatePinSecret(secret, limits) {
    const opts = limits || {};
    const minLength = Number.isInteger(opts.minLength) ? opts.minLength : 4;
    const maxLength = Number.isInteger(opts.maxLength) ? opts.maxLength : 64;
    const errors = [];
    if (typeof secret !== 'string' || !/^\d+$/.test(secret)) errors.push('pinMustContainDigitsOnly');
    if (typeof secret === 'string' && secret.length < minLength) errors.push('pinTooShort');
    if (typeof secret === 'string' && secret.length > maxLength) errors.push('pinTooLong');
    return { valid: errors.length === 0, errors, minLength, maxLength };
}

/** Pure — pattern là chuỗi node index theo thứ tự chạm; không tự nội suy các node bị lướt qua. */
function validatePatternSecret(nodes, gridSize) {
    const errors = [];
    if (!PASSWORD_CORE_PATTERN_GRID_SIZES.includes(gridSize)) errors.push('invalidPatternGridSize');
    if (!Array.isArray(nodes)) errors.push('patternMustBeArray');
    const list = Array.isArray(nodes) ? nodes : [];
    const nodeCount = PASSWORD_CORE_PATTERN_GRID_SIZES.includes(gridSize) ? gridSize * gridSize : 0;
    if (list.length < 4) errors.push('patternTooShort');
    if (list.some((node) => !Number.isInteger(node) || node < 0 || node >= nodeCount)) errors.push('patternNodeOutOfRange');
    if (new Set(list).size !== list.length) errors.push('patternContainsRepeatedNode');
    return { valid: errors.length === 0, errors, gridSize };
}

/** Pure — kiểm tra secret theo method; patternGridSize chỉ có ý nghĩa với pattern. */
function validatePasswordSecretByMethod(method, secret, options) {
    if (method === 'password') return validatePasswordSecret(secret);
    if (method === 'pin') return validatePinSecret(secret, options);
    if (method === 'pattern') {
        const value = secret && typeof secret === 'object' ? secret : {};
        return validatePatternSecret(value.nodes, value.gridSize);
    }
    return { valid: false, errors: ['unsupportedCredentialMethod'] };
}

/** Pure — serialize pattern ổn định để tầng Credential Engine dẫn xuất verifier. */
function serializePatternSecret(nodes, gridSize) {
    const result = validatePatternSecret(nodes, gridSize);
    if (!result.valid) return { valid: false, errors: result.errors, value: null };
    return { valid: true, errors: [], value: `grid:${gridSize}|nodes:${nodes.join(',')}` };
}

/** Pure — kiểm tra cấu hình KDF; không thực hiện dẫn xuất khoá. */
function validatePasswordKdf(kdf) {
    const value = kdf && typeof kdf === 'object' ? kdf : {};
    const valid = value.name === PASSWORD_CORE_KDF.name
        && value.hash === PASSWORD_CORE_KDF.hash
        && Number.isInteger(value.iterations)
        && value.iterations >= PASSWORD_CORE_KDF.iterations
        && value.iterations <= 2000000;
    return {
        valid,
        errors: valid ? [] : ['unsupportedOrWeakKdf'],
        normalized: { name: value.name || '', hash: value.hash || '', iterations: Number.isInteger(value.iterations) ? value.iterations : 0 },
    };
}

/** Pure — dựng metadata credential từ salt/verifier đã được Credential Engine tạo; không chứa secret gốc. */
function buildPasswordCredentialRecord(input) {
    const value = input && typeof input === 'object' ? input : {};
    const resourceResult = validatePasswordResource(value.resource);
    const kdfResult = validatePasswordKdf(value.kdf || PASSWORD_CORE_KDF);
    const methodValid = PASSWORD_CORE_METHODS.includes(value.method);
    const saltValid = typeof value.salt === 'string' && value.salt.length >= 16;
    const verifierValid = typeof value.verifier === 'string' && value.verifier.length >= 32;
    const createdAtValid = Number.isFinite(value.createdAt) && value.createdAt >= 0;
    const errors = [
        ...resourceResult.errors,
        ...kdfResult.errors,
        ...(!methodValid ? ['unsupportedCredentialMethod'] : []),
        ...(!saltValid ? ['invalidSalt'] : []),
        ...(!verifierValid ? ['invalidVerifier'] : []),
        ...(!createdAtValid ? ['invalidCreatedAt'] : []),
    ];
    const patternGridSize = value.method === 'pattern' ? value.patternGridSize : null;
    if (value.method === 'pattern' && !PASSWORD_CORE_PATTERN_GRID_SIZES.includes(patternGridSize)) errors.push('invalidPatternGridSize');
    if (errors.length) return { valid: false, errors, record: null };
    return {
        valid: true,
        errors: [],
        record: {
            schemaVersion: PASSWORD_CORE_SCHEMA_VERSION,
            resource: resourceResult.resource,
            method: value.method,
            patternGridSize,
            kdf: kdfResult.normalized,
            salt: value.salt,
            verifier: value.verifier,
            createdAt: value.createdAt,
        },
    };
}

/** Pure — xác thực cấu trúc credential record đã đọc từ Password Store; không xác minh secret. */
function validatePasswordCredentialRecord(record) {
    const value = record && typeof record === 'object' ? record : {};
    const built = buildPasswordCredentialRecord(value);
    const errors = [...built.errors];
    if (value.schemaVersion !== PASSWORD_CORE_SCHEMA_VERSION) errors.push('unsupportedCredentialSchema');
    return { valid: errors.length === 0, errors, record: errors.length ? null : built.record };
}

/** Pure — tạo snapshot các cờ Folder trước khi bật bảo vệ; dùng để khôi phục chính xác khi tắt bảo vệ. */
function buildProtectedFolderState(folderRecord) {
    const folder = folderRecord && typeof folderRecord === 'object' ? folderRecord : {};
    return {
        protectionSnapshot: {
            excludeFromMainPlaylist: folder.excludeFromMainPlaylist === true,
            isReadOnly: folder.isReadOnly === true,
        },
        patch: { excludeFromMainPlaylist: true, isReadOnly: true },
    };
}

/** Pure — tạo patch khôi phục cờ Folder từ snapshot đã lưu khi gỡ Password. */
function buildUnprotectedFolderPatch(protectionSnapshot) {
    const snapshot = protectionSnapshot && typeof protectionSnapshot === 'object' ? protectionSnapshot : {};
    return {
        excludeFromMainPlaylist: snapshot.excludeFromMainPlaylist === true,
        isReadOnly: snapshot.isReadOnly === true,
    };
}

/** Pure — chuẩn hoá session policy; timeout chỉ áp dụng cho mode timed. */
function normalizePasswordSessionPolicy(policy) {
    const value = policy && typeof policy === 'object' ? policy : {};
    const mode = PASSWORD_CORE_SESSION_MODES.includes(value.mode) ? value.mode : 'until-close';
    const timeoutMs = Number.isFinite(value.timeoutMs) ? Math.min(86400000, Math.max(60000, Math.floor(value.timeoutMs))) : 15 * 60 * 1000;
    return { mode, timeoutMs: mode === 'timed' ? timeoutMs : null };
}

/** Pure — xác định session có quyền mở đúng resource không; session luôn gắn resource type + ID. */
function isPasswordSessionValid(session, resource, now, policy) {
    const target = normalizePasswordResource(resource);
    const current = session && typeof session === 'object' ? session : {};
    const rule = normalizePasswordSessionPolicy(policy);
    if (rule.mode === 'every-open') return false;
    if (current.resourceType !== target.type || current.resourceId !== target.id) return false;
    if (!Number.isFinite(current.authenticatedAt) || !Number.isFinite(now) || now < current.authenticatedAt) return false;
    if (rule.mode === 'until-close') return current.expiresAt == null;
    return Number.isFinite(current.expiresAt) && current.expiresAt > now;
}

/** Pure — quyết định có cần xác thực trước khi truy cập resource. */
function evaluatePasswordAccess(input) {
    const value = input && typeof input === 'object' ? input : {};
    if (value.protected !== true) return { allowed: true, requiresAuthentication: false, reason: 'notProtected' };
    const resourceResult = validatePasswordResource(value.resource);
    if (!resourceResult.valid) return { allowed: false, requiresAuthentication: true, reason: 'invalidResource' };
    if (isPasswordSessionValid(value.session, resourceResult.resource, value.now, value.policy)) {
        return { allowed: true, requiresAuthentication: false, reason: 'validSession' };
    }
    return { allowed: false, requiresAuthentication: true, reason: 'authenticationRequired' };
}

/** Pure — tạo session record sau khi xác thực thành công; caller chịu trách nhiệm giữ session trong RAM. */
function buildPasswordSession(resource, authenticatedAt, policy) {
    const resourceResult = validatePasswordResource(resource);
    const rule = normalizePasswordSessionPolicy(policy);
    if (!resourceResult.valid || !Number.isFinite(authenticatedAt) || authenticatedAt < 0 || rule.mode === 'every-open') {
        return { valid: false, errors: ['invalidSessionInput'], session: null };
    }
    return {
        valid: true,
        errors: [],
        session: {
            resourceType: resourceResult.resource.type,
            resourceId: resourceResult.resource.id,
            authenticatedAt,
            expiresAt: rule.mode === 'timed' ? authenticatedAt + rule.timeoutMs : null,
        },
    };
}
