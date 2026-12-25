# Mở Lối — Mở project trong Visual Studio / VS Code

## Mở mã nguồn

1. Giải nén file ZIP vào một thư mục làm việc.
2. Mở thư mục `onboardqr` bằng Visual Studio Code (`File → Open Folder`). Với Visual Studio 2022, dùng `File → Open → Folder` và mở cùng thư mục; VS Code được khuyến nghị cho trải nghiệm React/TypeScript.
3. Cài Node.js bản LTS, PostgreSQL và pnpm 10.18.0. Mở PowerShell tại thư mục dự án rồi chạy:

```powershell
pnpm.cmd --version
# Nếu pnpm chưa có: npm.cmd install --global pnpm@10.18.0
pnpm.cmd install
```

Tạo database PostgreSQL trống, sau đó cấu hình kết nối và nạp schema/dữ liệu khởi tạo:

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/onboardqr"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\onboarding_portal_postgres.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\005_chat_message_retention.sql
```

Tạo tài khoản quản trị đầu tiên. Thay email, tên và mật khẩu mẫu bằng giá trị riêng của bạn; mật khẩu cần tối thiểu 12 ký tự:

```powershell
$env:ADMIN_EMAIL = "admin@congty.vn"
$env:ADMIN_NAME = "Tên quản trị viên"
$securePassword = Read-Host "Mật khẩu quản trị (tối thiểu 12 ký tự)" -AsSecureString
$env:ADMIN_PASSWORD = (New-Object System.Net.NetworkCredential("", $securePassword)).Password
try {
  pnpm.cmd admin:create
} finally {
  Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
```

Lệnh trên lưu password hash trong PostgreSQL; mật khẩu gốc không được lưu. Nếu dùng database đã có bảng `admin_users`, áp dụng migration phiên trước:

```powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\001_admin_sessions.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\002_portal_data.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\003_content_views.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\004_supabase_content_storage.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\005_chat_message_retention.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\006_chat_visitor_sessions.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\007_checklist_admin_role.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\008_checklist_module.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\009_checklist_departments.sql
```

Migration `004` chỉ chạy trên dự án Supabase có schema `storage`. Migration `005` và `006` yêu cầu extension `pg_cron` để tự động xóa tin nhắn và hội thoại sau 7 ngày; Supabase hỗ trợ extension này. Migration `006` bổ sung mã phiên truy cập QR cho hội thoại. Migration `007` bổ sung vai trò `checklist_admin`, `008` tạo các bảng checklist và `009` tạo danh sách phòng ban. Có thể chạy các migration bằng Supabase Dashboard → SQL Editor nếu không dùng `psql`.

Khởi động cả API và giao diện (không dùng `dev:static`, vì chế độ đó không có API đăng nhập):

```powershell
pnpm.cmd dev
```

Mở `http://localhost:3000`, vào `/admin` để đăng nhập. Dừng máy chủ bằng `Ctrl+C`. `PGSSL=true` bật xác minh chứng chỉ TLS cho PostgreSQL. Nếu dùng Supabase và Node.js báo lỗi chuỗi chứng chỉ, tải CA certificate trong Supabase Dashboard → Database → Settings → SSL Configuration, rồi đặt `PGSSL_CA` thành đường dẫn tới file `.crt`/`.pem` đó. Ứng dụng vẫn xác minh chứng chỉ; không tắt `rejectUnauthorized`.

Không commit `DATABASE_URL` hoặc `ADMIN_PASSWORD` vào source control. Các tài khoản mẫu trong SQL có `password_hash` rỗng; cần tạo Super Admin đầu tiên bằng `pnpm.cmd admin:create`.

Để tải PDF và hình ảnh lên Supabase Storage, cấu hình các biến môi trường sau cho máy chủ (local trong `.env`, production trong cấu hình secrets của dịch vụ triển khai):

```text
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=<server-side-secret-key>
```

Nếu đang dùng khóa legacy, có thể đặt khóa `service_role` trong `SUPABASE_SERVICE_ROLE_KEY` thay cho `SUPABASE_SECRET_KEY`. Không đưa khóa bí mật vào mã giao diện hoặc commit vào repository. Migration `004` tạo bucket công khai `onboarding-content` với giới hạn 20 MB và chỉ cho phép PDF, JPG, PNG, GIF và WebP. Bucket công khai được dùng vì trang quét QR hiện không yêu cầu đăng nhập; bất kỳ ai có URL của tệp đều có thể mở tệp đó.

## Cấu trúc chính

- `client/`: giao diện React, trang viewer `/g/:slug`, đăng nhập quản trị và admin.
- `server/`, `shared/`: starter backend/API của dự án.
- `drizzle/`: schema/migration của starter hiện tại.
- `onboarding_portal_postgres.sql`: gói schema và dữ liệu mẫu để import vào PostgreSQL.

## PostgreSQL

Tạo trước một database trống rồi chạy từ terminal:

```bash
psql "postgresql://USER:PASSWORD@HOST:5432/DATABASE" -v ON_ERROR_STOP=1 -f onboarding_portal_postgres.sql
```

Không đưa mật khẩu thật vào repository hoặc chia sẻ URL kết nối. SQL có các bảng admin, phân quyền nhóm, tài khoản nhân viên, nội dung viewer và hội thoại. Các hàng user mẫu để `password_hash` rỗng; cần thiết lập mật khẩu đã băm an toàn trong backend trước khi dùng đăng nhập.

## Đồng bộ dữ liệu cổng hội nhập

Đăng nhập quản trị, phiên đăng nhập, nhóm, nội dung và chat dùng PostgreSQL. Khi Super Admin đăng nhập trên trình duyệt còn dữ liệu nhóm cũ trong `localStorage`, ứng dụng sẽ nhập nhóm/nội dung và chat demo lên PostgreSQL một lần; dữ liệu local ghi đè các mục trùng. Cờ hoàn tất được lưu riêng trong `localStorage` của trình duyệt đó.

Tài khoản demo trong `localStorage` không được nhập vì không có password hash. Sau khi đăng nhập, Super Admin có thể thêm tài khoản trong Phân quyền rồi dùng **Reset mật khẩu** để đặt mật khẩu (tối thiểu 12 ký tự) và kích hoạt tài khoản. Thao tác này thu hồi các phiên đăng nhập hiện tại; mật khẩu không được gửi qua email. Tệp PDF/hình ảnh mới được tải lên Supabase Storage; URL tệp và thông tin nội dung được lưu trong PostgreSQL.

Trang Tổng quan lấy số nhóm, số tài liệu và lượt xem từ PostgreSQL. Lượt xem tăng mỗi khi khách mở tài liệu trên trang QR; bộ đếm bắt đầu từ 0 sau khi áp dụng migration `003_content_views.sql` và không tính các lượt xem trước đó.
