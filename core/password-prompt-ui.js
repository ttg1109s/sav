/**
 * core/password-prompt-ui.js — adapter UI tạm thời cho Password.
 * Tách prompt/alert khỏi Password Workflow; có thể thay bằng modal SAV mà không đổi nghiệp vụ.
 */
const passwordPromptUI = (() => {
    function parsePatternInput(raw, gridSize) {
        if (typeof raw !== 'string') return null;
        const parts = raw.trim().split(/[\\s,;]+/).filter(Boolean);
        if (parts.length < 4 || parts.some((part) => !/^\\d+$/.test(part))) return null;
        const nodes = parts.map((part) => Number(part) - 1);
        return validatePatternSecret(nodes, gridSize).valid ? nodes : null;
    }

    function requestSecret(credential) {
        const method = credential.method;
        const gridSize = credential.patternGridSize;
        const label = method === 'pin'
            ? t('password.prompt.pin')
            : method === 'pattern'
                ? tFormat('password.prompt.pattern', { max: gridSize * gridSize })
                : t('password.prompt.password');
        const raw = window.prompt(label);
        if (raw === null) return { status: 'cancelled' };
        const secret = method === 'pattern' ? parsePatternInput(raw, gridSize) : raw;
        if (secret === null) return { status: 'invalid', error: 'invalidSecret' };
        return { status: 'ok', secret };
    }

    function requestConfiguration() {
        const methodInput = window.prompt(t('password.prompt.method'), 'password');
        if (methodInput === null) return { status: 'cancelled' };
        const method = methodInput.trim().toLowerCase();
        if (!['password', 'pin', 'pattern'].includes(method)) return { status: 'invalid', error: 'invalidMethod' };

        let patternGridSize = null;
        if (method === 'pattern') {
            const gridInput = window.prompt(t('password.prompt.patternGridSize'), '3');
            if (gridInput === null) return { status: 'cancelled' };
            patternGridSize = Number(gridInput);
            if (![3, 9].includes(patternGridSize)) return { status: 'invalid', error: 'invalidPatternGridSize' };
        }

        const entered = requestSecret({ method, patternGridSize });
        if (entered.status !== 'ok') return entered;
        const confirmRaw = window.prompt(t('password.prompt.confirmSecret'));
        if (confirmRaw === null) return { status: 'cancelled' };
        const confirmed = method === 'pattern' ? parsePatternInput(confirmRaw, patternGridSize) : confirmRaw;
        if (confirmed === null) return { status: 'invalid', error: 'invalidSecret' };
        if (JSON.stringify(entered.secret) !== JSON.stringify(confirmed)) return { status: 'invalid', error: 'secretMismatch' };

        const policyInput = window.prompt(t('password.prompt.sessionPolicy'), 'until-close');
        if (policyInput === null) return { status: 'cancelled' };
        const mode = policyInput.trim().toLowerCase();
        if (!['until-close', 'timed', 'every-open'].includes(mode)) return { status: 'invalid', error: 'invalidSessionPolicy' };
        const sessionPolicy = { mode };
        if (mode === 'timed') {
            const minutesInput = window.prompt(t('password.prompt.sessionDuration'), '15');
            if (minutesInput === null) return { status: 'cancelled' };
            const minutes = Number(minutesInput);
            if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) return { status: 'invalid', error: 'invalidSessionDuration' };
            sessionPolicy.timeoutMs = Math.round(minutes * 60000);
        }
        return {
            status: 'ok',
            method,
            patternGridSize,
            secret: entered.secret,
            sessionPolicy: normalizePasswordSessionPolicy(sessionPolicy),
        };
    }

    async function showError(code, details) {
        const value = details || {};
        const keyByCode = {
            alreadyProtected: 'password.error.alreadyProtected',
            credentialMissing: 'password.error.credentialMissing',
            invalidSecret: 'password.error.invalidSecret',
            invalidMethod: 'password.error.invalidMethod',
            invalidPatternGridSize: 'password.error.invalidPatternGridSize',
            invalidSessionPolicy: 'password.error.invalidSessionPolicy',
            invalidSessionDuration: 'password.error.invalidSessionDuration',
            secretMismatch: 'password.error.secretMismatch',
            invalidSecretOrCredential: 'password.error.invalidSecretOrCredential',
        };
        if (code === 'verificationFailed') {
            await alertModal(tFormat('password.error.verificationFailed', { error: value.error || '' }));
            return;
        }
        if (code === 'credentialCreationFailed') {
            await alertModal(tFormat('password.error.credentialCreationFailed', { error: value.error || '' }));
            return;
        }
        if (code === 'invalidCredential') {
            await alertModal(tFormat('password.error.invalidCredential', { errors: value.errors || '' }));
            return;
        }
        if (code === 'saveFailed') {
            await alertModal(tFormat('password.error.saveFailed', { status: value.status || '' }));
            return;
        }
        if (code === 'removeFailed') {
            await alertModal(tFormat('password.error.removeFailed', { status: value.status || '' }));
            return;
        }
        const key = keyByCode[code];
        if (key) await alertModal(t(key));
    }

    async function showMessage(key) {
        await alertModal(t(key));
    }

    return Object.freeze({ requestSecret, requestConfiguration, showError, showMessage });
})();
