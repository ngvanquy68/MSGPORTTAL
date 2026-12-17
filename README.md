# OnboardQR — Cổng hội nhập nhân viên

Ứng dụng onboarding cho nhân viên mới: tạo nhóm tài liệu và mã QR riêng, xem hướng dẫn/PDF/hình ảnh, quản trị nội dung theo nhóm và trao đổi với quản trị viên.

## Công nghệ

- Node.js LTS; pnpm `10.18.0`
- React `19`, Vite `7`, TypeScript `5.9`
- Express `4`, tRPC `11`
- PostgreSQL, Drizzle ORM
- Supabase Storage cho tệp PDF và hình ảnh tải lên

## Cấu trúc chính

```text
client/                         Giao diện React và tài sản tĩnh
server/                         Express API, xác thực và tích hợp dữ liệu
shared/                         Kiểu dữ liệu dùng chung
database/                       Các migration PostgreSQL bổ sung
drizzle/                        Schema và migration Drizzle
onboarding_portal_postgres.sql  Schema/dữ liệu khởi tạo PostgreSQL
scripts/                        Tiện ích quản trị, gồm tạo admin đầu tiên
```

## Cài đặt và chạy local

### 1. Cài công cụ và dependencies

Cài Node.js LTS và pnpm `10.18.0`, sau đó chạy trong PowerShell tại thư mục project:

```powershell
pnpm.cmd install
Copy-Item .env.example .env
```

Mở `.env` và điền cấu hình thật. Không commit file `.env`.

### 2. Cấu hình database và storage

Các cấu hình chính:

| Biến | Mục đích |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `PGSSL`, `PGSSL_CA` | Bật TLS và CA certificate nếu nhà cung cấp PostgreSQL yêu cầu |
| `SUPABASE_URL` | URL project Supabase |
| `SUPABASE_SECRET_KEY` hoặc `SUPABASE_SERVICE_ROLE_KEY` | Khóa server-side để tải tệp lên Supabase Storage |
| `PORT` | Cổng HTTP, mặc định `3000` |

Khởi tạo database mới bằng `onboarding_portal_postgres.sql`, rồi áp dụng migration lưu trữ chat:

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@HOST:5432/DATABASE"
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\onboarding_portal_postgres.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\005_chat_message_retention.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f .\database\006_chat_visitor_sessions.sql
```

Nếu dùng Supabase Storage, cấu hình bucket theo hướng dẫn trong [README_IMPORT.md](README_IMPORT.md) và áp dụng migration `database/004_supabase_content_storage.sql`. Migration `005` và `006` dùng PostgreSQL extension `pg_cron` để tự động xóa tin nhắn và hội thoại sau 7 ngày. Migration `006` cũng bổ sung phiên chat riêng cho mỗi lượt truy cập QR. Với database đã có schema, xem [README_IMPORT.md](README_IMPORT.md) để biết thứ tự migration.

### 3. Tạo tài khoản Super Admin đầu tiên

Lệnh bootstrap dùng các biến môi trường một lần; nhập mật khẩu an toàn qua PowerShell:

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

### 4. Chạy ứng dụng

```powershell
pnpm.cmd dev
```

Mở `http://localhost:3000`; trang quản trị ở `/admin`. Chế độ chạy production:

```powershell
pnpm.cmd build
pnpm.cmd start
```

Các lệnh kiểm tra:

```powershell
pnpm.cmd check
pnpm.cmd test
```

## Bảo mật và triển khai

- Không commit `.env`, `DATABASE_URL`, mật khẩu hoặc khóa server-side. Dùng secret/environment settings của nền tảng triển khai.
- `.env.example` chỉ chứa placeholder; thay giá trị trước khi chạy.
- Tệp tải lên được lưu trong Supabase Storage, không nằm trong Git. Bucket hiện dùng URL công khai; người có URL có thể mở tệp.
- Trang `/admin` cần backend Express và PostgreSQL; chỉ deploy static frontend (ví dụ GitHub Pages) sẽ không cung cấp các API này.
- Một số ảnh/tài nguyên mẫu có thể tải từ dịch vụ bên ngoài; nếu cần hoạt động độc lập, hãy lưu chúng trong `client/public/`.

## Đưa lên GitHub

Kiểm tra nội dung trước khi commit; đặc biệt xác nhận `.env` và các tệp build/dependency không được stage:

```powershell
git init
git status --short
git add .
git diff --cached --stat
git diff --cached
git commit -m "chore: prepare OnboardQR project for GitHub"
git branch -M main
git remote add origin https://github.com/<owner>/<repository>.git
git push -u origin main
```

Đặt `DATABASE_URL`, `SUPABASE_URL` và khóa Supabase trong cấu hình secrets của dịch vụ deploy; không đưa giá trị thật vào GitHub.
