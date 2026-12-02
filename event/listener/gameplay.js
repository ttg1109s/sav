/**
 * event/listener/gameplay.js — TẤT CẢ listener của cụm "gameplay" (Game Mode). NẠP SAU CÙNG (sau bus,
 * router/gameplay.js, VÀ SAU dom-refs.js) — cùng quy ước mọi listener khác.
 *
 * `#gameplay-raw-input-surface` chỉ thu raw Pointer/Keyboard events rồi gửi EventBus; Router chuyển cho runtime, mode
 * Workflow tự diễn giải tọa độ/hướng và gọi gameplay logic của chính mode.
 *
 * `#btn-gameplay-exit` — nút thoát CỐ ĐỊNH (đúng vị trí #btn-open-control-center), lo phase 'playing'/'countdown'.
 * Phase 'ready'/'ended' có nút riêng trong modalChoice() (gọi thẳng method Workflow).
 */


if (btnGameplayExit) {
    btnGameplayExit.addEventListener('click', () => {
        eventBus.send({ router: 'gameplay', type: 'gameplay.exit.click', payload: {} });
    });
}

if (gameplayRawInputSurface) {
    gameplayRawInputSurface.addEventListener('pointerdown', (event) => {
        if (event.target.closest('#btn-gameplay-exit')) return;
        gameplayRawInputSurface.focus({ preventScroll: true });
        if (gameplayRawInputSurface.setPointerCapture) gameplayRawInputSurface.setPointerCapture(event.pointerId);
        const rect = gameplayRawInputSurface.getBoundingClientRect();
        eventBus.send({
            router: 'gameplay',
            type: 'gameplay.rawInput',
            payload: {
                type: 'pointerdown',
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
                pointerType: event.pointerType,
                button: event.button,
                buttons: event.buttons,
                clientX: event.clientX,
                clientY: event.clientY,
            },
        });
    });
    gameplayRawInputSurface.addEventListener('pointerup', (event) => {
        if (gameplayRawInputSurface.hasPointerCapture && gameplayRawInputSurface.hasPointerCapture(event.pointerId)) {
            gameplayRawInputSurface.releasePointerCapture(event.pointerId);
        }
        const rect = gameplayRawInputSurface.getBoundingClientRect();
        eventBus.send({
            router: 'gameplay',
            type: 'gameplay.rawInput',
            payload: {
                type: 'pointerup',
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
                pointerType: event.pointerType,
                button: event.button,
                buttons: event.buttons,
                clientX: event.clientX,
                clientY: event.clientY,
            },
        });
    });
    gameplayRawInputSurface.addEventListener('pointercancel', (event) => {
        if (gameplayRawInputSurface.hasPointerCapture && gameplayRawInputSurface.hasPointerCapture(event.pointerId)) {
            gameplayRawInputSurface.releasePointerCapture(event.pointerId);
        }
        const rect = gameplayRawInputSurface.getBoundingClientRect();
        eventBus.send({
            router: 'gameplay',
            type: 'gameplay.rawInput',
            payload: {
                type: 'pointercancel',
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
                pointerType: event.pointerType,
                clientX: event.clientX,
                clientY: event.clientY,
            },
        });
    });
    gameplayRawInputSurface.addEventListener('keydown', (event) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) event.preventDefault();
        eventBus.send({
            router: 'gameplay',
            type: 'gameplay.rawInput',
            payload: {
                type: 'keydown',
                key: event.key,
                code: event.code,
                repeat: event.repeat,
                altKey: event.altKey,
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                shiftKey: event.shiftKey,
            },
        });
    });
    gameplayRawInputSurface.addEventListener('keyup', (event) => {
        eventBus.send({
            router: 'gameplay',
            type: 'gameplay.rawInput',
            payload: { type: 'keyup', key: event.key, code: event.code },
        });
    });
}

// A keyup may be lost when the browser window loses focus (app switch / tab switch).
window.addEventListener('blur', () => {
    eventBus.send({ router: 'gameplay', type: 'gameplay.rawInput', payload: { type: 'blur' } });
});