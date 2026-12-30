# Sổ đơn bánh

Trang ghi đơn bánh: dán tin nhắn đặt bánh, trang tự cộng số lượng, xuất file Word hoặc văn bản. Chủ sổ đăng nhập Google để nhập đơn. Người khác chỉ cần link và mật khẩu để xem.

**Không đưa file sao lưu `so-don-banh-sao-luu.json` lên đây.** Kho này công khai, còn file đó có tên và số điện thoại khách.

## Cài đặt lần đầu

Làm trên máy tính, khoảng 20 đến 30 phút.

### 1. Đưa trang lên GitHub

1. Đăng nhập [github.com](https://github.com), mở [github.com/new](https://github.com/new).
2. Repository name: `so-don-banh`. Chọn **Public**. Bấm **Create repository**.
3. Bấm **uploading an existing file**, kéo tất cả file trong thư mục này vào, rồi bấm **Commit changes**.
4. Vào **Settings**, mục **Pages**. Ở **Source** chọn **Deploy from a branch**, Branch chọn **main** và **/ (root)**, bấm **Save**.
5. Sau vài phút, trang mở được ở `https://TEN-GITHUB.github.io/so-don-banh/`. Lúc này trang báo chưa có cấu hình Firebase là đúng.

### 2. Tạo Firebase

1. Mở [console.firebase.google.com](https://console.firebase.google.com), tạo một dự án mới. Không cần bật Google Analytics.
2. Vào **Databases & Storage**, **Firestore**, bấm **Create database**. Chọn vị trí gần bạn, ví dụ Seoul hoặc Singapore (sau này không đổi được). Chọn **Production mode**.
3. Mở thẻ **Rules**, xóa hết, dán nội dung file `firestore.rules`. Thay `EMAIL_CUA_BAN@gmail.com` bằng Gmail của bạn, viết chữ thường. Bấm **Publish**. Chỉ sửa email ở đây, không cần sửa trên GitHub.
4. Vào **Security**, **Authentication**, bấm **Get started**. Ở thẻ **Sign-in method**, bật **Google** rồi lưu.
5. Vẫn ở Authentication, mở thẻ **Settings**, mục **Authorized domains**, bấm **Add domain**, nhập `TEN-GITHUB.github.io`.

### 3. Nối hai bên

1. Ở trang tổng quan của dự án Firebase, bấm biểu tượng **Web** (`</>`), đặt tên bất kỳ, bấm **Register app**.
2. Firebase hiện một đoạn code. Chỉ chép khối `const firebaseConfig = { ... };`.
3. Trên GitHub, mở file `config.js`, bấm biểu tượng bút chì, thay khối `firebaseConfig` cũ bằng khối vừa chép, bấm **Commit changes**.
4. Chờ vài phút rồi tải lại trang.

Cấu hình này không phải mật khẩu và để công khai được. Dữ liệu được bảo vệ bằng luật ở bước 2.3. GitHub có thể gửi email nhắc về "Google API key", bạn không cần đổi gì.

### 4. Đưa đơn cũ vào

1. Mở trang, bấm **Đăng nhập bằng Google** bằng đúng Gmail đã ghi trong luật.
2. Bấm **Quản lý**, **Nhập bản sao lưu**, chọn file `so-don-banh-sao-luu.json`, bấm **Nhập vào sổ**.
3. Bấm **Chia sẻ**, dùng mật khẩu có sẵn hoặc tự đặt, bấm **Bật**. Gửi link và mật khẩu cho người xem.

## Khi có lỗi

| Trang báo | Cách sửa |
| --- | --- |
| Chưa có cấu hình Firebase | Kiểm tra `config.js`: chỉ có khối `const firebaseConfig = {...};`, không có dòng `import`. |
| Thêm tên miền vào Authorized domains | Làm lại bước 2.5, chỉ ghi `TEN-GITHUB.github.io`, không có `https://`. |
| Tài khoản chưa có quyền nhập đơn | Email trong luật Firestore khác email đang đăng nhập, hoặc có chữ hoa. |
| Cảnh báo người lạ đang đọc được đơn hàng | Luật chưa được dán. Làm lại bước 2.3 ngay. |

## Các file

- `index.html`: giao diện. `app.js`: thao tác trên trang.
- `parse.js`: đọc tin nhắn đặt bánh, danh sách loại bánh nằm ở đầu file.
- `word.js`: tạo file Word. `share.js`: khóa và mở bản xem bằng mật khẩu.
- `cloud.js`: nối với Firebase. `config.js`: cấu hình của bạn. `firestore.rules`: luật bảo mật.
