// Only remember contact entered in this document. Raw identifiers from former
// localStorage implementations are deliberately ignored and removed. Never
// merge different shoppers' email and phone on a shared browser.
let current = { email:'', phone:'' };
export function normalizeEmail(email) {
  const value = String(email || '').trim().toLowerCase();
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? value : '';
}
export function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g,'');
  return digits.length === 10 ? '1'+digits : digits.length === 11 && digits.startsWith('1') ? digits : '';
}
export function getIdentity() {
  if (typeof window === 'undefined') return { email:'', phone:'' };
  try { window.localStorage.removeItem('anese-identity'); } catch {}
  return { ...current };
}
export function rememberIdentity({ email, phone } = {}) {
  if (typeof window === 'undefined') return { email:'', phone:'' };
  getIdentity();
  const clean = normalizeEmail(email);
  current = {email:clean, phone:clean ? normalizePhone(phone) : ''};
  return { ...current };
}
export function clearIdentity() {
  current = {email:'',phone:''};
  try { window.localStorage.removeItem('anese-identity'); } catch {}
}
