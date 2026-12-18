# Thứ tự nạp script

> **Nguồn chuẩn:** các thẻ `<script>`/`<link>` thật trong `index.html`, `pages/subtitle-editor.html`, `pages/video-editor.html`
> tại mốc 07/10/2026 (chốt v13). Ba trang **không còn comment nào** — mọi giải thích về thứ tự nạp, khung DOM tĩnh và
> khối `<script>` inline đều nằm ở tài liệu này. Sửa thứ tự nạp ở trang nào thì cập nhật file này cùng lượt.
>
> Danh sách bên dưới sinh từ thẻ thật của 3 trang, không gõ tay. Cột "cần" là **phụ thuộc lúc nạp** đo bằng phân tích
> mã: file đó dùng biến toàn cục của file kia ngay khi chạy (code cấp module hoặc IIFE), không tính lời gọi bên trong
> hàm. Tại mốc chốt, cả 3 trang có **0 vi phạm** (mọi file "cần" đều đứng trước).

## 1. Nguyên tắc chung

- **Script cổ điển, đồng bộ.** Không thẻ nào dùng `async`/`defer`/`type="module"` (lý do: [why-no-es6-module.md](./why-no-es6-module.md),
  app chạy được cả qua `file://`). Script chạy đúng thứ tự xuất hiện; biến cấp module của file trước là biến toàn cục
  cho file sau.
- **Hai loại phụ thuộc, hai mức ràng buộc.**
  - *Lúc nạp* (template `TPL_*` gọi `t()`/`iconSvg()`, router gọi `eventBus.register()`, listener đọc ref DOM và gắn sự
    kiện, `AppState` mở rộng domain…): file được dùng **bắt buộc** đứng trước. Đây là các mục ghi "cần" bên dưới.
  - *Lúc chạy* (lời gọi bên trong hàm): chỉ cần file đã có mặt trước khi hàm được gọi. Với `index.html`, mọi luồng
    nghiệp vụ bắt đầu từ `DOMContentLoaded` → `app.boot`, lúc đó toàn bộ script đã nạp xong, nên thứ tự giữa các file
    chỉ có phụ thuộc lúc chạy là tự do — đặt theo nhóm để dễ đọc.
- **Cache-bust `?v=`.** Mỗi file nội bộ mang `?v=<yyyymmdd><hậu tố>`. Đổi nội dung file thì nâng `?v=` ở **mọi trang
  có nạp file đó** — cùng 1 file phải cùng 1 `?v=` trên cả 3 trang (07/10/2026 đã đồng bộ lại 17 file lệch giữa các
  trang). Thư viện CDN tự mang version trong URL, không dùng `?v=`.
- **Thêm file mới — đặt ở đâu:**
  | Loại file | Vị trí |
  |---|---|
  | `lang/patch/*.js` mới | Trong khối i18n, trước `lang/lang.js`, và nạp ở **cả 3 trang** (`lang.js` gộp cứng mọi `LANG_PATCH_*`, thiếu 1 file là `lang.js` vỡ ngay khi nạp) |
  | `components/*.js` | Khối Components, trước `components/app-mount.js`; component nội suy `TPL_*` của component khác thì đứng sau nó |
  | `service/state/<domain>.js` | Khối State, sau `service/state.js` |
  | `core/*.js` | Khối Core; nếu dùng biến cấp module của file khác lúc nạp thì đứng sau file đó |
  | Cụm `event/` | Khối Cụm sự kiện, đúng thứ tự `workflow → router → listener` (router cần `eventBus`, listener cần workflow/ref DOM lúc nạp) |
- **Trang phụ nằm trong `pages/`** (từ 07/10/2026): `index.html` ở gốc, `subtitle-editor.html` và `video-editor.html` ở
  `pages/`. Thẻ trong 2 trang này trỏ file bằng `../` (`../core/...`); danh sách ở mục 3–4 ghi đường dẫn tính từ gốc dự
  án cho dễ đối chiếu. JS chạy trên trang phụ mà dựng URL tương đối lúc chạy thì cũng tính từ `pages/`: quay về dùng
  `../index.html` (`event/workflow/subtitle-editor.js`, `event/workflow/video-preview.js`), Mediabunny nạp từ
  `../assets/vendor/`. Chiều ngược lại, `index.html` mở trang phụ bằng `pages/<trang>.html?...`
  (`event/workflow/subtitle-modal.js`, `event/workflow/playlist.js`).
- **`core/workers/`** không nạp bằng thẻ `<script>`: workflow tạo Worker từ file khi cần. Worker nằm ngoài kiến trúc
  (Giang chốt 07/10/2026).

## 2. `index.html`

### 2.1 `<head>`

Meta, tiêu đề, icon và **đúng 1 script nội bộ**: `service/boot-preloader.js` (phần chạy sớm của Preloader, 2.2). Không
CSS/CDN nào ở đây để không chờ mạng trước khi vẽ Preloader.

- `viewport`: `width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no`. **Không** dùng
  `viewport-fit=cover` — đã thử và bỏ: lệch layout khi bàn phím/thanh Safari trượt (chỉ hết sau Restart App ở chế độ
  Add to Home Screen). Trình duyệt tự chừa vùng notch.
- `theme-color` cố định `#000000`, khai 3 lần (không scope + scope `light` + scope `dark`) vì một số bản Safari chỉ
  áp thẻ có scope. Vùng này do trình duyệt vẽ, CSS không can thiệp; riêng Morphin, `service/boot-preloader.js` tô lại
  ngay lúc mở (2.2) — vì vậy thẻ script đó phải đứng **sau** 3 thẻ `theme-color`.
- `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style=black`.
- `apple-mobile-web-app-title` và `<title>` đều là **"Audivis"** (đổi 06/10/2026). Tên phải ngắn: SpringBoard iOS thiếu
  chỗ sẽ tự xoá dấu cách rồi mới cắt "…" (gốc lỗi "tên dính liền" thời "Simple Audio Visualizer").
- `assets/icon/favicon.png` (nền trong suốt) và `assets/icon/apple-touch-icon.png` (dời từ gốc dự án 07/10/2026; 180×180, **full-bleed nền đặc, không tự bo góc** — iOS tô
  pixel trong suốt thành đen rồi áp mask bo góc riêng). iOS bỏ qua `favicon.png` khi tạo icon màn hình chính, nên
  phải có thẻ `apple-touch-icon` riêng (thẻ này trỏ đúng đường dẫn nên icon không cần nằm ở gốc).

### 2.2 Preloader — `<head>` + đầu `<body>`

Preloader **không còn `<script>` inline** (tách ra file 07/10/2026, Giang duyệt):

- **`service/boot-preloader.js`** — nạp đồng bộ trong `<head>`. Trình duyệt chỉ vẽ khung đầu tiên sau khi script
  `<head>` chạy xong, nên nền theo theme có ngay, không chớp trắng. Lúc này `<body>`/`#app-preloader` chưa tồn tại nên
  file chỉ gắn class + biến CSS lên `<html>`:
  - Đọc **đồng bộ** `localStorage['uiThemeName']` (bản sao theme thật trong IndexedDB, ghi bởi
    `event/workflow/ui-theme.js`): `dark`/`morphin` → `app-preloader-dark`; `morphin` thêm `app-preloader-morphin` và
    `--app-preloader-bg` lấy từ `localStorage['uiThemeBoot']` (`{preloaderBg, statusBar}`, ghi bởi
    `workflowUiTheme._mirrorBootBackdrop()`).
  - Morphin có `statusBar` → `app-boot-statusbar` + `--app-boot-statusbar` (CSS tô `<body>`, không tô `<html>`) và ghi
    luôn 3 thẻ `theme-color`, để status bar iOS khớp ngay. `applyStatusBarColor()` (`core/ui-theme/status-bar-color.js`)
    gỡ class này ở lần tô thật đầu tiên.
  - Lỗi `localStorage` (Private Mode) → giữ Light.
  - **Lưới an toàn 10 giây**: boot chưa xong thì tự thêm `app-preloader-hidden` (tránh kẹt Preloader vĩnh viễn khi boot
    lỗi). Dùng `setTimeout` thô — **ngoại lệ đã duyệt**: chạy trước `service/task-manager.js`, và phải độc lập với mọi
    file nạp sau ([task-manager-conventions.md](./task-manager-conventions.md) mục 1).
- **`<style>` inline + khối `#app-preloader`** đầu `<body>` (logo tĩnh, tên "Audivis", 8 chấm) — CSS chọn theo class trên
  `<html>`. Ẩn = class `app-preloader-hidden` trên `<html>`: fade `opacity` 0,35 s rồi `visibility: hidden` (không gỡ phần
  tử, không hẹn giờ).
- **Ẩn khi boot xong**: `event/workflow/app-boot.js` gọi `hideAppPreloader(document.documentElement)`
  (`core/loading-shield-util.js`) sau khi Playlist dựng xong (boot xong = tải xong, không đo %).
- `<body>` mang `data-uitk="textPrimary appBaseBg themeVars"`: màu chữ, nền gốc và biến CSS theo UI Theme (gán bởi
  `applyUiThemeToDom()`). Dùng `appBaseBg` chứ không `panelBg` vì `panelBg` của Morphin là kính có `backdrop-filter`.

1. `service/boot-preloader.js` (trong `<head>`)
2. [CSS] `(style inline #1)`

### 2.3 CSS và thư viện ngoài

- `assets/css/tailwind.css` (Tailwind v3 build sẵn, thay Play CDN từ 24/09/2026 — xem [tailwind-build.md](./tailwind-build.md);
  thêm class Tailwind chưa từng dùng thì phải build lại). Đứng **trước** mọi CSS của project để CSS project ghi đè được
  class tiện ích — giữ đúng thứ tự cascade của bản CDN cũ.
- Thư viện CDN, giữ nguyên thứ tự tương đối:
  | Thư viện | Dùng cho |
  |---|---|
  | jsmediatags 3.9.5 | Đọc tag ID3/cover lúc upload |
  | NoSleep 0.12 | Dự phòng giữ màn hình sáng khi không có Wake Lock API |
  | three.js r128 + OrbitControls, EffectComposer, RenderPass, ShaderPass, CopyShader, LuminosityHighPassShader, UnrealBloomPass | WebGL: vortex và connector (camera orbit + bloom) |
  | GSAP 3.12 | Tween camera connector |
  | idb-keyval 6 | Kho khoá–giá trị trên IndexedDB |
  | browser-id3-writer 4 | Ghi ID3 khi xuất file (jsmediatags chỉ đọc) |
  | zip.js 2.7.62 (no-worker) | Đường **duy nhất** tạo `.zip` (stream vào OPFS); JSZip đã bỏ 10/09/2026 |
  | flickr-justified-gallery 2.1 (CSS + JS) | Lưới ảnh justified |
  | Panzoom 4.6 | Pan/pinch-zoom modal xem ảnh |
  | ua-parser-js 2.0.10 (AGPL-3.0) | Nhận diện thiết bị/OS/trình duyệt lúc boot (core/device-detect.js — wrapper Rule 3d đã audit) |
- CSS project theo miền: `base`, `sliders`, `glass`, `animations`, `layout-nav`, `photo-gallery`, `video-gallery`,
  `misc`, `motion-engine`, `gameplay`, `recorder`, `perf-hud`, `game-panel`. `video-preview.css` chỉ nạp ở
  `pages/video-editor.html`.

<details><summary>Thứ tự (31 mục)</summary>

3. [CSS] `assets/css/tailwind.css`
4. [CDN] `https://cdnjs.cloudflare.com/ajax/libs/jsmediatags/3.9.5/jsmediatags.min.js`
5. [CDN] `https://cdnjs.cloudflare.com/ajax/libs/nosleep/0.12.0/NoSleep.min.js`
6. [CDN] `https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js`
7. [CDN] `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js`
8. [CDN] `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/postprocessing/EffectComposer.js`
9. [CDN] `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/postprocessing/RenderPass.js`
10. [CDN] `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/postprocessing/ShaderPass.js`
11. [CDN] `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/shaders/CopyShader.js`
12. [CDN] `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/shaders/LuminosityHighPassShader.js`
13. [CDN] `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/postprocessing/UnrealBloomPass.js`
14. [CDN] `https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.2/gsap.min.js`
15. [CDN] `https://cdn.jsdelivr.net/npm/idb-keyval@6/dist/umd.js`
16. [CDN] `https://cdn.jsdelivr.net/npm/browser-id3-writer@4/dist/browser-id3-writer.js`
17. [CDN] `https://cdn.jsdelivr.net/npm/@zip.js/zip.js@2.7.62/dist/zip-no-worker.min.js`
18. [CSS] `https://cdn.jsdelivr.net/npm/flickr-justified-gallery@2.1/dist/fjGallery.css`
19. [CDN] `https://cdn.jsdelivr.net/npm/flickr-justified-gallery@2.1/dist/fjGallery.min.js`
20. [CDN] `https://cdn.jsdelivr.net/npm/@panzoom/panzoom@4.6.2/dist/panzoom.min.js`
20a. [CDN] `https://cdn.jsdelivr.net/npm/ua-parser-js@2.0.10/dist/ua-parser.min.js` — MỚI 21/10/2026 (global `UAParser`)
21. [CSS] `assets/css/base.css`
22. [CSS] `assets/css/sliders.css`
22a. [CSS] `assets/css/player-control.css` — MỚI 20/10/2026 (bề mặt + bố cục Bottom Player, khung xem trước Player control)
23. [CSS] `assets/css/glass.css`
24. [CSS] `assets/css/animations.css`
25. [CSS] `assets/css/layout-nav.css`
26. [CSS] `assets/css/photo-gallery.css`
27. [CSS] `assets/css/video-gallery.css`
28. [CSS] `assets/css/misc.css`
29. [CSS] `assets/css/motion-engine.css`
30. [CSS] `assets/css/gameplay.css`
30a. [CSS] `assets/css/gameplay-arrow.css` — MỚI 07/10/2026 (game Arrow)
31. [CSS] `assets/css/recorder.css`
32. [CSS] `assets/css/perf-hud.css`
33. [CSS] `assets/css/game-panel.css`

</details>

### 2.4 Khung DOM tĩnh (nằm giữa CSS và script nội bộ)

```
#visualizer-stage                    lớp cha CHUNG của toàn bộ sân khấu Visualizer (div thường, không position/transform/z-index
│                                    -> không tạo containing block/stacking context mới). Về Playlist (<1024px) chỉ ẩn lớp này
│                                    và tạm dừng 2 task audioAnalysis + visualizerRender (05/10/2026).
├── #video-player-motion-pointmove   lớp Point Move của Video Player
│   └── video#bg-video               video nền / Video Player (loop muted playsinline). Video giải mã phần cứng trên iOS nằm ở
│                                    layer riêng, CSS không đè lên được -> lớp dự phòng đặt ở #visual-bg-image bên dưới.
├── #visualizer-solid-bg             nền màu Visualizer (bgColor) — tách khỏi <body> để màu không tràn vào status bar
├── #visual-bg-image                 ảnh nền tĩnh VBG (core/visual-bg-photo.js::applyVisualBgImageToDOM)
├── #player-zoom-layer               zoom/pan của người dùng (event/workflow/player-zoom.js), nằm NGOÀI Motion
│   └── #visual-motion-react         lớp React Beat dùng chung (.me-beat-react .me-transition-scope)
│       └── #visual-bg-photo-motion-container   Motion của VBG Photo: 2 lớp ảnh A/B (motion-layer + me-pointmove-pan)
├── canvas#webgl-canvas              canvas WebGL dùng chung (three.js)
└── canvas#visualizer                canvas 2D cho mọi effect còn lại
#app-root                            components/app-mount.js lắp toàn bộ TPL_* vào đây
audio#audio-player                   phần tử phát Song (ẩn)
```

`.me-transition-scope` là điều kiện để transition CSS của Motion chạy: phần tử mang class này nhận `data-transition`
và hướng (`setMotionEngineTransitionType()`/`setMotionEngineTransitionDirections()`, `core/motion-engine.js`).

### 2.5 Bắt log sớm

Shortcut nổi `#btn-emergency-debug` trong `index.html` chỉ là DOM tĩnh. `core/dom-refs.js` lấy tham chiếu; `event/listener/app-settings.js` gắn listener thuộc đúng miền `appSettings` và chỉ gửi message `appSettings.debugConsoleShortcut.open` qua Event Bus. Router `appSettings` chuyển Workflow `workflowAppSettings.openDebugConsoleShortcut()`, sau đó tái sử dụng `_renderDebugConsole()` và toàn bộ Debug Console hiện hữu. Không có panel, buffer log, clipboard handler hay bộ thu console riêng trong `index.html`. Shortcut chỉ hoạt động sau khi Event Bus, Router và Listener đã nạp; nó không phải công cụ cứu hộ khi chính chuỗi nạp này bị lỗi.


`core/debug-console.js` là script nội bộ **đầu tiên**: bọc `console.log/warn/error` để Debug Console (Troubleshooting)
thu được log của mọi file nạp sau. Không phụ thuộc gì.

> `service/boot-preloader.js` (nạp trong `<head>`) đăng ký bộ bắt `error`/`unhandledrejection` sớm, lưu lỗi trước khi Debug Console sẵn sàng. `core/debug-console.js` drain buffer này vào app Debug Console. `core/fatal-error.js` vẫn là file legacy rỗng; không còn dùng để bắt lỗi boot.

34. `core/debug-console.js`

### 2.6 i18n

9 file `lang/patch/*.js` (mỗi file khai 1 biến `LANG_PATCH_*`, thứ tự giữa chúng tự do) rồi `lang/lang.js` gộp bằng
`Object.assign()` và định nghĩa `t()`/`tFormat()`. Phải đứng trước mọi component vì template `TPL_*` gọi `t()` ngay lúc
nạp. Các hàm cần IndexedDB của `lang.js` chỉ chạy khi người dùng thao tác.

35. `lang/patch/patch-common.js`
36. `lang/patch/patch-playlist.js`
37. `lang/patch/patch-visualizer.js`
38. `lang/patch/patch-subtitle-settings.js`
39. `lang/patch/patch-settings-misc.js`
40. `lang/patch/patch-file-manager.js`
41. `lang/patch/patch-subtitle-editor.js`
42. `lang/patch/patch-video-preview.js`
43. `lang/patch/patch-app-panel-nav.js`
44. `lang/lang.js` — cần: mọi `lang/patch/*.js` (LANG_PATCH_*)

### 2.7 Icon

`assets/icon/icons.js` (chỉ dữ liệu `ICON_REGISTRY`) rồi `core/ui-theme/icon-svg-ui.js` (`iconSvg()`, ngoại lệ Rule 3e).
Đứng trước mọi component vì nhiều template gọi `iconSvg()` lúc nạp.

45. `assets/icon/icons.js`
46. `core/ui-theme/icon-svg-ui.js`

### 2.8 Components

Mỗi file chỉ định nghĩa `TPL_*` (chuỗi HTML tĩnh) hoặc hàm `render*()` trả chuỗi — chưa đụng DOM. Ràng buộc nội bộ:
`gameplay-overlay.js` và `recorder-overlay.js` trước `visualizer-overlay.js` (nội suy `TPL_GAMEPLAY_OVERLAY`,
`TPL_RECORDER_OVERLAY`); `core/google-fonts-list.js` trước `element-style-editor-drawer.js` (đọc `listGoogleFont`).

<details><summary>Thứ tự (40 mục)</summary>

47. `components/loading-shield.js` — cần: `lang/lang.js` (t)
48. `components/app-view-stack.js`
49. `components/playlist-view.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg)
50. `components/gameplay-overlay.js` — cần: `core/ui-theme/icon-svg-ui.js` (iconSvg)
51. `components/recorder-overlay.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg)
52. `components/zip-download-parts.js`
53. `components/visualizer-overlay.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg); `components/gameplay-overlay.js` (TPL_GAMEPLAY_OVERLAY); `components/recorder-overlay.js` (TPL_RECORDER_OVERLAY)
54. `components/bottom-player.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg)
55. `components/playlist-sort-drawer.js`
56. `components/playlist-filter-drawer.js`
57. `components/app-bottom-nav.js` — cần: `core/ui-theme/icon-svg-ui.js` (iconSvg); `lang/lang.js` (t)
58. `components/settings/playlist-view.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg)
59. `components/settings/language.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg)
60. `components/settings/app-settings-main.js`
61. `components/settings/troubleshooting.js`
62. `components/perf-hud.js`
63. `components/game-panel.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg)
64. `components/statis-panel.js` — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg); lúc chạy: `escapeHtml()`, `formatListenTime()` (core/listen-stats.js)
65. `components/debug-console-drawer.js`
66. `components/file-manager-storage.js`
67. `components/generic-drawer.js`
68. `components/eq-presets-drawer.js`
69. `components/custom-effect-drawer.js`
70. `core/google-fonts-list.js`
71. `components/element-style-editor-drawer.js`
72. `components/items.js`
73. `components/settings/visualizer-display-panel.js`
74. `components/settings/visualizer-auto-switch-drawer.js`
75. `components/subtitle-settings-drawer.js`
76. `components/motion-settings-drawer.js`
76a. `components/image-edit-modals.js` — MỚI 12/10/2026 (body modal sửa chữ layer Photo — plan-event-bus-wiring đợt 6a)
76a2. `components/image-edit-drawers.js` — MỚI 16/10/2026 (lưới công cụ + danh sách Layer của trình sửa ảnh — plan-debt-domains đợt 15); lúc chạy: `buildDrawerHeaderHtml` (components/generic-drawer.js), `escapeHtml`
76b. `components/image-preview-modal.js` — MỚI 13/10/2026 (markup modal xem/sửa ảnh — plan-debt-domains đợt 7)
76c. `components/media-gallery.js` — MỚI 13/10/2026 (markup lưới ảnh/video nhóm ngày + khung picker — đợt 7)
77. `components/visual-bg-settings-drawer.js`
78. `components/visual-bg-gradient-drawer.js`
79. `components/visual-bg-video-audio-drawer.js`
80. `components/settings/player-display-settings.js`
81. `components/settings/recorder-settings.js`
82. `components/settings/pagination.js`
82a. `components/settings/theme.js` — MỚI 14/10/2026 (thân màn Settings > Theme + 3 card nền Morphin — plan-debt-domains đợt 8) — cần: `lang/lang.js` (t); `core/ui-theme/icon-svg-ui.js` (iconSvg); lúc chạy: `core/theme-background.js` (THEME_GLASS_*)
82a. `components/pagination-controls.js` — MỚI 13/10/2026 (template thanh phân trang, dời từ core/pagination-ui.js — plan-debt-domains đợt 3)
83. `components/gesture-settings-drawer.js`
83a. `components/info-icon.js` — MỚI 13/10/2026 (renderInfoIconHtml/renderInfoPopoverHtml — plan-debt-domains đợt 1); gọi lúc chạy: `escapeHtml()` (core/modal-choice-ui.js), `iconSvg()`
83b. `components/password-methods.js` — MỚI 18/12/2026; chỉ render UI Password/PIN/Pattern, cần: `lang/lang.js` (`t()`); không có listener hay nghiệp vụ.

</details>

### 2.9 `components/app-mount.js`

Lắp các `TPL_*` vào `#app-root` (đổi tên từ `main.js` ở gốc dự án, 07/10/2026). Đứng **cuối** khối Components. Từ đây mọi phần tử có `id` mới tồn tại thật, nên `core/dom-refs.js` và listener
(đọc ref DOM lúc nạp) phải đứng sau.

84. `components/app-mount.js` — cần: `components/loading-shield.js` (TPL_LOADING_SHIELD); `components/app-view-stack.js` (TPL_APP_VIEW_STACK_OPEN, TPL_APP_VIEW_STACK_CLOSE_SIDE, TPL_APP_VIEW_STACK_CLOSE_OUTER); `components/playlist-view.js` (TPL_PLAYLIST_VIEW); `components/app-bottom-nav.js` (TPL_APP_BOTTOM_NAV); `components/game-panel.js` (TPL_GAME_PANEL); `components/statis-panel.js` (TPL_STATIS_PANEL); `components/bottom-player.js` (TPL_BOTTOM_PLAYER); `components/generic-drawer.js` (TPL_GENERIC_DRAWER); `components/visualizer-overlay.js` (TPL_VISUALIZER_OVERLAY)

### 2.10 Nền dùng chung

`service/z-index.js` (bảng z-index tập trung) trước mọi core dùng `Z_INDEX`; các modal dùng chung tự dựng DOM
(`modal-choice-ui`, `info-icon-ui`, `time-picker-modal`, `slider-input-modal`) nạp sớm vì nhiều nơi gọi;
`event/listener/app-boot.js` đăng ký `DOMContentLoaded` → `app.boot` (gửi qua bus khi sự kiện xảy ra, lúc đó mọi file
đã nạp).

85. `service/z-index.js`
86. `core/modal-choice-ui.js`
87. `core/info-icon-ui.js`
88. `core/time-picker-modal.js`
89. `core/slider-input-modal.js`
90. `core/fatal-error.js`
91. `event/listener/app-boot.js`

### 2.11 State và cấu hình

`service/operation.js` (toán tử dùng chung cho Block/VMState), `service/state.js` (lõi `AppState`/`appState`,
`AppConfig`) rồi các package `service/state/*.js` (mỗi file mở rộng `AppState` lúc nạp), `service/audio-analysis.js`
(kho `audioAnalysis`), cuối cùng `core/config.js` (khởi tạo `appConfig` các domain lúc nạp).

<details><summary>Thứ tự (29 mục)</summary>

92. `service/operation.js`
93. `service/state.js`
94. `service/state/playlist.js` — cần: `service/state.js` (AppState)
95. `service/state/player.js` — cần: `service/state.js` (AppState)
96. `service/state/visualizer-runtime.js` — cần: `service/state.js` (AppState)
97. `service/state/visualizer-scenes.js` — cần: `service/state.js` (AppState)
98. `service/state/three-vortex.js` — cần: `service/state.js` (AppState)
99. `service/state/three-connector.js` — cần: `service/state.js` (AppState)
100. `service/state/audio-engine.js` — cần: `service/state.js` (AppState)
101. `service/audio-analysis.js`
102. `service/state/subtitle.js` — cần: `service/state.js` (AppState)
103. `service/state/shuffle-repeat.js` — cần: `service/state.js` (AppState)
104. `service/state/visual-bg.js` — cần: `service/state.js` (AppState)
105. `service/state/video-player-mode.js` — cần: `service/state.js` (AppState)
106. `service/state/photo-player-mode.js` — cần: `service/state.js` (AppState)
107. `service/state/player-zoom.js` — cần: `service/state.js` (AppState)
108. `service/state/wakelock-tab.js` — cần: `service/state.js` (AppState)
109. `service/state/auto-switch.js` — cần: `service/state.js` (AppState)
110. `service/state/listen-stats.js` — cần: `service/state.js` (AppState)
111. `service/state/app-misc.js` — cần: `service/state.js` (AppState)
112. `service/state/file-manager.js` — cần: `service/state.js` (AppState)
113. `service/state/generic-drawer.js` — cần: `service/state.js` (AppState)
114. `service/state/app-panel-nav.js` — cần: `service/state.js` (AppState)
115. `service/state/element-style-editor.js` — cần: `service/state.js` (AppState)
116. `service/state/gameplay-runtime.js` — cần: `service/state.js` (AppState)
117. `service/state/recorder.js` — cần: `service/state.js` (AppState)
118. `service/state/motion-presets.js` — cần: `service/state.js` (AppState)
119. `service/state/record/index.js` — cần: `service/state.js` (appState)
120. `core/config.js` — cần: `service/state.js` (AppConfig, appConfig)

</details>

### 2.12 Core

Phần lớn chỉ khai báo hàm. Xen giữa có vài file không thuộc `core/`, đặt cạnh nơi dùng:
`event/store.js` (`EventStore` — `core/playlist/actions.js` tạo store lúc nạp), `core/dom-refs.js` (ref DOM + biến
runtime, cần `components/app-mount.js`), `service/task-manager.js`, `service/db.js`, `service/component-dynamic.js`,
`service/blob-url.js`, `service/song-key-cipher.js`, `service/password-crypto.js`, `service/password-store.js`, `service/password-session.js`, `event/workflow/generic-drawer-helpers.js`,
`event/workflow/media-transform-helpers.js`, `lang/language-settings.js` — các file này không có ràng buộc lúc nạp với
core xung quanh. Nhóm visualizer: `core/visualizer/*` rồi `core/visualizer/groups/<group>/common.js` (group nào có) trước style
của group.

<details><summary>Thứ tự (142 mục)</summary>

121. `core/custom-effect.js`
122. `core/custom-effect-drawer-ui.js`
123. `core/element-style-editor.js`
123a. `core/element-style-editor-ui.js` — MỚI 12/10/2026 (ô màu đối ứng, danh sách font, xoá style preview)
123b. `core/gesture-settings-ui.js` — MỚI 13/10/2026 (fillGestureSettingsPanel — plan-debt-domains đợt 1)
124. `event/store.js`
125. `core/dom-refs.js`
127. `core/sav-logo.js`
128. `service/task-manager.js`
129. `service/db.js`
130. `service/component-dynamic.js`
131. `service/blob-url.js`
132. `service/song-key-cipher.js`
132a. `service/password-crypto.js` — Credential Engine dùng Web Crypto; không phụ thuộc Core/DB và không có side effect lúc nạp.
133. `core/file-manager/folder.js`
133a. `core/password.js` — Password Core thuần; không phụ thuộc UI/Workflow/DB/Event Bus.
133b. `core/password-prompt-ui.js` — adapter prompt/alert; cần Password Core và các tiện ích i18n/modal đã nạp trước.
132b. `service/password-store.js` — adapter credential store; cần `core/password.js` + `service/db.js`.
132c. `service/password-session.js` — RAM-only Session Manager; cần `core/password.js`.
134. `core/file-manager/folder-picker-ui.js`
135. `core/pagination.js`
136. `core/pagination-ui.js`
137. `core/file-manager/image.js`
138. `core/file-manager/photo-ui.js`
138-1. `core/image-edit-ui.js` — MỚI 16/10/2026 (ghi DOM/canvas trình sửa ảnh + danh sách Layer — đợt 15); không phụ thuộc lúc nạp
138a. `core/file-manager/gallery-window.js` — MỚI 13/10/2026 (core thuần badge lưới — đợt 7)
138b. `core/file-manager/gallery-window-ui.js` — MỚI 13/10/2026 (ghi DOM lưới nhóm ngày — đợt 7)
138c. `core/image-load-ui.js` — MỚI 12/10/2026 (decodeImageFromUrl/renderImageScaledToJpegBlob/releaseDecodedImage — plan-event-bus-wiring đợt 6b-1); gọi lúc chạy từ event/workflow/file-manager-photo.js, file-manager-storage.js, visualizer/shape.js
138d. `core/dynamic-object-ui.js` — adapter sự kiện đối tượng tạo động + `requestVideoFrameOnce()` (ngoại lệ chính thức); không phụ thuộc; gọi lúc chạy từ event/workflow/recorder.js, video-thumb-extract.js, video-player.js
138e. `core/media-element-ui.js` — gán nguồn/nạp lại/tua/phát/dừng phần tử media nhận qua tham số; không phụ thuộc; gọi lúc chạy từ event/workflow/{player,player-controls,video-player,visual-bg-video,video-thumb-extract}.js
139. `core/media-picker-drawer-ui.js`
140. `core/photo-editor-engine.js`
141. `core/media-transform.js`
142. `core/file-manager/video.js`
143. `core/ui-theme/light.js`
144. `core/ui-theme/dark.js`
145. `core/ui-theme/morphin.js`
146. `core/ui-theme/registry.js` — cần: `core/ui-theme/light.js` (UI_THEME_LIGHT); `core/ui-theme/dark.js` (UI_THEME_DARK); `core/ui-theme/morphin.js` (UI_THEME_MORPHIN)
147. `core/ui-theme/apply-ui.js` — cần: `core/ui-theme/light.js` (UI_THEME_LIGHT)
148. `core/ui-theme/status-bar-color.js`
149. `core/generic-drawer.js` — cần: `service/z-index.js` (Z_INDEX)
150. `event/workflow/generic-drawer-helpers.js`
151. `core/app-panel-nav.js`
152. `core/placeholder-panel.js`
153. `core/app-settings-ui.js`
154. `core/settings-carousel-ui.js`
155. `event/workflow/media-transform-helpers.js`
156. `core/dropdown-menu.js`
157. `core/file-manager/cleanup.js`
158. `core/motion-engine.js`
158a. `core/motion-runner.js` — MỚI 22/10/2026 (tính toán 3 runner Motion, đợt 22b); gọi lúc chạy từ event/workflow/motion-{transition,point-move,beat-react}-runner.js
159. `core/motion-presets.js`
159a. `core/motion-presets-ui.js` — MỚI 22/10/2026 (ghi DOM các màn Cấu hình Motion, đợt 22a); gọi lúc chạy từ event/workflow/motion-presets.js; cần lúc chạy: lang/lang.js (tFormat)
160. `core/player-display-settings.js`
161. `core/player-display-apply.js`
162. `core/point-move-timing-ui.js`
163. `core/upload-validation.js`
164. `core/listen-stats.js`
165. `core/loading-shield-util.js`
166. `core/webgl/three-vortex.js`
167. `core/webgl/three-connector.js`
168. `core/webgl/three-common.js`
169. `core/visualizer-control-center.js`
170. `core/visualizer-gesture.js`
171. `core/player-zoom.js`
172. `core/number-countup.js`
173. `core/gameplay/engine.js`
174. `core/gameplay/engine-ui.js`
175. `core/gameplay/circle-mode.js`
176. `core/gameplay/circle-mode-ui.js`
176a. `core/gameplay/arrow.js` — cấu hình, logic chơi và tính toán tương tác Arrow (không sở hữu presentation)
177. `core/gameplay/catalog.js`
178. `core/gameplay/game-panel-ui.js`
178a. `core/statis-panel.js` — MỚI 13/10/2026 (phép tính thuần panel Statistics — plan-debt-domains đợt 6)
179. `core/statis-panel-ui.js`
180. `core/hud.js`
181. `core/visual-bg-common.js`
182. `core/visual-bg-video.js`
183. `core/visual-bg-photo.js`
183a. `core/visual-bg-panel-ui.js` — ghi DOM các màn Visual Background + nút "Chọn" picker; không phụ thuộc lúc nạp (gọi `t()` lúc chạy); dùng bởi `event/workflow/visual-bg-common.js`
184. `core/subtitle/subtitle-transition.js`
185. `core/subtitle/subtitle-style-settings.js`
186. `core/subtitle/subtitle-display-ui.js`
187. `core/subtitle/subtitle-karaoke.js`
188. `core/subtitle/subtitle-karaoke-display.js`
189. `core/subtitle/subtitle-karaoke-display-ui.js`
190. `core/wakelock.js`
190a. `core/app-visibility.js` — MỚI 16/10/2026 (phép tính thuần ẩn/hiện app — đợt 13)
191. `core/color-utils.js`
192. `core/canvas-scene-setup.js`
193. `core/song-search.js`
194. `core/playlist/state.js`
195. `core/playlist/order.js`
196. `core/playlist/render.js`
196a. `core/playlist/node-ui.js` — MỚI 20/10/2026 (đợt 18b: tạo/ẩn/hiện/gỡ/đặt chỗ node Playlist); lúc chạy: `service/component-dynamic.js` (instantiateComponent)
197. `core/playlist/loader.js`
198. `core/playlist/actions.js` — cần: `event/store.js` (EventStore — tạo `playlistStore` lúc nạp)
199. `core/playlist/main.js` — không chạy gì lúc nạp (đồng bộ Kiểu xem/Nguồn lúc boot: `workflowPlaylist.syncPlaylistSettingsUI()`)
200. `core/playlist/filter.js`
201. `core/playlist/filter-presets.js`
201a. `core/playlist/filter-rule-ui.js` — MỚI 13/10/2026 (DOM hàng rule filter — plan-debt-domains đợt 4)
202. `core/playlist/scope.js`
203. `core/playlist/selection.js`
204. `core/playlist/bulk-actions.js`
205. `core/player-controls.js`
206. `core/video-player.js`
207. `core/photo-player.js`
207a. `core/record-art-ui.js` — MỚI 14/10/2026 (mountRecordArt/setRecordArtSrc — #record-art dựng lại mỗi lần đổi media, đợt 11); cần `service/component-dynamic.js`; gọi lúc chạy từ event/workflow/photo-player.js
208. `core/video-player-capture.js`
209. `core/eq-presets.js`
209a. `core/eq-presets-drawer-ui.js` — MỚI 12/10/2026 (setEqBandValueText — Edit EQ, plan-event-bus-wiring đợt 1)
210. `core/audio-engine.js`
211. `core/recorder.js`
212. `core/recorder-ui.js`
213. `core/perf-hud.js`
214. `core/perf-hud-ui.js`
215. `core/visualizer-ui-visibility.js`
216. `core/audio-analysis.js`
217. `core/visualizer/effect-paint.js`
218. `core/visualizer/stats-bar.js`
219. `core/audio-tempo.js`
220. `core/rubik-math.js`
221. `core/about-stats.js`
222. `core/app-recovery.js`
223. `lang/language-settings.js`
224. `core/id3-export.js`
225. `core/streaming-zip.js`
226. `core/storage-manager.js`
226a. `core/device-detect.js` — MỚI 21/10/2026 (detectDeviceWithUaParser/summarizeDeviceInfo/formatDeviceInfoLog); cần lúc chạy: ua-parser-js (CDN)
227. `core/zip-download-ui.js`
228. `core/visualizer/visualizer-display.js`
228a. `core/visualizer/effect-picker-ui.js` — MỚI 14/10/2026 (setEffectPickerStyleOptionsUi — modal chọn effect, đợt 12); gọi lúc chạy từ event/workflow/visualizer-display.js
229. `core/auto-switch-visual.js`
229a. `core/auto-switch-visual-ui.js` — MỚI 12/10/2026 (DOM phiên kéo thả item Auto-Switch — plan-event-bus-wiring đợt 4)
230. `core/visualizer/draw/water-drop.js`
231. `core/visualizer/draw/window-frame.js`
232. `core/visualizer/draw/flying-note-ui.js`
233. `core/visualizer/beat-window.js`
234. `core/visualizer/frame-clock.js`
235. `core/visualizer/tonotopic.js`
236. `core/visualizer/draw/screen-flash.js`
237. `core/visualizer/draw/screen-flash-alpha.js`
238. `core/visualizer/groups/bar/common.js`
239. `core/visualizer/groups/bar/mirror.js`
240. `core/visualizer/groups/bar/cascade.js`
241. `core/visualizer/groups/bar/dot.js`
242. `core/visualizer/groups/bar/black-hole.js`
244. `core/visualizer/groups/shape/rubik.js`
245. `core/visualizer/groups/shape/clock.js`
246. `core/visualizer/groups/vortex/common.js`
247. `core/visualizer/groups/vortex/rings.js`
248. `core/visualizer/groups/vortex/bars.js`
249. `core/visualizer/groups/vortex/wave.js`
250. `core/visualizer/groups/falling/common.js`
251. `core/visualizer/groups/falling/glass.js`
252. `core/visualizer/groups/falling/street.js`
254. `core/visualizer/groups/lighting/thunder.js`
255. `core/visualizer/groups/lighting/fireworks.js`
256. `core/visualizer/groups/connector/common.js`
257. `core/visualizer/groups/connector/circuit.js`

</details>

### 2.13 Workflow vòng render và phân tích audio

`event/workflow/audio-engine.js` (dựng audio graph, khởi động vòng lặp), `audio-analysis.js`, `visualizer-render.js`
(host 2 task `raf`), rồi workflow theo group `event/workflow/visualizer/*.js` — mỗi file tự đăng ký vào
`workflowVisualizerRender` lúc nạp nên phải đứng sau host. Các file này chạy ngoài Listener→Router (vòng `raf` tự nuôi,
xem [event-bus-flow.md](./event-bus-flow.md) mục 1).

257a. `event/workflow/config.js` — MỚI 19/10/2026 (plan-debt-domains đợt 16: lưu/nạp vizConfig, `workflowConfig`); lúc chạy: `core/config.js`, `service/db.js`, `service/blob-url.js`, `core/auto-switch-visual.js`
258. `event/workflow/audio-engine.js`
259. `event/workflow/audio-analysis.js` — cần: `core/audio-tempo.js` (createOnsetEnvelope, TEMPO_ENVELOPE_CAPACITY, TEMPO_WINDOW_MS…); `core/audio-analysis.js` (AUDIO_FEATURE_BANDS, AUDIO_FEATURE_RING_CAPACITY)
260. `event/workflow/visualizer-render.js`
261. `event/workflow/visualizer/beat-window.js`
262. `event/workflow/visualizer/bar.js` — cần: `core/visualizer/groups/bar/dot.js` (DOT_VIB_SLOTS); `core/visualizer/beat-window.js` (createBeatFluxWindow); `event/workflow/visualizer-render.js` (workflowVisualizerRender)
263. `event/workflow/visualizer/falling.js` — cần: `core/visualizer/beat-window.js` (createBeatFluxWindow); `event/workflow/visualizer-render.js` (workflowVisualizerRender)
264. `event/workflow/visualizer/lighting.js` — cần: `core/visualizer/beat-window.js` (createBeatFluxWindow); `event/workflow/visualizer-render.js` (workflowVisualizerRender)
265. `event/workflow/visualizer/shape.js` — cần: `event/workflow/visualizer-render.js` (workflowVisualizerRender)
266. `event/workflow/visualizer/vortex.js` — cần: `core/visualizer/beat-window.js` (createBeatFluxWindow); `event/workflow/visualizer-render.js` (workflowVisualizerRender)
267. `event/workflow/visualizer/connector.js` — cần: `core/visualizer/beat-window.js` (createBeatFluxWindow); `event/workflow/visualizer-render.js` (workflowVisualizerRender)

### 2.14 Hạ tầng sự kiện

`event/bus.js` (`eventBus`), `event/block.js` (đăng ký Block gate lúc nạp), `event/virtual-machine-state.js`.
Phải đứng trước mọi router.

268. `event/bus.js`
269. `event/block.js` — cần: `event/bus.js` (eventBus); `lang/lang.js` (t)
270. `event/virtual-machine-state.js`

### 2.15 Cụm sự kiện

Mỗi cụm theo đúng `workflow → router → listener`: router gọi `eventBus.register()` lúc nạp; listener đọc ref DOM và gắn
sự kiện lúc nạp (cần `core/dom-refs.js`, đôi khi cần workflow của cụm). Workflow dùng chung nhiều cụm (vd
`playlist-order`, `playlist-render`, `playlist-scope`, `motion-*-runner`, `motion-stage`, `video-motion-surface`,
`number-countup`) đứng trước cụm đầu tiên dùng tới; `visual-bg-common.js` trước `visual-bg-video.js`/`visual-bg-photo.js`
(2 file này mở rộng `workflowVisualBg` lúc nạp).

<details><summary>Thứ tự (140 mục)</summary>

271. `event/workflow/info-icon.js`
272. `event/router/info-icon.js` — cần: `event/bus.js` (eventBus)
273. `event/listener/info-icon.js`
274. `event/router/generic-drawer.js` — cần: `event/bus.js` (eventBus)
275. `event/listener/generic-drawer.js` — cần: `core/dom-refs.js` (genericDrawerBody)
276. `core/settings-misc-ui.js`
277. `event/workflow/settings-misc.js`
278. `event/router/settings-misc.js` — cần: `event/bus.js` (eventBus)
279. `event/listener/settings-misc.js` — cần: `core/dom-refs.js` (btnLoadingShieldDebug, btnRestartApp)
280. `event/workflow/playlist-order.js`
281. `event/workflow/playlist-render.js`
281a. `event/workflow/folder.js` — MỚI 13/10/2026 (đợt Folder); không cần gì lúc nạp (bảng `FOLDER_SETTING_WRITER_BY_FIELD` chỉ chứa arrow); lúc chạy: `service/db.js`, `core/file-manager/folder.js`, `workflowPlaylistScope`
281b. `event/workflow/password.js` — Password Folder workflow; lúc chạy: Password Store/Crypto/Session, `service/db.js`, `workflowFileManagerFolderBrowser`.
282. `event/workflow/playlist-scope.js` — cần: `service/db.js` (getAllSongRecords, getSongRecordsByKeys, getAllVideoRecords…)
283. `event/workflow/filter-rule-edit.js`
284. `event/workflow/playlist-filter-presets.js`
285. `event/router/playlist-filter-presets.js` — cần: `event/bus.js` (eventBus)
286. `event/listener/playlist-filter-presets.js` — cần: `core/dom-refs.js` (genericDrawerBody)
286a. `event/workflow/timeout.js` — MỚI 19/10/2026 (đợt 17b: `workflowTimeout.race()`/`heartbeat()` qua taskManager)
286a2. `event/workflow/audio-duration.js` — MỚI 20/10/2026 (đợt 18a: `workflowAudioDuration.read()` đọc thời lượng file nhạc qua `<audio>` tạm); lúc chạy: `core/dynamic-object-ui.js`, `core/playlist/loader.js` (resolveProbedAudioDuration), `service/blob-url.js`
286b. `event/workflow/streaming-zip.js` — MỚI 19/10/2026 (đợt 17b: điều phối zip OPFS Path A/B, `workflowStreamingZip`); lúc chạy: `core/streaming-zip.js`, `core/dynamic-object-ui.js`, `event/workflow/timeout.js`
287. `event/workflow/zip-download.js` — cần: `core/upload-validation.js` (MEDIA_FILE_MAX_BYTES)
288. `event/router/zip-download.js` — cần: `event/bus.js` (eventBus)
289. `event/workflow/media-in-use.js`
290. `event/router/media-in-use.js` — cần: `event/bus.js` (eventBus)
291. `event/workflow/file-manager-storage.js`
292. `event/router/file-manager-storage.js` — cần: `event/bus.js` (eventBus)
293. `event/workflow/file-manager-folder-browser.js` — cần: `core/ui-theme/icon-svg-ui.js` (iconSvg)
294. `event/router/file-manager-folder-browser.js` — cần: `event/bus.js` (eventBus)
294a. `event/router/password.js` — cần: `event/bus.js` (eventBus), `event/workflow/password.js`.
295. `event/listener/file-manager-storage.js` — cần: `core/dom-refs.js` (genericDrawerBody)
296. `event/workflow/visual-bg-photo-motion.js`
297. `event/workflow/motion-presets.js`
298. `event/router/motion-presets.js` — cần: `event/bus.js` (eventBus)
299. `event/listener/motion-presets.js` — cần: `core/dom-refs.js` (genericDrawerBody, genericDrawerHeader)
300. `event/workflow/motion-transition-runner.js`
301. `event/workflow/motion-point-move-runner.js`
302. `event/workflow/motion-beat-react-runner.js`
303. `event/workflow/motion-stage.js`
304. `event/workflow/video-motion-surface.js`
305. `event/workflow/player-display-settings.js`
306. `event/workflow/pagination.js`
307. `event/workflow/visual-bg-common.js` — Folder origin cần `workflowPassword` (event/workflow/password.js) khi chạy.
308. `event/workflow/visual-bg-video.js` — cần: `event/workflow/visual-bg-common.js` (workflowVisualBg)
309. `event/workflow/visual-bg-photo.js` — cần: `event/workflow/visual-bg-common.js` (workflowVisualBg)
310. `event/router/visual-bg.js` — cần: `event/bus.js` (eventBus)
311. `event/listener/visual-bg.js` — cần: `core/dom-refs.js` (genericDrawerBody, bgVideoElement)
312. `event/workflow/gesture-settings.js`
313. `event/router/gesture-settings.js` — cần: `event/bus.js` (eventBus)
314. `event/listener/gesture-settings.js` — cần: `core/dom-refs.js` (genericDrawerBody)
315. `event/workflow/video-thumb-extract.js`
316. `event/workflow/photo-duration.js`
317. `event/workflow/video-frame-capture.js`
318. `event/workflow/file-manager-photo.js`
319. `event/router/file-manager-photo.js` — cần: `event/bus.js` (eventBus)
320. `event/workflow/image-edit.js`
321. `event/router/image-edit.js` — cần: `event/bus.js` (eventBus)
322. `event/listener/image-edit.js` — cần: `core/dom-refs.js` (genericDrawerBody/Header), `event/bus.js`
323. `event/workflow/file-manager-cleanup.js`
324. `event/router/file-manager-cleanup.js` — cần: `event/bus.js` (eventBus)
325. `event/workflow/photo-gallery-window.js`
326. `event/workflow/video-gallery-window.js`
327. `event/workflow/player.js`
328. `event/workflow/playlist.js` — cần: `core/ui-theme/icon-svg-ui.js` (iconSvg)
329. `event/router/playlist.js` — cần: `event/bus.js` (eventBus)
330. `event/listener/playlist.js` — cần: `core/dom-refs.js` (25 biến DOM)
331. `event/workflow/app-settings.js`
332. `event/router/app-settings.js` — cần: `event/bus.js` (eventBus)
332a. `event/listener/app-settings.js` — cần: `core/dom-refs.js` (btnEmergencyDebug), `event/bus.js` (eventBus)
333. `event/workflow/placeholder-panels.js`
334. `event/router/placeholder-panels.js` — cần: `event/bus.js` (eventBus)
335. `event/listener/placeholder-panels.js` — cần: `core/dom-refs.js` (btnGamePanelClose, btnStatisPanelClose)
336. `event/workflow/app-panel-nav.js`
337. `event/router/app-panel-nav.js` — cần: `event/bus.js` (eventBus)
338. `event/listener/app-panel-nav.js` — cần: `core/dom-refs.js` (appBottomNav)
339. `event/workflow/video-player.js`
340. `event/router/video-player.js` — cần: `event/bus.js` (eventBus)
341. `event/listener/video-player.js` — cần: `core/dom-refs.js` (bgVideoElement, btnCaptureVideoFrame); `event/block.js` (Block gate `playerControls.video.*`)
342. `event/workflow/photo-player.js`
343. `event/workflow/number-countup.js`
344. `event/workflow/gameplay-engine.js` — shared Canvas ownership + mode lifecycle/render/input forwarding
345. `event/workflow/gameplay.js` — cần: `core/dom-refs.js` (gameplayLayer, gameplayViewport, gameplayCanvas); `core/gameplay/circle-mode.js` (createCircleBeatTracker — gọi lúc nạp)
345a. `event/workflow/gameplay-arrow.js` — cần: `core/dom-refs.js` (gameplayLayer, gameplayViewport, gameplayRawInputSurface); `event/workflow/gameplay-engine.js` (GAMEPLAY_TIER_LABEL_KEY_BY_NAME; resolveEndModalLabels lúc chạy)
346. `event/router/gameplay.js` — cần: `event/bus.js` (eventBus)
347. `event/listener/gameplay.js` — cần: `core/dom-refs.js` (btnGameplayExit, gameplayRawInputSurface)
348. `event/workflow/game-catalog.js`
349. `event/router/game-catalog.js` — cần: `event/bus.js` (eventBus)
350. `event/listener/game-catalog.js` — cần: `core/dom-refs.js` (gamePanelList)
351. `event/workflow/statis-panel.js`
352. `event/router/statis-panel.js` — cần: `event/bus.js` (eventBus)
353. `event/listener/statis-panel.js` — cần: `core/dom-refs.js` (statisPanelBody)
354. `event/workflow/listen-stats.js`
355. `event/workflow/player-controls.js`
356. `event/router/player-controls.js` — cần: `event/bus.js` (eventBus)
357. `event/listener/player-controls.js` — cần: `core/player-controls.js` (STACKED_SCREEN_LAYOUT_QUERY); `core/dom-refs.js` (10 biến DOM)
358. `event/workflow/custom-effect.js`
359. `event/workflow/element-style-editor.js`
360. `event/workflow/visualizer-display.js`
361. `event/router/visualizer-display.js` — cần: `event/bus.js` (eventBus)
362. `event/listener/visualizer-display.js` — cần: `core/dom-refs.js` (btnCycleMode, genericDrawerBody)
363. `event/router/custom-effect.js` — cần: `event/bus.js` (eventBus)
364. `event/listener/custom-effect.js` — cần: `core/dom-refs.js` (genericDrawerBody, genericDrawerHeader)
364a. `event/router/element-style-editor.js` — MỚI 12/10/2026 — cần: `event/bus.js` (eventBus)
364b. `event/listener/element-style-editor.js` — MỚI 12/10/2026 — cần: `core/dom-refs.js` (genericDrawerBody, genericDrawerHeader)
365. `event/router/visualizer-viewport.js` — cần: `event/bus.js` (eventBus)
366. `event/listener/visualizer-viewport.js`
366a. `core/theme-background.js` — MỚI 14/10/2026 (phép tính thuần nền App Panel / status bar / preloader — đợt 8)
367. `core/theme-background-ui.js`
367a. `core/player-control-style.js` — MỚI 20/10/2026 (kiểu nền, độ đục, bìa nút Play, chỗ neo phụ đề của Bottom Player); cần lúc chạy: `core/config.js` (appConfigViz)
367b. `core/player-control-settings-ui.js` — MỚI 20/10/2026 (cụm Player control ở Settings > Theme); cần lúc chạy: `event/bus.js` (eventBus)
368. `event/workflow/theme.js`
369. `event/router/theme.js` — cần: `event/bus.js` (eventBus)
370. `event/listener/theme.js` — cần: `core/dom-refs.js` (appStack)
370a. `event/workflow/wakelock.js` — MỚI 16/10/2026 (đợt 13)
370b. `event/router/wakelock.js` — cần: `event/bus.js` (eventBus)
370c. `event/listener/wakelock.js` — cần: `event/bus.js` (eventBus)
371. `event/workflow/app-visibility.js`
372. `event/router/app-visibility.js` — cần: `event/bus.js` (eventBus)
373. `event/listener/app-visibility.js`
374. `event/workflow/recorder.js`
375. `event/router/recorder.js` — cần: `event/bus.js` (eventBus)
376. `event/listener/recorder.js` — cần: `core/dom-refs.js` (btnRecordStart, btnRecorderStop)
377. `event/workflow/perf-hud.js`
378. `event/router/perf-hud.js` — cần: `event/bus.js` (eventBus)
379. `event/listener/perf-hud.js`
380. `event/workflow/sav-logo.js`
381. `event/router/sav-logo.js` — cần: `event/bus.js` (eventBus)
382. `event/listener/sav-logo.js` — cần: `core/dom-refs.js` (savLogo); `core/sav-logo.js` (hasRealHoverDevice)
383. `event/workflow/language-settings.js`
384. `event/router/language-settings.js` — cần: `event/bus.js` (eventBus)
385. `event/listener/language-settings.js` — cần: `core/dom-refs.js` (3 biến DOM)
386. `event/workflow/playlist-empty-state.js`
387. `event/router/playlist-empty-state.js` — cần: `event/bus.js` (eventBus)
388. `event/listener/playlist-empty-state.js` — cần: `core/dom-refs.js` (btnPlaylistEmptyPlay, btnPlaylistEmptyShuffle)
389. `event/workflow/subtitle-modal.js`
390. `event/workflow/auto-switch-visual.js`
391. `event/router/auto-switch-visual.js` — cần: `event/bus.js` (eventBus)
392. `event/listener/auto-switch-visual.js` — cần: `core/dom-refs.js` (genericDrawerBody)
393. `event/router/visualizer-control-center.js` — cần: `event/bus.js` (eventBus)
394. `event/listener/visualizer-control-center.js` — cần: `core/dom-refs.js` (3 biến DOM)
395. `event/workflow/hud.js`
396. `event/router/hud.js` — cần: `event/bus.js` (eventBus)
397. `event/listener/hud.js` — cần: `core/dom-refs.js` (5 biến DOM)
398. `event/workflow/visualizer-gesture.js` — cần: `core/dom-refs.js` (6 biến DOM)
399. `event/router/visualizer-gesture.js` — cần: `event/bus.js` (eventBus)
400. `event/listener/visualizer-gesture.js` — cần: `core/dom-refs.js` (visualizerGestureSurface)
401. `event/workflow/player-zoom.js` — cần: `core/player-zoom.js` (PLAYER_ZOOM_DEFAULT)
402. `event/router/player-zoom.js` — cần: `event/bus.js` (eventBus)
403. `event/listener/player-zoom.js` — cần: `core/dom-refs.js` (btnPlayerZoom, playerZoomSurface)
404. `event/workflow/subtitle-display.js`
405. `event/workflow/subtitle-style-settings.js`
406. `event/router/subtitle-style-settings.js` — cần: `event/bus.js` (eventBus)
407. `event/listener/subtitle-style-settings.js` — cần: `core/dom-refs.js` (genericDrawerBody)
408. `event/workflow/eq-presets.js`
409. `event/router/eq-presets.js` — cần: `event/bus.js` (eventBus)
410. `event/listener/eq-presets.js` — cần: `core/dom-refs.js` (btnCycleEq, genericDrawerHeader, genericDrawerBody)
410a. `event/workflow/media-wait.js` — MỚI 13/10/2026 (đợt 6b-4); cần lúc NẠP: `core/dom-refs.js` (audioPlayer, bgVideoElement — dựng `MEDIA_WAIT_TARGET_BY_ELEMENT`); lúc chạy: `service/task-manager.js`
410b. `event/router/media-wait.js` — cần: `event/bus.js` (eventBus)
410c. `event/listener/media-wait.js` — cần: `core/dom-refs.js` (audioPlayer, bgVideoElement); PHẢI nạp SAU mọi Listener khác của 2 phần tử này (visual-bg.js, video-player.js, player-controls.js) để lượt chờ chạy sau listener cố định

</details>

### 2.16 Đuôi

`event/workflow/app-cleanup.js`, `event/tab.js` (sự kiện vòng đời tab), `event/workflow/ui-theme.js`, rồi
`event/workflow/app-boot.js` + `event/router/app-boot.js` **cuối cùng**: router `appBoot` phải đăng ký trước khi
`DOMContentLoaded` bắn (sau khi toàn bộ script đồng bộ chạy xong).

411. `event/workflow/app-cleanup.js`
412. `event/tab.js`
413. `event/workflow/ui-theme.js`
413a. `event/workflow/device-info.js` — MỚI 21/10/2026 (workflowDeviceInfo.detectOnBoot, gọi từ app-boot)
414. `event/workflow/app-boot.js`
415. `event/router/app-boot.js` — cần: `event/bus.js` (eventBus)

## 3. `pages/subtitle-editor.html`

Trang riêng, mở qua `pages/subtitle-editor.html?song=<key mã hoá>` (`service/song-key-cipher.js`); quay về bằng
`../index.html`. Không nạp `components/app-mount.js`/`core/dom-refs.js`: khung trang viết thẳng trong HTML; Generic Drawer và Loading Shield cùng ref DOM của chúng được mount tay.

- **`<head>`, script inline #1 (trước mọi thứ):** bộ thu log trên màn hình `window.__sedLog` (tối đa 200 dòng), bọc
  `console.log/warn/error` và bắt `error` + `unhandledrejection` — trang này dùng trên di động, không có devtools;
  WaveSurfer v7 có lỗi giải mã đi thẳng ra `unhandledrejection` (issue #3126).
- **CDN:** WaveSurfer 7 + plugin Regions, Timeline; lamejs 1.2 (encoder MP3 thuần JS cho "Cut"). Tailwind build sẵn
  đặt cuối `<head>`.
- **Khung trang (HTML tĩnh):** header (Back, tải lại không cache, Lưu); khung waveform có chiều cao cố định (để lỗi
  CDN/giải mã vẫn thấy khung + thông báo lỗi); nút debug log luôn hiện; khung điều khiển nằm **dưới** waveform (không
  đè sóng); danh sách dòng `#sub-list-container` với `#sub-empty-state` đặt ngoài container (renderer thay toàn bộ con
  của container); thanh Shift; dải công cụ cuộn ngang (Upload, Auto timing, Thêm dòng, Tạo từ vùng chọn, Split, Cut,
  Shift, Phát vùng chọn, Xuất SRT). `<body>` cố định chiều cao viewport để vùng danh sách cuộn đúng.
- **Script:** i18n nạp **đủ 9** patch dù trang chỉ dùng 2 (`lang.js` gộp cứng cả 9). UI Theme chỉ nạp 5 file thuần
  (`light/dark/morphin/registry/apply-ui`) — không nạp `core/config.js`. `components/loading-shield.js` + script inline #2 mount `TPL_LOADING_SHIELD` và khai ref `loadingShield`/`loadingText`; `components/generic-drawer.js` + script inline #3 mount `TPL_GENERIC_DRAWER` và khai 4 ref (`genericDrawerOverlay/Panel/Header/Body`). Sau `service/task-manager.js` nạp `core/loading-shield-util.js` (cần state, taskManager và 2 ref đã mount). `service/state.js` + 3 package
  (`subtitle-editor`, `app-misc`, `generic-drawer`) + bản ghi `service/state/record/subtitle-editor.js`.
  `service/task-manager.js` có mặt (không dùng timer thô). Listener nạp cuối và gọi `workflowSubtitleEditor.init()`
  ngay khi chạy. Script inline #4 (cuối trang) gán nhãn i18n vào khung tĩnh.

**Script inline đầu trang**

1. `(script inline #1)`

**CDN và CSS**

2. [CDN] `https://unpkg.com/wavesurfer.js@7`
3. [CDN] `https://unpkg.com/wavesurfer.js@7/dist/plugins/regions.min.js`
4. [CDN] `https://unpkg.com/wavesurfer.js@7/dist/plugins/timeline.min.js`
5. [CDN] `https://cdn.jsdelivr.net/npm/lamejs@1.2.0/lame.min.js`
6. [CSS] `assets/css/tailwind.css`
7. [CDN] `https://cdn.jsdelivr.net/npm/idb-keyval@6/dist/umd.js`

**i18n**

8. `lang/patch/patch-common.js`
9. `lang/patch/patch-playlist.js`
10. `lang/patch/patch-visualizer.js`
11. `lang/patch/patch-subtitle-settings.js`
12. `lang/patch/patch-settings-misc.js`
13. `lang/patch/patch-file-manager.js`
14. `lang/patch/patch-subtitle-editor.js`
15. `lang/patch/patch-video-preview.js`
16. `lang/patch/patch-app-panel-nav.js`
17. `lang/lang.js` — cần: mọi `lang/patch/*.js` (LANG_PATCH_*)

**Icon**

18. `assets/icon/icons.js`
19. `core/ui-theme/icon-svg-ui.js`

**z-index và UI Theme**

20. `service/z-index.js`
21. `core/ui-theme/light.js`
22. `core/ui-theme/dark.js`
23. `core/ui-theme/morphin.js`
24. `core/ui-theme/registry.js` — cần: `core/ui-theme/light.js` (UI_THEME_LIGHT); `core/ui-theme/dark.js` (UI_THEME_DARK); `core/ui-theme/morphin.js` (UI_THEME_MORPHIN)
25. `core/ui-theme/apply-ui.js` — cần: `core/ui-theme/light.js` (UI_THEME_LIGHT)

**Loading Shield + Generic Drawer (mount tay)**

26. `components/loading-shield.js` — cần: `lang/lang.js` (t)
27. `(script inline #2)` — mount `TPL_LOADING_SHIELD`, khai `loadingShield`/`loadingText`
28. `components/generic-drawer.js`
29. `(script inline #3)` — cần: `components/generic-drawer.js` (TPL_GENERIC_DRAWER)
30. `core/generic-drawer.js` — cần: `service/z-index.js` (Z_INDEX)
31. `core/modal-choice-ui.js`

**State**

32. `service/state.js`
33. `service/state/subtitle-editor.js` — cần: `service/state.js` (AppState)
34. `service/state/app-misc.js` — cần: `service/state.js` (AppState)
35. `service/state/generic-drawer.js` — cần: `service/state.js` (AppState)
36. `service/state/record/subtitle-editor.js` — cần: `service/state.js` (appState)

**Service**

37. `core/time-picker-modal.js`
38. `event/bus.js`
39. `service/db.js`
40. `service/song-key-cipher.js`
41. `service/task-manager.js`

**Core**

42. `core/loading-shield-util.js` — cần: `service/state.js` (appState), `service/task-manager.js` (taskManager), refs `loadingShield`/`loadingText` từ script inline #2
43. `core/upload-validation.js`
44. `core/subtitle/subtitles.js`
45. `core/subtitle/subtitles-ui.js` — cần: `core/ui-theme/icon-svg-ui.js` (iconSvg)
46. `core/subtitle/subtitle-karaoke.js`
46a. `core/subtitle/subtitle-karaoke-drawer-ui.js` — MỚI 13/10/2026 (plan-event-bus-wiring đợt 6b-2: chữ vùng TỪ, núm kéo mốc của drawer Karaoke); không phụ thuộc
47. `components/subtitle-karaoke-drawer.js` — cần lúc chạy: `core/modal-choice-ui.js` (escapeHtml), `components/generic-drawer.js` (buildDrawerHeaderHtml)
47a. `components/subtitle-editor-modals.js` — MỚI 13/10/2026 (thân modal Split/Shift cho `modalChoice()`, đợt 6b-2); cần lúc chạy: `lang/lang.js` (t())
48. `core/audio-segment.js`
48a. `core/mp3-cut.js` — Cut MP3: frame-copy hoặc re-encode với bitrate lấy từ nguồn; cần lúc chạy: lamejs (CDN)
49. `core/slider-panel-scroll.js`

**Cụm subtitleEditor**

50. `event/workflow/generic-drawer-helpers.js`
51. `event/workflow/subtitle-editor.js`
52. `event/router/subtitle-editor.js` — cần: `event/bus.js` (eventBus)
53. `event/listener/subtitle-editor.js` — cần: `event/workflow/subtitle-editor.js` (workflowSubtitleEditor), khối khai `genericDrawerHeader`/`genericDrawerBody` inline (ủy quyền drawer Karaoke)

**Gán nhãn i18n**

54. `(script inline #4)` — cần: `lang/lang.js` (t)


## 4. `pages/video-editor.html`

Trang riêng (từ 06/10/2026; dời vào `pages/` 07/10/2026), mở qua `pages/video-editor.html?video=<key>` từ menu 3 chấm
của video; Back/Lưu quay về `../index.html` và cuộn tới mục. Một video, một đoạn cắt.

- **CSS:** Tailwind trước, `assets/css/video-preview.css` sau (ghi đè class tiện ích).
- **Script:** đủ 9 patch i18n; UI Theme 5 file thuần + `modal-choice-ui` (cho `modalChoice`/`alertModal`/dropdown);
  `components/loading-shield.js` + script inline mount `TPL_LOADING_SHIELD` và khai ref `loadingShield`/`loadingText`
  (ở `index.html` 2 ref này đến từ `core/dom-refs.js`); state `video-preview` + `app-misc`; service; core editor
  (`core/video-editor/*`, capture, file-manager); `components/video-preview.js` trước `core/file-manager/video-ui.js`;
  workflow dùng chung (`media-transform-helpers`, `video-thumb-extract`, `photo-duration`, `video-frame-capture`) rồi
  cụm `videoPreview`. Listener nạp cuối, gửi `videoPreview.page.boot` ngay khi chạy (đọc `?video=` rồi mở editor).
- **Mediabunny** (`assets/vendor/mediabunny.js`, bản offline) **không** có thẻ `<script>`: `event/workflow/video-preview.js`
  tự chèn script khi cần (`_ensureMediabunnyLoaded()`).

**CSS**

1. [CSS] `assets/css/tailwind.css`
2. [CSS] `assets/css/video-preview.css`

**idb-keyval và i18n**

3. [CDN] `https://cdn.jsdelivr.net/npm/idb-keyval@6/dist/umd.js`
4. `lang/patch/patch-common.js`
5. `lang/patch/patch-playlist.js`
6. `lang/patch/patch-visualizer.js`
7. `lang/patch/patch-subtitle-settings.js`
8. `lang/patch/patch-settings-misc.js`
9. `lang/patch/patch-file-manager.js`
10. `lang/patch/patch-subtitle-editor.js`
11. `lang/patch/patch-video-preview.js`
12. `lang/patch/patch-app-panel-nav.js`
13. `lang/lang.js` — cần: mọi `lang/patch/*.js` (LANG_PATCH_*)

**Icon**

14. `assets/icon/icons.js`
15. `core/ui-theme/icon-svg-ui.js`

**z-index, UI Theme, modal**

16. `service/z-index.js`
17. `core/ui-theme/light.js`
18. `core/ui-theme/dark.js`
19. `core/ui-theme/morphin.js`
20. `core/ui-theme/registry.js` — cần: `core/ui-theme/light.js` (UI_THEME_LIGHT); `core/ui-theme/dark.js` (UI_THEME_DARK); `core/ui-theme/morphin.js` (UI_THEME_MORPHIN)
21. `core/ui-theme/apply-ui.js` — cần: `core/ui-theme/light.js` (UI_THEME_LIGHT)
22. `core/modal-choice-ui.js`

**Loading shield (mount tay)**

23. `components/loading-shield.js` — cần: `lang/lang.js` (t)
24. `(script inline #1)` — cần: `components/loading-shield.js` (TPL_LOADING_SHIELD)

**State và service**

25. `service/state.js`
26. `service/state/video-preview.js` — cần: `service/state.js` (AppState)
27. `service/state/app-misc.js` — cần: `service/state.js` (AppState)
28. `service/state/record/video-editor.js` — cần: `service/state.js` (appState)
29. `service/operation.js`
30. `event/bus.js`
31. `event/virtual-machine-state.js`
32. `service/task-manager.js`
33. `service/db.js`
34. `service/song-key-cipher.js`
35. `service/component-dynamic.js`
36. `service/blob-url.js`

**Core**

37. `core/loading-shield-util.js`
38. `core/dropdown-menu.js`
39. `core/upload-validation.js`
40. `core/media-transform.js`
41. `core/video-editor/compat-guard.js`
42. `core/video-editor/webcodecs-engine.js`
43. `core/video-editor/filmstrip.js`
44. `core/video-editor/opfs-temp.js`
45. `core/video-player-capture.js`
46. `core/file-manager/folder.js`
47. `core/file-manager/image.js`
48. `core/file-manager/video.js`
49. `components/video-preview.js` — cần: `core/ui-theme/icon-svg-ui.js` (iconSvg)
50. `core/file-manager/video-ui.js`
50a. `core/dynamic-object-ui.js` — cần trước lúc chạy của `event/workflow/video-thumb-extract.js`, `event/workflow/video-preview.js`
50b. `core/media-element-ui.js` — cần trước lúc chạy của `event/workflow/video-thumb-extract.js` (seek/phát/dừng `<video>` tạm)

**Workflow dùng chung và cụm videoPreview**

51. `event/workflow/media-transform-helpers.js`
51a. `event/workflow/timeout.js` — MỚI 19/10/2026 (hạn giờ `createWritable()` file tạm OPFS, `workflowVideoPreview._openTempTarget()`)
52. `event/workflow/video-thumb-extract.js`
53. `event/workflow/photo-duration.js`
54. `event/workflow/video-frame-capture.js`
55. `event/workflow/video-preview.js`
56. `event/router/video-preview.js` — cần: `event/bus.js` (eventBus)
57. `event/listener/video-preview.js` — cần: `event/bus.js` (eventBus)



### Password UI preview (trang xem trước độc lập)

`pages/password-ui-preview.html` là trang kiểm tra trực quan ba component Password/PIN/Pattern. Trang chỉ nạp i18n, UI Theme và `components/password-methods.js`; không nạp Workflow, không gửi Event Bus, không thực hiện xác thực hay lưu credential. Mọi thay đổi ở component hoặc `lang/patch/patch-file-manager.js` phải cập nhật cache-busting URL tương ứng trong trang này.

## 5. File dùng chung giữa các trang

Các file sau được nạp ở hơn 1 trang — sửa file thì nâng `?v=` ở **mọi** trang trong cột "Trang":

| File | Trang | `?v=` |
|---|---|---|
| `assets/css/tailwind.css` | index, subtitle-editor, video-editor | `20260924r1` |
| `components/generic-drawer.js` | index, subtitle-editor | `20261007svg1` |
| `components/password-methods.js` | index, password-ui-preview | `20261218passwordui1` |
| `assets/icon/icons.js` | index, subtitle-editor, video-editor | `20261007svg1` |
| `components/loading-shield.js` | index, video-editor | `20260910v1` |
| `core/dropdown-menu.js` | index, video-editor | `20260921v7` |
| `core/dynamic-object-ui.js` | index, video-editor | `20261021w20c` |
| `core/media-element-ui.js` | index, video-editor | `20261020w19b` |
| `core/file-manager/folder.js` | index, video-editor | `20261006db2` |
| `core/file-manager/image.js` | index, video-editor | `20261014w11` |
| `core/file-manager/video.js` | index, video-editor | `20261013w7` |
| `core/generic-drawer.js` | index, subtitle-editor | `20260924r8` |
| `core/loading-shield-util.js` | index, video-editor | `20261007pl1` |
| `core/media-transform.js` | index, video-editor | `20261013w7` |
| `core/modal-choice-ui.js` | index, subtitle-editor, video-editor | `20261006r1` |
| `core/subtitle/subtitle-karaoke.js` | index, subtitle-editor | `20261013ev12` |
| `core/time-picker-modal.js` | index, subtitle-editor | `20261006r1` |
| `core/ui-theme/apply-ui.js` | index, subtitle-editor, video-editor | `20261014w8` |
| `core/ui-theme/dark.js` | index, subtitle-editor, video-editor | `20260923v5` |
| `core/ui-theme/icon-svg-ui.js` | index, subtitle-editor, video-editor | `20261007svg1` |
| `core/ui-theme/light.js` | index, subtitle-editor, video-editor | `20260923v5` |
| `core/ui-theme/morphin.js` | index, subtitle-editor, video-editor | `20260923v5` |
| `core/ui-theme/registry.js` | index, subtitle-editor, video-editor | `20261014w8` |
| `core/upload-validation.js` | index, subtitle-editor, video-editor | `20261020w18a` |
| `core/video-player-capture.js` | index, video-editor | `20261021w20a` |
| `event/bus.js` | index, subtitle-editor, video-editor | `20260703v1` |
| `event/virtual-machine-state.js` | index, video-editor | `20260701v1` |
| `event/workflow/generic-drawer-helpers.js` | index, subtitle-editor | `20261007svg1` |
| `event/workflow/media-transform-helpers.js` | index, video-editor | `20261013w7` |
| `event/workflow/photo-duration.js` | index, video-editor | `20261014w11` |
| `event/workflow/video-frame-capture.js` | index, video-editor | `20261021w20a` |
| `event/workflow/video-thumb-extract.js` | index, video-editor | `20261021w20c` |
| `lang/lang.js` | index, subtitle-editor, video-editor | `20260731v1` |
| `lang/patch/patch-app-panel-nav.js` | index, subtitle-editor, video-editor | `20261014w8` |
| `lang/patch/patch-common.js` | index, subtitle-editor, video-editor | `20261020w18a` |
| `lang/patch/patch-file-manager.js` | index, subtitle-editor, video-editor, password-ui-preview | `20261218passwordui1` |
| `lang/patch/patch-playlist.js` | index, subtitle-editor, video-editor | `20261013w7` |
| `lang/patch/patch-settings-misc.js` | index, subtitle-editor, video-editor | `20261006r4` |
| `lang/patch/patch-subtitle-editor.js` | index, subtitle-editor, video-editor | `20260930kr4` |
| `lang/patch/patch-subtitle-settings.js` | index, subtitle-editor, video-editor | `20261014w8` |
| `lang/patch/patch-video-preview.js` | index, subtitle-editor, video-editor | `20260929cap1` |
| `lang/patch/patch-visualizer.js` | index, subtitle-editor, video-editor | `20261014w12` |
| `service/blob-url.js` | index, video-editor | `20260803v1` |
| `service/component-dynamic.js` | index, video-editor | `20260803v1` |
| `service/db.js` | index, subtitle-editor, video-editor | `20261020w18a` |
| `service/operation.js` | index, video-editor | `20260701v1` |
| `service/song-key-cipher.js` | index, subtitle-editor, video-editor | `20260710v1` |
| `service/state.js` | index, subtitle-editor, video-editor | `20261001aa1` |
| `service/state/app-misc.js` | index, subtitle-editor, video-editor | `20260725v1` |
| `service/state/generic-drawer.js` | index, subtitle-editor | `20260917v1` |
| `service/task-manager.js` | index, subtitle-editor, video-editor | `20261014w9` |
| `service/z-index.js` | index, subtitle-editor, video-editor | `20261006r1` |

← [Quay lại README](../README.md)
