/**
 * service/db.js — CHUYỂN từ `service/db.js` (04/07/2026, phản hồi Giang mục 2: đây là DỊCH VỤ HẠ
 * TẦNG dùng chung toàn app — lớp truy cập IndexedDB thuần, không phải NGHIỆP VỤ — nên thuộc nhóm
 * `service/` cùng `state.js`/`task-manager.js`/`operation.js`, không phải `core/`). KHÔNG đổi
 * logic bên trong, chỉ đổi đường dẫn file + đường dẫn `<script>` trong index.html.
 *
 * Lớp truy cập IndexedDB cho toàn bộ app, dựa trên idb-keyval (UMD, nạp qua CDN trong <head>).
 * Quản lý 2 store riêng trong database `musicPlayerDB`:
 *   - `songs`: mỗi record 1 bài hát (xem schema trong PLAN_INDEXEDDB.md mục 1).
 *   - `meta`:  key-value đơn lẻ (playlistOrder, totalListenSeconds, bgImage, videoBg).
 * Tách 2 store riêng để computeStats() (about-stats.js) chỉ cần liệt kê đúng store `songs`,
 * không lẫn key của ảnh/video nền hay playlistOrder.
 *
 * QUAN TRỌNG — KHÔNG dùng 2 lệnh `idbKeyval.createStore(DB_NAME, ...)` độc lập (1 cho mỗi store)
 * như cách làm tưởng chừng hợp lý: mỗi lệnh đó tự gọi `indexedDB.open(DB_NAME)` RIÊNG, không version
 * cụ thể. `onupgradeneeded` chỉ chạy đúng 1 lần khi DB được tạo (version 0 -> 1) — connection nào
 * "thắng" race đó quyết định CHỈ store của lệnh đó được tạo thật. Tuỳ thứ tự tính năng nào được
 * dùng trước (nạp nhạc trước hay đổi ảnh nền trước), người dùng có thể kẹt với DB chỉ có 1 trong 2
 * store ('songs' hoặc 'meta'), gây lỗi `NotFoundError: One of the specified object stores was not
 * found` ngay khi đụng tới store còn thiếu — và vì đây xảy ra ngay ở lần mở DB đầu tiên trên máy đó,
 * lỗi sẽ lặp lại ở MỌI lần sau cho tới khi sửa đúng cách (xoá DB thủ công không phải giải pháp tốt
 * vì mất hết nhạc/ảnh đã lưu).
 *
 * Cách sửa: tự quản lý `indexedDB.open(DB_NAME, DB_VERSION)` ĐÚNG MỘT LẦN, tạo CẢ HAI store trong
 * cùng một `onupgradeneeded` (idempotent — kiểm tra `objectStoreNames.contains` trước khi tạo, để
 * vẫn chạy đúng cho DB cũ chỉ có sẵn 1 trong 2 store, tự bổ sung store còn thiếu mà KHÔNG mất data
 * đã có ở store kia). Sau đó bọc lại thành 2 "store accessor" cùng signature mà idb-keyval cần
 * (`(txMode, callback) => Promise`), để toàn bộ chỗ gọi `idbKeyval.get/set/del/keys(key, songsStore)`
 * ở các file khác (playlist.js, player-controls.js, about-stats.js...) không cần đổi gì.
 *
 * PHẢI nạp SỚM trong index.html (đầu nhóm core/), TRƯỚC playlist.js, player-controls.js,
 * equalizer-settings.js, subtitles.js, about-stats.js, id3-export.js — các file đó gọi
 * hàm helper định nghĩa ở đây.
 *
 * FIX (log 9->10, nguyên nhân gốc rễ THẬT của "không ra tiếng dù vẫn next/prev/cache list bình
 * thường" — phát hiện qua phân tích log unhandled-rejection + xác nhận bằng tài liệu IndexedDB):
 * `dbReadyPromise` (bản trước) là 1 `new Promise(...)` resolve/reject ĐÚNG 1 LẦN trong đời app —
 * mọi `makeStoreAccessor()` sau đó `.then((db) => ...)` lại CHÍNH connection `db` đã cache từ
 * lần resolve đầu tiên đó, vĩnh viễn, không bao giờ mở lại. Trên iOS Safari, khi tab/app bị ẩn đủ
 * lâu, trình duyệt có thể tự ĐÓNG connection IndexedDB đang mở để giải phóng tài nguyên (xem
 * IDBDatabase: 'close' event — MDN; cũng được xác nhận là hành vi thật gặp trên Chromium/WebKit
 * khi switch app rồi quay lại) — đây KHÔNG phải app tự gọi `db.close()`, mà do hệ điều hành/trình
 * duyệt áp đặt từ ngoài, đúng kiểu với việc AudioContext bị chuyển 'interrupted' (đã sửa ở mục 3).
 * Biến `db` trong closure của `makeStoreAccessor` vẫn TỒN TẠI trong RAM (không bị xoá), nhưng MỌI
 * lệnh `db.transaction(...)` gọi trên nó sau khi đã đóng đều THROW `InvalidStateError` — và vì
 * không có cơ chế phát hiện việc này + mở lại connection mới, MỌI truy vấn IndexedDB sau đó
 * (đọc bài hát, đọc/ghi thống kê...) vĩnh viễn thất bại cho tới khi reload trang.
 *
 * Đây giải thích ĐÚNG NGUYÊN VĂN hành vi quan sát được: playlist (đã load vào RAM —
 * `playlistCache`/`songNameIndex` — từ lúc mở app, KHÔNG cần đọc lại IndexedDB) vẫn hiển thị và
 * Next/Prev vẫn "chạy" được (chỉ tính index trong RAM, xem playNext()/playPrev()) — nhưng
 * `playSong()` cần `await getSongRecord(key)` (đọc blob THẬT từ IndexedDB) để có dữ liệu tạo
 * `audioPlayer.src` — lệnh đó throw, hàm `playSong()` dừng đột ngột tại dòng đó, KHÔNG BAO GIỜ
 * chạy tới `audioPlayer.src = ...`/`audioPlayer.play()` — audio element vẫn được tạo bình thường
 * (không crash gì), chỉ là không có dữ liệu thật nào được gán vào để phát, nên hoàn toàn im lặng.
 *
 * Giải pháp — 2 lớp bảo vệ, không phụ thuộc lẫn nhau (đề phòng lớp 1 bị bỏ lỡ):
 *   1. Gắn `db.onclose` ngay khi connection mở thành công — khi trình duyệt tự đóng connection,
 *      lập tức thay `dbReadyPromise` bằng 1 lượt `openDatabase()` MỚI, để lần `.then()` kế tiếp tự
 *      nhận được connection mới, không cần ai gọi gì thêm.
 *   2. PHÒNG TRƯỜNG HỢP `onclose` không bắn kịp/bị bỏ lỡ (đã ghi nhận thực tế là có thể xảy ra —
 *      xem báo cáo Chromium): `makeStoreAccessor()` tự bắt lỗi `db.transaction()` throw vì
 *      connection chết (`InvalidStateError`, hoặc message chứa "closing"/"closed"), TỰ mở 1
 *      connection mới (gọi `openDatabase()` trực tiếp, không chờ `dbReadyPromise` cũ) và RETRY
 *      đúng 1 lần trên connection mới đó trước khi để lỗi propagate ra ngoài — không retry vô hạn
 *      (tránh loop nếu lỗi thật là do dữ liệu/quyền, không phải do connection chết).
 */
        const DB_NAME = 'musicPlayerDB';
        // ver 12 "Multi Media" (plan-v12-multimedia.md mục 2/4): tăng lên 4 để buộc onupgradeneeded
        // chạy lại, tự bổ sung 5 store còn thiếu cho DB cũ (v1/v2/v3) — KHÔNG mất dữ liệu
        // songs/meta/languages đã có. 5 store mới:
        //   - 'folders'     : metadata folder nhạc, key = folderId, value = { id, name }.
        //   - 'folder_song' : mapping folderId -> danh sách bài trong folder, key = folderId,
        //                     value = { list: [songKey|null, ...], empty: number } (tombstone
        //                     null khi gỡ bài khỏi folder, KHÔNG splice — xem plan-v12 mục 4.b1
        //                     "Schema — CHỐT bản đơn giản hoá cuối").
        //   - 'images'      : ảnh người dùng thêm vào File Manager, key = imageKey, value =
        //                     { blob, filename, addedAt }.
        //   - 'albums'      : ĐÃ NGỪNG DÙNG (loại bỏ Album khỏi Photo Panel) — KHÔNG còn tạo mới
        //                     cho lần cài đặt mới (đã bỏ khỏi khối tạo store bên dưới); store cũ
        //                     (nếu người dùng từng có) vẫn còn tồn tại "mồ côi" trong IndexedDB —
        //                     CỐ Ý không xoá cứng qua deleteObjectStore() để tránh mất dữ liệu ngoài
        //                     phạm vi yêu cầu (chỉ gỡ TÍNH NĂNG, không chủ động xoá dữ liệu cũ).
        //   - 'documents'   : ĐÃ NGỪNG DÙNG (loại bỏ Document Reader khỏi app) — KHÔNG còn tạo mới
        //                     cho lần cài đặt mới (đã bỏ khỏi khối tạo store bên dưới); store cũ
        //                     (nếu người dùng từng có) vẫn còn tồn tại "mồ côi" trong IndexedDB —
        //                     CỐ Ý không xoá cứng qua deleteObjectStore() để tránh mất dữ liệu ngoài
        //                     phạm vi yêu cầu (chỉ gỡ TÍNH NĂNG, không chủ động xoá dữ liệu cũ).
        // MỚI (21/07/2026, module File Manager -> Video) — tăng lên 5, thêm 1 store nữa:
        //   - 'videos'      : video người dùng thêm vào File Manager, key = videoKey, value =
        //                     { blob, thumbBlob, width, height, duration, filename, addedAt } —
        //                     CÙNG SCHEMA `images` (xem `thumbBlob`/`width`/`height` ở comment
        //                     store 'images' trên) + thêm `duration` (giây, số thực, đo lúc upload
        //                     — event/workflow/file-manager-video.js).
        // Field `folder: { [folderId]: position }` trên record của store 'songs' KHÔNG cần đổi
        // version DB (IndexedDB không ràng buộc schema trong value của 1 store) — chỉ cần các core
        // function đọc/ghi record 'songs' biết thêm field này khi cần (việc của bước sau, xem
        // plan-v12 mục 5 bước 2-3), KHÔNG thuộc phạm vi hạ tầng DB ở bước này.
        // SỬA (06/10/2026, plan-media-db-split.md — Giang duyệt) — tăng lên 6: mỗi loại media tách 3 store riêng
        // (meta / file chính / thumb — xem MEDIA_STORES_BY_TYPE ngay dưới). KHÔNG chuyển dữ liệu cũ (Giang chốt "xoá đi
        // cài lại là xong"): DB v1-v5 lên v6 thì xoá thẳng 3 store media cũ (đang chứa Blob lẫn dữ liệu thường) + key
        // thống kê cũ trong `meta`, xem openDatabase().
        const DB_VERSION = 6;

        /**
         * MỚI (06/10/2026, plan-media-db-split.md mục 2.1) — 3 store cho MỖI loại media, cùng 1 key media (chuỗi
         * slugify(), như trước đây), mỗi media đúng 1 entry mỗi store:
         *   - meta : dữ liệu thường (filename, tag, subtitles, folder, stats, game...) — KHÔNG chứa Blob nào.
         *   - blob : Blob file chính (value là Blob trực tiếp).
         *   - thumb: object chứa MỌI thumb của media đó (THUMB_FIELDS_BY_TYPE) — luôn ghi cả object bằng Blob MỚI.
         * Sửa dữ liệu thường chỉ ghi store meta -> không bao giờ ghi lại Blob đọc từ chính IndexedDB (gốc lỗi
         * "round-trip Blob": URL đang phát chết sau khi sửa info/folder/phụ đề/điểm Game).
         */
        const MEDIA_STORES_BY_TYPE = {
            song: { meta: 'songs', blob: 'song_blobs', thumb: 'song_thumbs' },
            video: { meta: 'videos', blob: 'video_blobs', thumb: 'video_thumbs' },
            photo: { meta: 'images', blob: 'image_blobs', thumb: 'image_thumbs' },
        };
        /** Field thumb của từng loại — nguồn sự thật DUY NHẤT để tách/ghép record. */
        const THUMB_FIELDS_BY_TYPE = {
            song: ['cover'],
            video: ['thumbBlob', 'thumbFullBlob'],
            photo: ['thumbBlob'],
        };
        /** Store media của bản DB v1-v5 (Blob nằm chung record) — xoá khi nâng lên v6. */
        const LEGACY_MEDIA_STORES = ['songs', 'videos', 'images'];
        /** Key thống kê cũ trong store `meta` — xoá khi nâng lên v6 (thống kê giờ nằm trong meta từng media). */
        const LEGACY_META_KEYS = ['songStats', 'gameScores'];

        // FIX (11/07/2026, phát hiện qua bảng debug log MỚI trên subtitle-editor.html — xem
        // ReferenceError "Can't find variable: appState" + "Cannot access 'songsStore' before
        // initialization") — NGUYÊN NHÂN GỐC của toàn bộ vụ "subtitle editor không nạp được blob"
        // điều tra trước đây: cơ chế cache `dbReadyPromise` (xem comment gốc phía dưới, mục "iOS
        // Safari tự đóng connection") dùng THẲNG `appState.set()/get()` (service/state.js) — file
        // service/db.js NÀY dùng CHUNG cho CẢ index.html (CÓ nạp service/state.js) LẪN
        // subtitle-editor.html (CHỦ Ý KHÔNG nạp service/state.js, xem đầu event/workflow/subtitle-
        // editor.js). Trên trang sau, `appState` không tồn tại -> `appState.set(...)` ở dòng ngay
        // dưới (chạy Ở TOP-LEVEL của file, KHÔNG phải trong callback) ném ReferenceError NGAY LẬP
        // TỨC lúc file này được nạp — cắt đứt hẳn phần CÒN LẠI của file phía sau nó (mọi
        // `const xStore = makeStoreAccessor(...)` KHÔNG BAO GIỜ chạy tới), nên `songsStore` vĩnh
        // viễn kẹt ở trạng thái "khai báo nhưng chưa gán" (temporal dead zone) — bất kỳ hàm nào gọi
        // tới nó sau đó (getSongRecord, setSongRecord...) đều throw "Cannot access 'songsStore'
        // before initialization", đúng y hệt lỗi quan sát được.
        //
        // 2 hàm nhỏ dưới đây THAY THẾ trực tiếp mọi lời gọi appState.set('dbReadyPromise', ...)/
        // appState.get('dbReadyPromise') — dùng appState NẾU CÓ (index.html, giữ NGUYÊN hành vi cũ
        // hệt, không đổi gì), fallback về 1 biến module-scope RIÊNG nếu không có (subtitle-
        // editor.html) — cơ chế "tự mở lại connection khi bị đóng ngoài ý muốn" vẫn hoạt động đúng
        // ở CẢ 2 trang, chỉ khác chỗ lưu tạm.
        let _dbReadyPromiseLocalFallback = null;
        function _setDbReadyPromise(promise) {
            if (typeof appState !== 'undefined') { appState.set('dbReadyPromise', promise); return; }
            _dbReadyPromiseLocalFallback = promise;
        }
        function _getDbReadyPromise() {
            if (typeof appState !== 'undefined') return appState.get('dbReadyPromise');
            return _dbReadyPromiseLocalFallback;
        }

        /** Mở 1 connection IndexedDB mới — tách hàm riêng để có thể gọi lại khi connection cũ chết. */
        function openDatabase() {
            return new Promise((resolve, reject) => {
                const request = indexedDB.open(DB_NAME, DB_VERSION);
                request.onupgradeneeded = (event) => {
                    const db = request.result;
                    // MỚI (06/10/2026, plan-media-db-split.md mục 4) — DB cũ (v1-v5) lên v6: xoá thẳng store media cũ + key
                    // thống kê cũ, KHÔNG chuyển dữ liệu (Giang chốt). DB mới tạo (oldVersion 0) bỏ qua bước này.
                    if (event.oldVersion > 0 && event.oldVersion < 6) {
                        LEGACY_MEDIA_STORES
                            .filter((name) => db.objectStoreNames.contains(name))
                            .forEach((name) => db.deleteObjectStore(name));
                        if (db.objectStoreNames.contains('meta')) {
                            const legacyMeta = request.transaction.objectStore('meta');
                            LEGACY_META_KEYS.forEach((metaKey) => legacyMeta.delete(metaKey));
                        }
                        console.warn(`[db] Nâng DB v${event.oldVersion} -> v6: đã xoá thư viện media cũ (không chuyển dữ liệu — plan-media-db-split.md mục 4).`);
                    }
                    // 9 store media (3 store/loại) — idempotent, cùng khuôn các store khác bên dưới.
                    Object.values(MEDIA_STORES_BY_TYPE).forEach((names) => {
                        Object.values(names)
                            .filter((name) => !db.objectStoreNames.contains(name))
                            .forEach((name) => db.createObjectStore(name));
                    });
                    if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
                    // 'languages' (lang.js, batch i18n): key = mã ngôn ngữ (vd 'vi', 'fr'), value =
                    // { meta: {code, name}, keys: {...} } đã validate (diff với en default — xem
                    // saveLanguagePack() ở lang.js). 'en' KHÔNG nằm trong store này — nó nằm cứng
                    // trong RAM (const trong lang.js), không qua IndexedDB.
                    if (!db.objectStoreNames.contains('languages')) db.createObjectStore('languages');
                    // ver 12 "Multi Media" (plan-v12-multimedia.md) — 5 store mới, xem comment
                    // đầy đủ ở khai báo DB_VERSION phía trên. Idempotent giống 'languages' ở trên,
                    // để DB cũ (v1-v3) tự bổ sung mà không mất dữ liệu store khác đã có.
                    if (!db.objectStoreNames.contains('folders')) db.createObjectStore('folders');
                    if (!db.objectStoreNames.contains('folder_song')) db.createObjectStore('folder_song');
                    // ('images'/'videos' — giờ tạo ở vòng 9 store media phía trên.)
                    // XOÁ (loại bỏ Album khỏi Photo Panel) — ngừng tạo store 'albums' cho lần cài
                    // đặt mới (xem comment ở khai báo DB_VERSION phía trên).
                    // XOÁ (loại bỏ Document Reader khỏi app) — ngừng tạo store 'documents' cho lần
                    // cài đặt mới (xem comment ở khai báo DB_VERSION phía trên).
                };
                request.onsuccess = () => {
                    const db = request.result;
                    // (1) Phát hiện việc trình duyệt tự đóng connection (tab/app bị ẩn lâu trên iOS,
                    // v.v.) — mở sẵn 1 connection MỚI ngay lập tức để lần truy vấn kế tiếp dùng được
                    // luôn, không phải đợi tới khi truy vấn đó thất bại rồi mới biết để mở lại.
                    db.onclose = () => {
                        console.warn('[db] Connection IndexedDB bị đóng ngoài ý muốn (có thể do tab/app vừa bị ẩn lâu) — tự mở lại connection mới.');
                        _setDbReadyPromise(openDatabase());
                    };
                    resolve(db);
                };
                request.onerror = () => reject(request.error);
                request.onblocked = () => console.warn('[db] Mở IndexedDB bị "blocked" — có tab/cửa sổ khác đang giữ kết nối DB phiên bản cũ. Đóng các tab khác của trang này rồi tải lại.');
            });
        }

        _setDbReadyPromise(openDatabase());

        /** true nếu lỗi rõ ràng là do connection IndexedDB đã chết (không phải lỗi dữ liệu/quyền khác). */
        function isDeadConnectionError(err) {
            const name = err && err.name;
            const msg = (err && err.message || '').toLowerCase();
            return name === 'InvalidStateError' || msg.includes('closing') || msg.includes('closed') || msg.includes('connection is closing');
        }

        /**
         * Tạo 1 "store accessor" tương thích đúng signature mà idb-keyval cần
         * ((txMode, callback) => Promise), dùng chung 1 connection DB đã mở sẵn ở trên — thay cho
         * idbKeyval.createStore() (nguồn gốc lỗi race condition ở trên).
         *
         * (2) Lớp bảo vệ thứ hai: nếu db.transaction() throw vì connection đã chết (phòng trường
         * hợp onclose ở openDatabase() không bắn kịp/bị bỏ lỡ), tự mở 1 connection MỚI và retry
         * đúng 1 lần trên đó trước khi để lỗi bay ra ngoài.
         */
        function makeStoreAccessor(storeName) {
            return (txMode, callback) => _getDbReadyPromise().then((db) => {
                try {
                    return callback(db.transaction(storeName, txMode).objectStore(storeName));
                } catch (err) {
                    if (!isDeadConnectionError(err)) throw err; // lỗi khác (không liên quan connection chết) — không retry, để nguyên lỗi gốc
                    console.warn(`[db] Connection IndexedDB đã chết lúc mở transaction (store "${storeName}") — tự mở connection mới và thử lại 1 lần.`, err);
                    _setDbReadyPromise(openDatabase());
                    return _getDbReadyPromise().then((freshDb) => callback(freshDb.transaction(storeName, txMode).objectStore(storeName)));
                }
            });
        }

        /**
         * MỚI (06/10/2026, plan-media-db-split.md mục 3.1) — cùng cơ chế makeStoreAccessor() (tự mở lại connection +
         * retry 1 lần) nhưng mở 1 transaction trên NHIỀU store — callback nhận chính `IDBTransaction`.
         * Lưu ý: transaction IndexedDB tự commit khi gặp await ngoài IDB — mọi việc đọc file/arrayBuffer() phải xong
         * TRƯỚC khi gọi hàm ghi.
         * @param {string[]} storeNames
         */
        function makeMultiStoreAccessor(storeNames) {
            return (txMode, callback) => _getDbReadyPromise().then((db) => {
                try {
                    return callback(db.transaction(storeNames, txMode));
                } catch (err) {
                    if (!isDeadConnectionError(err)) throw err;
                    console.warn(`[db] Connection IndexedDB đã chết lúc mở transaction (store "${storeNames.join(', ')}") — tự mở connection mới và thử lại 1 lần.`, err);
                    _setDbReadyPromise(openDatabase());
                    return _getDbReadyPromise().then((freshDb) => callback(freshDb.transaction(storeNames, txMode)));
                }
            });
        }

        const songsStore = makeStoreAccessor('songs');
        const metaStore = makeStoreAccessor('meta');
        const languagesStore = makeStoreAccessor('languages');
        // ver 12 "Multi Media" — accessor cho 5 store mới (xem comment ở DB_VERSION).
        const foldersStore = makeStoreAccessor('folders');
        const folderSongStore = makeStoreAccessor('folder_song');
        const imagesStore = makeStoreAccessor('images');
        // XOÁ (loại bỏ Album khỏi Photo Panel) — ngừng khai báo accessor 'albums' cho lần cài đặt
        // mới (store cũ, nếu có, vẫn còn "mồ côi" trong IndexedDB — xem comment ở DB_VERSION).
        const videosStore = makeStoreAccessor('videos'); // MỚI (21/07/2026, module Video)

        /** CRUD cho store 'languages' — dùng bởi lang.js (saveLanguagePack/applySavedLanguage/
         * deleteLanguagePack). Key luôn là mã ngôn ngữ (vd 'vi'), KHÔNG bao giờ là 'en' (en nằm
         * cứng trong RAM, không qua IndexedDB — xem comment đầu lang.js). */
        function getLanguagePack(code) { return idbKeyval.get(code, languagesStore); }
        function setLanguagePack(code, pack) { return idbKeyval.set(code, pack, languagesStore); }
        function deleteLanguagePack(code) { return idbKeyval.del(code, languagesStore); }
        function getAllLanguageCodes() { return idbKeyval.keys(languagesStore); }

        /** CRUD thô cho 5 store mới ver 12 "Multi Media" (plan-v12-multimedia.md) — chỉ đọc/ghi
         * NGUYÊN VẸN theo key, KHÔNG chứa nghiệp vụ (tạo id, cascade tombstone folder, validate
         * upload...) — nghiệp vụ đó thuộc core function riêng ở bước sau (mục 5 bước 2 trở đi
         * của plan), đúng Rule 1 core-function-conventions.md (đơn tuyến, không gộp nghiệp vụ vào
         * lớp truy cập DB). */
        function getFolderRecord(folderId) { return idbKeyval.get(folderId, foldersStore); }
        function setFolderRecord(folderId, record) { return idbKeyval.set(folderId, record, foldersStore); }
        function deleteFolderRecord(folderId) { return idbKeyval.del(folderId, foldersStore); }
        function getAllFolderKeys() { return idbKeyval.keys(foldersStore); }

        /** Patch folder record without resurrecting a folder deleted between read and write. */
        function updateFolderRecordAtomic(folderId, patch) {
            return makeMultiStoreAccessor(['folders'])('readwrite', (tx) => {
                const store = tx.objectStore('folders');
                const result = { status: 'notFound', folderId };
                const req = store.get(folderId);
                req.onerror = () => tx.abort();
                req.onsuccess = () => {
                    if (!req.result) return;
                    const next = { ...req.result, ...patch };
                    store.put(next, folderId);
                    result.status = 'ok';
                    result.record = next;
                };
                return _awaitTx(tx, result);
            });
        }

        /** Atomic rename + case-sensitive uniqueness validation within normalized folder type. */
        function renameFolderAtomic(folderId, newName) {
            return makeMultiStoreAccessor(['folders'])('readwrite', (tx) => {
                const store = tx.objectStore('folders');
                const result = { status: 'notFound', folderId };
                const recordReq = store.get(folderId);
                recordReq.onerror = () => tx.abort();
                recordReq.onsuccess = () => {
                    const record = recordReq.result;
                    if (!record) return;
                    const type = record.type || 'song';
                    const cursorReq = store.openCursor();
                    cursorReq.onerror = () => tx.abort();
                    cursorReq.onsuccess = () => {
                        const cursor = cursorReq.result;
                        if (cursor) {
                            const current = cursor.value;
                            if (cursor.key !== folderId && (current.type || 'song') === type && current.name === newName) {
                                result.status = 'duplicateName';
                                return; // no writes; stop scanning early
                            }
                            cursor.continue();
                            return;
                        }
                        store.put({ ...record, name: newName }, folderId);
                        result.status = 'ok';
                        result.record = { ...record, name: newName };
                    };
                };
                return _awaitTx(tx, result);
            });
        }

        function getFolderSongMap(folderId) { return idbKeyval.get(folderId, folderSongStore); }
        function setFolderSongMap(folderId, map) { return idbKeyval.set(folderId, map, folderSongStore); }
        function deleteFolderSongMap(folderId) { return idbKeyval.del(folderId, folderSongStore); }

        /**
         * Folder logical mutations — multi-store transaction APIs.
         * Keep Folder workflow/Core policy outside DB; this layer only makes related writes atomic.
         */
        function createFolderAtomic(folderId, record, folderMap, type) {
            return makeMultiStoreAccessor(['folders', 'folder_song', 'meta'])('readwrite', (tx) => {
                const folders = tx.objectStore('folders');
                const maps = tx.objectStore('folder_song');
                const meta = tx.objectStore('meta');
                const result = { status: 'ok', folderId };
                const existing = folders.get(folderId);
                const indexReq = meta.get('folderIndex');
                const deletedReq = meta.get('deletedFolderIds');
                let ready = 0;
                let duplicateName = false;
                const finish = () => {
                    if (++ready !== 3) return;
                    if (existing.result || (deletedReq.result || []).includes(folderId)) { result.status = 'duplicateId'; return; }
                    const index = { song: [], video: [], photo: [], ...(indexReq.result || {}) };
                    if ((index[type] || []).includes(folderId)) { result.status = 'duplicateId'; return; }
                    const cursorReq = folders.openCursor();
                    cursorReq.onerror = () => tx.abort();
                    cursorReq.onsuccess = () => {
                        const cursor = cursorReq.result;
                        if (cursor) {
                            const current = cursor.value;
                            if ((current.type || 'song') === type && current.name === record.name) duplicateName = true;
                            cursor.continue();
                            return;
                        }
                        if (duplicateName) { result.status = 'duplicateName'; return; }
                        index[type] = [...(index[type] || []), folderId];
                        folders.put(record, folderId);
                        maps.put(folderMap, folderId);
                        meta.put(index, 'folderIndex');
                    };
                };
                existing.onsuccess = finish;
                indexReq.onsuccess = finish;
                deletedReq.onsuccess = finish;
                return _awaitTx(tx, result);
            });
        }

        function addMediaToFolderAtomic(type, keys, folderId) {
            keys = [...new Set(keys)];
            if (!keys.length) return Promise.resolve({ status: 'ok', addedCount: 0 });
            const mediaStoreName = MEDIA_STORES_BY_TYPE[type].meta;
            return makeMultiStoreAccessor([mediaStoreName, 'folder_song', 'folders'])('readwrite', (tx) => {
                const mediaStore = tx.objectStore(mediaStoreName);
                const mapStore = tx.objectStore('folder_song');
                const foldersStore = tx.objectStore('folders');
                const result = { status: 'ok', addedCount: 0, missingCount: 0, map: null };
                const mapReq = mapStore.get(folderId);
                const folderReq = foldersStore.get(folderId);
                const metas = new Array(keys.length);
                let pending = keys.length + 2;
                const finish = () => {
                    if (--pending !== 0) return;
                    const map = mapReq.result;
                    if (!map || !folderReq.result) { result.status = 'notFound'; return; }
                    if ((folderReq.result.type || 'song') !== type) { result.status = 'typeMismatch'; return; }
                    if (!Array.isArray(map.list)) { result.status = 'invalidFolderMap'; return; }
                    // Process in input order. Existing position is restored for tombstoned membership.
                    for (let i = 0; i < keys.length; i++) {
                        const meta = metas[i];
                        if (!meta) {
                            result.missingCount++;
                            map.list = map.list.map((entry) => entry === keys[i] ? null : entry); // remove ghost membership
                            continue;
                        }
                        const folder = { ...(meta.folder || {}) };
                        const hasPosition = folderId in folder;
                        const oldPosition = folder[folderId];
                        const validPosition = Number.isInteger(oldPosition) && oldPosition >= 0 && oldPosition < map.list.length;
                        const existingPositions = map.list.reduce((acc, entry, pos) => { if (entry === keys[i]) acc.push(pos); return acc; }, []);
                        if (existingPositions.length) {
                            const canonicalPosition = validPosition && existingPositions.includes(oldPosition) ? oldPosition : existingPositions[0];
                            existingPositions.filter((pos) => pos !== canonicalPosition).forEach((pos) => { map.list[pos] = null; }); // dedupe stale map entries
                            folder[folderId] = canonicalPosition; // repair missing/stale meta pointer
                            mediaStore.put({ ...meta, folder }, keys[i]);
                            continue;
                        }
                        const restorePosition = hasPosition && validPosition && map.list[oldPosition] === null;
                        const position = restorePosition ? oldPosition : map.list.length;
                        folder[folderId] = position;
                        map.list[position] = keys[i];
                        mediaStore.put({ ...meta, folder }, keys[i]);
                        result.addedCount++;
                    }
                    map.empty = map.list.filter((entry) => entry == null).length;
                    mapStore.put(map, folderId);
                    result.map = map;
                };
                mapReq.onerror = () => { tx.abort(); };
                folderReq.onerror = () => { tx.abort(); };
                mapReq.onsuccess = finish;
                folderReq.onsuccess = finish;
                keys.forEach((key, index) => {
                    const req = mediaStore.get(key);
                    req.onerror = () => { tx.abort(); };
                    req.onsuccess = () => { metas[index] = req.result; finish(); };
                });
                return _awaitTx(tx, result);
            });
        }

        function removeMediaFromFolderAtomic(type, keys, folderId) {
            keys = [...new Set(keys)];
            if (!keys.length) return Promise.resolve({ status: 'ok', removedCount: 0 });
            return makeMultiStoreAccessor([MEDIA_STORES_BY_TYPE[type].meta, 'folder_song', 'folders'])('readwrite', (tx) => {
                const mediaStore = tx.objectStore(MEDIA_STORES_BY_TYPE[type].meta);
                const mapStore = tx.objectStore('folder_song');
                const foldersStore = tx.objectStore('folders');
                const result = { status: 'ok', removedCount: 0, map: null };
                const mapReq = mapStore.get(folderId);
                const folderReq = foldersStore.get(folderId);
                const metas = new Array(keys.length);
                let pending = keys.length + 2;
                const finish = () => {
                    if (--pending !== 0) return;
                    const map = mapReq.result;
                    if (!map || !folderReq.result) { result.status = 'notFound'; return; }
                    if ((folderReq.result.type || 'song') !== type) { result.status = 'typeMismatch'; return; }
                    if (!Array.isArray(map.list)) { result.status = 'invalidFolderMap'; return;}
                    keys.forEach((key, index) => {
                        const meta = metas[index];
                        const oldPosition = meta && meta.folder ? meta.folder[folderId] : undefined;
                        const validPosition = Number.isInteger(oldPosition) && oldPosition >= 0 && oldPosition < map.list.length;
                        const positions = validPosition && map.list[oldPosition] === key
                            ? [oldPosition]
                            : map.list.reduce((acc, entry, pos) => { if (entry === key) acc.push(pos); return acc; }, []);
                        if (!positions.length) return;
                        if (meta) {
                            const folder = { ...(meta.folder || {}), [folderId]: positions[0] }; // repair missing/stale pointer before tombstone
                            mediaStore.put({ ...meta, folder }, key);
                        }
                        positions.forEach((pos) => { map.list[pos] = null; });
                        result.removedCount++;
                    });
                    map.empty = map.list.filter((entry) => entry == null).length;
                    mapStore.put(map, folderId);
                    result.map = map;
                };
                mapReq.onerror = () => tx.abort();
                folderReq.onerror = () => tx.abort();
                mapReq.onsuccess = finish;
                folderReq.onsuccess = finish;
                keys.forEach((key, index) => {
                    const req = mediaStore.get(key);
                    req.onerror = () => tx.abort();
                    req.onsuccess = () => { metas[index] = req.result; finish(); };
                });
                return _awaitTx(tx, result);
            });
        }

        function deleteFolderAtomic(folderId, type) {
            return makeMultiStoreAccessor(['folders', 'folder_song', 'meta', MEDIA_STORES_BY_TYPE[type].meta])('readwrite', (tx) => {
                const folders = tx.objectStore('folders');
                const maps = tx.objectStore('folder_song');
                const meta = tx.objectStore('meta');
                const media = tx.objectStore(MEDIA_STORES_BY_TYPE[type].meta);
                const result = { status: 'ok', deletedCount: 0 };
                const folderReq = folders.get(folderId);
                const indexReq = meta.get('folderIndex');
                const deletedReq = meta.get('deletedFolderIds');
                let pending = 3;
                const startCleanup = () => {
                    if (--pending !== 0) return;
                    const record = folderReq.result;
                    if (!record) { result.status = 'notFound'; return; }
                    if ((record.type || 'song') !== type) { result.status = 'typeMismatch'; return; }
                    // Scan metadata store inside the same transaction. This also repairs references that
                    // were missing from folder_song due to earlier partial failures.
                    const cursorReq = media.openCursor();
                    cursorReq.onerror = () => tx.abort();
                    cursorReq.onsuccess = () => {
                        const cursor = cursorReq.result;
                        if (cursor) {
                            const current = cursor.value;
                            if (current.folder && typeof current.folder === 'object' && folderId in current.folder) {
                                const folder = { ...current.folder };
                                delete folder[folderId];
                                cursor.update({ ...current, folder });
                                result.deletedCount++;
                            }
                            cursor.continue();
                            return;
                        }
                        maps.delete(folderId);
                        folders.delete(folderId);
                        const index = { song: [], video: [], photo: [], ...(indexReq.result || {}) };
                        ['song', 'video', 'photo'].forEach((mediaType) => { index[mediaType] = (index[mediaType] || []).filter((id) => id !== folderId); });
                        meta.put(index, 'folderIndex');
                        const deletedIds = deletedReq.result || [];
                        if (!deletedIds.includes(folderId)) meta.put([...deletedIds, folderId], 'deletedFolderIds');
                    };
                };
                folderReq.onerror = () => tx.abort();
                indexReq.onerror = () => tx.abort();
                deletedReq.onerror = () => tx.abort();
                folderReq.onsuccess = startCleanup;
                indexReq.onsuccess = startCleanup;
                deletedReq.onsuccess = startCleanup;
                return _awaitTx(tx, result);
            });
        }

        /** Xoá hẳn 1 media khỏi cả 3 store trong 1 transaction. */
        function deleteMediaRecord(type, key) {
            const names = MEDIA_STORES_BY_TYPE[type];
            return _mediaTxByType[type]('readwrite', (tx) => {
                Object.values(names).forEach((name) => tx.objectStore(name).delete(key));
                return _awaitTx(tx, key);
            });
        }

        /**
         * Xoá media + tombstone folder membership trong cùng transaction.
         * Tránh ghost keys nếu folder cleanup thành công nhưng delete media fail (hoặc ngược lại).
         */
        function deleteMediaWithFolderMembership(type, key) {
            const names = MEDIA_STORES_BY_TYPE[type];
            return makeMultiStoreAccessor([...Object.values(names), 'folders', 'folder_song'])('readwrite', (tx) => {
                const metaStore = tx.objectStore(names.meta);
                const foldersStore = tx.objectStore('folders');
                const folderStore = tx.objectStore('folder_song');
                const result = { status: 'notFound', key };
                const metaReq = metaStore.get(key);
                const deleteMediaStores = () => Object.values(names).forEach((storeName) => tx.objectStore(storeName).delete(key));
                const tombstoneMap = (folderMap) => {
                    if (!Array.isArray(folderMap.list)) { tx.abort(); return null; }
                    const positions = folderMap.list.reduce((acc, entry, index) => { if (entry === key) acc.push(index); return acc; }, []);
                    if (!positions.length) return false;
                    positions.forEach((index) => { folderMap.list[index] = null; });
                    folderMap.empty = folderMap.list.filter((entry) => entry == null).length;
                    return true;
                };
                const fallbackScan = () => {
                    // Repair path: scan matching folder records only when meta.folder pointers are missing/stale.
                    const cursorReq = foldersStore.openCursor();
                    cursorReq.onerror = () => tx.abort();
                    cursorReq.onsuccess = () => {
                        const cursor = cursorReq.result;
                        if (!cursor) { deleteMediaStores(); return; }
                        if ((cursor.value.type || 'song') !== type) { cursor.continue(); return; }
                        const mapReq = folderStore.get(cursor.key);
                        mapReq.onerror = () => tx.abort();
                        mapReq.onsuccess = () => {
                            const folderMap = mapReq.result;
                            if (folderMap) {
                                const changed = tombstoneMap(folderMap);
                                if (changed === null) return; // transaction đã abort vì map hỏng
                                if (changed) folderStore.put(folderMap, cursor.key);
                            }
                            cursor.continue();
                        };
                    };
                };
                metaReq.onerror = () => tx.abort();
                metaReq.onsuccess = () => {
                    const current = metaReq.result;
                    if (current) result.status = 'deleted';
                    const folderIds = current && current.folder && typeof current.folder === 'object' ? Object.keys(current.folder) : [];
                    if (!folderIds.length) { fallbackScan(); return; }
                    let pending = folderIds.length;
                    let needsFallback = false;
                    const finishPointers = () => {
                        if (--pending !== 0) return;
                        if (needsFallback) fallbackScan();
                        else deleteMediaStores();
                    };
                    folderIds.forEach((folderId) => {
                        const folderReq = foldersStore.get(folderId);
                        folderReq.onerror = () => tx.abort();
                        folderReq.onsuccess = () => {
                            const folderRecord = folderReq.result;
                            if (!folderRecord || (folderRecord.type || 'song') !== type) {
                                needsFallback = true;
                                finishPointers();
                                return;
                            }
                            const mapReq = folderStore.get(folderId);
                            mapReq.onerror = () => tx.abort();
                            mapReq.onsuccess = () => {
                                const folderMap = mapReq.result;
                                if (!folderMap || !Array.isArray(folderMap.list)) {
                                    needsFallback = true;
                                    finishPointers();
                                    return;
                                }
                                const pos = current.folder[folderId];
                                const pointerMatches = Number.isInteger(pos) && pos >= 0 && pos < folderMap.list.length && folderMap.list[pos] === key;
                                const removed = tombstoneMap(folderMap);
                                if (removed === null) return; // transaction đã abort vì map hỏng
                                if (removed) folderStore.put(folderMap, folderId);
                                else needsFallback = true;
                                if (!pointerMatches) needsFallback = true; // map/meta disagree: repair by scan
                                finishPointers();
                            };
                        };
                    });
                };
                return _awaitTx(tx, result);
            });
        }

        /** Xoá TOÀN BỘ media của 1 loại (cả 3 store) trong 1 transaction. */
        function clearAllMediaOfType(type) {
            const names = MEDIA_STORES_BY_TYPE[type];
            return _mediaTxByType[type]('readwrite', (tx) => {
                Object.values(names).forEach((name) => tx.objectStore(name).clear());
                return _awaitTx(tx, type);
            });
        }

