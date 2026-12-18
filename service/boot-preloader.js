/**
 * service/boot-preloader.js — phần CHẠY SỚM của Preloader (index.html). Nạp ĐỒNG BỘ trong <head>, trước mọi file khác:
 * script <head> chạy xong trình duyệt mới vẽ khung đầu tiên, nên nền theo theme có sẵn ngay — không chớp nền trắng.
 *
 * Lúc này <body> và #app-preloader CHƯA tồn tại -> chỉ gắn class + biến CSS lên <html>; CSS của Preloader (khối <style>
 * đầu <body>) tự áp theo đó:
 *   - `app-preloader-dark`     — theme dark hoặc morphin.
 *   - `app-preloader-morphin`  — morphin; nền lấy từ `--app-preloader-bg`.
 *   - `app-boot-statusbar`     — morphin có màu status bar; <body> tô `--app-boot-statusbar` tới lần
 *                                applyStatusBarColor() đầu tiên (core/ui-theme/status-bar-color.js — hàm đó gỡ class này).
 *                                CHỈ <body>, không <html> (lý do: xem docstring hàm đó).
 * Theme đọc qua localStorage (`uiThemeName`, `uiThemeBoot` — bản sao do event/workflow/ui-theme.js ghi) vì IndexedDB bất
 * đồng bộ. localStorage bị chặn (Private Mode) -> giữ Light.
 *
 * Ẩn Preloader = class `app-preloader-hidden` trên <html> (CSS lo fade + visibility, không gỡ phần tử). Đường chính:
 * event/workflow/app-boot.js gọi hideAppPreloader() (core/loading-shield-util.js) khi Playlist dựng xong.
 *
 * NGOẠI LỆ ĐÃ DUYỆT (Giang, 07/10/2026): file khởi động chạy trước toàn bộ kiến trúc (chưa có eventBus/taskManager),
 * nên được đọc localStorage và dùng `setTimeout` thô cho LƯỚI AN TOÀN 10 giây — boot lỗi giữa chừng thì Preloader vẫn tự
 * ẩn, không kẹt màn hình. Lưới này phải độc lập với mọi file nạp sau, đúng lý do nó tồn tại.
 */
(function () {
    var rootEl = document.documentElement;
    try {
        var savedUiTheme = localStorage.getItem('uiThemeName');
        if (savedUiTheme === 'dark' || savedUiTheme === 'morphin') rootEl.classList.add('app-preloader-dark');
        if (savedUiTheme === 'morphin') {
            rootEl.classList.add('app-preloader-morphin');
            var bootBackdrop = null;
            try { bootBackdrop = JSON.parse(localStorage.getItem('uiThemeBoot') || 'null'); } catch (e2) { bootBackdrop = null; }
            var preloaderBg = (bootBackdrop && typeof bootBackdrop.preloaderBg === 'string' && bootBackdrop.preloaderBg) || '#0f172a'; // slate-900 = appBaseBg của Morphin
            rootEl.style.setProperty('--app-preloader-bg', preloaderBg);
            var statusBar = bootBackdrop && typeof bootBackdrop.statusBar === 'string' ? bootBackdrop.statusBar : '';
            if (statusBar) {
                rootEl.style.setProperty('--app-boot-statusbar', statusBar);
                rootEl.classList.add('app-boot-statusbar');
                var themeColorMetas = document.querySelectorAll('meta[name="theme-color"]');
                for (var i = 0; i < themeColorMetas.length; i++) themeColorMetas[i].setAttribute('content', statusBar);
            }
        }
    } catch (e) { /* localStorage bị chặn — giữ Light mặc định */ }

    // Early boot diagnostics: chạy trước Debug Console và mọi script app.
    // Giữ lỗi thật (message/stack/source/line) trong RAM cho Debug Console nhận khi nó được nạp.
    var earlyDiagnostics = window.__appBootDiagnostics || (window.__appBootDiagnostics = []);
    function formatEarlyError(label, error, extra) {
        var detail = label + ': ';
        if (error && error.stack) detail += error.stack;
        else if (error && error.message) detail += error.name ? error.name + ': ' + error.message : error.message;
        else detail += String(error);
        if (extra) detail += '\n' + extra;
        return detail;
    }
    window.__captureAppBootDiagnostic = function (label, error, extra) {
        var text = formatEarlyError(label, error, extra);
        if (window.__appBootDebugReady && console && console.error) {
            console.error(text);
        } else {
            earlyDiagnostics.push({ level: 'error', text: text, time: Date.now() });
            if (earlyDiagnostics.length > 100) earlyDiagnostics.shift();
        }
        window.__appBootLastDiagnostic = text;
        return text;
    };
    window.addEventListener('error', function (event) {
        if (event.error && event.error.__appBootLogged) return;
        var extra = event.filename ? event.filename + ':' + (event.lineno || 0) + ':' + (event.colno || 0) : '';
        if (event.target && event.target.tagName === 'SCRIPT' && event.target.src) {
            window.__appBootFailedScripts = window.__appBootFailedScripts || [];
            if (window.__appBootFailedScripts.indexOf(event.target.src) < 0) window.__appBootFailedScripts.push(event.target.src);
            extra = (extra ? extra + '\\n' : '') + 'Script resource failed: ' + event.target.src;
        }
        window.__captureAppBootDiagnostic('[boot-runtime-error]', event.error || event.message, extra);
    });
    window.addEventListener('unhandledrejection', function (event) {
        if (event.reason && event.reason.__appBootLogged) return;
        var reason = event.reason;
        window.__captureAppBootDiagnostic('[boot-unhandled-rejection]', reason, reason && reason.stack ? '' : 'Promise rejection reason');
    });

    // Emergency Debug: độc lập với EventBus/Router/Generic Drawer — phải dùng được cả khi app boot hỏng.
    document.addEventListener('DOMContentLoaded', function () {
        var trigger = document.getElementById('btn-debug-emergency');
        if (!trigger) return;
        trigger.addEventListener('click', function () {
            var old = document.getElementById('app-emergency-debug-panel');
            if (old) { old.remove(); return; }
            var overlay = document.createElement('div');
            overlay.id = 'app-emergency-debug-panel';
            overlay.style.cssText = 'position:fixed;inset:0;z-index:10003;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;padding:16px;color:#f8fafc;font:14px system-ui,sans-serif;';
            var panel = document.createElement('div');
            panel.style.cssText = 'width:min(900px,100%);max-height:90vh;overflow:auto;background:#111827;border:1px solid #475569;border-radius:14px;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.5);';
            var heading = document.createElement('h2');
            heading.textContent = 'Debug khẩn cấp';
            heading.style.cssText = 'font-size:18px;font-weight:700;margin:0 0 8px;';
            var stage = document.createElement('div');
            stage.style.cssText = 'color:#cbd5e1;margin-bottom:10px;white-space:pre-wrap;';
            stage.textContent = 'Giai đoạn: ' + (window.__appBootStage || 'chưa xác định') + (window.__appBootInProgress ? ' (đang chạy)' : '');
            var note = document.createElement('p');
            note.style.cssText = 'color:#cbd5e1;margin:0 0 10px;';
            note.textContent = 'Trình duyệt vẫn tiếp tục xử lý các thẻ script phía sau một thẻ gặp lỗi. Nút bên dưới sẽ thử chạy lại chuỗi khởi động ứng dụng sau khi các script của trang đã được xử lý; không thực thi mù toàn bộ tệp JavaScript lần thứ hai.';
            var logs = document.createElement('pre');
            logs.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-height:48vh;overflow:auto;background:#020617;padding:12px;border-radius:8px;color:#fecaca;font:12px/1.5 ui-monospace,monospace;';
            var diagnostics = (window.__appBootDiagnostics || []).slice(-60).map(function (entry) { return '[' + new Date(entry.time || Date.now()).toLocaleTimeString() + '] ' + (entry.text || String(entry)); });
            var failed = window.__appBootFailedScripts || [];
            if (failed.length) diagnostics.push('FAILED SCRIPT RESOURCES:\\n' + failed.join('\\n'));
            if (!diagnostics.length) diagnostics.push('Chưa ghi nhận lỗi boot trong bộ đệm sớm.');
            logs.textContent = diagnostics.join('\\n\\n');
            var status = document.createElement('div');
            status.style.cssText = 'white-space:pre-wrap;color:#fde68a;margin:10px 0;';
            var actions = document.createElement('div');
            actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;';
            function makeButton(label, color, handler) {
                var button = document.createElement('button');
                button.type = 'button'; button.textContent = label;
                button.style.cssText = 'border:0;border-radius:8px;padding:10px 14px;background:' + color + ';color:white;font-weight:600;';
                button.addEventListener('click', handler);
                actions.appendChild(button);
                return button;
            }
            makeButton('Thử chạy lại khởi động', '#b91c1c', async function () {
                if (window.__appBootInProgress) { status.textContent = 'Chuỗi khởi động vẫn đang chạy; không chạy chồng lần thứ hai.'; return; }
                var bootWorkflow = typeof workflowAppBoot !== 'undefined' ? workflowAppBoot : null;
                if (!bootWorkflow || typeof bootWorkflow.boot !== 'function') {
                    status.textContent = 'Không tìm thấy workflowAppBoot. Các script nền tảng chưa nạp/khởi tạo đủ; không thể gọi chuỗi boot an toàn.';
                    return;
                }
                status.textContent = 'Đang chạy lại chuỗi khởi động…';
                try {
                    await bootWorkflow.boot();
                    status.textContent = 'Khởi động hoàn tất. Giai đoạn: ' + (window.__appBootStage || 'không rõ');
                } catch (error) {
                    window.__captureAppBootDiagnostic('[emergency-boot-retry]', error);
                    status.textContent = 'Khởi động lại vẫn lỗi. Xem lỗi mới nhất trong bảng bên dưới và kiểm tra giai đoạn boot.';
                    logs.textContent = (window.__appBootDiagnostics || []).slice(-60).map(function (entry) { return entry.text || String(entry); }).join('\\n\\n');
                }
            });
            makeButton('Tải lại trang', '#475569', function () { location.reload(); });
            makeButton('Đóng', '#334155', function () { overlay.remove(); });
            panel.appendChild(heading); panel.appendChild(stage); panel.appendChild(note); panel.appendChild(logs); panel.appendChild(status); panel.appendChild(actions);
            overlay.appendChild(panel); document.body.appendChild(overlay);
        });
    });

    setTimeout(function () {
        if (rootEl.classList.contains('app-preloader-hidden')) return;
        var stage = window.__appBootStage || 'script-loading / boot-stage-not-reported';
        var diagnostic = '[boot-watchdog] Boot vượt quá 10 giây; preloader tự ẩn để tránh kẹt màn hình. Stage cuối: ' + stage + '. Xem các lỗi [boot-runtime-error]/[boot-unhandled-rejection] phía trên trong Debug Console.';
        window.__captureAppBootDiagnostic('[boot-watchdog-timeout]', new Error(diagnostic));
        rootEl.classList.add('app-preloader-hidden');
    }, 10000);
})();
