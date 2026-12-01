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

if (gameplayTapSurface) {
    gameplayTapSurface.addEventListener('touchstart', (e) => {
        const touch = e.changedTouches && e.changedTouches[0];
        if (!touch) return;
        const rect = gameplayTapSurface.getBoundingClientRect();
        const x = touch.clientX - rect.left; // px thật — khớp hệ toạ độ canvas
        const y = touch.clientY - rect.top;
        eventBus.send({ router: 'gameplay', type: 'gameplay.tap.press', payload: { x, y } });
    }, { passive: true });
}

if (btnGameplayExit) {
    btnGameplayExit.addEventListener('click', () => {
        eventBus.send({ router: 'gameplay', type: 'gameplay.exit.click', payload: {} });
    });
}

// Shared raw input capture: Arrow semantics stay in the active mode Workflow.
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

// Lưới pitch→ô của Game phải khớp kích thước thật của `#gameplay-layer`, kể cả lúc layer chuyển từ ẩn (0×0, đang ở
// Playlist) sang hiện — `window.resize` không bắn khi chỉ đổi `display`, nên theo dõi chính layer
// (xem workflowGameplay.handleLayoutResize()).
if (gameplayLayer) {
    new ResizeObserver(() => {
        eventBus.send({ router: 'gameplay', type: 'gameplay.layer.resize', payload: {} });
    }).observe(gameplayLayer);
}
