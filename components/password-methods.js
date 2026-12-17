/**
 * components/password-methods.js — các component hiển thị ba phương thức Password được Password Core hỗ trợ.
 *
 * GIAI ĐOẠN HIỆN TẠI: chỉ render giao diện xem trước (Password / PIN / Pattern).
 * Không đăng ký sự kiện, không gửi Event Bus, không đọc state, không gọi Password Core/Service,
 * không lưu dữ liệu và không triển khai Setup Flow.
 *
 * NẠP SAU: lang/lang.js.
 */

function renderPasswordMethodPasswordPreview() {
    return '<div class="flex flex-col gap-3">' +
        '<div class="flex items-center gap-3 rounded-xl border px-3 py-3" data-uitk="inputBg inputBorder">' +
            '<div class="min-w-0 flex-1">' +
                '<div class="text-xs mb-1" data-uitk="textSecondary">' + t('password.ui.password.fieldLabel') + '</div>' +
                '<div class="text-sm tracking-widest" data-uitk="textPrimary">••••••••••</div>' +
            '</div>' +
            '<svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" data-uitk="textMutedIcon"><path d="M2.5 12s3.3-6 9.5-6 9.5 6 9.5 6-3.3 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.7"/></svg>' +
        '</div>' +
        '<div class="text-xs" data-uitk="textSecondary">' + t('password.ui.password.hint') + '</div>' +
    '</div>';
}

function renderPasswordMethodPinPreview() {
    const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
    const keysHtml = digits.map((digit) => {
        if (!digit) return '<div class="h-10" aria-hidden="true"></div>';
        return '<div class="h-10 rounded-xl flex items-center justify-center border text-sm font-medium" data-uitk="cardBg cardBorder textPrimary">' + digit + '</div>';
    }).join('');

    return '<div class="flex flex-col gap-3">' +
        '<div class="flex justify-center items-center gap-3 py-2" aria-hidden="true">' +
            '<span class="w-3 h-3 rounded-full" data-uitk="btnPrimaryPillBg"></span>' +
            '<span class="w-3 h-3 rounded-full" data-uitk="btnPrimaryPillBg"></span>' +
            '<span class="w-3 h-3 rounded-full border" data-uitk="inputBorder"></span>' +
            '<span class="w-3 h-3 rounded-full" data-uitk="inputBorder"></span>' +
        '</div>' +
        '<div class="grid grid-cols-3 gap-2 w-full" aria-hidden="true">' + keysHtml + '</div>' +
        '<div class="text-xs text-center" data-uitk="textSecondary">' + t('password.ui.pin.hint') + '</div>' +
    '</div>';
}

/** Render lưới Pattern mẫu; hỗ trợ đúng hai kích thước mà Password Core cho phép: 3×3 và 9×9. */
function renderPasswordMethodPatternGridPreview(gridSize) {
    const size = [3, 9].includes(gridSize) ? gridSize : 3;
    const padding = 18;
    const span = 144;
    const step = span / (size - 1);
    const selectedIndexes = size === 3 ? [0, 4, 8, 7] : [0, 40, 80, 79];
    const points = Array.from({ length: size * size }, (_, index) => ({
        x: padding + (index % size) * step,
        y: padding + Math.floor(index / size) * step,
    }));
    const path = selectedIndexes.map((index) => points[index].x + ',' + points[index].y).join(' ');
    const radius = size === 3 ? 6 : 2.8;
    const nodes = points.map((point, index) => {
        const selected = selectedIndexes.includes(index);
        return '<circle cx="' + point.x + '" cy="' + point.y + '" r="' + radius + '" fill="' + (selected ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="' + (size === 3 ? 2 : 1.2) + '" opacity="' + (selected ? 1 : 0.48) + '"/>';
    }).join('');

    return '<svg class="w-full" style="max-width:16rem" viewBox="0 0 180 180" role="img" aria-label="' + t('password.ui.pattern.previewLabel') + '" data-uitk="textSecondary">' +
        '<polyline points="' + path + '" fill="none" stroke="currentColor" stroke-width="' + (size === 3 ? 3 : 1.8) + '" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>' +
        nodes +
    '</svg>';
}

function renderPasswordMethodPatternPreview() {
    return '<div class="flex flex-col items-center gap-3">' +
        renderPasswordMethodPatternGridPreview(3) +
        '<div class="flex items-center justify-center gap-2 flex-wrap">' +
            '<span class="rounded-full border px-3 py-1 text-xs font-medium" data-uitk="cardBg cardBorder textPrimary">' + t('password.ui.pattern.size3') + '</span>' +
            '<span class="rounded-full border px-3 py-1 text-xs font-medium" data-uitk="cardBg cardBorder textSecondary">' + t('password.ui.pattern.size9') + '</span>' +
        '</div>' +
        '<div class="text-xs text-center" data-uitk="textSecondary">' + t('password.ui.pattern.hint') + '</div>' +
    '</div>';
}

function renderPasswordMethodCard(title, description, previewHtml) {
    return '<section class="rounded-2xl border p-4 flex flex-col gap-3" data-uitk="cardBg cardBorder">' +
        '<div class="flex flex-col gap-1">' +
            '<h2 class="text-base font-semibold" data-uitk="textPrimary">' + title + '</h2>' +
            '<p class="text-sm" data-uitk="textSecondary">' + description + '</p>' +
        '</div>' +
        '<div class="border-t pt-3" data-uitk="dividerBorder">' + previewHtml + '</div>' +
    '</section>';
}

/** Màn xem trước ba phương thức — chỉ hiển thị, mọi phần tử tương tác đều là minh họa tĩnh. */
function renderPasswordMethodsShowcase() {
    return '<main class="w-full max-w-4xl p-4 flex flex-col gap-4" data-password-methods-showcase>' +
        '<header class="flex flex-col gap-1">' +
            '<h1 class="text-lg font-bold" data-uitk="textPrimary">' + t('password.ui.title') + '</h1>' +
            '<p class="text-sm" data-uitk="textSecondary">' + t('password.ui.subtitle') + '</p>' +
        '</header>' +
        renderPasswordMethodCard(t('password.ui.method.password'), t('password.ui.method.password.description'), renderPasswordMethodPasswordPreview()) +
        renderPasswordMethodCard(t('password.ui.method.pin'), t('password.ui.method.pin.description'), renderPasswordMethodPinPreview()) +
        renderPasswordMethodCard(t('password.ui.method.pattern'), t('password.ui.method.pattern.description'), renderPasswordMethodPatternPreview()) +
        '<p class="text-xs text-center" data-uitk="textSecondary">' + t('password.ui.previewOnly') + '</p>' +
    '</main>';
}
