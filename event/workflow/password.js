/**
 * event/workflow/password.js — điều phối bật/tắt/xác thực Password cho Folder.
 * UI hiện dùng hộp thoại prompt của trình duyệt; secret chỉ tồn tại trong stack của thao tác.
 */
const workflowPassword = {
    async _readCredential(folderId) {
        return getStoredPasswordCredential({ type: 'folder', id: folderId });
    },

    async ensureFolderAccess(folderId) {
        const folder = await getFolderRecord(folderId);
        if (!folder) return false;
        const resource = { type: 'folder', id: folderId };
        const credential = await this._readCredential(folderId);
        if (!credential) {
            // Credential bị mất nhưng cờ bảo vệ còn tồn tại: fail closed, không nạp cache.
            if (folder.passwordProtected === true) {
                await alertModal('Không tìm thấy thông tin xác thực của thư mục này. Dữ liệu chưa được nạp.');
                return false;
            }
            return true;
        }
        const policy = credential.sessionPolicy || { mode: 'until-close' };
        if (passwordSessionManager.isValid(resource, policy)) return true;
        if (credential.method === 'pattern') {
            await alertModal('Thư mục đang dùng Pattern nhưng giao diện xác thực Pattern chưa được bật. Không thể mở thư mục.');
            return false;
        }
        const secret = window.prompt(credential.method === 'pin'
            ? 'Nhập PIN để mở thư mục:'
            : 'Nhập mật khẩu để mở thư mục:');
        if (secret === null) return false;
        const result = await verifyPasswordSecret({ record: credential, resource, secret });
        if (!result.valid || !result.authenticated) {
            await alertModal(result.valid ? 'Mật khẩu không chính xác.' : 'Không thể xác minh mật khẩu: ' + result.error);
            return false;
        }
        return passwordSessionManager.create(resource, policy).valid;
    },

    async enableFolderPassword(folderId) {
        const folder = await getFolderRecord(folderId);
        if (!folder) return;
        if (folder.passwordProtected === true) {
            await alertModal('Thư mục đã được bảo vệ bằng mật khẩu.');
            return;
        }
        const secret = window.prompt('Tạo mật khẩu cho thư mục (ít nhất 8 ký tự):');
        if (secret === null) return;
        const confirmSecret = window.prompt('Nhập lại mật khẩu để xác nhận:');
        if (confirmSecret === null) return;
        if (secret !== confirmSecret) {
            await alertModal('Hai lần nhập mật khẩu không khớp.');
            return;
        }
        const resource = { type: 'folder', id: folderId };
        const generated = await createPasswordVerifier({ method: 'password', secret });
        if (!generated.valid) {
            await alertModal('Không thể tạo mật khẩu: ' + generated.error);
            return;
        }
        const built = buildPasswordCredentialRecord({
            resource,
            method: generated.method,
            kdf: generated.kdf,
            salt: generated.salt,
            verifier: generated.verifier,
            createdAt: Date.now(),
        });
        if (!built.valid) {
            await alertModal('Dữ liệu mật khẩu không hợp lệ: ' + built.errors.join(', '));
            return;
        }
        const protectedState = buildProtectedFolderState(folder);
        const saved = await saveStoredPasswordCredential(resource, built.record, protectedState.protectionSnapshot);
        if (saved.status !== 'ok') {
            await alertModal('Không thể lưu mật khẩu cho thư mục: ' + saved.status);
            return;
        }
        passwordSessionManager.create(resource, { mode: 'until-close' });
        await alertModal('Đã bật mật khẩu. Thư mục đồng thời được đặt Hidden và Read-only.');
        await workflowFileManagerFolderBrowser.openList();
    },

    async disableFolderPassword(folderId) {
        const credential = await this._readCredential(folderId);
        if (!credential) {
            await alertModal('Thư mục không có thông tin mật khẩu hợp lệ.');
            return;
        }
        if (credential.method === 'pattern') {
            await alertModal('Không thể tắt bằng hộp thoại hiện tại vì credential dùng Pattern.');
            return;
        }
        const secret = window.prompt('Nhập mật khẩu hiện tại để tắt bảo vệ:');
        if (secret === null) return;
        const resource = { type: 'folder', id: folderId };
        const verified = await verifyPasswordSecret({ record: credential, resource, secret });
        if (!verified.valid || !verified.authenticated) {
            await alertModal('Mật khẩu không chính xác hoặc credential không hợp lệ.');
            return;
        }
        const removed = await deleteStoredPasswordCredential(resource);
        if (removed.status !== 'ok') {
            await alertModal('Không thể gỡ bảo vệ: ' + removed.status);
            return;
        }
        passwordSessionManager.clear(resource);
        await alertModal('Đã tắt mật khẩu và khôi phục trạng thái Hidden/Read-only trước đó.');
        await workflowFileManagerFolderBrowser.openList();
    },
};
