# Sổ đơn bánh

Trang ghi đơn bánh: dán tin nhắn đặt bánh, trang tự cộng số lượng, xuất file Word hoặc văn bản. Người khác chỉ cần link và mật khẩu để xem hoặc cùng sửa.

Đơn được mã hóa rồi lưu trong file `so.json`, ở nhánh `data` của chính kho này. Không có mật khẩu thì không đọc được.

**Không đưa file sao lưu `so-don-banh-sao-luu.json` lên đây.** File đó chưa mã hóa, có tên và số điện thoại khách.

## Cài đặt

1. **Đưa file lên.** Trong kho, bấm **Add file**, **Upload files**, kéo tất cả file trong thư mục này vào, bấm **Commit changes**.
2. **Bật trang.** Vào **Settings**, **Pages**. Source chọn **Deploy from a branch**, Branch chọn **main** và **/ (root)**, bấm **Save**. Chờ vài phút rồi mở `https://TEN-GITHUB.github.io/TEN-KHO/`.
3. **Tạo mã GitHub.** Trên trang, bấm **Mở sổ để nhập đơn**, rồi **Tạo mã trên GitHub**. Ở **Repository access** chọn **Only select repositories** và chọn đúng kho này. Kiểm tra **Contents** đang là **Read and write**. Bấm **Generate token** và chép mã.
4. **Tạo sổ.** Dán mã vào trang, bấm **Tiếp tục**. Cất mật khẩu chủ sổ ở nơi an toàn, đánh dấu vào ô rồi bấm **Tạo sổ**.
5. **Nhập đơn cũ.** Bấm **Quản lý**, **Nhập bản sao lưu**, chọn file sao lưu, bấm **Nhập vào sổ**.
6. **Chia sẻ.** Bấm **Chia sẻ**, chọn **Người xem** hoặc **Người sửa**, bấm **Bật**, rồi gửi link và mật khẩu.

## Thẻ dư

Bấm **Sửa** ở đơn chứa bánh dư, đánh dấu **Đây là thẻ dư**. Thẻ được ghim lên đầu. Khi có đơn mới, loại bánh nào có trong thẻ dư thì trừ vào đó trước, tổng không đổi. Phần thiếu mới cộng vào tổng. Xóa đơn thì số bánh đã lấy từ thẻ dư được trả lại.

## Ba mật khẩu và một mã

| | Dùng để | Ai giữ |
| --- | --- | --- |
| Mã GitHub (`github_pat_…`) | Ghi đơn lên kho | Chỉ bạn, không gửi cho ai |
| Mật khẩu chủ sổ | Mở toàn bộ sổ trên máy khác | Chỉ bạn, quên là không mở lại được |
| Mật khẩu người sửa | Thêm, sửa, xóa đơn, thấy mọi số điện thoại | Chỉ người thật tin cậy |
| Mật khẩu người xem | Xem danh sách, không sửa được | Gửi cho người bạn cho phép |

Dùng thêm máy khác: mở trang, bấm **Mở sổ để nhập đơn**, dán mã GitHub và nhập mật khẩu chủ sổ.

## Cần biết

- Người xem thấy bản mới khi tải lại trang. Nếu để mở, trang tự xem lại khoảng 3 phút một lần.
- GitHub giữ lịch sử file. Đổi mật khẩu người xem thì mật khẩu cũ không mở được bản mới, nhưng vẫn mở được các bản cũ trong lịch sử.
- Mật khẩu người sửa mở được cả mã GitHub của bạn. Muốn chặn hẳn một người sửa: đổi hoặc tắt mật khẩu người sửa, rồi vào GitHub tạo lại mã (Regenerate) và dán mã mới ở **Quản lý**, **Đổi mã GitHub**.
- Mã GitHub có hạn. Khi hết hạn, trang hiện dải đỏ, bấm **Nhập mã mới**. Đơn chưa lưu vẫn giữ trên máy.
- Thỉnh thoảng vào **Quản lý**, bấm **Tải bản sao lưu**.

## Các file

- `index.html`: giao diện. `app.js`: thao tác trên trang.
- `parse.js`: đọc tin nhắn đặt bánh, danh sách loại bánh nằm ở đầu file.
- `word.js`: tạo file Word. `share.js`: mã hóa bằng mật khẩu. `github.js`: lưu và đọc sổ trong kho.
