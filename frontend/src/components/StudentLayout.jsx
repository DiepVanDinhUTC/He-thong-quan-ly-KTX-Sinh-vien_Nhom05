import { StudentLanguageSelect, useStudentLanguage } from '../i18n/StudentLanguage';
import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BedDouble, Building, ChevronDown, Home, LockKeyhole,
  LogOut, Mail, MessageSquare, PackageCheck, Receipt, Shield, UserRound, Wrench, X,
} from 'lucide-react';
import { authApi } from '../services/authApi';
import StudentNotificationBell from './StudentNotificationBell';
import StudentChatbot from './StudentChatbot';
import { logout, userUpdated } from '../store/authSlice';
import { isMilitaryLearner } from '../utils/studentResidence';

const StudentLayout = () => {
  const { t } = useStudentLanguage();
  const navLinkClass = ({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
    isActive ? 'bg-blue-50 font-semibold text-blue-800' : 'text-slate-600 hover:bg-slate-50 hover:text-blue-800'
  }`;

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const authenticatedUser = useSelector((state) => state.auth.user);
  const authToken = useSelector((state) => state.auth.token);
  const adminTestAccount = useSelector((state) => state.auth.adminTestAccount);
  const [student, setStudent] = useState(authenticatedUser);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileMenuAnchor, setProfileMenuAnchor] = useState('header');
  const [profileModal, setProfileModal] = useState('');
  const [contact, setContact] = useState({ email: authenticatedUser?.email || '', phone: authenticatedUser?.phone || '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const studentName = student?.hoTen || student?.username || t("Sinh viên");
  const initials = studentName.split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase();
  const roleLabel = isMilitaryLearner(authenticatedUser) ? t("Sinh viên · Học viên GDQP") : t("Sinh viên");

  useEffect(() => {
    let active = true;
    authApi.me().then((response) => {
      if (!active) return;
      if (!['STUDENT', 'MILITARY_STUDENT'].includes(response.user.role)) {
        navigate('/', { replace: true });
        return;
      }
      setStudent(response.user);
      setContact({ email: response.user.email || '', phone: response.user.phone || '' });
      dispatch(userUpdated(response.user));
    }).catch((error) => {
      if (!active) return;
      if (error.response?.status === 401) {
        dispatch(logout());
        navigate('/login', { replace: true });
      }
    });
    return () => { active = false; };
  }, [dispatch, navigate, authToken, adminTestAccount]);

  useEffect(() => {
    setStudent(authenticatedUser);
  }, [authenticatedUser]);

  useEffect(() => {
    setProfileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setProfileMenuOpen(false); };
    const closeOnResize = () => setProfileMenuOpen(false);
    window.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', closeOnResize);
    return () => { window.removeEventListener('keydown', closeOnEscape); window.removeEventListener('resize', closeOnResize); };
  }, [profileMenuOpen]);

  const toggleProfileMenu = (anchor) => {
    setProfileMenuOpen((open) => !open || profileMenuAnchor !== anchor);
    setProfileMenuAnchor(anchor);
  };

  const startProfileAction = (action) => {
    setMessage({ type: '', text: '' });
    setProfileMenuOpen(false);
    setProfileModal(action);
    setContact({ email: student?.email || '', phone: student?.phone || '' });
    setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
  };

  const saveContact = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage({ type: '', text: '' });
    try {
      const response = await authApi.updateMyContact(contact);
      setStudent(response.user);
      dispatch(userUpdated(response.user));
      setProfileModal('');
      setMessage({ type: 'success', text: 'Đã cập nhật thông tin liên lạc.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Không thể cập nhật thông tin liên lạc.' });
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    if (passwords.newPassword !== passwords.confirmPassword) {
      setMessage({ type: 'error', text: 'Mật khẩu xác nhận không khớp.' });
      return;
    }
    setSaving(true);
    setMessage({ type: '', text: '' });
    try {
      const response = await authApi.changeMyPassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      setProfileModal('');
      setMessage({ type: 'success', text: response.message || 'Đã đổi mật khẩu.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Không thể đổi mật khẩu.' });
    } finally {
      setSaving(false);
    }
  };

  // Đã thêm mục Góp ý phản ánh vào mobileLinks
  const mobileLinks = [
    { to: '/student-portal', label: t("Trang chủ"), Icon: Home, end: true },
    { to: '/my-room', label: t("Phòng ở"), Icon: BedDouble },
    ...(isMilitaryLearner(authenticatedUser) ? [{ to: '/military-stay', label: 'GDQP', Icon: Shield }] : []),
    { to: '/service-registration', label: t("Dịch vụ"), Icon: PackageCheck },
    { to: '/bill-payment', label: t("Hóa đơn"), Icon: Receipt },
    { to: '/ticket-report', label: t("Báo hỏng"), Icon: Wrench },
    { to: '/student-feedback', label: t("Góp ý"), Icon: MessageSquare },
  ];

  return (
    <div className="flex h-screen min-h-0 overflow-hidden bg-slate-50 text-slate-800">
      <aside className="hidden h-full min-h-0 w-64 shrink-0 flex-col border-r bg-white px-4 py-4 md:flex">
        <Link to="/student-portal" className="mb-5 flex shrink-0 items-center gap-3 rounded-xl px-2 py-2" aria-label={t("Cổng sinh viên KTX")}>
          <span className="rounded-xl bg-blue-900 p-2.5 text-white"><Building className="h-5 w-5" /></span>
          <span className="min-w-0"><span className="block truncate font-bold text-blue-900">{t("Cổng sinh viên KTX")}</span><span className="text-xs text-gray-500">{t("ĐH GTVT")}</span></span>
        </Link>
        <nav aria-label={t("Điều hướng chính")} className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          <NavLink to="/student-portal" end className={navLinkClass}><Home className="h-5 w-5 shrink-0" />{t("Tổng quan")}</NavLink>
          {student?.role === 'STUDENT' && <NavLink to="/room-registration" className={navLinkClass}><Building className="h-5 w-5 shrink-0" />{t("Đăng ký nội trú")}</NavLink>}
          <NavLink to="/my-room" className={navLinkClass}><BedDouble className="h-5 w-5 shrink-0" />{student?.role === 'MILITARY_STUDENT' && !authenticatedUser?.currentContract ? t("Tra cứu phòng") : t("Phòng ở & yêu cầu")}</NavLink>
          {isMilitaryLearner(authenticatedUser) && <NavLink to="/military-stay" className={navLinkClass}><Shield className="h-5 w-5 shrink-0" />{t("Đợt học GDQP")}</NavLink>}
          <NavLink to="/service-registration" className={navLinkClass}><PackageCheck className="h-5 w-5 shrink-0" />{t("Đăng ký dịch vụ")}</NavLink>
          <NavLink to="/bill-payment" className={navLinkClass}><Receipt className="h-5 w-5 shrink-0" />{t("Hóa đơn & thanh toán")}</NavLink>
          <NavLink to="/ticket-report" className={navLinkClass}><Wrench className="h-5 w-5 shrink-0" />{t("Báo hỏng CSVC")}</NavLink>
          {/* Đã thêm mục Góp ý phản ánh ở Sidebar */}
          <NavLink to="/student-feedback" className={navLinkClass}><MessageSquare className="h-5 w-5 shrink-0" />{t("Góp ý / Phản ánh")}</NavLink>
        </nav>
        <div className="shrink-0 border-t pt-3">
          <button type="button" onClick={() => toggleProfileMenu('sidebar')} aria-expanded={profileMenuOpen && profileMenuAnchor === 'sidebar'} aria-controls="student-profile-menu" className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-gray-50">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-800">{initials || <UserRound className="h-5 w-5" />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{studentName}</span><span className="block truncate text-xs text-gray-500">{student?.maSV || student?.username || ''}</span></span>
            <ChevronDown className="h-4 w-4 text-gray-400" />
          </button>
        </div>
      </aside>

      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden pb-20 md:pb-0">
        <header className="z-30 flex h-16 shrink-0 items-center justify-between border-b bg-white px-4 py-3 shadow-sm sm:px-6">
          <Link to="/student-portal" className="flex min-w-0 items-center gap-2 md:hidden" aria-label={t("Về trang chủ sinh viên")}>
            <span className="rounded-lg bg-blue-900 p-2 text-white"><Building className="h-4 w-4" /></span>
            <span className="min-w-0"><span className="block truncate text-sm font-bold text-blue-950">{t("Cổng sinh viên KTX")}</span><span className="block text-xs text-slate-500">{roleLabel}</span></span>
          </Link>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <StudentLanguageSelect />
            <StudentNotificationBell />
            <button type="button" onClick={() => toggleProfileMenu('header')} aria-label={t("Mở tài khoản")} aria-expanded={profileMenuOpen && profileMenuAnchor === 'header'} aria-controls="student-profile-menu" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-800 ring-2 ring-white md:hidden">
              {initials || <UserRound className="h-5 w-5" />}
            </button>
          </div>
        </header>
        {message.text && !profileModal && <div role="status" className={`fixed right-4 top-4 z-40 rounded-lg px-4 py-3 text-sm shadow-lg ${message.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{t(message.text)}</div>}
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
        <StudentChatbot key={`${authenticatedUser?.maSV || authenticatedUser?.username || ''}:${adminTestAccount || ''}:${authToken || ''}`} />
      </div>

      {profileMenuOpen && <>
        <button type="button" aria-label={t("Đóng menu tài khoản")} className="fixed inset-0 z-40 cursor-default bg-slate-950/30 md:bg-transparent" onClick={() => setProfileMenuOpen(false)} />
        <div id="student-profile-menu" className={`fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-xl md:inset-x-auto md:w-64 md:rounded-xl md:p-2 ${profileMenuAnchor === 'sidebar' ? 'md:bottom-20 md:left-4' : 'md:bottom-auto md:right-3 md:top-16'}`}>
          <p className="truncate px-3 py-2 text-xs text-gray-500">{studentName} · {student?.maSV || student?.username}</p>
          <button type="button" onClick={() => startProfileAction('contact')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-gray-50"><Mail className="h-4 w-4" />{t("Thông tin liên lạc")}</button>
          <button type="button" onClick={() => startProfileAction('password')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-gray-50"><LockKeyhole className="h-4 w-4" />{t("Đổi mật khẩu")}</button>
          <button type="button" onClick={() => { dispatch(logout()); navigate('/login', { replace: true }); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" />{t("Đăng xuất")}</button>
        </div>
      </>}

      <nav aria-label={t("Điều hướng nhanh")} className={`fixed inset-x-0 bottom-0 z-30 grid ${mobileLinks.length === 6 ? 'grid-cols-6' : 'grid-cols-5'} border-t bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] pt-1 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur md:hidden`}>
        {mobileLinks.map(({ to, label, Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] font-medium ${isActive ? 'text-blue-800' : 'text-slate-500'}`}>
          {({ isActive }) => <><Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.5]' : ''}`} /><span className="max-w-full truncate">{label}</span></>}
        </NavLink>)}
      </nav>

      {profileModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setProfileModal(''); }}>
        <form onSubmit={profileModal === 'contact' ? saveContact : savePassword} role="dialog" aria-modal="true" aria-label={profileModal === 'contact' ? t("Thông tin liên lạc") : t("Đổi mật khẩu")} className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between"><div><h2 className="text-lg font-bold">{profileModal === 'contact' ? t("Thông tin liên lạc") : t("Đổi mật khẩu")}</h2><p className="mt-1 text-sm text-gray-500">{t("Tài khoản") + ' '}{student?.maSV || student?.username}</p></div><button type="button" onClick={() => setProfileModal('')} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100" aria-label={t("Đóng")}><X className="h-5 w-5" /></button></div>
          {profileModal === 'contact' ? <>
            <label className="block text-sm font-medium">Email<input type="email" required maxLength={100} value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
            <label className="block text-sm font-medium">{t("Số điện thoại")}<input type="tel" required maxLength={15} value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
          </> : <>
            <label className="block text-sm font-medium">{t("Mật khẩu hiện tại")}<input type="password" required autoComplete="current-password" value={passwords.currentPassword} onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
            <label className="block text-sm font-medium">{t("Mật khẩu mới")}<input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={passwords.newPassword} onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /><span className="mt-1 block text-xs text-gray-500">{t("Tối thiểu 8 ký tự.")}</span></label>
            <label className="block text-sm font-medium">{t("Xác nhận mật khẩu mới")}<input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={passwords.confirmPassword} onChange={(event) => setPasswords({ ...passwords, confirmPassword: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
          </>}
          {message.text && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t(message.text)}</p>}
          <div className="flex justify-end gap-2 border-t pt-4"><button type="button" disabled={saving} onClick={() => setProfileModal('')} className="rounded-lg border px-4 py-2 text-sm">{t("Hủy")}</button><button disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? t("Đang lưu...") : t("Lưu thay đổi")}</button></div>
        </form>
      </div>}
    </div>
  );
};

export default StudentLayout;
