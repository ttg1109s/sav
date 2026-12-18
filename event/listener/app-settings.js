/**
 * event/listener/app-settings.js — listener tĩnh thuộc miền appSettings.
 * Shortcut Debug Console nằm cố định trong index.html; Listener chỉ gửi message, không xử lý nghiệp vụ.
 *
 * NẠP SAU: event/bus.js, core/dom-refs.js, event/workflow/app-settings.js, event/router/app-settings.js.
 */
if (btnEmergencyDebug) {
    btnEmergencyDebug.addEventListener('click', () => {
        eventBus.send({ router: 'appSettings', type: 'appSettings.debugConsoleShortcut.open', payload: {} });
    });
}
