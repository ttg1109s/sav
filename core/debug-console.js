/**
 * core/debug-console.js — bắt console log cho panel Debug Console (Settings > Troubleshooting), phục vụ debug lúc test
 * trên mobile không mở được DevTools.
 *
 * Bọc `console.log`/`console.warn`/`console.error` để NGOÀI VIỆC vẫn in ra console thật (KHÔNG
 * thay thế hành vi gốc, chỉ "nghe lén" thêm), CÒN lưu lại vào 1 ring buffer trong RAM (tối đa
 * DEBUG_CONSOLE_MAX_ENTRIES dòng — dòng CŨ NHẤT tự bị đẩy ra khi đầy, tránh phình RAM vô hạn nếu
 * mở app rất lâu). `components/debug-console-drawer.js` + `event/workflow/settings-misc.js` đọc
 * buffer này qua `getDebugConsoleLogs()` để hiển thị trong panel Debug Console.
 *
 * NẠP SỚM NHẤT CÓ THỂ (đầu index.html, TRƯỚC CẢ i18n/lang.js) — để bắt được CÀNG NHIỀU log càng
 * tốt từ suốt quá trình boot (mọi file core/event khác đều `console.log` rất nhiều dòng dạng
 * "writer: ..." ngay lúc chạy — nạp file này TRỄ sẽ bỏ lỡ log của MỌI file nạp trước nó). File này
 * KHÔNG phụ thuộc gì (không đụng DOM/appState/eventBus/t()) — an toàn đứng ở vị trí ĐẦU TIÊN
 * tuyệt đối trong danh sách script nội bộ của project.
 *
 * LƯU Ý KIẾN TRÚC — đây là 1 NGOẠI LỆ CÓ CHỦ Ý với quy ước "core chỉ khai const/function, không
 * side-effect ở top-level": việc gán đè `console.log = ...` PHẢI chạy NGAY lúc file này nạp (không
 * thể trì hoãn vào trong 1 hàm rồi chờ ai đó gọi — nếu vậy sẽ lại bỏ lỡ mọi log xảy ra TRƯỚC lúc
 * hàm đó được gọi, đúng vấn đề cần giải quyết). Bản thân việc bọc console KHÔNG đọc appState/DOM,
 * không phải "core nghiệp vụ" theo nghĩa Rule 1-5 (không ai gọi core khác, không core-gọi-core) —
 * chỉ là 1 utility toàn cục độc lập.
 */
const DEBUG_CONSOLE_MAX_ENTRIES = 500;
const _debugConsoleBuffer = [];
let _debugConsoleNextId = 1; // id tăng dần — nút Copy/Xoá từng dòng nhận diện đúng dòng (time có thể trùng nhau)

const _originalConsoleLog = console.log.bind(console);
const _originalConsoleWarn = console.warn.bind(console);
const _originalConsoleError = console.error.bind(console);

/** Format 1 argument console.log/warn/error thành chuỗi hiển thị được. String giữ nguyên; Error
 * lấy name+message (KHÔNG cả stack — quá dài cho panel mobile); object khác thử JSON.stringify
 * (bọc try/catch phòng circular reference — vd DOM element/appState object lồng nhau); còn lại
 * String() thô (number/boolean/undefined/null...).
 * @param {*} arg
 * @returns {string}
 */
function _formatDebugConsoleArg(arg) {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
    if (arg === null || arg === undefined) return String(arg);
    if (typeof arg === 'object') { try { return JSON.stringify(arg); } catch (e) { return '[object không stringify được]'; } }
    return String(arg);
}

/** Đẩy 1 dòng log mới vào buffer — TỰ ĐỘNG đẩy dòng CŨ NHẤT ra nếu đã đầy
 * (DEBUG_CONSOLE_MAX_ENTRIES). Hàm nội bộ, KHÔNG export global (chỉ 3 wrapper console.* bên dưới
 * gọi).
 * @param {'log'|'warn'|'error'} level
 * @param {IArguments|Array} args
 */
function _pushDebugConsoleEntry(level, args) {
    _debugConsoleBuffer.push({
        id: _debugConsoleNextId++,
        time: Date.now(),
        level,
        text: Array.from(args).map(_formatDebugConsoleArg).join(' '),
    });
    if (_debugConsoleBuffer.length > DEBUG_CONSOLE_MAX_ENTRIES) _debugConsoleBuffer.shift();
}

console.log = function (...args) { _pushDebugConsoleEntry('log', args); _originalConsoleLog(...args); };
console.warn = function (...args) { _pushDebugConsoleEntry('warn', args); _originalConsoleWarn(...args); };
console.error = function (...args) { _pushDebugConsoleEntry('error', args); _originalConsoleError(...args); };

// Rehydrate diagnostics collected by service/boot-preloader.js before this console was installed.
window.__appBootDebugReady = true;
const _earlyAppBootDiagnostics = window.__appBootDiagnostics;
if (Array.isArray(_earlyAppBootDiagnostics) && _earlyAppBootDiagnostics.length) {
    _earlyAppBootDiagnostics.splice(0).forEach((entry) => {
        console.error(entry.text || '[early-boot] diagnostic without text', entry);
    });
}

/**
 * Core thuần: lấy TOÀN BỘ log đã bắt được cho tới giờ, THEO THỨ TỰ THỜI GIAN (cũ -> mới) — TRẢ VỀ
 * BẢN SAO (`.slice()`, không trả trực tiếp mảng gốc) để nơi gọi lỡ tay sửa/xoá phần tử không làm
 * sai lệch buffer thật.
 * @returns {Array<{id: number, time: number, level: 'log'|'warn'|'error', text: string}>}
 */
function getDebugConsoleLogs() {
    return _debugConsoleBuffer.slice();
}

/** Core thuần: dòng log theo `id` trong danh sách (undefined nếu không có). @param {Array<object>} logs @param {number} id */
function findDebugConsoleLog(logs, id) {
    return logs.find((entry) => entry.id === id);
}

/** Core thuần: văn bản để Copy — mỗi dòng log 1 dòng `[giờ] LEVEL: nội dung` (Copy all và Copy từng dòng cùng định dạng).
 * @param {Array<{time:number, level:string, text:string}>} logs @returns {string} */
function formatDebugConsoleLogsText(logs) {
    return logs.map((entry) => `[${new Date(entry.time).toLocaleTimeString()}] ${entry.level.toUpperCase()}: ${entry.text}`).join('\n');
}

/** Core thuần: thứ tự hiển thị + cách cuộn của danh sách log. Không phân trang: cũ -> mới, cuộn xuống dòng mới nhất; phân trang:
 * mới nhất lên đầu (trang 1 = mới nhất — mọi kiểu phân trang, kể cả 'loadMore', đều mở ra thấy log mới trước), cuộn về đầu.
 * `keepScroll` (xoá 1 dòng giữa danh sách) -> giữ vị trí cuộn.
 * @param {Array<object>} logs - bản sao từ getDebugConsoleLogs() @param {boolean} isPaginated @param {boolean} [keepScroll]
 * @returns {{orderedLogs:Array<object>, scrollMode:'keep'|'top'|'bottom'}} */
function computeDebugConsoleListPlan(logs, isPaginated, keepScroll) {
    const orderedLogs = isPaginated ? logs.slice().reverse() : logs;
    const scrollMode = keepScroll ? 'keep' : (isPaginated ? 'top' : 'bottom');
    return { orderedLogs, scrollMode };
}

/** Core thuần: xoá sạch buffer (nút "Xoá" trong panel Debug Console). */
function clearDebugConsoleLogs() {
    _debugConsoleBuffer.length = 0;
}

/** Core thuần: xoá ĐÚNG 1 dòng log theo `id` (nút xoá của TỪNG dòng trong danh sách Debug console).
 * Không tìm thấy id (vd dòng đã bị đẩy ra khỏi ring buffer) -> không làm gì.
 * @param {number} id */
function removeDebugConsoleLog(id) {
    const index = _debugConsoleBuffer.findIndex((entry) => entry.id === id);
    if (index !== -1) _debugConsoleBuffer.splice(index, 1);
}
