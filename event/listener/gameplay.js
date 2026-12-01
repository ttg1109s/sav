/**
 * event/listener/gameplay.js — TẤT CẢ listener của cụm "gameplay" (Game Mode). NẠP SAU CÙNG (sau bus,
 * router/gameplay.js, VÀ SAU dom-refs.js) — cùng quy ước mọi listener khác.
 *
 * `#gameplay-tap-surface` dùng `touchstart` (KHÔNG đợi `touchend`) — phản hồi tức thời đúng bản chất 1 rhythm game,
 * cùng khuôn `#visualizer-gesture-surface` (event/listener/visualizer-gesture.js). Gửi kèm toạ độ chạm PX THẬT (quy
 * đổi theo bounding box của tap-surface, khớp hệ toạ độ canvas) — workflowGameplay.handleTap() so với vị trí từng note.
 *
 * `#btn-gameplay-exit` — nút thoát CỐ ĐỊNH (đúng vị trí #btn-open-control-center), lo phase 'playing'/'countdown'.
 * Phase 'ready'/'ended' có nút riêng trong modalChoice() (gọi thẳng method Workflow).
 */

if (gameplayRawInputSurface) {
    gameplayRawInputSurface.addEventListener('pointerdown', (event) => {
        if (event.target.closest('#btn-gameplay-exit')) return;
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

if (btnGameplayExit) {
    btnGameplayExit.addEventListener('click', () => {
        eventBus.send({ router: 'gameplay', type: 'gameplay.exit.click', payload: {} });
    });
}

// Shared raw input capture: mode Workflow owns all interpretation.
    gameplayRawInputSurface.addEventListener('pointerdown', (event) => {
        if (event.target.closest('#btn-gameplay-exit')) return;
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
    gameplayRawInputSurface.addEventListener('pointerup', () => {
        eventBus.send({ router: 'gameplay', type: 'gameplay.rawInput', payload: { type: 'pointerup' } });
    });
    gameplayRawInputSurface.addEventListener('pointercancel', () => {
        eventBus.send({ router: 'gameplay', type: 'gameplay.rawInput', payload: { type: 'pointercancel' } });
    });
    gameplayRawInputSurface.addEventListener('keydown', (event) => {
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
}

