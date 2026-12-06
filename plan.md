# Kế hoạch — Cổng Hội nhập QR

## Phạm vi và kiến trúc
Ứng dụng React/Vite + TypeScript trong starter web-db-user (Express/tRPC/Drizzle đã có sẵn), với đúng hai giao diện sản phẩm: trình xem cho nhân viên mới và quản trị. Viewer nhận mã nhóm ở URL `/g/:slug`, luôn ở khung mobile tối đa 420px trên màn hình lớn; Admin tại `/admin` cung cấp tổng quan, quản lý nhóm/nội dung, QR và vai trò. Bản demo dùng dữ liệu mẫu tương tác lưu trong trình duyệt để cho phép chạy thử ngay; backend cơ sở dữ liệu là nền tảng starter, nhưng phần CRUD/auth/storage thật cần được hoàn thiện trước khi dùng dữ liệu nhân sự thật.

Cấu trúc: `client/src/pages/Home.tsx` điều phối hai giao diện; `client/src/index.css` hệ thống thiết kế/responsive; `client/src/App.tsx` route; `public/manus-routes.json` route manifest; `server/`, `drizzle/`, `shared/` giữ nguyên nền tảng backend để tiếp tục triển khai persistence/auth. QR render qua dịch vụ QR URL từ liên kết nhóm. Nội dung mẫu gồm hướng dẫn văn bản và ví dụ PDF/hình ảnh; các thao tác chỉnh sửa demo cập nhật trạng thái trình duyệt. Không đưa tài liệu nội bộ vào storage công khai.

## Thiết kế
Ba hướng hiếm được cân nhắc: Editorial workplace toolkit (<0.10), Swiss enterprise console (<0.10), playful onboarding companion (<0.10). Chọn Editorial workplace toolkit.

- **Design Movement:** Editorial workplace toolkit — cảm giác sổ tay hội nhập cao cấp, điềm tĩnh.
- **Core Principles:** Thân thiện nhưng đáng tin; điều hướng rõ; phân cấp thông tin bằng khoảng trắng; hành động quản trị luôn dễ nhận ra.
- **Color Philosophy:** Nền ngà ấm và mực xanh than tạo cảm giác tài liệu đáng tin; xanh lá mạ làm dấu hiệu bắt đầu/hoàn tất; cam đất chỉ dành cho nhấn mạnh.
- **Layout Paradigm:** Khung admin kiểu ứng dụng nội bộ với rail điều hướng cố định và vùng nội dung rộng; viewer là một thiết bị điện thoại đứng độc lập giữa nền xám nhạt.
- **Signature Elements:** Nhãn số thứ tự bước dạng pill; huy hiệu trạng thái màu xanh; đường phân chia mảnh như trang sổ tay.
- **Interaction Philosophy:** Rõ trạng thái, phản hồi ngay; giao diện demo có thể chuyển Viewer/Admin và chỉnh dữ liệu mẫu mà không làm lạc người dùng.
- **Animation:** Chuyển cảnh ngắn 160–220ms, hover nâng rất nhẹ; không dùng chuyển động gây phân tâm.
- **Typography System:** Be Vietnam Pro cho tiếng Việt; tiêu đề đậm vừa, thân bài 14–16px, số liệu lớn dùng tabular numerals.
- **Brand Essence:** “Tấm bản đồ đầu tiên cho ngày làm việc đầu tiên” — gần gũi, chỉn chu, rõ ràng.
- **Brand Voice:** Câu ngắn, chỉ dẫn cụ thể. Ví dụ: “Bắt đầu từ đây, từng bước một.” / “Mở tài liệu phù hợp với nhóm của bạn.”
- **Wordmark & Logo:** Dấu ô vuông bo góc có ba ô vuông nhỏ gợi QR và dấu tick; chữ “Mở Lối”.
- **Signature Brand Color:** Xanh rêu sáng `#7CBF9B`.

## Giới hạn triển khai
Bản chạy thử không thay thế đăng nhập/ủy quyền máy chủ, cơ sở dữ liệu, private object storage, hay DRM. Cơ chế chặn thao tác chỉ giảm thao tác thông thường của trình duyệt; không ngăn chụp màn hình hoặc trích xuất bằng công cụ khác.
