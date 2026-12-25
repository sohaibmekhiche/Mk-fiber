import React, { useState, useEffect } from 'react';
import { 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  LogIn, 
  KeyRound, 
  CheckCircle2, 
  AlertCircle, 
  ShieldCheck, 
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Sun,
  Moon,
  MessageCircle,
  Smartphone
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { translateAuthError } from '../../lib/firebase';
import { ADMIN_WHATSAPP_URL } from '../../lib/adminService';
import { BrandLogo } from '../BrandLogo';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { PWAInstallGuideModal } from '../PWAInstallGuideModal';

export const LoginView: React.FC = () => {
  const { loginWithEmail, loginWithGoogle, resetPassword } = useApp();
  const { isDark, toggleTheme } = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Status & loading
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Optional email accordion toggle (since Google Sign-In is primary)
  const [showEmailForm, setShowEmailForm] = useState(false);

  // Forgot password flow
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);
  const [resetErrorMessage, setResetErrorMessage] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Restore remembered email on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('mkfiber_remembered_email');
      const savedRemember = localStorage.getItem('mkfiber_remember_me');
      if (saved) {
        setEmail(saved);
        setResetEmail(saved);
      }
      if (savedRemember !== null) {
        setRememberMe(savedRemember === 'true');
      }
    } catch {
      // ignore
    }
  }, []);

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setIsGoogleLoading(true);
    try {
      await loginWithGoogle();
      // On success, onAuthStateChanged in AppContext will set currentUser and seamlessly switch to Dashboard
    } catch (err) {
      setErrorMessage(translateAuthError(err));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMessage('يرجى إدخال البريد الإلكتروني المسجل.');
      return;
    }
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setErrorMessage('يرجى إدخال بريد إلكتروني صالح.');
      return;
    }
    if (!password) {
      setErrorMessage('يرجى كتابة كلمة المرور.');
      return;
    }

    setIsLoading(true);
    try {
      if (rememberMe) {
        localStorage.setItem('mkfiber_remembered_email', cleanEmail);
        localStorage.setItem('mkfiber_remember_me', 'true');
      } else {
        localStorage.removeItem('mkfiber_remembered_email');
        localStorage.setItem('mkfiber_remember_me', 'false');
      }
      await loginWithEmail(cleanEmail, password, rememberMe);
    } catch (err) {
      setErrorMessage(translateAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErrorMessage(null);
    setResetSuccessMessage(null);

    const clean = resetEmail.trim();
    if (!clean || !clean.includes('@')) {
      setResetErrorMessage('يرجى إدخال بريد إلكتروني صالح.');
      return;
    }

    setResetLoading(true);
    try {
      await resetPassword(clean);
      setResetSuccessMessage('تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني بنجاح. يرجى تفقد صندوق الوارد.');
    } catch (err) {
      setResetErrorMessage(translateAuthError(err));
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div 
      className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between selection:bg-amber-400 selection:text-slate-950 font-sans relative overflow-hidden transition-colors duration-200"
      dir="rtl"
    >
      {/* Floating Theme Toggle on Login Screen */}
      <button
        type="button"
        onClick={toggleTheme}
        className="fixed top-4 left-4 z-30 flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-amber-300 hover:border-amber-400/60 shadow-lg backdrop-blur-md text-xs font-bold transition active:scale-95 cursor-pointer"
        title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
      >
        {isDark ? (
          <>
            <Sun className="w-4 h-4 text-amber-400" />
            <span>الوضع النهاري</span>
          </>
        ) : (
          <>
            <Moon className="w-4 h-4 text-indigo-600" />
            <span>الوضع الليلي</span>
          </>
        )}
      </button>

      {/* Background Decorative Glow Gradients */}
      <div 
        aria-hidden="true" 
        className="pointer-events-none absolute -top-40 right-1/2 translate-x-1/2 w-[600px] h-[500px] bg-gradient-to-b from-amber-500/15 via-amber-600/5 to-transparent rounded-full blur-3xl opacity-70" 
      />
      <div 
        aria-hidden="true" 
        className="pointer-events-none absolute bottom-0 left-0 w-80 h-80 bg-emerald-600/10 rounded-full blur-3xl opacity-50" 
      />

      {/* Main Container */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 z-10 safe-area-inset">
        <div className="w-full max-w-md my-auto">
          
          {/* Brand Header */}
          <div className="text-center mb-6 sm:mb-8">
            <BrandLogo
              size="hero"
              className="mx-auto mb-3.5 shadow-2xl shadow-amber-500/20 ring-2 ring-amber-400/40 transform hover:scale-105 transition duration-300"
            />

            <div className="flex items-center justify-center gap-2 mb-1.5">
              <h1 className="font-black text-3xl sm:text-4xl tracking-tight text-slate-900 dark:text-white font-mono leading-none">
                MK<span className="text-amber-500 dark:text-amber-400">FIBER</span>
              </h1>
              <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30">
                PRO DZ
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium max-w-xs mx-auto leading-relaxed">
              نظام إدارة العمال، الوثائق، الورشات والمصاريف
            </p>
          </div>

          {/* Form Card */}
          <div className="bg-white/95 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-xl shadow-slate-200/70 dark:shadow-2xl dark:shadow-black/80 backdrop-blur-xl relative">
            
            {/* Top Security Status Indicator */}
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200 dark:border-slate-800/80 text-[11px]">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>بوابة الدخول المعتمدة</span>
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse"></span>
                <span>سيرفر سحابي متصل</span>
              </span>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2.5 animate-in fade-in slide-in-from-top-2">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                <div className="leading-snug">{errorMessage}</div>
              </div>
            )}

            {!showForgotPassword ? (
              <div className="space-y-4">
                
                {/* ================= PRIMARY ACTION: GOOGLE SIGN-IN ================= */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={isGoogleLoading || isLoading}
                    className="w-full py-4 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-950 font-black text-sm shadow-xl shadow-white/10 active:scale-[0.98] transition flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer border border-slate-200"
                  >
                    {isGoogleLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></div>
                        <span>جاري تسجيل الدخول بحساب Google...</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          />
                        </svg>
                        <span>تسجيل الدخول الفوري بحساب Google</span>
                      </>
                    )}
                  </button>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-normal">
                    ⚡ تسجيل دخول فوري مع مزامنة سحابية تلقائية بين جميع أجهزتك
                  </p>
                </div>

                {/* Divider */}
                <div className="relative my-4 flex items-center justify-center">
                  <div className="border-t border-slate-200 dark:border-slate-800 w-full"></div>
                  <span className="bg-white dark:bg-slate-900 px-3 text-[11px] text-slate-500 font-medium absolute">أو</span>
                </div>

                {/* Toggle for Email/Password fallback */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowEmailForm(v => !v)}
                    className="w-full py-2.5 px-3 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-950 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs transition flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                      <span>تسجيل الدخول بالبريد الإلكتروني وكلمة المرور</span>
                    </span>
                    {showEmailForm ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>

                  {/* Email & Password Form */}
                  {showEmailForm && (
                    <form onSubmit={handleEmailLogin} className="space-y-3.5 pt-3 animate-in fade-in slide-in-from-top-2">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                          البريد الإلكتروني
                        </label>
                        <div className="relative">
                          <input
                            type="email"
                            dir="ltr"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                            autoComplete="username email"
                            required
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none transition pl-10"
                          />
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                            كلمة المرور
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setShowForgotPassword(true);
                              setResetEmail(email);
                              setResetErrorMessage(null);
                              setResetSuccessMessage(null);
                            }}
                            className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 transition"
                          >
                            نسيت كلمة المرور؟
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            dir="ltr"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••••••"
                            autoComplete="current-password"
                            required
                            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none transition pl-10 pr-10"
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <button
                            type="button"
                            onClick={() => setShowPassword(v => !v)}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white p-1"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-0.5">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(e) => setRememberMe(e.target.checked)}
                            className="w-4 h-4 rounded-md border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-amber-500 focus:ring-amber-400 cursor-pointer accent-amber-500"
                          />
                          <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                            تذكر تسجيل الدخول
                          </span>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={isLoading || isGoogleLoading}
                        className="w-full py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-md transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      >
                        {isLoading ? (
                          <>
                            <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></div>
                            <span>جاري التحقق...</span>
                          </>
                        ) : (
                          <>
                            <LogIn className="w-4 h-4" />
                            <span>دخول بالبريد وكلمة المرور</span>
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>

                {/* Direct WhatsApp Activation Contact */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <a
                    href={ADMIN_WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[40px] py-2.5 px-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>تفعيل الحساب أو التواصل المباشر عبر واتساب</span>
                  </a>
                </div>

              </div>
            ) : (
              /* ================= FORGOT PASSWORD ================= */
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">استعادة كلمة المرور</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">سنرسل لك رابطاً لإعادة تعيين كلمة المرور فوراً</p>
                  </div>
                </div>

                {resetSuccessMessage ? (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-200 text-xs flex items-start gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                      <div className="leading-relaxed font-medium">{resetSuccessMessage}</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(false)}
                      className="w-full py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs transition flex items-center justify-center gap-2"
                    >
                      <span>العودة إلى شاشة تسجيل الدخول</span>
                      <ArrowRight className="w-3.5 h-3.5 rotate-180" />
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleResetPassword} className="space-y-3.5">
                    {resetErrorMessage && (
                      <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                        <div>{resetErrorMessage}</div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        البريد الإلكتروني المرتبط بالحساب
                      </label>
                      <div className="relative">
                        <input
                          type="email"
                          dir="ltr"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="name@example.com"
                          required
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 focus:border-amber-500 dark:focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none transition pl-10"
                        />
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={resetLoading}
                      className="w-full py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-lg shadow-amber-400/20 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      {resetLoading ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></div>
                          <span>جاري الإرسال...</span>
                        </>
                      ) : (
                        <span>إرسال رابط إعادة تعيين كلمة المرور</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(false)}
                      className="w-full py-2 text-center text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium transition"
                    >
                      إلغاء والعودة
                    </button>
                  </form>
                )}
              </div>
            )}

          </div>

          {/* Bottom Security Footer & Install Action */}
          <div className="mt-5 text-center space-y-2.5 text-[11px] text-slate-500">
            {!isInstalled && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    if (isInstallable) {
                      install();
                    } else {
                      setShowInstallGuide(true);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20 font-bold text-xs transition cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{isInstallable ? 'تثبيت كتطبيق على الهاتف' : 'تثبيت على الآيفون والأندرويد'}</span>
                </button>
              </div>
            )}
            <p className="flex items-center justify-center gap-1.5 font-medium">
              <Lock className="w-3.5 h-3.5 text-amber-500/80" />
              <span>بيانات التطبيق مشفرة ومحفوظة عبر Google Cloud Firestore</span>
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-600">
              MKFIBER v2.5 • لا يمكن الوصول لأي بيانات قبل تسجيل الدخول
            </p>
          </div>

          <PWAInstallGuideModal
            isOpen={showInstallGuide}
            onClose={() => setShowInstallGuide(false)}
            onNativeInstall={install}
            isInstallable={isInstallable}
            isIOS={isIOS}
          />

        </div>
      </div>
    </div>
  );
};
