/**
 * service/z-index.js — Bảng z-index TẬP TRUNG (dời từ core/config.js, đợt tái cấu trúc state
 * 25/07/2026 — trước đó object này KHÔNG được bất kỳ file nào đọc thật, chỉ tồn tại như tài liệu
 * chưa ai áp dụng; đợt này rà lại 4 nơi đang hardcode số trùng đúng các mốc dưới đây và đổi qua
 * đọc `Z_INDEX.xxx` thật — xem core/generic-drawer.js, core/file-manager/photo-ui.js,
 * core/file-manager/file-manager-photo.js, core/modal-choice-ui.js).
 *
 * MỌI overlay/modal/drawer MỚI PHẢI tra bảng này qua `element.style.zIndex = String(Z_INDEX.xxx)`
 * (KHÔNG dùng class Tailwind tĩnh kiểu `z-[130]` — không interpolate được hằng số JS lúc runtime).
 *
 * SỬA (25/07/2026, phản hồi Giang — "theo code hiện tại") — bản trước đợt tái cấu trúc gọi
 * entry 200 là `MODAL_CHOICE`, nhưng code thật của `core/modal-choice-ui.js` đang chạy ĐÚNG ở z-130
 * (dưới `components/loading-shield.js`, thật sự ở z-200, theo đúng comment gốc trong chính
 * modal-choice-ui.js: "vẫn DƯỚI loading-shield vì shield là trạng thái..."). SỬA lại tên/giá trị cho
 * KHỚP hành vi THẬT đang chạy (không đổi bất kỳ z-index thật nào) — `MODAL_CHOICE` giờ đúng 130,
 * thêm `LOADING_SHIELD: 200` cho lớp cao nhất thật sự.
 *
 * PHẢI nạp TRƯỚC mọi file core/ có dùng z-index (đặt cùng nhóm service/ với state.js/operation.js).
 */
        const Z_INDEX = Object.freeze({
            APP_STACK: 60,                  // #app-stack (components/app-mount.js) — mốc tham chiếu thấp nhất
            GENERIC_DRAWER: 128,             // core/generic-drawer.js — panel; overlay tự dùng GENERIC_DRAWER - 1
            DEBUG_CONSOLE_FORCE: 210,        // Debug Console khẩn cấp — nằm trên Loading Shield (200) để luôn thao tác được
            // MỚI (06/09/2026, hợp nhất Folder vào Playlist, Batch 4, sửa lại theo Giang chỉ ra —
            // menu long-press PHẢI là dropdown thật (core/dropdown-menu.js), không phải modalChoice)
            // — mở TỪ TRONG Folder Browser (Generic Drawer, z=128) đang hiện, cần cao hơn 128 để
            // không bị chính Drawer đó đè lên. event/workflow/file-manager-folder-browser.js::
            // openTileActionsMenu() truyền qua `openDropdownMenu(anchorEl, items, {zIndex:
            // Z_INDEX.FOLDER_TILE_ACTION_MENU})`.
            FOLDER_TILE_ACTION_MENU: 129,
            IMAGE_PREVIEW: 130,              // core/file-manager/photo-ui.js::openImagePreviewModal()
            IMAGE_ACTION_MENU_DRAWER: 131,   // event/workflow/image-edit.js::openEditToolGrid() — Generic Drawer (lưới tool Edit mode) mở TRÊN Image Preview.
            VIDEO_PREVIEW: 130,              // core/file-manager/video-ui.js::openVideoPreviewModal() — cùng lớp modal xem Ảnh
            VIDEO_PREVIEW_MENU: 131,         // dropdown "Lưu đè/Lưu mới" (core/dropdown-menu.js) mở TỪ TRONG modal xem Video — TRÊN modal đó
            MODAL_CHOICE: 130,               // core/modal-choice-ui.js — CÙNG lớp với các modal overlay ảnh (không phải cao nhất)
            INFO_POPUP: 130,                 // core/info-icon-ui.js::mountInfoPopover() — cùng lớp modalChoice (popover có thể mở từ trong Generic Drawer z=128)
            LOADING_SHIELD: 200,             // components/loading-shield.js — luôn cao nhất, KHÔNG dùng constant này được (xem ghi chú cuối file service/z-index.js)
        });

        // GHI CHÚ (25/07/2026) — `components/loading-shield.js` KHÔNG migrate sang đọc
        // `Z_INDEX.LOADING_SHIELD` được: file đó là 1 CHUỖI TEMPLATE TĨNH (`TPL_LOADING_SHIELD`)
        // được ĐÁNH GIÁ (evaluate) NGAY lúc parse — SỚM HƠN nhiều so với vị trí nạp
        // `service/z-index.js` (khối `<script>` phía cuối trong index.html) — interpolate
        // `Z_INDEX.LOADING_SHIELD` vào chuỗi đó lúc này sẽ ReferenceError, sập cả app. Khác hẳn
        // `core/modal-choice-ui.js`/`photo-ui.js` (hàm, chỉ THỰC SỰ chạy lúc người dùng thao tác —
        // Z_INDEX chắc chắn đã nạp xong từ lâu). Giữ nguyên `z-[200]` hardcode ở file đó — giá trị
        // VẪN ĐÚNG khớp bảng này (200), chỉ là không đọc qua hằng số chung được do giới hạn thứ tự
        // nạp kể trên.
