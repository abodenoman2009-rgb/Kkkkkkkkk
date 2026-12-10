import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Brain,
  CheckCheck,
  Database,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthUserSummary,
  ContactItem,
  ConversationSummary,
  NotificationItem,
  UserActivityItem,
  UserMemoryItem,
  UserProfileData,
} from '../shared/types.ts';

interface HistoryMemoryDrawerProps {
  open: boolean;
  onClose: () => void;
  user: AuthUserSummary | null;
  profile: UserProfileData | null;
  saveConversations: boolean;
  onToggleSaveConsent: (next: boolean) => void;
  onSignInGoogle: () => void;
  onEmailLogin: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onEmailRegister: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<{ ok: boolean; error?: string; recoveryCode?: string }>;
  onForgotPassword: (
    email: string,
    recoveryCode: string,
  ) => Promise<{ ok: boolean; error?: string; resetToken?: string }>;
  onResetPassword: (
    resetToken: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onRotateRecoveryCode: () => Promise<{ ok: boolean; recoveryCode?: string; error?: string }>;
  onUpdateProfile: (patch: {
    fullName: string;
    bio: string;
    timezone: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => void;
  conversations: ConversationSummary[];
  hasMoreConversations: boolean;
  onLoadMoreConversations: () => void;
  memories: UserMemoryItem[];
  contacts: ContactItem[];
  notifications: NotificationItem[];
  activities: UserActivityItem[];
  onSelectConversation: (conv: ConversationSummary) => void;
  onDeleteConversation: (id: number) => void;
  onClearAllConversations: () => void;
  onAddMemory: (fact: string) => void;
  onDeleteMemory: (id: number) => void;
  onClearAllMemories: () => void;
  onAddContact: (input: {
    name: string;
    relationship: string;
    phone: string;
    email: string;
    notes: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteContact: (id: number) => void;
  onMarkNotificationRead: (id: number) => void;
  onMarkAllNotificationsRead: () => void;
}

type AuthTab = 'login' | 'register' | 'forgot';
type AccountTab = 'history' | 'profile' | 'contacts' | 'notifications';

export const HistoryMemoryDrawer: React.FC<HistoryMemoryDrawerProps> = ({
  open,
  onClose,
  user,
  profile,
  saveConversations,
  onToggleSaveConsent,
  onSignInGoogle,
  onEmailLogin,
  onEmailRegister,
  onForgotPassword,
  onResetPassword,
  onChangePassword,
  onRotateRecoveryCode,
  onUpdateProfile,
  onSignOut,
  conversations,
  hasMoreConversations,
  onLoadMoreConversations,
  memories,
  contacts,
  notifications,
  activities,
  onSelectConversation,
  onDeleteConversation,
  onClearAllConversations,
  onAddMemory,
  onDeleteMemory,
  onClearAllMemories,
  onAddContact,
  onDeleteContact,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) => {
  const [newMemory, setNewMemory] = useState('');
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [accountTab, setAccountTab] = useState<AccountTab>('history');

  // Auth form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Profile & password change fields
  const [fullName, setFullName] = useState(profile?.fullName ?? user?.displayName ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [timezone, setTimezone] = useState(profile?.timezone ?? 'UTC');
  const [currentPwd, setCurrentPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [profileNotice, setProfileNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);

  // Contacts form fields
  const [contactName, setContactName] = useState('');
  const [contactRel, setContactRel] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactNotes, setContactNotes] = useState('');
  const [contactBusy, setContactBusy] = useState(false);

  useEffect(() => {
    setFullName(profile?.fullName || user?.displayName || '');
    setBio(profile?.bio || '');
    setTimezone(profile?.timezone || 'UTC');
    if (!user) {
      setIssuedRecoveryCode(null);
      setProfileNotice(null);
    }
  }, [profile, user]);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMemorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemory.trim()) return;
    onAddMemory(newMemory.trim());
    setNewMemory('');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthNotice(null);
    setIssuedRecoveryCode(null);
    const res = await onEmailLogin(email, password);
    setAuthBusy(false);
    if (!res.ok) {
      setAuthNotice({ type: 'err', text: res.error || 'تعذر تسجيل الدخول.' });
    } else {
      setPassword('');
      setAuthNotice({ type: 'ok', text: 'تم تسجيل الدخول بنجاح.' });
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthNotice(null);
    const res = await onEmailRegister(email, password, displayName);
    setAuthBusy(false);
    if (!res.ok) {
      setAuthNotice({ type: 'err', text: res.error || 'تعذر إنشاء الحساب.' });
    } else {
      setPassword('');
      if (res.recoveryCode) setIssuedRecoveryCode(res.recoveryCode);
      setAuthNotice({ type: 'ok', text: 'تم إنشاء حسابك وحفظ جلستك في PostgreSQL.' });
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthNotice(null);
    const res = await onForgotPassword(email, recoveryInput);
    setAuthBusy(false);
    if (!res.ok || !res.resetToken) {
      setAuthNotice({ type: 'err', text: res.error || 'تعذر التحقق من رمز الاستعادة.' });
    } else {
      setResetTokenInput(res.resetToken);
      setAuthNotice({
        type: 'ok',
        text: 'تم التحقق من رمز الاستعادة! أدخل كلمة المرور الجديدة أدناه لإتمام التعيين.',
      });
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthNotice(null);
    const res = await onResetPassword(resetTokenInput, newPasswordInput);
    setAuthBusy(false);
    if (!res.ok) {
      setAuthNotice({ type: 'err', text: res.error || 'تعذر إعادة تعيين كلمة المرور.' });
    } else {
      setResetTokenInput('');
      setNewPasswordInput('');
      setRecoveryInput('');
      setAuthTab('login');
      setAuthNotice({ type: 'ok', text: 'تمت إعادة تعيين كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.' });
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileBusy) return;
    setProfileBusy(true);
    setProfileNotice(null);
    const res = await onUpdateProfile({ fullName, bio, timezone });
    setProfileBusy(false);
    setProfileNotice(
      res.ok
        ? { type: 'ok', text: 'تم حفظ الملف الشخصي في PostgreSQL.' }
        : { type: 'err', text: res.error || 'تعذر حفظ التعديلات.' },
    );
  };

  const handleChangePwdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileBusy) return;
    setProfileBusy(true);
    setProfileNotice(null);
    const res = await onChangePassword(currentPwd, nextPwd);
    setProfileBusy(false);
    if (res.ok) {
      setCurrentPwd('');
      setNextPwd('');
      setProfileNotice({ type: 'ok', text: 'تم تحديث كلمة المرور بنجاح.' });
    } else {
      setProfileNotice({ type: 'err', text: res.error || 'تعذر تحديث كلمة المرور.' });
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || contactBusy) return;
    setContactBusy(true);
    const res = await onAddContact({
      name: contactName.trim(),
      relationship: contactRel.trim(),
      phone: contactPhone.trim(),
      email: contactEmail.trim(),
      notes: contactNotes.trim(),
    });
    setContactBusy(false);
    if (res.ok) {
      setContactName('');
      setContactRel('');
      setContactPhone('');
      setContactEmail('');
      setContactNotes('');
    }
  };

  return (
    <aside
      aria-label="سجل المحادثات والذاكرة"
      className="fixed inset-y-0 left-0 z-50 w-full max-w-md border-r border-slate-800 bg-[#0b1120] text-slate-100 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-cyan-400" />
          <h2 className="text-base font-bold text-white">الحساب والسجل والذاكرة</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق لوحة السجل والذاكرة"
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Account & Auth Section */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          {user ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {user.displayName || user.email}
                  </p>
                  <p className="text-xs text-slate-400 truncate">{user.email}</p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>خروج</span>
                </button>
              </div>

              {issuedRecoveryCode && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                  <p className="font-bold text-amber-200">احفظ رمز استعادة كلمة المرور:</p>
                  <p className="font-mono text-sm text-white select-all">{issuedRecoveryCode}</p>
                  <p className="text-[11px] text-amber-300/90">
                    ستحتاج هذا الرمز إذا نسيت كلمة المرور مستقبلاً.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => onToggleSaveConsent(!saveConversations)}
                className="w-full flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-2 text-slate-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>موافقة حفظ المحادثات</span>
                </span>
                <span className={saveConversations ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                  {saveConversations ? 'مسموح' : 'متوقف'}
                </span>
              </button>
            </>
          ) : (
            <div className="space-y-3">
              {/* Auth Sub-Tabs */}
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setAuthNotice(null);
                  }}
                  className={`rounded-md py-1.5 font-medium transition-colors ${
                    authTab === 'login' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  دخول
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setAuthNotice(null);
                  }}
                  className={`rounded-md py-1.5 font-medium transition-colors ${
                    authTab === 'register' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  حساب جديد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('forgot');
                    setAuthNotice(null);
                  }}
                  className={`rounded-md py-1.5 font-medium transition-colors ${
                    authTab === 'forgot' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  استعادة
                </button>
              </div>

              {authNotice && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    authNotice.type === 'ok'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {authNotice.text}
                </div>
              )}

              {authTab === 'login' && (
                <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-2.5">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="البريد الإلكتروني"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="كلمة المرور"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{authBusy ? 'جاري الدخول...' : 'تسجيل الدخول بالبريد'}</span>
                  </button>
                </form>
              )}

              {authTab === 'register' && (
                <form onSubmit={(e) => void handleRegisterSubmit(e)} className="space-y-2.5">
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="الاسم الكامل"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="البريد الإلكتروني"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="كلمة المرور (8 أحرف على الأقل)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{authBusy ? 'جاري الإنشاء...' : 'إنشاء حساب جديد'}</span>
                  </button>
                </form>
              )}

              {authTab === 'forgot' && (
                <div className="space-y-3">
                  {!resetTokenInput ? (
                    <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-2.5">
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="البريد الإلكتروني"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        required
                        value={recoveryInput}
                        onChange={(e) => setRecoveryInput(e.target.value)}
                        placeholder="رمز الاستعادة الشخصي (RB-...)"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>التحقق وطلب إعادة التعيين</span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-2.5">
                      <input
                        type="text"
                        required
                        value={resetTokenInput}
                        onChange={(e) => setResetTokenInput(e.target.value)}
                        placeholder="رمز إعادة التعيين"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
                      >
                        <span>حفظ كلمة المرور الجديدة</span>
                      </button>
                    </form>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
                <div className="h-px flex-1 bg-slate-800" />
                <span>أو</span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>

              <button
                type="button"
                onClick={onSignInGoogle}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <LogIn className="w-4 h-4 text-cyan-400" />
                <span>تسجيل الدخول عبر Google</span>
              </button>
            </div>
          )}
        </section>

        {/* Sub-navigation when signed in */}
        {user && (
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-slate-900/70 p-1 text-[11px]">
            <button
              type="button"
              onClick={() => setAccountTab('history')}
              className={`rounded-lg py-1.5 font-medium transition-colors ${
                accountTab === 'history' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              السجل
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('profile')}
              className={`rounded-lg py-1.5 font-medium transition-colors ${
                accountTab === 'profile' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              الملف
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('contacts')}
              className={`rounded-lg py-1.5 font-medium transition-colors ${
                accountTab === 'contacts' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              جهات الاتصال
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('notifications')}
              className={`relative rounded-lg py-1.5 font-medium transition-colors ${
                accountTab === 'notifications'
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              الإشعارات
              {unreadCount > 0 && (
                <span className="mr-1 inline-block rounded-full bg-cyan-500 px-1.5 text-[10px] font-bold text-slate-950">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Tab 1: Conversations & Memories (also visible to guests locally) */}
        {(!user || accountTab === 'history') && (
          <>
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-200">المحادثات المحفوظة</h3>
                {conversations.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearAllConversations}
                    className="text-xs text-rose-400 hover:text-rose-300 transition-colors"
                  >
                    مسح الكل
                  </button>
                )}
              </div>

              {conversations.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
                  لا توجد محادثات محفوظة حتى الآن.
                </p>
              ) : (
                <div className="space-y-2">
                  {conversations.map((conv) => (
                    <div
                      key={conv.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv)}
                        className="flex-1 min-w-0 text-right"
                      >
                        <p className="text-xs font-semibold text-slate-100 truncate">{conv.title}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {conv.messages?.length ?? 0} رسالة ·{' '}
                          {new Date(conv.updatedAt).toLocaleDateString('ar-SA')}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteConversation(conv.id)}
                        aria-label={`حذف محادثة ${conv.title}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {hasMoreConversations && (
                    <button
                      type="button"
                      onClick={onLoadMoreConversations}
                      className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 text-xs text-cyan-300 hover:bg-slate-800"
                    >
                      عرض محادثات أقدم
                    </button>
                  )}
                </div>
              )}
            </section>

            <section className="space-y-3 border-t border-slate-800/80 pt-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <Brain className="w-4 h-4 text-cyan-400" />
                  <h3>ذاكرة الروبوت عنك</h3>
                </div>
                {memories.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearAllMemories}
                    className="text-xs text-rose-400 hover:text-rose-300 transition-colors"
                  >
                    مسح الذاكرة
                  </button>
                )}
              </div>

              <form onSubmit={handleMemorySubmit} className="flex gap-2">
                <input
                  type="text"
                  value={newMemory}
                  onChange={(e) => setNewMemory(e.target.value)}
                  placeholder="أضف معلومة يتذكرها الروبوت (مثال: اسمي أحمد)..."
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="إضافة معلومة للذاكرة"
                  className="rounded-xl bg-cyan-500/20 border border-cyan-500/40 px-3 py-2 text-cyan-200 hover:bg-cyan-500/30 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              {memories.length === 0 ? (
                <p className="text-xs text-slate-400">لا توجد ذكريات مخزنة حالياً.</p>
              ) : (
                <div className="space-y-2">
                  {memories.map((mem) => (
                    <div
                      key={mem.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-200"
                    >
                      <span className="flex-1">{mem.fact}</span>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(mem.id)}
                        aria-label={`حذف ذاكرة ${mem.fact}`}
                        className="rounded-lg p-1 text-slate-400 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* Tab 2: Profile & Security */}
        {user && accountTab === 'profile' && (
          <div className="space-y-5">
            {profileNotice && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  profileNotice.type === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {profileNotice.text}
              </div>
            )}

            <form onSubmit={(e) => void handleProfileSave(e)} className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                <User className="w-4 h-4 text-cyan-400" />
                <h3>بيانات الملف الشخصي</h3>
              </div>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="الاسم الكامل"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="نبذة قصيرة عنك أو تفضيلاتك..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="المنطقة الزمنية (مثال: Asia/Aden)"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={profileBusy}
                className="w-full rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                حفظ الملف الشخصي
              </button>
            </form>

            <form
              onSubmit={(e) => void handleChangePwdSubmit(e)}
              className="space-y-2.5 border-t border-slate-800 pt-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                <KeyRound className="w-4 h-4 text-cyan-400" />
                <h3>تحديث كلمة المرور والأمان</h3>
              </div>
              <input
                type="password"
                value={currentPwd}
                onChange={(e) => setCurrentPwd(e.target.value)}
                placeholder="كلمة المرور الحالية (اتركها فارغة لحساب Google لأول مرة)"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <input
                type="password"
                required
                minLength={8}
                value={nextPwd}
                onChange={(e) => setNextPwd(e.target.value)}
                placeholder="كلمة المرور الجديدة"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="flex-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                >
                  تغيير كلمة المرور
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await onRotateRecoveryCode();
                    if (res.ok && res.recoveryCode) {
                      setIssuedRecoveryCode(res.recoveryCode);
                      setProfileNotice({ type: 'ok', text: 'تم تجديد رمز الاستعادة.' });
                    }
                  }}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
                >
                  تجديد رمز الاستعادة
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Tab 3: Contacts */}
        {user && accountTab === 'contacts' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Users className="w-4 h-4 text-cyan-400" />
              <h3>جهات الاتصال المقربة</h3>
            </div>
            <form onSubmit={(e) => void handleContactSubmit(e)} className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="الاسم"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={contactRel}
                  onChange={(e) => setContactRel(e.target.value)}
                  placeholder="صلة القرابة / الصفة"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="الهاتف (اختياري)"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="البريد (اختياري)"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <input
                type="text"
                value={contactNotes}
                onChange={(e) => setContactNotes(e.target.value)}
                placeholder="ملاحظة للروبوت (اختياري)"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={contactBusy}
                className="w-full rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                إضافة جهة اتصال
              </button>
            </form>

            {contacts.length === 0 ? (
              <p className="text-xs text-slate-400">لا توجد جهات اتصال محفوظة.</p>
            ) : (
              <div className="space-y-2">
                {contacts.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">
                        {c.name}{' '}
                        {c.relationship && (
                          <span className="text-cyan-300 font-normal">({c.relationship})</span>
                        )}
                      </p>
                      {(c.phone || c.email) && (
                        <p className="text-[11px] text-slate-400 truncate">
                          {[c.phone, c.email].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteContact(c.id)}
                      aria-label={`حذف جهة اتصال ${c.name}`}
                      className="rounded-lg p-1 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Notifications & Activity */}
        {user && accountTab === 'notifications' && (
          <div className="space-y-5">
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <Bell className="w-4 h-4 text-cyan-400" />
                  <h3>الإشعارات</h3>
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>تحديد الكل كمقروء</span>
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-400">لا توجد إشعارات.</p>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onMarkNotificationRead(n.id)}
                      className={`w-full text-right rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                        n.isRead
                          ? 'border-slate-800 bg-slate-900/40 text-slate-400'
                          : 'border-cyan-500/40 bg-cyan-500/10 text-slate-100'
                      }`}
                    >
                      <p className="font-semibold">{n.title}</p>
                      <p className="text-[11px] mt-0.5 opacity-90">{n.body}</p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-2.5 border-t border-slate-800 pt-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                <Activity className="w-4 h-4 text-cyan-400" />
                <h3>سجل النشاط الأخير</h3>
              </div>
              {activities.length === 0 ? (
                <p className="text-xs text-slate-400">لا يوجد نشاط مسجل بعد.</p>
              ) : (
                <div className="space-y-1.5">
                  {activities.slice(0, 15).map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/40 px-3 py-2 text-[11px]"
                    >
                      <span className="text-slate-200 truncate">{a.details || a.action}</span>
                      <span className="text-slate-500 shrink-0">
                        {new Date(a.createdAt).toLocaleTimeString('ar-SA', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
