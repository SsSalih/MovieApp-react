import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { useLibrary } from "../context/LibraryContext";
import { api } from "../lib/api";

export default function Auth({ mode }) {
  const isLogin = mode === "login";
  const { user, login } = useLibrary();
  const location = useLocation();
  const [form, setForm] = useState({ username: "", email: "", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from || "/"} replace />;

  const field = (name, label, props) => (
    <label>{label}<input name={name} required value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...props} /></label>
  );
  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!isLogin && form.password !== form.confirmPassword) return setError("Şifreler aynı değil.");
    setBusy(true);
    try {
      if (!isLogin) await api("/user/registerDefault", { method: "POST", body: form });
      await login(form.email, form.password);
    } catch (err) {
      const wrong = isLogin && ["Invalid Password", "User not found"].includes(err.message);
      setError(wrong ? "E-posta veya şifre yanlış." : err.message);
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <form onSubmit={submit}>
        <h1>{isLogin ? "Giriş yap" : "Hesap oluştur"}</h1>
        {!isLogin && field("username", "Kullanıcı adı", { autoComplete: "username", pattern: "[A-Za-z0-9._\\-]+", title: "Türkçe karakter ve boşluk kullanma" })}
        {field("email", "E-posta", { type: "email", autoComplete: "email" })}
        {field("password", "Şifre", { type: "password", autoComplete: isLogin ? "current-password" : "new-password", minLength: 6 })}
        {!isLogin && field("confirmPassword", "Şifre (yeniden)", { type: "password", autoComplete: "new-password", minLength: 6 })}
        {error && <p className="bad" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Bekle" : isLogin ? "Giriş yap" : "Hesap oluştur"}</button>
        <p className="muted">{isLogin ? <>Hesabın yok mu? <Link to="/register" state={location.state}>Hesap oluştur</Link></> : <>Hesabın var mı? <Link to="/login" state={location.state}>Giriş yap</Link></>}</p>
      </form>
    </div>
  );
}
