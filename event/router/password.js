/**
 * event/router/password.js — Router Password chỉ chuyển tiếp sự kiện vòng đời Password dùng chung.
 * Các thao tác cấu hình/tắt bảo vệ được khởi phát từ miền tiêu thụ và gọi workflowPassword trực tiếp.
 */
const routerPassword = {
    handle(msg) {
        switch (msg.type) {
            case 'password.session.expired':
                return workflowPassword.notifySessionExpired(msg.payload.resource);
            default:
                console.warn('[router:password] Message không được hỗ trợ:', msg.type);
        }
    },
};
eventBus.register('password', routerPassword);
