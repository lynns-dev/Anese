// Reserved documentation/test domains cannot receive real customer email.
export function isPlaceholderRecipient(email) {
 const domain=String(email||'').trim().toLowerCase().split('@')[1]||'';
 return /(^|\.)(example\.(com|org|net)|example|invalid|test|localhost)$/.test(domain);
}
