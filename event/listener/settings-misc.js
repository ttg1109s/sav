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

// Shortcut nổi mở thẳng màn Debug Console. Listener chỉ phát message; Router/Workflow xử lý toàn bộ nghiệp vụ.
if (btnEmergencyDebug) {
    btnEmergencyDebug.addEventListener('click', () => {
        eventBus.send({ router: 'appSettings', type: 'appSettings.debugConsoleShortcut.open', payload: {} });
    });
}

// ===================== appRecovery =====================

if (typeof btnRestartApp !== 'undefined' && btnRestartApp) {
    btnRestartApp.addEventListener('click', () => {
        eventBus.send({ router: 'settingsMisc', type: 'settingsMisc.restartApp.click', payload: {} });
    });
}

