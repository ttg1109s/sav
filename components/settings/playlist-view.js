/**
 * Component (sub-template): Settings Drawer — Section "Playlist".
 *
 * SỬA (mục 1a/1b/1d, phản hồi Giang — "Playlist Filter/Sort subpanel") — VIẾT LẠI:
 *   - "Sắp xếp" (trước đây 1 <select> tĩnh, 4 giá trị az/za/newest/oldest) ĐỔI thành 1 nút mở
 *     SUBPANEL riêng (2 trục: tên/ngày + thống kê nghe, xem components/playlist-sort-drawer.js) —
 *     CÙNG khuôn "Tuỳ chỉnh" (nút mở panel) đã có sẵn ở nhiều section khác trong Settings.
 *   - Dòng đọc-thôi "Thư mục đang active" (`#setting-playlist-active-folder`) ĐÃ XOÁ HẲN — tên
 *     folder giờ hiện NGAY TRONG `<select>` "Nguồn" phía trên (option ĐỘNG, tự khoá luôn `<select>`
 *     đó khi có Scope — xem core/playlist/main.js::updateActiveFolderUI()).
 *   - Thêm nút mở SUBPANEL "Lọc" (mục 1d — xem components/playlist-filter-drawer.js). SỬA
 *     (08/09/2026, hệ "Playlist Filter Presets") — nút mở thẳng bộ rule sống ĐỔI thành mở danh
 *     sách preset (mirror EQ/Motion). SỬA LẦN 2 (09/09/2026, Giang chốt "bỏ toggle, bỏ manage
 *     filter, chỉ giữ Filter để vào nơi quản lý") — bản 08/09 từng tách thêm công tắc tổng + nút
 *     "Quản lý bộ lọc" riêng (2 dòng) — RÚT GỌN lại ĐÚNG 1 nút `#setting-open-playlist-filter`
 *     (khuôn gốc), mở thẳng danh sách preset, xem core/app-settings-ui.js
 *     (wireAppSettingsPlaylist()) + event/workflow/playlist-filter-presets.js.
 *
 * TÁCH (07/07/2026, phản hồi Giang mục 4 — "Tổ chức lại section PLAYLIST & BACKGROUND"): section
 * cũ "Hệ thống & Playlist" (components/settings/playlist-background.js) gộp lẫn 2 chủ đề KHÔNG
 * liên quan — "Kiểu xem"/"Sắp xếp" (cách hiển thị DANH SÁCH) và "Video/Ảnh nền" (chủ đề NỀN). Tách
 * làm 2 file riêng cho đúng tinh thần "1 section = 1 chủ đề".
 *
 * Đặt Ở ĐẦU danh sách section (xem components/settings-drawer.js) — "Kiểu xem"/"Sắp xếp"/"Lọc" là
 * thao tác dùng THƯỜNG XUYÊN NHẤT khi duyệt thư viện nhạc hàng ngày.
 *
 * SỬA (09/09/2026, Giang yêu cầu "xử lý triệt để dark cũ") — viết LẠI TRỰC TIẾP bằng bảng màu sáng
 * (trước đây `glass-modal`/`border-white/5`/input `bg-black/50`, phụ thuộc `.app-settings-scope`
 * đè màu mới hiện đúng trên Generic Drawer nền trắng — xem assets/css/layout-nav.css).
 */
const TPL_SETTINGS_PLAYLIST_VIEW = `

        <!-- SECTION: PLAYLIST -->
        <div>
            <h3 class="text-xs font-bold uppercase tracking-widest mb-2 ml-2" data-uitk="accentText" data-i18n="settingsPlaylistBg.sectionTitle">${t('settingsPlaylistBg.sectionTitle')}</h3>
            <div class="rounded-2xl flex flex-col overflow-hidden" data-uitk="cardBg cardBorder">
                <!-- Media Type (Song/Video/Photo) giữ nguyên legacy event/state; Media Source là provider Local/Drive riêng. -->
                <div class="flex justify-between items-center p-4 border-b" data-uitk="dividerBorder cardHoverBg">
                    <span class="text-sm font-medium truncate" data-i18n="settingsPlaylistBg.mediaType.label">${t('settingsPlaylistBg.mediaType.label')}</span>
                    <select id="setting-playlist-media-source" class="rounded-lg px-2 py-1.5 text-xs outline-none w-32 text-right" data-uitk="inputBg inputBorder inputText">
                        <option value="song" data-i18n="settingsPlaylistBg.mediaSource.song">${t('settingsPlaylistBg.mediaSource.song')}</option>
                        <option value="video" data-i18n="settingsPlaylistBg.mediaSource.video">${t('settingsPlaylistBg.mediaSource.video')}</option>
                        <option value="photo" data-i18n="settingsPlaylistBg.mediaSource.photo">${t('settingsPlaylistBg.mediaSource.photo')}</option>
                    </select>
                </div>
                <div class="flex justify-between items-center p-4 border-b" data-uitk="dividerBorder cardHoverBg">
                    <span class="text-sm font-medium truncate" data-i18n="settingsPlaylistBg.mediaSource.providerLabel">${t('settingsPlaylistBg.mediaSource.providerLabel')}</span>
                    <select id="setting-playlist-source-provider" class="rounded-lg px-2 py-1.5 text-xs outline-none w-32 text-right" data-uitk="inputBg inputBorder inputText">
                        <option value="local" data-i18n="settingsPlaylistBg.mediaSource.local">${t('settingsPlaylistBg.mediaSource.local')}</option>
                        <option value="drive" data-i18n="settingsPlaylistBg.mediaSource.drive">${t('settingsPlaylistBg.mediaSource.drive')}</option>
                    </select>
                </div>
                <div id="setting-playlist-drive-panel" class="p-4 border-b flex flex-col gap-3" data-uitk="dividerBorder cardHoverBg">
                    <div class="flex flex-col gap-1">
                        <label for="setting-playlist-drive-client-id" class="text-xs" data-uitk="textSecondary" data-i18n="settingsPlaylistBg.drive.clientIdLabel">${t('settingsPlaylistBg.drive.clientIdLabel')}</label>
                        <input id="setting-playlist-drive-client-id" type="text" autocomplete="off" placeholder="123…apps.googleusercontent.com" class="rounded-lg px-3 py-2 text-xs outline-none" data-uitk="inputBg inputBorder inputText" />
                    </div>
                    <div class="flex justify-between items-center gap-2">
                        <span class="text-sm font-medium" data-i18n="settingsPlaylistBg.drive.statusLabel">${t('settingsPlaylistBg.drive.statusLabel')}</span>
                        <span id="setting-playlist-drive-status" class="text-xs" data-uitk="textSecondary" data-i18n="settingsPlaylistBg.drive.notConfigured">${t('settingsPlaylistBg.drive.notConfigured')}</span>
                    </div>
                    <div class="flex gap-2">
                        <button id="setting-playlist-drive-connect" type="button" class="flex-1 rounded-xl px-3 py-2 text-xs font-semibold" data-uitk="btnSecondaryBg btnSecondaryText btnSecondaryBorder" data-i18n="settingsPlaylistBg.drive.connect">${t('settingsPlaylistBg.drive.connect')}</button>
                        <button id="setting-playlist-drive-scan" type="button" disabled class="flex-1 rounded-xl px-3 py-2 text-xs font-semibold opacity-50" data-uitk="btnPrimaryBg btnPrimaryText" data-i18n="settingsPlaylistBg.drive.scan">${t('settingsPlaylistBg.drive.scan')}</button>
                    </div>
                    <pre id="setting-playlist-drive-result" class="text-xs whitespace-pre-wrap break-words rounded-lg p-2 hidden" data-uitk="rowBg textSecondary"></pre>
                </div>
                <div class="flex justify-between items-center p-4 border-b" data-uitk="dividerBorder cardHoverBg">
                    <span class="text-sm font-medium truncate" data-i18n="settingsPlaylistBg.viewMode.label">${t('settingsPlaylistBg.viewMode.label')}</span>
                    <select id="setting-playlist-view-mode" class="rounded-lg px-2 py-1.5 text-xs outline-none w-32 text-right" data-uitk="inputBg inputBorder inputText">
                        <option value="list" data-i18n="settingsPlaylistBg.viewMode.list">${t('settingsPlaylistBg.viewMode.list')}</option>
                        <option value="grid" data-i18n="settingsPlaylistBg.viewMode.grid">${t('settingsPlaylistBg.viewMode.grid')}</option>
                    </select>
                </div>
                <!-- MỚI (mục 1b) — "Sắp xếp" giờ mở SUBPANEL (2 trục), thay cho <select> tĩnh cũ. -->
                <button id="setting-open-playlist-sort" class="flex justify-between items-center p-4 w-full text-left border-b" data-uitk="dividerBorder cardHoverBg">
                    <div class="flex items-center gap-3 min-w-0">
                        ${iconSvg('sort-descending', 'h-5 w-5 shrink-0', 'data-uitk="accentTextSoft"')}
                        <span class="text-sm font-medium truncate" data-i18n="settingsPlaylistBg.sortMode.label">${t('settingsPlaylistBg.sortMode.label')}</span>
                    </div>
                    ${iconSvg('chevron-right', 'h-5 w-5 shrink-0', 'data-uitk="textMutedIcon"')}
                </button>
                <!-- SỬA (09/09/2026, phản hồi Giang mục 2 — "bỏ toggle, bỏ manage filter, chỉ giữ
                     Filter để vào nơi quản lý") — RÚT GỌN lại bản 08/09/2026 từng tách "Lọc" thành
                     công tắc tổng + nút "Quản lý bộ lọc" riêng (2 dòng) — giờ về lại ĐÚNG 1 nút
                     #setting-open-playlist-filter (khuôn CŨ trước 08/09), mở THẲNG danh sách
                     preset (workflowPlaylistFilterPresets.openList()) — KHÔNG còn khái niệm công
                     tắc tổng riêng (preset ĐANG active TỰ LÀ trạng thái bật/tắt, xem event/workflow/
                     playlist-filter-presets.js). -->
                <button id="setting-open-playlist-filter" class="flex justify-between items-center p-4 w-full text-left" data-uitk="cardHoverBg">
                    <div class="flex items-center gap-3 min-w-0">
                        ${iconSvg('filter', 'h-5 w-5 shrink-0', 'data-uitk="accentTextSoft"')}
                        <span class="text-sm font-medium truncate" data-i18n="settingsPlaylistBg.filter.label">${t('settingsPlaylistBg.filter.label')}</span>
                    </div>
                    ${iconSvg('chevron-right', 'h-5 w-5 shrink-0', 'data-uitk="textMutedIcon"')}
                </button>
            </div>

        </div>
`;
