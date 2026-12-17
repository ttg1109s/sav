/**
 * event/router/password.js — Router Password; nhận yêu cầu quản lý bảo vệ Folder.
 */
const routerPassword = {
    handle(msg) {
        switch (msg.type) {
            case 'password.folder.enable.click':
                workflowPassword.enableFolderPassword(msg.payload.folderId);
                break;
            case 'password.folder.disable.click':
                workflowPassword.disableFolderPassword(msg.payload.folderId);
                break;
            case 'password.session.expired':
                workflowPassword.handleSessionExpired(msg.payload.resource);
                break;
            default:
                console.warn('[router:password] Message không được hỗ trợ:', msg.type);
        }
    },
};
eventBus.register('password', routerPassword);
