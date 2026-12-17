# Quy tắc viết function Core / nghiệp vụ (ver 13)

> **Áp dụng cho TOÀN BỘ code core** — kể cả hàm dựng UI (modal/drawer/toolbar), xem Rule 5. Không có ngoại lệ "core UI
> thuần" đứng ngoài 5 rule này.
>
> **Rule 0.5 — nợ cũ vẫn là vi phạm** (Giang chốt 07/10/2026). Code viết trước khi rule ra đời mà không đạt vẫn tính
> **FAIL** và nằm trong [sổ vi phạm](./core-legacy-audit.md). Chính sách "sửa khi đụng tới" chỉ quyết định *khi nào*
> sửa (bắt buộc với code mới và phần code bị sửa thật; phần còn lại dọn theo sổ), không biến vi phạm thành hợp lệ.

Đọc cùng [event-bus-flow.md](./event-bus-flow.md) — tài liệu đó quy định luồng
`listener → router → core/workflow/VirtualMachineState` và việc của Workflow (mục 7); tài liệu NÀY quy định riêng bên
TRONG 1 function Core được viết ra sao.

---

## Rule 1 — Đơn tuyến nghiệp vụ: 1 function core = đúng 1 chức năng

**Cấm:** `if/else`, `switch/case`, object-map chọn hàm — khi mục đích là chọn giữa **≥2 tiến
trình/logic nghiệp vụ khác nhau trong cùng 1 function**. Quy tắc này KHÔNG phân biệt điều kiện rẽ
nhánh lấy từ đâu (`appState`, tham số truyền vào, hay bất kỳ nguồn nào khác) — hễ nhánh đó tạo ra
1 tiến trình/logic KHÁC, vi phạm bất kể nguồn điều kiện là gì. Việc "chọn tiến trình nào chạy" không
còn là việc của 1 function core duy nhất — tách thành nhiều function đơn tuyến, để nơi gọi (Router/
`VirtualMachineState` nếu rẽ theo state — xem [event-bus-flow.md mục 4C](./event-bus-flow.md); hay
đơn giản là nơi gọi tự chọn đúng hàm nếu rẽ theo tham số) quyết định gọi hàm nào.

> **Phân biệt với Workflow (28/09/2026, Giang chốt):** lệnh cấm object map chọn hàm ở trên CHỈ áp cho
> Core. Workflow ĐƯỢC dùng object map — và BẮT BUỘC dùng nó cho mọi rẽ nhánh không phải guard, xem
> [event-bus-flow.md mục 7](./event-bus-flow.md).

**KHÔNG bị cấm:** guard clause thuần (validate tham số đầu vào, early-return khi giá trị không
hợp lệ) — đó không phải "tiến trình khác nhau", chỉ là điều kiện tiên quyết để chạy ĐÚNG 1 tiến
trình duy nhất của hàm.

**Cách chấm — theo NỘI DUNG nhánh, không xét điều kiện** (Giang chốt 07/10/2026; dùng cho sổ vi phạm):

| Nhánh | Kết quả |
|---|---|
| Chỉ dừng sớm (guard), chỉ tính giá trị vào biến cục bộ, chỉ kiểm tra phần tử tồn tại (`if (el) el.x()`) | PASS |
| Guard chỉ báo lỗi (`alertModal`…) rồi `return` | PASS |
| Guard dọn/huỷ/đổi state, hoặc chuyển sang tiến trình khác, rồi `return` | FAIL |
| Mọi nhánh ghi **đúng cùng tập vị trí** (thuộc tính, class, lời gọi, field của object kết quả), **cùng một cách tính**, chỉ khác giá trị | PASS — đó là chọn giá trị (tiêu chí A–E ngay dưới bảng). Lệch 1 vị trí, hoặc khác cách tính, là FAIL |
| **Switch A/B trên cùng 1 đối tượng** — play/pause, mở/đóng, hiện/ẩn, bật/tắt task, chọn/bỏ chọn, nạp/gỡ nền | 1 nghiệp vụ — PASS |
| `if` bật/tắt **1 bước** (không có nhánh thay thế) | 1 nghiệp vụ — PASS |
| Chọn hình vẽ, chọn luật tính, `moveTo`/`lineTo`, migrate dữ liệu… theo điều kiện | FAIL — dù trông như A/B, **dù mọi nhánh trả cùng tập field** (Giang chốt 20/10/2026 — xem "chọn GIÁ TRỊ hay chọn THUẬT TOÁN" ngay dưới; tiền lệ sửa: core/visualizer/effect-paint.js) |
| `VirtualMachineState.run()` hoặc object map chọn hàm **trong core** | FAIL — vẫn là rẽ nhánh |

**Nhánh ≥2 vế (if/else, else-if, ternary) cùng ghi/trả 1 thứ — chọn GIÁ TRỊ hay chọn THUẬT TOÁN?** (Giang chốt 20/10/2026)

Cùng tập vị trí ghi / cùng tập field kết quả **chưa đủ** để PASS. Hỏi tiếp: các vế có phải **cùng một cách tính** không?

- **FAIL — chọn thuật toán / thực thể:** điều kiện chọn giữa ≥2 cách tính khác nhau (khác công thức, khác hàm, khác quy
  trình), thường do 1 mode/kiểu/tuỳ chọn quyết định. Mỗi cách tính là 1 core riêng, Workflow chọn bằng object map.
  Ví dụ (đã ghi sổ 20/10/2026): mode màu `dynamic` (nội suy 2 màu) / `gradient` (dải hue HSL) / bảng 7 màu; `contain`
  (`Math.min`) / `cover` (`Math.max`); chọn ngẫu nhiên / chọn kế tiếp; `parseFloat` / `parseInt` theo `isFloat`; lấy mức
  dải bằng MAX các bin / nội suy; mỗi `field` 1 cách lấy giá trị; mỗi hình (sin/wave/circle…) 1 công thức dựng;
  đường khép kín (quấn modulo) / đường mở (kẹp biên); xuất ra file (stream) / ra RAM (buffer).
- **PASS — chọn giá trị (1 thuật toán):**

  | Mã | Dạng | Ví dụ |
  |---|---|---|
  | A | Giá trị dự phòng / guard dữ liệu: 1 vế là hằng mặc định khi dữ liệu không hợp lệ | `den > 0 ? a / den : 0`, `Array.isArray(x) ? x : []` |
  | B | Bước tuỳ chọn: áp hoặc không áp đúng 1 phép lên cùng 1 giá trị | `isPx ? pct * 4 : pct`, `n > 1 ? list.filter(…) : list` |
  | C | Cùng công thức, khác toán hạng/hằng (kể cả lật dấu, đối xứng, đổi trục) | `flipX ? -dx : dx`, `dir > 0 ? tempY : -tempY`, `startFromRight ? cols - 1 - ci : ci` |
  | D | Công thức từng khúc của **1 hàm toán** do chính giá trị đầu vào quyết định (không do mode/tuỳ chọn) | `abs`/`sign`/kẹp biên, trung vị chẵn/lẻ, easing in-out, sector hue khi đổi RGB→HSL, giải mã `#rgb`/`#rrggbb` |
  | E | Switch A/B trên cùng 1 đối tượng / cập nhật đúng phần tử khớp trong danh sách | play/pause, `item.key === k ? { …item, enabled } : item` |

  Ranh giới D: điều kiện đến từ **mode/kiểu/tuỳ chọn** (config, tham số cờ, enum) mà các vế khác cách tính → FAIL, kể cả khi
  công thức trông "giống từng khúc". Điều kiện đến từ **chính giá trị đang tính** (âm/dương, vượt ngưỡng, đầu/cuối dãy) →
  D, PASS.

**Phép thử nhanh — xoá điều kiện `if` đó đi, hàm còn lại thế nào?**
- Vẫn còn nguyên ĐÚNG 1 kịch bản, chỉ mất phần "dừng sớm nếu chưa đủ điều kiện" → **guard clause,
  được phép.**
- Code không còn ý nghĩa, vì đang mô tả ≥2 kịch bản nghiệp vụ khác hẳn nhau (không phải 1 kịch
  bản có lối thoát sớm) → **rẽ nhánh tiến trình, KHÔNG được phép**, dù điều kiện đó lấy từ
  `appState`, tham số, hay bất cứ đâu.

```js
// ĐƯỢC — guard clause thuần, chỉ 1 tiến trình duy nhất khi hợp lệ
function applyVisualType(type) {
    const idx = MODES.indexOf(type);
    if (idx === -1) return; // chưa đủ điều kiện -> dừng, KHÔNG phải "tiến trình khác"
    appState.set('currentModeIndex', idx);
    console.log(`writer: "applyVisualType", page: "currentModeIndex", content: "${idx}"`);
}
```

```js
// SAI — rẽ nhánh theo appState tạo ra 2 TIẾN TRÌNH khác nhau (khoá / áp dụng)
function applyVisualType(type) {
    if (appState.get('vizConfig').autoSwitchVisualEnabled) {
        return; // tiến trình 1: bị khoá
    }
    // tiến trình 2: áp dụng type mới
    const idx = MODES.indexOf(type);
    if (idx === -1) return;
    appState.set('currentModeIndex', idx);
    console.log(`writer: "applyVisualType", page: "currentModeIndex", content: "${idx}"`);
}
```
Sửa đúng: bỏ hẳn nhánh `autoSwitchVisualEnabled` khỏi function (nó vi phạm luôn Rule 2 — đọc
`appState` trực tiếp) — hàm chỉ còn ĐÚNG 1 tiến trình như ví dụ "ĐƯỢC" ở trên; việc quyết định có
gọi hàm hay không (khi đang khoá) chuyển ra Router/`VirtualMachineState`.

```js
// SAI — rẽ nhánh theo THAM SỐ (không đụng appState), vẫn tạo ra 2 TIẾN TRÌNH khác nhau -> vẫn vi phạm
function handleUpload(file, isVideo) {
    if (isVideo) {
        // tiến trình 1: xử lý video
        validateVideoFile(file);
        setMeta('videoBg', file);
    } else {
        // tiến trình 2: xử lý ảnh — KHÁC HẲN tiến trình 1, không phải cùng 1 kịch bản có lối thoát sớm
        validateImageFile(file);
        setMeta('imageBg', file);
    }
}
```
Sửa đúng: tách `handleVideoUpload(file)` và `handleImageUpload(file)` riêng, để nơi gọi (router/
workflow) tự chọn gọi hàm nào — bất kể `isVideo` tới từ đâu (tham số, tên field input, hay gì
khác), việc chọn hàm không thuộc về bên trong 1 function core.

## Rule 2 — Chỉ nhận tham số, không tự đọc `appState` — chỉ được GHI qua `set()`/`mutate()`

**Nguyên lý gốc (xem thêm Rule 3b):** Core là tầng THI HÀNH, không phải tầng CHUẨN BỊ — nó không tự
đi lấy/tạo cái mình cần dưới bất kỳ hình thức nào, mọi thứ cần đã phải có sẵn trong tham số. Rule
này áp dụng nguyên lý đó riêng cho `appState`.

Function nghiệp vụ **KHÔNG được gọi `appState.get()`** trong thân hàm. Mọi dữ liệu cần dùng phải
được truyền vào qua tham số — nơi GỌI (router, callback trong `VirtualMachineState`, hoặc 1
function core khác) chịu trách nhiệm `appState.get()` trước, rồi truyền giá trị vào.

**ĐƯỢC PHÉP:**
- `appState.set(...)` / `appState.mutate(...)` — chỉ chặn chiều ĐỌC, không chặn chiều GHI (hàm
  vẫn tạo side-effect ra ngoài bình thường, chỉ không được tự ý ĐỌC state để quyết định hành vi).
  **Phải kèm `console.log` ngay dưới — xem Rule 4 dưới đây.**
- Biến nội bộ (`let`/`const` khai báo trong scope hàm) tự do, không giới hạn.

```js
// SAI — tự appState.get() bên trong
function saveConfig() {
    const cfg = appState.get('vizConfig');
    localforage.setItem('vizConfig', cfg);
}
```
```js
// ĐÚNG — nhận cfg qua tham số, nơi gọi tự appState.get('vizConfig') trước khi gọi hàm này
function saveConfig(cfg) {
    localforage.setItem('vizConfig', cfg);
}
```

## Rule 3 — Core CẤM TUYỆT ĐỐI gọi Core khác — CHỈ được gọi API `service/` (data layer + set/mutate)

**VIẾT LẠI TOÀN BỘ (04/07/2026, phản hồi Giang) — HUỶ BỎ ngoại lệ "return value" và ngoại lệ "bất
đồng bộ không chờ" từng có ở bản Rule 3 trước đây.** Chính sách MỚI, đơn giản hơn hẳn, không còn
trường hợp nào cần cân nhắc. **[CẤU TRÚC LẠI THÀNH 3a/3b/3c — 13/07/2026, phản hồi Giang]** —
KHÔNG đổi nội dung 3a/3b so với bản 04/07, CHỈ thêm 3c (hàm con phục vụ vòng lặp) là MỚI.

### 3a — Định nghĩa cứng: không thể gọi core trong core

**1 function core TUYỆT ĐỐI KHÔNG được gọi bất kỳ function core/nghiệp vụ nào khác** — dù hàm kia
có return value hay không, dù A có dùng giá trị trả về hay không, dù gọi đồng bộ hay bất đồng bộ,
dù có `await` hay không. Không còn tiêu chí nào để "hợp lệ hoá" 1 lời gọi core→core nữa — **mọi
lời gọi core→core, bất kể hình dạng gì, đều phải chuyển ra Workflow.**

### 3b — Nguyên lý: Core là tầng THI HÀNH, Workflow là tầng CHUẨN BỊ (viết lại 03/08/2026, phản hồi Giang)

**Core không có chức năng tự đi lấy/tạo cái mình cần dưới bất kỳ hình thức nào** — mọi input phải
đã có sẵn trong tham số, do Workflow chuẩn bị trước. Phép thử phân loại 1 lời gọi `service/`/
`appState`:

- **ĐỌC** (lấy về nguyên vẹn 1 giá trị để dùng/quyết định — dù nguồn là `appState`, DB, hay bất kỳ
  đâu) → CHUẨN BỊ, **cấm Core**, thuộc Workflow.
- **GHI/SỬA** (ghi đè lên state, hoặc sửa ngay tại chỗ lên chính cái vừa nhận — vd
  `instantiateComponent()` clone xong GHI ĐÈ slot, cùng bản chất `appState.mutate()`) → **Core được
  gọi**.
- **TẠO MỚI 1 tài nguyên/tham chiếu sống độc lập** (cần dọn sau — vd `createBlobUrl()`) → CHUẨN BỊ,
  **cấm Core**, thuộc Workflow. Việc DỌN tài nguyên đó lúc Core tự đóng vòng đời nó sở hữu
  (`revokeBlobUrl()`) vẫn được Core gọi — đó là dọn, không phải chuẩn bị.

Áp dụng NHẤT QUÁN mọi nguồn (appState/`service/db.js`/API trình duyệt...) và CẢ 2 loại core (thuần
lẫn `-ui.js`, Rule 5c) — không có ngoại lệ theo nguồn hay theo loại core.

**Danh sách cụ thể ĐƯỢC Core gọi (thuộc nhóm Ghi/Sửa):**
- `service/db.js` — CHỈ hàm ghi/xoá (`setMeta`/`setFolderRecord`/`setFolderSongMap`/`deleteFolder*`... và — SỬA
  06/10/2026, [db-schema.md](./db-schema.md) — API media 3 store: `createMediaRecord`/`updateMediaMeta`/`updateMediaMetaBatch`/
  `setMediaBlob`/`setMediaThumbs`/`deleteMediaRecord`/`clearAllMediaOfType`; `set*Record`/`delete*Record` media cũ ĐÃ
  XOÁ). `updateMediaMeta*` xếp nhóm GHI/SỬA (đọc-sửa-ghi TRONG data layer, `mutate` thuần — cùng bản chất
  `appState.mutate()`).
  **CẤM** mọi hàm đọc (`getMeta`/`getSongRecord`/`getImageRecord`/`getVideoRecord`/`getMediaRecord`/`getMediaMeta`/
  `getAllMediaMeta`/`resolve*Key`/`getFolderRecord`/`getFolderSongMap`/`getAll*Keys`...).
- `service/db.js::slugify(filename)` — sửa/biến đổi thẳng tham số nhận vào, không lấy thêm gì.
- `service/component-dynamic.js::instantiateComponent(html, slotMap)` — clone rồi GHI ĐÈ slot, cùng
  bản chất `mutate()`.
- `appState.set(key, value)` / `appState.mutate(key, fn)` — kèm `console.log` theo Rule 4.
- `service/blob-url.js::revokeBlobUrl(url)` — CHỈ hàm này, KHÔNG gồm `createBlobUrl()` (tạo mới tài
  nguyên → thuộc Workflow, truyền url xuống Core làm tham số).

> Các chỗ core còn gọi thẳng hàm ĐỌC của `service/db.js` (hoặc đọc nguồn khác như `localStorage`) là vi phạm —
> liệt kê ở [sổ vi phạm](./core-legacy-audit.md), mục "Rule 3b".

**KHÔNG bao gồm** `appState.get()` và **KHÔNG bao gồm `taskManager`** (xem lý do ngay dưới) — 2 thứ
này KHÔNG nằm trong danh sách được Core gọi.

**`taskManager` CẤM HOÀN TOÀN trong core — CHỈ Workflow được dùng.** Trước đây core được phép dùng
`taskManager.once()` cho lời gọi "bất đồng bộ không chờ" (ví dụ `beginSlideshowTransition()` cũ) —
NGOẠI LỆ NÀY ĐÃ BỎ. Timer/interval/timeout là công cụ ĐIỀU PHỐI (orchestration) — đúng vai trò
Workflow, không phải core thuần.

### 3c — Hàm con phục vụ vòng lặp (MỚI, 13/07/2026, phản hồi Giang)

**1 function core được phép tự chứa hàm con** (closure lồng bên trong, KHÔNG phải hàm top-level
riêng — xem ví dụ `openTimePickerModal()::boundsFor()`, `core/time-picker-modal.js`) khi TẤT CẢ
điều kiện sau đều đúng:

1. **Chỉ giới hạn cho việc loop** — bản thân hàm con có chứa vòng lặp/đệ quy (`for`/`while`/tự gọi
   lại chính nó) để hoàn thành việc của nó. KHÔNG bắt buộc core cha phải gọi hàm con đó nhiều lần —
   chỉ cần chính hàm con cần cấu trúc lặp là đủ điều kiện này.
2. **Không trùng lặp logic với bất kỳ core nào khác đã có trong app** — nếu logic giống hệt 1 core
   đã tồn tại, PHẢI tái dùng core đó qua Workflow (không viết lại).
3. **Phép thử "1 phần nghiệp vụ" hay "1 nghiệp vụ khác"** — gọi hàm con đó ĐỘC LẬP, tách khỏi core
   cha, kết quả trả về có phải 1 GIÁ TRỊ HOÀN CHỈNH, tự nó có Ý NGHĨA NGHIỆP VỤ RIÊNG hay không?
   - CÓ → đó là 1 nghiệp vụ KHÁC (dù nhỏ) → PHẢI tách hẳn core riêng/top-level, KHÔNG được làm hàm
     con — hàm con đó CHỈ được phép là 1 PHẦN của nghiệp vụ core cha, không phải 1 nghiệp vụ khác
     sau khi bản thân core cha đã hoàn thành.
   - KHÔNG (chỉ là 1 giá trị TRUNG GIAN, vô nghĩa nếu đứng 1 mình, phải có core cha xử lý tiếp mới
     thành kết quả thật) → hợp lệ làm hàm con.
4. **Hàm con đó PHẢI tuân đủ Rule 1-4 y hệt core chính** — đơn tuyến (Rule 1), không tự
   `appState.get()` (Rule 2), không gọi core/hàm con nào khác ngoài chính nó (Rule 3, đệ quy áp
   dụng), ghi state qua `set()`/`mutate()` phải kèm `console.log` (Rule 4).

Ví dụ hợp lệ: `openTimePickerModal()::boundsFor(levelIndex)` (`core/time-picker-modal.js`) — vòng lặp cộng dồn các
tầng thời gian phía trên để ra cặp `[min, max]` của 1 cột; cặp chỉ số đó vô nghĩa nếu đứng riêng, phải có hàm cha dùng
để kẹp cuộn mới thành kết quả thật.

### 3d — Wrapper cho API thư viện ngoài: hợp lệ có điều kiện, KHÔNG áp dụng được cho core khác (MỚI, 03/08/2026, phản hồi Giang)

Rule 3a/3b chỉ nói "core/nghiệp vụ của project" — KHÔNG cấm 1 function core gọi thẳng API 1 thư
viện NGOÀI project (CDN/vendor, vd Panzoom, Mediabunny). Nhưng đây KHÔNG PHẢI ngoại lệ MẶC ĐỊNH cho
mọi lời gọi thư viện — chỉ hợp lệ khi CẢ 2 đúng:

1. **Có lý do thật để cô lập thư viện** — dự tính CÓ THỂ đổi thư viện sau này mà không muốn mọi nơi
   gọi (Workflow) phải sửa theo — wrapper giữ NGUYÊN chữ ký hàm, chỉ viết lại THÂN khi đổi thư viện
   (xem wrapper Panzoom trong `core/media-transform.js`).
2. **Được chỉ định/audit rõ trong docstring đầu file** (không suy diễn ngầm) — đúng tinh thần
   "Ngoại lệ ĐÃ audit chính thức" ở Rule 5a (`modalChoice()`) — không được tự nhận "giống file X đã
   có" để suy ra miễn trừ.

**Wrapper ĐÃ audit chính thức:**
- `core/device-detect.js::detectDeviceWithUaParser()` — ua-parser-js 2.x (Giang chỉ định 21/10/2026; Workflow truyền `navigator.userAgent`, thư viện tự đọc thêm client hints/feature của trình duyệt).
- `core/mp3-cut.js::encodeMp3FromPcm16(pcm, bitrateKbps)` — lamejs 1.2.0 (CDN, trang Subtitle Editor). Cô lập bộ mã hoá MP3 sau PCM để có thể thay encoder mà không đổi logic cắt/fade và các nơi gọi; Workflow cung cấp bitrate đã suy ra từ nguồn. Wrapper chỉ nhận PCM + bitrate, không tự đọc state/DB hay điều phối.

Wrapper chưa có tên ở đây mà tự nhận Rule 3d trong docstring vẫn là vi phạm.

**KHÔNG áp dụng được lý do "cô lập thư viện" cho việc gọi 1 core KHÁC của project** — Rule 3a vẫn
CẤM TUYỆT ĐỐI, kể cả khi lời gọi đó núp dưới 1 hàm/file "trông như core" ở vị trí khác (Workflow,
`*-helpers.js`...). Đặt ở `event/workflow/` chỉ hợp lệ nếu hàm có ĐIỀU PHỐI/NGHIỆP VỤ THẬT (khuôn
`generic-drawer-helpers.js::closeFully()` — điều phối 2 lời gọi Core + đợi `transitionend`) — KHÔNG
hợp lệ nếu hàm CHỈ relay nguyên văn tham số sang 1 hàm khác (core hay thư viện ngoài) mà không thêm
quyết định/logic gì — đó là **hàm vô nghĩa**, PHẢI xoá, nơi cần gọi thẳng đích.

**Phép thử nhanh:** xoá hàm wrapper đi, thay mọi nơi gọi nó bằng gọi THẲNG hàm đích — hành vi có đổi
không?
- KHÔNG đổi (chỉ relay tham số 1:1) → **hàm vô nghĩa, xoá**.
- CÓ đổi (có logic/guard riêng, hoặc đích là thư viện ngoài ĐÃ audit theo mục 1-2 trên) → **hợp lệ,
  giữ**.

```js
// SAI — relay 1:1 sang core khác, "trông như Workflow" nhưng không điều phối gì
applySelect(session, ratio) {
    setCropSessionAspectRatio(session, ratio); // core/media-transform.js — relay rỗng
},
```
```js
// ĐÚNG — có logic thật (guard clause + phép tính), không chỉ relay
applyFlip(session) {
    if (Number.isNaN(session.aspectRatio) || session.aspectRatio === 1) return;
    setCropSessionAspectRatio(session, 1 / session.aspectRatio); // core/media-transform.js
},
```
```js
// ĐÚNG — wrapper thư viện ngoài ĐÃ audit (docstring nêu rõ lý do cô lập để sau này đổi thư viện)
function initPanzoomSession(el, options) {
    return Panzoom(el, options); // core/media-transform.js
}
```
```js
// SAI — wrapper thư viện ngoài không có lý do/chưa audit, chỉ relay tiện tay
function playSound(src) {
    return Howler.play(src); // không có docstring nào nêu lý do cô lập
}
```

### Hệ quả — Workflow giờ PHẢI làm nhiều việc hơn: chuẩn bị data + gọi core + (nếu cần) lặp qua taskManager

Vì core không còn được tự gọi core khác hay tự đọc `appState`, **Workflow trở thành nơi DUY NHẤT
điều phối**:
1. **Chuẩn bị đầy đủ data mà core cần** trước khi gọi — nếu cần nhiều field `appState`, dùng
   `appState.get([keyA, keyB, ...])` (dạng ARRAY MỚI, xem `service/state.js`) thay vì gọi
   `appState.get()` nhiều lần rời rạc.
2. **Nếu core B cần kết quả của core A** — Workflow tự gọi A trước, lấy kết quả, rồi truyền vào
   làm tham số khi gọi B. Workflow đứng NGOÀI, gọi CẢ HAI, KHÔNG để A gọi B nội bộ.
3. **Nếu cần lặp lại (task lặp, ví dụ Motion runner/auto-switch-visual)** — Workflow tự đăng ký qua
   `taskManager`, bên trong callback của task đó Workflow (không phải core) tự đọc `appState` +
   gọi các hàm core cần thiết theo đúng thứ tự, TỪNG hàm core gọi riêng lẻ từ Workflow — xem ví dụ
   dưới.

```js
// SAI — core tự gọi core khác (dù dùng return value) VÀ tự dùng taskManager
function beginTransition(outEl, inEl, durationMs) {
    inEl.classList.add('enter');
    taskManager.once(() => {           // SAI — taskManager cấm trong core
        setImage(outEl, '');           // SAI — core gọi core khác
        finishTransition(outEl, inEl); // SAI — core gọi core khác
    }, durationMs, 'cleanup');
}
```
```js
// ĐÚNG — 3 hàm core ĐỘC LẬP, không hàm nào gọi hàm kia; Workflow tự taskManager + tự gọi từng hàm
// core/....js (core thuần, KHÔNG hàm nào gọi hàm còn lại)
function startTransitionVisuals(outEl, inEl) { inEl.classList.add('enter'); }
function setImage(el, url) { el.style.backgroundImage = url ? `url(${url})` : ''; }
function finishTransitionVisuals(outEl, inEl) { /* dọn class, KHÔNG gọi setImage() ở đây */ }

// event/workflow/....js (Workflow — điều phối, ĐƯỢC dùng taskManager + appState.get())
startTransitionVisuals(outEl, inEl); // core
taskManager.once(() => {
    setImage(outEl, '');               // core — Workflow tự gọi, KHÔNG để core khác gọi hộ
    finishTransitionVisuals(outEl, inEl); // core
}, durationMs, 'cleanup');
```

**Bỏ hẳn yêu cầu `console.log("... callTo: ...")` cho core-gọi-core** (không còn trường hợp hợp lệ
nào để log) — Rule 4 (`console.log("writer: ...")` cho `set()`/`mutate()`) giữ NGUYÊN, không đổi.


---

### 3e — Ngoại lệ ĐÃ audit chính thức: `iconSvg()` (MỚI, 07/10/2026, Giang chốt rà soát SVG)

`core/ui-theme/icon-svg-ui.js::iconSvg(name, className = '', extraAttrs = '')` là hàm dựng chuỗi `<svg>` DUY NHẤT của
app — tra `ICON_REGISTRY` (`assets/icon/icons.js`, CHỈ dữ liệu) rồi bọc thẻ `<svg>` chuẩn hoá (viewBox 24, stroke 2,
round cap/join; glyph đặc `fill` CHỈ cho play/pause/rewind/fast-forward/drag-handle; `aria-hidden="true"`).
**Được phép gọi từ:** `components/*.js`, `event/workflow/*.js`, và core `-ui.js` (Rule 5c) — đây là lời gọi core→core
DUY NHẤT được miễn Rule 3a, vì hàm là LÁ thuần (không state, không DOM, không gọi gì khác, cùng input → cùng chuỗi),
giống bản chất `t()`.

- **KHÔNG mở rộng tiền lệ:** không suy ra "hàm thuần dựng chuỗi nào cũng được gọi chéo" — chỉ ĐÚNG `iconSvg()`.
- **Core KHÔNG hậu tố `-ui` KHÔNG được gọi `iconSvg()`** — nếu cần icon, phần HTML đó là template → dời về
  `components/*.js` (Rule 5d). Vd 07/10/2026: nút 3 chấm / dòng "Chi tiết" / tick chọn nhiều của Playlist dời từ
  `core/playlist/{render,actions,selection}.js` sang `components/playlist-view.js`
  (`renderSongActionMenuButtonHtml`/`renderSongInfoRowHtml`/`renderSelectionIndicatorHtml`).
- **Icon MỚI:** thêm vào `ICON_REGISTRY` (tên theo Heroicons v1 nếu trùng hình, `body` = phần bên trong `<svg>`),
  KHÔNG viết `<svg>` inline. Đồ hoạ không phải icon (spinner, vòng điểm, biểu đồ, con trỏ karaoke...) giữ inline.
- Tên không có trong kho → `console.warn('[iconSvg] ...')` + trả chuỗi rỗng (không ném lỗi).

## Rule 4 — `appState.set()`/`mutate()` PHẢI có `console.log` ngay dưới

Mọi lời gọi `appState.set(...)` hoặc `appState.mutate(...)` trong 1 function core phải có
`console.log` NGAY DƯỚI dòng gọi, đúng format:
```js
console.log(`writer: "<tên function>", page: "<state key>", content: "<value hoặc mô tả ngắn>"`);
```
- `writer` — tên function đang ghi state (giống `sender` ở Rule 3, đặt tên khác để phân biệt 2
  loại log: Rule 3 log LỜI GỌI, Rule 4 log GHI STATE).
- `page` — đúng tên key `appState` bị ghi (vd `'currentModeIndex'`, `'vizConfig'`).
- `content` — với `set()`: giá trị mới được ghi; với `mutate()` (không có 1 "giá trị" đơn lẻ vì
  thao tác in-place lên collection): mô tả ngắn thao tác vừa làm (vd `"push filter mới vào
  eqBandNodes"`).

```js
function applyModeChange(idx) {
    appState.set('currentModeIndex', idx);
    console.log(`writer: "applyModeChange", page: "currentModeIndex", content: "${idx}"`);
}
```
```js
function addEqFilter(filter) {
    appState.mutate('eqBandNodes', arr => arr.push(filter));
    console.log(`writer: "addEqFilter", page: "eqBandNodes", content: "push filter mới vào mảng"`);
}
```

**Ngoại lệ bắt buộc — KHÔNG log trong hot path 60fps:** các hàm chạy mỗi khung hình trong 2 vòng `raf`
(`event/workflow/visualizer-render.js`, `event/workflow/audio-analysis.js` và core vẽ/phân tích chúng gọi) ghi state
với `{ skipCheck: true }` nhiều lần mỗi frame — log từng lần sẽ spam console và tốn hiệu năng thật, KHÔNG áp dụng
Rule 4 cho các lời gọi này.

## Rule 5 — Hàm dựng UI VẪN là hàm nghiệp vụ; `addEventListener` được phép NHƯNG phải gom cuối hàm; KHÔNG dùng DOM để rẽ nhánh

**[10/07/2026, phản hồi Giang]** Một số file (`core/file-manager/photo-ui.js`,
`core/file-manager/folder-picker-ui.js`…) từng tự ghi trong docstring "hàm dựng UI thuần, không thuộc phạm vi rule
core" — **tuyên bố đó không có căn cứ.** KHÔNG có khái niệm
"core UI thuần đứng ngoài rule" — dựng DOM/modal/drawer VẪN là 1 nhiệm vụ nghiệp vụ, chịu ĐẦY ĐỦ
Rule 1-4 ở trên, CỘNG THÊM 2 rule riêng dưới đây (đặc thù cho việc dựng UI có tương tác — Rule 1-4
gốc không lường tới DOM).

### 5a — `addEventListener`: cấm rải rác; cho phép NẾU dựng UI động — nhưng PHẢI gom cuối hàm VÀ callback CHỈ được bắn event bus

Core nói chung KHÔNG được tự `addEventListener` — đúng tinh thần "core không tự quyết định điều gì
xảy ra khi người dùng tương tác", việc đó thuộc Router/Workflow (xem
[event-bus-flow.md](./event-bus-flow.md)).

**Ngoại lệ:** hàm dựng ra 1 cụm DOM MỚI (modal/drawer/toolbar tự tạo bằng `createElement`, KHÔNG
phải phần tử tĩnh có sẵn từ `core/dom-refs.js`) — phần tử đó KHÔNG TỒN TẠI trước khi hàm chạy, nên
KHÔNG THỂ wire qua `event/listener/*.js` (không có gì để `document.getElementById` trước đó).
Trường hợp NÀY được phép `addEventListener` ngay trong hàm dựng UI, với 2 điều kiện BẮT BUỘC ĐỦ CẢ:

1. **[SỬA 13/07/2026, phản hồi Giang] Callback CHỈ được phép làm đúng 1 việc: gọi
   `eventBus.send({router, type, payload})`** — KHÔNG còn được phép "chỉ gọi tham số nhận từ nơi
   gọi" như bản trước (đó là khuôn CŨ của `modalChoice()`, giờ CHỈ còn là ngoại lệ đã audit riêng,
   xem cuối mục này). Không phân biệt DOM TĨNH (đăng ký trước lúc boot qua `event/listener/*.js`)
   hay DOM ĐỘNG (đăng ký ngay trong hàm dựng UI, đúng mục 5a này) — 2 kiểu chỉ khác THỜI ĐIỂM đăng
   ký trong bộ nhớ lúc khởi tạo, KHÔNG ảnh hưởng gì tới NỘI DUNG callback bên trong — không thể
   biện minh sự khác biệt tĩnh/động để né quy tắc. Callback gọi thẳng tên 1 hàm core/Workflow khác
   (kể cả qua tham số callback được truyền vào) đều là vi phạm Rule 3, KHÔNG có ngoại lệ thêm ở đây
   chỉ vì nằm trong `addEventListener`.
2. **Toàn bộ `addEventListener` phải gom lại 1 khối, đặt Ở CUỐI hàm** (sau khi cây DOM đã dựng
   xong hoàn toàn) — KHÔNG xen kẽ giữa các đoạn `createElement`/`appendChild`, để chỉ cần nhìn
   xuống cuối hàm là thấy NGAY toàn bộ hành vi tương tác, không phải dò từng dòng.

```js
// SAI — addEventListener xen kẽ rải rác giữa các đoạn dựng DOM
function buildXModal(data, onSave) {
    const overlay = document.createElement('div');
    const saveBtn = document.createElement('button');
    saveBtn.addEventListener('click', () => onSave(saveBtn.value)); // rải giữa chừng — khó rà soát
    overlay.appendChild(saveBtn);
    const cancelBtn = document.createElement('button');
    cancelBtn.addEventListener('click', () => overlay.remove()); // lại 1 chỗ khác nữa
    overlay.appendChild(cancelBtn);
    return overlay;
}
```
```js
// SAI — gom cuối hàm ĐÚNG, nhưng callback gọi tham số thay vì bắn event bus (vi phạm điều kiện 1 MỚI)
function buildXModal(data, onSave) {
    const overlay = document.createElement('div');
    const saveBtn = document.createElement('button');
    const cancelBtn = document.createElement('button');
    overlay.appendChild(saveBtn);
    overlay.appendChild(cancelBtn);

    saveBtn.addEventListener('click', () => onSave(saveBtn.value)); // SAI — không qua eventBus
    cancelBtn.addEventListener('click', () => overlay.remove());

    return overlay;
}
```
```js
// ĐÚNG — dựng DOM xong hoàn toàn TRƯỚC, addEventListener gom 1 khối Ở CUỐI, callback CHỈ bắn eventBus
function buildXModal(data) {
    const overlay = document.createElement('div');
    const saveBtn = document.createElement('button');
    const cancelBtn = document.createElement('button');
    overlay.appendChild(saveBtn);
    overlay.appendChild(cancelBtn);

    // --- addEventListener: gom cuối hàm (Rule 5a) ---
    saveBtn.addEventListener('click', () => eventBus.send({ router: 'xModal', type: 'xModal.save.click', payload: { value: saveBtn.value } }));
    cancelBtn.addEventListener('click', () => eventBus.send({ router: 'xModal', type: 'xModal.cancel.click', payload: {} }));

    return overlay;
}
```

**Không cần listener khi trình duyệt có sẵn Promise:** chờ ảnh giải mã bằng `img.decode()`, đọc file bằng `file.text()`,
chờ CSS animation xong bằng `Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))` (popup tier /
vỡ vụn Game tự gỡ — core/gameplay/engine-ui.js). Đây là nửa sau bất đồng bộ của chính thao tác đang làm, không phải sự
kiện người dùng, nên core `-ui` được `await` rồi làm tiếp.

**Ngoại lệ ĐÃ audit chính thức, giữ nguyên — `core/modal-choice-ui.js::modalChoice()`:** callback gọi
thẳng tham số `onClick` truyền vào lúc gọi hàm (không qua bus). Ngoại lệ này CHỈ áp dụng cho ĐÚNG
`modalChoice()` — bất kỳ file nào khác muốn miễn trừ tương tự PHẢI qua audit chính thức riêng,
KHÔNG được tự nhận "giống modalChoice()" để suy ra miễn trừ (tiền lệ bị bác chính xác pattern này ở
`folder-picker-ui.js`, xem [event-bus-flow.md](./event-bus-flow.md)).

**Ngoại lệ ĐÃ chốt chính thức (13/10/2026) — `core/dynamic-object-ui.js`:** adapter sự kiện của đối tượng TẠO ĐỘNG
(`<video>`/`<script>` tạm, MediaRecorder, ScriptProcessorNode) — đổi sự kiện thành Promise / callback dữ liệu cho
Workflow, không qua bus. Chỉ cho sự kiện là nửa sau bất đồng bộ của chính API đang gọi; danh sách nơi dùng ở
[event-bus-flow.md](./event-bus-flow.md) mục "Ngoại lệ: adapter đối tượng tạo động". Mở rộng (Giang chốt 21/10/2026):
`requestVideoFrameOnce()` — `requestVideoFrameCallback` 1 lần (callback dữ liệu đồng bộ), dùng được cho cả `bgVideoElement`
tĩnh vì là yêu cầu 1 lần của chính API, không phải sự kiện DOM gắn trước được.

Gán `.onX = ...` tính như `addEventListener`. Lệnh tra phần tử (`querySelector`) và `return` xen giữa khối gắn cuối
hàm không tính là "rải rác". Hàm wire của file `-ui.js` không đạt 2 điều kiện trên là vi phạm (sổ vi phạm, mục
"Rule 5a") — không có miễn trừ "code cũ".

### 5b — KHÔNG dùng trạng thái DOM làm điều kiện rẽ nhánh nghiệp vụ (lách Rule 1)

Rule 1 đã nói "không phân biệt điều kiện rẽ nhánh lấy từ đâu" — nhắc lại RÕ ở đây vì đây là lối
lách MỚI phát sinh khi core được phép đụng DOM (Rule 5a): **`classList.contains(...)`,
`dataset.xxx`, `querySelector(...)` có tồn tại hay không, `getComputedStyle(...)`... là 1 dạng
STATE giống hệt `appState` — dùng chúng làm điều kiện `if/else` để chọn giữa ≥2 tiến trình nghiệp
vụ khác nhau VẪN VI PHẠM Rule 1**, dù không hề đụng `appState.get()` nào (Rule 2 KHÔNG bắt được lỗi
này qua grep vì không có `appState.get(` để tìm — PHẢI tự rà bằng mắt).

```js
// SAI — dùng DOM (classList) làm điều kiện chọn giữa 2 tiến trình dựng khác nhau — lách Rule 1
function refreshItems(containerEl, items) {
    if (containerEl.classList.contains('grid-view')) {
        fillGrid(containerEl, items); // tiến trình 1: dựng lưới
    } else {
        fillList(containerEl, items); // tiến trình 2: dựng danh sách — cấu trúc DOM khác hẳn
    }
}
```
Sửa đúng: tách 2 hàm đơn tuyến, để nơi gọi (Workflow) tự đọc trạng thái (state, hoặc DOM nếu buộc phải) rồi chọn bằng
object map — cùng khuôn "rẽ nhánh theo tham số" ở Rule 1, chỉ khác nguồn đọc là DOM thay vì `appState`.

Lưu ý: mở/đóng hay hiện/ẩn **cùng 1 phần tử** theo trạng thái hiện tại là switch A/B — 1 nghiệp vụ, không vi phạm
(Rule 1, cách chấm). Ví dụ trên vi phạm vì 2 nhánh là 2 tiến trình dựng khác nhau, không phải 2 trạng thái của 1 đối
tượng.

### 5c — File core chuyên dựng UI PHẢI có hậu tố `-ui` trong TÊN FILE

**[MỚI, 10/07/2026]** Core file mà TOÀN BỘ (hoặc phần lớn) hàm bên trong là hàm dựng UI theo nghĩa
Rule 5a (tạo cụm DOM MỚI bằng `createElement`, KHÔNG phải chỉ đọc/ghi `classList`/`style` lên phần
tử TĨNH có sẵn từ `core/dom-refs.js`) **PHẢI đặt tên file kết thúc bằng `-ui.js`** — vd
`core/file-manager/photo-ui.js`, `video-ui.js`, `folder-picker-ui.js`, `core/modal-choice-ui.js`.
Mục đích: nhìn TÊN FILE là biết ngay Rule 5a/5b áp dụng cho file đó, không cần mở ra đọc mới biết.

**KHÔNG đặt hậu tố `-ui`** cho file chỉ thao tác trên DOM TĨNH có sẵn (đọc/ghi `classList`/`style`/
`innerHTML` của phần tử ĐÃ TỒN TẠI SẴN từ `core/dom-refs.js`, KHÔNG tự `createElement` cụm DOM mới)
— ví dụ `core/generic-drawer.js` (chỉ gán `innerHTML`/`style` lên `genericDrawerPanel` đã có sẵn,
không tự tạo phần tử mới) KHÔNG cần hậu tố này.

**Nếu 1 file VỪA có hàm nghiệp vụ thuần VỪA có hàm dựng UI (trộn lẫn)** — tách thành 2 file riêng
(1 file thường + 1 file `-ui.js`), KHÔNG giữ chung 1 file không có hậu tố mà bên trong lại có hàm
`createElement` dựng modal/drawer.

> `core/modal-choice.js` từng thiếu hậu tố — đã đổi tên thành `core/modal-choice-ui.js` trong ver 13 (miễn Rule 5a của
> `modalChoice()` không miễn Rule 5c — 2 rule độc lập). Các file còn thiếu hậu tố: sổ vi phạm, mục "Rule 5c".

### 5d — Khung HTML tĩnh (không đổi giữa các lần mở) → `components/*.js`, không dựng bằng `createElement` (MỚI, 03/08/2026, phản hồi Giang)

Phần DOM của 1 modal/panel KHÔNG đổi giữa các lần mở/đóng (cùng cấu trúc, chỉ khác data hiển thị)
PHẢI tách thành template ở `components/*.js` — hoặc 1 hằng số chuỗi HTML tĩnh (khuôn
`TPL_GENERIC_DRAWER`, dùng khi mount 1 lần lúc boot), hoặc 1 hàm `render*()` trả về chuỗi HTML (khuôn
`renderGestureSettingsPanelBody()` ở `components/gesture-settings-drawer.js`, dùng khi tạo mới mỗi lần mở — hàm này được phép nội suy `t()`/data KHÔNG
đổi theo instance trực tiếp vào chuỗi, vì luôn chạy lại lúc mở, không bị "đông cứng" như hằng số
tĩnh). Phần THẬT SỰ khác theo từng instance (dữ liệu người dùng như filename, hay giá trị chỉ biết
sau khi có metadata) vẫn phải là slot rỗng, gán qua DOM API sau khi instantiate — không nội suy
thẳng vào chuỗi (tránh HTML injection).

**Instantiate template** (biến chuỗi HTML thành DOM thật) qua `service/component-dynamic.js::
instantiateComponent(html, slotMap)` (Rule 3b) — Core-ui tự soạn `slotMap` (nó biết cấu trúc DOM của
chính nó), gọi service này để clone + điền, rồi làm tiếp việc vốn có: append vào DOM, `addEventListener`
gom cuối hàm (Rule 5a), trả `handle`. KHÔNG tự viết lại `createElement`/`appendChild` để dựng cấu
trúc TĨNH nữa — chỉ còn cần cho phần THẬT SỰ động về số lượng (vd danh sách khung hình filmstrip,
tạo bằng vòng lặp runtime, chèn vào container đã có sẵn từ template).

**Mọi chuỗi markup HTML trong core** (kể cả đoạn nhỏ: nút, dòng thông tin, tick chọn) thuộc hàm `render*()` ở
`components/` — tiền lệ 07/10/2026 dời HTML Playlist (Rule 3e). Core giữ markup là vi phạm (sổ vi phạm, mục "Rule 5d").

---

## Bảng tổng hợp

| Câu hỏi | Đúng luật ver 13 |
|---|---|
| Function có `if/else`/`switch` chọn giữa ≥2 TIẾN TRÌNH/logic nghiệp vụ khác nhau (bất kể điều kiện lấy từ `appState`, tham số, hay đâu khác)? | **KHÔNG được** — tách thành nhiều function đơn tuyến, để nơi gọi chọn |
| Function có guard clause thuần (validate, early-return, vẫn chỉ 1 tiến trình; hoặc chỉ báo lỗi rồi thoát)? | **ĐƯỢC** — không phải Rule 1. Guard dọn/đổi state hoặc chuyển tiến trình rồi thoát thì KHÔNG |
| Nhánh chỉ là switch A/B trên cùng 1 đối tượng (mở/đóng, play/pause…), hoặc bật/tắt 1 bước? | **ĐƯỢC** — 1 nghiệp vụ (Giang chốt 07/10/2026) |
| Mọi nhánh ghi cùng tập vị trí, chỉ khác giá trị? | **ĐƯỢC** chỉ khi cùng một cách tính (tiêu chí A–E, Rule 1); khác thuật toán/thực thể theo mode/tuỳ chọn là **KHÔNG được** |
| Core dùng `VirtualMachineState.run()` hoặc object map chọn hàm? | **KHÔNG được** — vẫn là rẽ nhánh (Rule 1); chỉ Workflow/Router được dùng |
| Code cũ (trước khi rule ra đời) vi phạm? | **Vẫn FAIL** — ghi trong sổ vi phạm; Rule 0.5 chỉ quyết định khi nào sửa |
| Function có tự `appState.get()` bên trong (kể cả dạng `get([...])` mới)? | **KHÔNG được** — nhận qua tham số |
| Function có tự `appState.set()`/`mutate()`? | **ĐƯỢC** — coi là API `service/`, không tính "gọi hàm core khác" |
| Function có tự gọi `service/db.js` để GHI/XOÁ (`setMeta`/`setSongRecord`/`deleteXxxRecord`...)? | **ĐƯỢC** — cùng lý do trên |
| Function có tự gọi `service/db.js` để ĐỌC (`getMeta`/`getSongRecord`/`getAll*Keys`...)? | **CẤM TUYỆT ĐỐI** (siết 03/08/2026) — cùng lý do `appState.get()`, Workflow tự đọc rồi truyền tham số xuống. Áp dụng cả 2 loại core (thuần lẫn `-ui.js`) |
| Function core có tự gọi `service/component-dynamic.js::instantiateComponent()`? | **ĐƯỢC** — coi là API `service/` (Rule 3b), thuần cơ chế, không quyết định nghiệp vụ |
| Ai tạo Object URL cho Blob (`createBlobUrl()`)? | **Workflow** — nơi có Blob, truyền url xuống Core-ui làm tham số. Core-ui chỉ được gọi `revokeBlobUrl()` (dọn lúc đóng modal, gắn liền vòng đời DOM nó sở hữu) |
| Function gọi 1 function core/nghiệp vụ KHÁC — bất kể có return value, có dùng giá trị đó, đồng bộ hay bất đồng bộ, có `await` hay không? | **CẤM TUYỆT ĐỐI** — mọi hình dạng đều chuyển ra Workflow, không còn ngoại lệ nào |
| Function core có `taskManager` (once/addNew/...)? | **CẤM TUYỆT ĐỐI** — `taskManager` CHỈ dùng ở Workflow |
| Function core gọi thẳng API 1 thư viện NGOÀI project (CDN/vendor)? | **ĐƯỢC, có điều kiện** — chỉ khi có lý do cô lập để sau này đổi thư viện VÀ được audit rõ trong docstring (Rule 3d) |
| 1 hàm (dù đặt ở core hay Workflow) chỉ relay nguyên văn tham số sang 1 hàm khác, không thêm logic/điều phối gì? | **Hàm vô nghĩa — xoá**, gọi thẳng đích (Rule 3d) |
| Function có `appState.set()`/`mutate()`? | Bắt buộc `console.log` `writer/page/content` ngay dưới, TRỪ hot path 60fps (vòng `raf`) |
| Function dựng UI (modal/drawer/toolbar) có được coi là "core UI thuần, ngoài phạm vi rule"? | **KHÔNG** — dựng UI VẪN là hàm nghiệp vụ, chịu ĐẦY ĐỦ Rule 1-4 + Rule 5 (xem Rule 5) |
| Function có `addEventListener` (hoặc `.onX =`)? | **CẤM**, TRỪ hàm dựng ra cụm DOM MỚI trong file `-ui.js` — khi đó ĐƯỢC, nhưng callback CHỈ `eventBus.send(...)` VÀ phải gom hết ở CUỐI hàm (Rule 5a). Ngoại lệ: `modalChoice()`, `core/dynamic-object-ui.js` |
| Function dùng `classList`/`dataset`/`querySelector(...)` tồn tại hay không làm điều kiện chọn giữa ≥2 tiến trình khác nhau? | **KHÔNG được** — cùng vi phạm Rule 1, chỉ khác nguồn đọc là DOM thay vì `appState` (Rule 5b) |
| File core có hàm tự `createElement` dựng cụm DOM mới (modal/drawer/toolbar) — tên file cần gì? | **PHẢI kết thúc bằng `-ui.js`** (vd `photo-ui.js`) — file chỉ thao tác DOM tĩnh có sẵn (`dom-refs.js`) thì KHÔNG cần (Rule 5c) |
| Phần DOM không đổi giữa các lần mở/đóng (cùng cấu trúc, khác data) đặt ở đâu? | **`components/*.js`** (TPL_* tĩnh hoặc hàm `render*()`) — Core-ui KHÔNG tự `createElement` dựng lại, chỉ soạn `slotMap` rồi gọi `instantiateComponent()`; core không giữ chuỗi markup (Rule 5d) |
| Function core gọi `iconSvg()`? | **CHỈ** core `-ui.js` (cùng `components/`, Workflow) — ngoại lệ Rule 3a duy nhất (Rule 3e) |

## Folder DB transaction contract

Logical Folder mutations are not implemented as independent `idbKeyval.set()` calls in Core/Workflow. `service/db.js` owns atomic multi-store APIs:

- Create: `folders + folder_song + meta.folderIndex`; duplicate ID/name validation occurs inside the transaction.
- Rename: duplicate-name validation and record update share one `folders` transaction.
- Settings: patch only an existing record in a transaction; a concurrent delete cannot resurrect the record.
- Add/remove membership: media `meta.folder` and `folder_song` map are updated together; keys are deduplicated and stale positions repaired.
- Delete folder: validates type/existence and rejects `isReadOnly === true` inside the same transaction before any cleanup; otherwise scans the matching media metadata store to remove references (including stale references absent from `folder_song`), and deletes map/record/index/tombstone atomically.
- Delete media: scans only folders of the matching media type and tombstones matching keys in the same transaction as the media-store delete; this prevents cross-type key collisions from deleting unrelated membership.
- Clear library: media stores and folder maps for the matching type are cleared in one transaction; folder records/settings remain.

Workflow/Core must use these APIs rather than read-then-write folder maps/records. UI/cache reconciliation happens only after the DB transaction completes. These operations can still fail; failure must be propagated, not converted to success.

← [Quay lại README](../README.md)
