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
    if (typeof secret !== 'string' || secret.trim().length === 0) errors.push('emptySecret');
    if (typeof secret === 'string' && secret.length > 0 && secret.length < 8) errors.push('secretTooShort');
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
    const resource = value.resource && typeof value.resource === 'object' ? value.resource : {};
    const resourceType = typeof resource.type === 'string' ? resource.type.trim().toLowerCase() : '';
    const resourceId = typeof resource.id === 'string' ? resource.id.trim() : '';
    const kdf = value.kdf || PASSWORD_CORE_KDF;
    const kdfValid = kdf.name === PASSWORD_CORE_KDF.name && kdf.hash === PASSWORD_CORE_KDF.hash
        && Number.isInteger(kdf.iterations) && kdf.iterations >= PASSWORD_CORE_KDF.iterations && kdf.iterations <= 2000000;
    const errors = [];
    if (!PASSWORD_CORE_RESOURCE_TYPES.includes(resourceType)) errors.push('invalidResourceType');
    if (!resourceId) errors.push('missingResourceId');
    if (!kdfValid) errors.push('unsupportedOrWeakKdf');
    if (!PASSWORD_CORE_METHODS.includes(value.method)) errors.push('unsupportedCredentialMethod');
    if (typeof value.salt !== 'string' || value.salt.length < 22) errors.push('invalidSalt');
    if (typeof value.verifier !== 'string' || value.verifier.length < 43) errors.push('invalidVerifier');
    if (!Number.isFinite(value.createdAt) || value.createdAt < 0) errors.push('invalidCreatedAt');
    const patternGridSize = value.method === 'pattern' ? value.patternGridSize : null;
    if (value.method === 'pattern' && !PASSWORD_CORE_PATTERN_GRID_SIZES.includes(patternGridSize)) errors.push('invalidPatternGridSize');
    if (errors.length) return { valid: false, errors, record: null };
    return {
        valid: true,
        errors: [],
        record: {
            schemaVersion: PASSWORD_CORE_SCHEMA_VERSION,
            resource: { type: resourceType, id: resourceId },
            method: value.method,
            patternGridSize,
            kdf: { name: kdf.name, hash: kdf.hash, iterations: kdf.iterations },
            salt: value.salt,
            verifier: value.verifier,
            createdAt: value.createdAt,
        },
    };
}

/** Pure — xác thực cấu trúc credential record đã đọc từ Password Store; không xác minh secret. */
function validatePasswordCredentialRecord(record) {
    const value = record && typeof record === 'object' ? record : {};
    const resource = value.resource && typeof value.resource === 'object' ? value.resource : {};
    const kdf = value.kdf && typeof value.kdf === 'object' ? value.kdf : {};
    const resourceType = typeof resource.type === 'string' ? resource.type.trim().toLowerCase() : '';
    const resourceId = typeof resource.id === 'string' ? resource.id.trim() : '';
    const errors = [];
    if (value.schemaVersion !== PASSWORD_CORE_SCHEMA_VERSION) errors.push('unsupportedCredentialSchema');
    if (!PASSWORD_CORE_RESOURCE_TYPES.includes(resourceType)) errors.push('invalidResourceType');
    if (!resourceId) errors.push('missingResourceId');
    if (!PASSWORD_CORE_METHODS.includes(value.method)) errors.push('unsupportedCredentialMethod');
    if (kdf.name !== PASSWORD_CORE_KDF.name || kdf.hash !== PASSWORD_CORE_KDF.hash
        || !Number.isInteger(kdf.iterations) || kdf.iterations < PASSWORD_CORE_KDF.iterations || kdf.iterations > 2000000) errors.push('unsupportedOrWeakKdf');
    if (typeof value.salt !== 'string' || value.salt.length < 16) errors.push('invalidSalt');
    if (typeof value.verifier !== 'string' || value.verifier.length < 32) errors.push('invalidVerifier');
    if (!Number.isFinite(value.createdAt) || value.createdAt < 0) errors.push('invalidCreatedAt');
    const patternGridSize = value.method === 'pattern' ? value.patternGridSize : null;
    if (value.method === 'pattern' && !PASSWORD_CORE_PATTERN_GRID_SIZES.includes(patternGridSize)) errors.push('invalidPatternGridSize');
    if (errors.length) return { valid: false, errors, record: null };
    return {
        valid: true,
        errors: [],
        record: {
            schemaVersion: PASSWORD_CORE_SCHEMA_VERSION,
            resource: { type: resourceType, id: resourceId },
            method: value.method,
            patternGridSize,
            kdf: { name: kdf.name, hash: kdf.hash, iterations: kdf.iterations },
            salt: value.salt,
            verifier: value.verifier,
            createdAt: value.createdAt,
        },
    };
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
    const input = resource && typeof resource === 'object' ? resource : {};
    const target = {
        type: typeof input.type === 'string' ? input.type.trim().toLowerCase() : '',
        id: typeof input.id === 'string' ? input.id.trim() : '',
    };
    const current = session && typeof session === 'object' ? session : {};
    const options = policy && typeof policy === 'object' ? policy : {};
    const mode = PASSWORD_CORE_SESSION_MODES.includes(options.mode) ? options.mode : 'until-close';
    if (mode === 'every-open') return false;
    if (current.resourceType !== target.type || current.resourceId !== target.id) return false;
    if (!Number.isFinite(current.authenticatedAt) || !Number.isFinite(now) || now < current.authenticatedAt) return false;
    if (mode === 'until-close') return current.expiresAt == null;
    return Number.isFinite(current.expiresAt) && current.expiresAt > now;
}

/** Pure — quyết định có cần xác thực trước khi truy cập resource. */
function evaluatePasswordAccess(input) {
    const value = input && typeof input === 'object' ? input : {};
    if (value.protected !== true) return { allowed: true, requiresAuthentication: false, reason: 'notProtected' };
    const resource = value.resource && typeof value.resource === 'object' ? value.resource : {};
    const type = typeof resource.type === 'string' ? resource.type.trim().toLowerCase() : '';
    const id = typeof resource.id === 'string' ? resource.id.trim() : '';
    if (!PASSWORD_CORE_RESOURCE_TYPES.includes(type) || !id) return { allowed: false, requiresAuthentication: true, reason: 'invalidResource' };
    const session = value.session && typeof value.session === 'object' ? value.session : {};
    const policy = value.policy && typeof value.policy === 'object' ? value.policy : {};
    const mode = PASSWORD_CORE_SESSION_MODES.includes(policy.mode) ? policy.mode : 'until-close';
    const sessionMatches = mode !== 'every-open' && session.resourceType === type && session.resourceId === id
        && Number.isFinite(session.authenticatedAt) && Number.isFinite(value.now) && value.now >= session.authenticatedAt
        && (mode === 'until-close' ? session.expiresAt == null : Number.isFinite(session.expiresAt) && session.expiresAt > value.now);
    if (sessionMatches) {
        return { allowed: true, requiresAuthentication: false, reason: 'validSession' };
    }
    return { allowed: false, requiresAuthentication: true, reason: 'authenticationRequired' };
}

/** Pure — tạo session record sau khi xác thực thành công; caller chịu trách nhiệm giữ session trong RAM. */
function buildPasswordSession(resource, authenticatedAt, policy) {
    const value = resource && typeof resource === 'object' ? resource : {};
    const type = typeof value.type === 'string' ? value.type.trim().toLowerCase() : '';
    const id = typeof value.id === 'string' ? value.id.trim() : '';
    const options = policy && typeof policy === 'object' ? policy : {};
    const mode = PASSWORD_CORE_SESSION_MODES.includes(options.mode) ? options.mode : 'until-close';
    const timeoutMs = Number.isFinite(options.timeoutMs) ? Math.min(86400000, Math.max(60000, Math.floor(options.timeoutMs))) : 15 * 60 * 1000;
    if (!PASSWORD_CORE_RESOURCE_TYPES.includes(type) || !id || !Number.isFinite(authenticatedAt) || authenticatedAt < 0 || mode === 'every-open') {
        return { valid: false, errors: ['invalidSessionInput'], session: null };
    }
    return {
        valid: true,
        errors: [],
        session: {
            resourceType: type,
            resourceId: id,
            authenticatedAt,
            expiresAt: mode === 'timed' ? authenticatedAt + timeoutMs : null,
        },
    };
}
