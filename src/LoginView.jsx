import React, { useState } from "react";
import { version as appVersion } from "../package.json";
import { ArrowLeft, ShoppingBag, ShieldCheck, Eye, EyeOff, UserRound, LockKeyhole, Sun, Moon } from "lucide-react";
import { whatsappUrl } from "./login-support.js";
import { api, login } from "./api-client.js";
import "./login.css";

export default function LoginView({ onSuccess, storeName, dark, toggleTheme }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState("");
  const [opening, setOpening] = useState(false);
  const forgotPassword = async () => {
    setOpening(true);
    setHelp("");
    setError("");
    try {
      const identity = await api("/auth/login-support", { method: "POST" });
      const number = import.meta.env.VITE_SUPPORT_WHATSAPP?.trim();
      window.open(whatsappUrl(identity, number), "_blank", "noopener,noreferrer");
      setHelp(number ? "اضغط إرسال في واتساب لإكمال الطلب." : "اختر رقم دعم PayZina في واتساب ثم اضغط إرسال.");
    } catch {
      setError("تعذر تجهيز رسالة واتساب. تحقق من اتصال البرنامج بقاعدة بيانات المحل.");
    } finally {
      setOpening(false);
    }
  };
  const normalizePin = value => String(value || "").replace(/[^0-9]/g, "").slice(0, 15);
  const submit = async e => {
    e.preventDefault();
    setHelp("");
    if (!username.trim() || !password) return;
    if (!/^\d{4,15}$/.test(password)) { setError("كلمة المرور يجب أن تتكون من 4 إلى 15 رقماً."); return; }
    setBusy(true); setError("");
    try { const result = await login(username.trim(), password); await onSuccess?.(result.user); }
    catch (err) { setError(err?.message || "تعذر تسجيل الدخول."); }
    finally { setBusy(false); }
  };
  const [visible, setVisible] = useState(false);
  return <div className="loginView" dir="rtl">
    <div className="loginShell">
      <form className="loginCard" onSubmit={submit}>
        <div className="loginTools">
          <span><ShoppingBag size={23}/> نظام إدارة المتجر</span>
          <button type="button" onClick={toggleTheme} aria-label={dark?"الوضع النهاري":"الوضع الليلي"}>
            {dark?<Sun size={19}/>:<Moon size={19}/>}
          </button>
        </div>
        <h1>مرحبًا بعودتك</h1>
        <p>سجّل الدخول لمتابعة إدارة متجرك</p>
        <label htmlFor="loginUser">اسم المستخدم</label>
        <div className="loginField">
          <UserRound size={19}/>
          <input id="loginUser" autoFocus required value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" placeholder="أدخل اسم المستخدم"/>
        </div>
        <label htmlFor="loginPin">كلمة المرور</label>
        <div className="loginField">
          <LockKeyhole size={19}/>
          <input id="loginPin" required type={visible?"text":"password"} value={password} onChange={e=>setPassword(normalizePin(e.target.value))} inputMode="numeric" pattern="[0-9]{4,15}" maxLength={15} autoComplete="current-password" placeholder="أدخل كلمة المرور"/>
          <button type="button" aria-label={visible?"إخفاء كلمة المرور":"إظهار كلمة المرور"} onClick={()=>setVisible(!visible)}>
            {visible?<EyeOff size={19}/>:<Eye size={19}/>}
          </button>
        </div>
        {window.desktopAPI && <button type="button" className="forgotPassword" disabled={opening || busy} onClick={forgotPassword}>
          {opening ? "جارٍ تجهيز طلب واتساب…" : "نسيت كلمة المرور؟"}
        </button>}
        {help && <p role="status">{help}</p>}
        {error&&<div role="alert" className="loginError">{error}</div>}
        <button className="loginSubmit" disabled={busy} type="submit">{busy?"جارٍ الدخول...":"تسجيل الدخول"}<ArrowLeft size={20}/></button>
        <footer><span><ShieldCheck size={17}/> دخول آمن</span><span>الإصدار <bdi>{appVersion}</bdi></span></footer>
      </form>
      <aside className="loginScene">
        <div>أهلًا بك في</div>
        <h2 dir="auto">{storeName || "متجرك"}</h2>
        <img src={new URL("./storefront.svg",import.meta.url).href} alt=""/>
      </aside>
    </div>
  </div>;
}
