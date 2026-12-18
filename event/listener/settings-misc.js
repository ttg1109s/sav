/**
 * event/listener/settings-misc.js — shortcut nổi Debug Console — TẤT CẢ listener TĨNH của cụm "settingsMisc" (debugConsole + appRecovery) — gộp
 * vì mỗi nhánh quá nhỏ để xứng đáng 1 listener riêng (xem ghi chú đầu router/settings-misc.js).
 *
 * QUY TẮC (ẩn dụ "người gửi thư"):
 *   - Listener KHÔNG biết, KHÔNG quan tâm nội dung nghiệp vụ.
 *   - "Địa chỉ nhà" (msg.router) LUÔN là 'settingsMisc' cho mọi listener trong file này.
 *   - Dùng biến DOM có sẵn từ dom-refs.js, KHÔNG tự document.getElementById.
 * Nút trong màn Troubleshooting/Debug console dựng động gửi msg qua core/app-settings-ui.js / core/settings-misc-ui.js.
 *
 * NẠP SAU CÙNG (sau bus, core, workflow, router, VÀ SAU dom-refs.js).
 */

// Nút mở Debug Console khẩn cấp hiển thị toàn cục; Listener chỉ chuyển tiếp ý định qua Event Bus.
if (typeof btnDebugEmergency !== 'undefined' && btnDebugEmergency) {
    btnDebugEmergency.addEventListener('click', () => {
        eventBus.send({ router: 'settingsMisc', type: 'settingsMisc.debugConsole.forceOpen.click', payload: {} });
    });
}

// Nút X của Debug Console mở cưỡng chế (header mang `data-debug-force-close`). Ủy quyền 1 lần trên genericDrawerHeader
// (TĨNH, core/dom-refs.js); Drawer khác không có attribute này -> bỏ qua.
if (genericDrawerHeader) {
    genericDrawerHeader.addEventListener('click', (e) => {
        if (!(e.target.closest && e.target.closest('[data-debug-force-close]'))) return;
        eventBus.send({ router: 'settingsMisc', type: 'settingsMisc.debugConsole.forceClose.click', payload: {} });
    });
}

// ===================== appRecovery =====================

if (typeof btnRestartApp !== 'undefined' && btnRestartApp) {
    btnRestartApp.addEventListener('click', () => {
        eventBus.send({ router: 'settingsMisc', type: 'settingsMisc.restartApp.click', payload: {} });
    });
}

