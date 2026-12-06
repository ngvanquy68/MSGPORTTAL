import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, QrCode, ShieldCheck, Sparkles } from "lucide-react";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        setError(result.error || "Đăng nhập không thành công.");
        return;
      }
      window.location.assign("/admin");
    } catch {
      setError("Không thể kết nối máy chủ. Hãy kiểm tra server và PostgreSQL.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-page">
    <section className="login-visual">
      <div className="login-visual-top"><a className="login-brand" href="/"><span className="brand-icon"><QrCode size={20}/></span><span><b>Mở Lối</b><small>ONBOARDING PORTAL</small></span></a><span className="visual-caption">CỔNG HỘI NHẬP NHÂN VIÊN</span></div>
      <div className="visual-copy"><span className="visual-kicker"><Sparkles size={14}/> MỌI HÀNH TRÌNH ĐỀU CẦN MỘT ĐIỂM BẮT ĐẦU</span><h1>Mở lối cho<br/>ngày đầu tiên.</h1><p>Một không gian gọn gàng để từng nhóm nhân viên mới tìm thấy đúng thông tin, đúng lúc.</p><div className="visual-deco"><div className="deco-paper"><div className="paper-mark"><QrCode size={27}/></div><span className="paper-line long"/><span className="paper-line"/><span className="paper-line short"/><div className="paper-check"><ShieldCheck size={18}/><span><b>Thông tin đúng nhóm</b><small>Sẵn sàng cho ngày đầu</small></span></div></div><div className="deco-orbit orbit-one"/><div className="deco-orbit orbit-two"/><span className="deco-dot dot-one"/><span className="deco-dot dot-two"/></div></div>
      <div className="login-visual-foot"><span>© 2026 Mở Lối · Không gian dành cho đội ngũ</span><span><LockKeyhole size={13}/> Không gian quản trị</span></div>
    </section>
    <section className="login-form-panel"><div className="login-mobile-brand"><a className="login-brand" href="/"><span className="brand-icon"><QrCode size={19}/></span><span><b>Mở Lối</b><small>ONBOARDING PORTAL</small></span></a></div><div className="login-form-wrap"><span className="eyebrow">KHÔNG GIAN QUẢN TRỊ</span><h2>Chào mừng trở lại.</h2><p className="login-lede">Đăng nhập để quản lý tài liệu hội nhập của các nhóm.</p>
      <form onSubmit={submit}>
        <label htmlFor="login-email">Email</label><input id="login-email" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="ten@congty.vn"/>
        <div className="password-label-row"><label htmlFor="login-password">Mật khẩu</label><button type="button" onClick={()=>setError("Vui lòng liên hệ quản trị viên để đặt lại mật khẩu.")}>Quên mật khẩu?</button></div>
        <div className="password-input"><input id="login-password" type={showPassword?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Nhập mật khẩu"/><button type="button" aria-label={showPassword?"Ẩn mật khẩu":"Hiện mật khẩu"} onClick={()=>setShowPassword(x=>!x)}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div>
        {error && <div className="login-error" role="alert">{error}</div>}
        <button className="primary-btn login-submit" type="submit" disabled={busy}>{busy?"Đang kiểm tra…":"Đăng nhập"}<ArrowRight size={16}/></button>
      </form>
      <div className="login-security"><ShieldCheck size={16}/><span><b>Bảo vệ tài khoản quản trị</b><small>Phiên đăng nhập được xác thực phía máy chủ và lưu trong PostgreSQL.</small></span></div>
      <a className="back-to-viewer" href="/g/van-phong">← Quay lại trang tra cứu nhân viên</a>
    </div><div className="login-form-foot">Cần được cấp quyền? Hãy liên hệ quản trị viên hệ thống.</div></section>
  </main>;
}
