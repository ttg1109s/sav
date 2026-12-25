# Password Core — nền tảng nghiệp vụ

## Phạm vi giai đoạn 1

`core/password.js` là module domain thuần. Module được nạp trong `index.html` sau `core/file-manager/folder.js` và trước các Workflow. Giai đoạn này **không** triển khai UI, Event Bus, Listener, Router, Workflow, IndexedDB hay thao tác mật mã.

Bất biến thiết kế:

- Hàm nhận toàn bộ dữ liệu qua tham số; không đọc `appState`, DOM, storage, DB, thời gian hệ thống hoặc môi trường.
- Cùng input luôn cho cùng output; thời gian hiện tại phải được caller truyền vào.
- Không nhận Folder name làm định danh. Resource dùng `{ type, id }`; Folder dùng ID ổn định.
- Session gắn chặt với resource type + resource ID; xác thực Folder A không mở Folder B.
- Không có plaintext secret trong credential record.
- Core chỉ kiểm tra cấu trúc metadata. Sinh salt, dẫn xuất verifier, so sánh verifier và persistence thuộc các lớp riêng ở giai đoạn sau.

## Các nhóm hàm hiện có

| Nhóm | Hàm | Trách nhiệm |
|---|---|---|
| Resource | `normalizePasswordResource`, `validatePasswordResource` | Chuẩn hoá và kiểm tra resource `folder` / `playlist` / `app` |
| Secret | `validatePasswordSecret`, `validatePinSecret`, `validatePatternSecret` | Password tối thiểu 8 ký tự; PIN 4–64 chữ số; Pattern tối thiểu 4 node không lặp |
| Pattern | `serializePatternSecret` | Biểu diễn Pattern ổn định trước khi đưa sang Credential Engine |
| KDF | `validatePasswordKdf` | Chỉ chấp nhận PBKDF2-HMAC-SHA-256 từ 600.000 đến 2.000.000 vòng |
| Credential | `buildPasswordCredentialRecord`, `validatePasswordCredentialRecord` | Tạo/kiểm tra cấu trúc credential version 1 |
| Session | `normalizePasswordSessionPolicy`, `buildPasswordSession`, `isPasswordSessionValid`, `evaluatePasswordAccess` | Chính sách phiên và quyết định có cần xác thực |

## Quy ước dữ liệu

### Resource

```js
{ type: 'folder', id: 'folder-id-song' }
{ type: 'playlist', id: 'song' }
{ type: 'app', id: 'main' }
```

Playlist ID có thể đại diện cho từng Source nếu sau này cần credential riêng theo Source. Không suy diễn quyền giữa các resource.

### Credential record

```js
{
  schemaVersion: 1,
  resource: { type: 'folder', id: 'folder-id-song' },
  method: 'password' | 'pin' | 'pattern',
  patternGridSize: 3 | 9 | null,
  kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000 },
  salt: '<base64>',
  verifier: '<base64>',
  createdAt: 0
}
```

`salt` và `verifier` là Base64/Base64URL do Credential Engine tạo (salt tối thiểu 16 byte; verifier tối thiểu 32 byte). Core không tự sinh ngẫu nhiên, không hash, không xác minh mật khẩu. Mỗi credential phải có salt riêng. Không được lưu secret gốc.

### Session

Session chỉ nên tồn tại trong RAM ở lớp Session Manager. Với `until-close`, `expiresAt` là `null`; với `timed`, `expiresAt` là thời điểm hết hạn tuyệt đối do Core tính từ `authenticatedAt`; `every-open` không tạo session có thể tái sử dụng. Đóng/reload app phải xóa toàn bộ session ở lớp quản lý phiên.

### Folder protection snapshot

Khi bật bảo vệ, caller lưu `protectionSnapshot` trước khi ép:

```js
{ excludeFromMainPlaylist: true, isReadOnly: true }
```

Khi tắt bảo vệ, chỉ khôi phục hai cờ từ snapshot. Không tự suy đoán trạng thái cũ. Password Workflow thực hiện ghi credential + snapshot + cờ bảo vệ trong cùng transaction folders + meta; khi gỡ Password, snapshot được khôi phục và credential bị xóa trong cùng transaction.

## Giới hạn bảo mật cần giữ rõ

- `core/password.js` vẫn chỉ là logic miền thuần; xác thực mật mã được cung cấp riêng bởi `service/password-crypto.js`.
- PBKDF2 600.000 vòng là baseline ban đầu, cần benchmark thiết bị mục tiêu trước khi chốt hiệu năng.
- UI lock / session policy không phải mã hoá dữ liệu. Muốn chống đọc trực tiếp IndexedDB cần một thiết kế mã hoá dữ liệu riêng.
- Rate limit phải nằm ở lớp điều phối và chỉ là biện pháp tăng chi phí thử đoán trên client; không được coi là rào cản chống người có quyền sửa JavaScript/IndexedDB.

## Phần chưa triển khai

1. **Recovery** — chưa có recovery key/phrase hoặc quy trình khôi phục khi quên mật khẩu. Mất credential đồng nghĩa Folder tiếp tục fail-closed cho tới khi có công cụ quản trị phù hợp.
2. **Lockout / backoff** — chưa có giới hạn số lần thử sai hoặc thời gian chờ.
3. **Mã hóa dữ liệu thực** — Blob/media và metadata vẫn nằm ở dạng đọc được trong IndexedDB. Password hiện là access gate phía client, không phải encryption-at-rest.
4. **UI SAV chuyên dụng** — thao tác hiện dùng prompt/confirm gốc của trình duyệt; chưa có modal nhập mật khẩu/Pattern được thiết kế đồng bộ với giao diện SAV.
5. **Playlist/App credential UI** — Store hỗ trợ resource playlist và app, nhưng Workflow hiện chỉ tích hợp Folder.


## Giai đoạn 2 — Credential Engine

`service/password-crypto.js` hiện thực phần mật mã, tách khỏi domain thuần:

- `createPasswordVerifier({ method, secret, patternGridSize, kdf? })`: xác thực định dạng secret, sinh salt 16 byte bằng `crypto.getRandomValues()`, dẫn xuất verifier 32 byte bằng PBKDF2-HMAC-SHA-256.
- `verifyPasswordSecret({ record, resource, secret })`: bắt buộc đối chiếu resource type + ID của record với resource đang được yêu cầu, kiểm tra schema/method/KDF, dẫn xuất lại verifier từ salt trong record và so sánh toàn bộ byte, không dừng ở byte sai đầu tiên.
- Salt và verifier được mã hoá Base64URL để tương thích record schema 1. Xác minh bắt buộc truyền resource đích để tránh dùng nhầm credential record của Folder/Playlist khác.
- Chỉ chấp nhận PBKDF2/SHA-256 với tối thiểu 600.000 và tối đa 2.000.000 vòng. Không có fallback hash yếu nếu Web Crypto hoặc secure context không khả dụng.
- Lỗi trả về mã ổn định như `insecureContext`, `webCryptoUnavailable`, `unsupportedOrWeakKdf`; secret không được đưa vào kết quả hay log.

Ví dụ luồng gọi ở tầng Workflow (chưa được triển khai ở giai đoạn này):

```js
const generated = await createPasswordVerifier({
    method: 'password',
    secret: enteredPassword,
});
if (!generated.valid) throw new Error(generated.error);

const built = buildPasswordCredentialRecord({
    resource,
    method: generated.method,
    kdf: generated.kdf,
    salt: generated.salt,
    verifier: generated.verifier,
    createdAt: Date.now(),
});
if (!built.valid) throw new Error(built.errors.join(','));
```

Xác minh:

```js
const result = await verifyPasswordSecret({ record, resource, secret: enteredPassword });
if (result.valid && result.authenticated) {
    // Chỉ lúc này Workflow mới được tạo session.
}
```

**Ranh giới bảo mật:** verifier giúp kiểm tra secret mà không lưu plaintext; nó KHÔNG mã hoá media/metadata và không ngăn người có quyền DevTools sửa JavaScript hoặc IndexedDB. Không ghi secret, verifier, salt hay thông tin xác thực vào console. Chưa có lockout/backoff, Password Store, session manager hoặc tích hợp access gate.


## Giai đoạn 3 — Store, Session, Access Gate và thao tác Folder

### Credential persistence trong Password Workflow

- Dùng store `meta` hiện có với key `passwordCredential:<type>:<id>`; không cần nâng `DB_VERSION` hoặc migration object store.
- Credential record không chứa secret gốc. Folder credential chứa thêm `protectionSnapshot` và `sessionPolicy`.
- Bật Password cho Folder ghi credential + ép `excludeFromMainPlaylist=true`, `isReadOnly=true`, `passwordProtected=true` trong một transaction `folders + meta`.
- Tắt Password xác minh credential trước, sau đó khôi phục hai cờ từ snapshot và xóa credential trong cùng transaction.
- `updateFolderRecordAtomic()` giữ hai cờ Hidden/Read-only ở trạng thái true khi Folder vẫn có `passwordProtected=true`.

### Session Manager

- Session chỉ ở RAM, khóa theo `resource type + ID`; không ghi vào IndexedDB.
- Hỗ trợ `until-close`, `timed` và `every-open`; timeout được kiểm tra theo thời gian hiện tại khi truy cập.
- Reload/đóng tab làm mất RAM session. Không có chức năng khôi phục session từ storage.

### Access Gate

- Folder Browser xác thực trước khi lưu scope, đọc thuộc tính/dung lượng và xuất ZIP; thao tác sửa Hidden/Read-only bị chặn khi Password đang bật.
- Visual Background xác thực khi chọn hoặc làm tươi nguồn Folder; nguồn Visual Background tham chiếu Folder được bảo vệ bị gỡ khỏi cấu hình khi boot lại hoặc khi phiên timed hết hạn.
- Chuyển Source xác thực Folder được nhớ trước khi thay đổi Source; hủy xác thực thì Source hiện tại không đổi.
- Boot xác thực Folder được nhớ trước khi khôi phục cache. Nếu hủy, app hiển thị scope toàn thư viện (Hidden Folder vẫn bị loại khỏi danh sách chính) và giữ ID Folder đã nhớ trong metadata để lần boot sau hỏi lại.
- Gate được đặt ngay đầu `applyFolderScope()`, trước `loadPlaylistCacheForSource()`; đây là điểm bảo vệ quan trọng nhất chống nạp cache trước xác thực.

### UI hiện có

Folder Browser → giữ tile Folder → **Đặt mật khẩu / Tắt mật khẩu**. Giao diện hiện dùng hộp thoại prompt/confirm của trình duyệt; hỗ trợ password, PIN, Pattern (nhập thứ tự ô 1-based, phân cách bằng dấu phẩy), lưới Pattern 3×3 hoặc 9×9 và ba chính sách session. Đây là UI chức năng tối thiểu, chưa phải modal thiết kế riêng theo SAV.

### Giới hạn còn lại

- Chỉ Folder đã được người dùng chủ động bật Password mới bị khóa; không tự áp dụng lên Folder cũ.
- Chưa có recovery phrase, reset credential không cần secret, lockout/backoff hoặc audit log.
- Đây là khóa truy cập ở tầng ứng dụng, không phải mã hóa Blob/media. Người có quyền sửa JavaScript hoặc IndexedDB vẫn có thể vượt qua client-side gate. Phiên timed gỡ Folder khỏi Playlist scope và Visual Background source; nó không thu hồi Blob URL đã được mở trong một Player đang phát.
- Không có runtime/browser test trong lần cập nhật này; cần kiểm thử trên trình duyệt thật, đặc biệt iOS WebKit và luồng boot/chuyển Source.


## Giai đoạn 4 — Password Workflow dùng chung

```text
Workflow tiêu thụ (Folder / Playlist / App / Visual Background)
    -> workflowPassword.requestAccess(resource, { authorization? })
    -> DB service / Crypto / Session
    <- { authorized, status, reason, authorization }
```

- `workflowPassword` là helper nghiệp vụ generic. Nó không đọc `appState`, không thao tác DOM, không đổi Playlist Scope và không sửa Visual Background.
- API công khai: `getStatus(resource)`, `requestAccess(resource, options)`, `verify(resource, secret)`, `configure(resource, options)`, `revoke(resource)`, `clearSession(resource)` và `clearAllSessions()`.
- `requestAccess()` trả kết quả có cấu trúc. Khi xác thực thành công, `authorization` là grant tạm, gắn với đúng resource và hết hạn sau 60 giây. Workflow cha truyền grant xuống Workflow con để một thao tác logic không phải nhập lại secret khi có nhiều access gate lồng nhau. Caller sở hữu grant phải gọi `releaseAuthorization(result)` trong `finally`.
- `every-open` không tạo session tái sử dụng. Grant chỉ chia sẻ quyền trong cùng thao tác đang chạy; thao tác mở tiếp theo vẫn yêu cầu xác thực.
- Resource-specific metadata được đăng ký qua `registerResourceAdapter(type, getStatus)`. Folder adapter do Folder Browser đăng ký để báo tồn tại và cờ `passwordProtected`. Password helper không tự đọc Folder record.
- Session Manager gọi callback do Password Workflow cung cấp khi timeout; Password Workflow thông báo cho các subscriber theo resource type; Playlist và Visual Background tự đăng ký xử lý trạng thái thuộc miền của chúng. Password không trực tiếp đổi Scope hay gỡ nguồn.
- Folder Browser gọi `configure({type:'folder', id}, {protectionSnapshot})` và `revoke(resource)`. Snapshot Hidden/Read-only được tạo bởi `core/file-manager/folder.js`; đồng bộ `appState` và refresh Folder Browser thuộc Folder consumer. Password Workflow điều phối policy; `service/db.js` cung cấp transaction đa store để credential + Folder flags được ghi nguyên tử.
- Prompt hiện tại được cô lập trong `core/password-prompt-ui.js` để có thể thay bằng modal SAV sau này mà không đổi hợp đồng nghiệp vụ. `components/password-methods.js` vẫn là component hiển thị tĩnh; không được coi là luồng nhập secret đang hoạt động.

### Ranh giới và bảo đảm

- Access gate vẫn phải chạy trước khi đọc media hoặc dựng `playlistCache`. `workflowPlaylistScope.applyFolderScope()` là lớp bảo vệ cuối cùng; caller có thể truyền grant đã được cấp để giữ nguyên semantics `every-open` qua các tầng gọi lồng nhau.
- Playlist/App đã được Password Store và Workflow hỗ trợ theo resource key generic, nhưng chưa tự động bật bảo vệ hoặc tích hợp UI tại các miền đó. Mỗi miền phải chủ động gọi `configure()` và `requestAccess()` tại các điểm tiêu thụ phù hợp.
- Credential record lỗi/hỏng vẫn được xem là trạng thái đã bảo vệ nhưng không hợp lệ; không được tự coi resource là không khóa. Password Workflow phân biệt credential thiếu và credential không hợp lệ để access gate fail-closed.
- Client-side Password vẫn là access gate, không phải mã hóa dữ liệu. IndexedDB/media có thể bị đọc trực tiếp bởi người có quyền DevTools.
