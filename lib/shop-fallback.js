// Only send storefront page misses to the shop, not admin, APIs, or files.
export function shopFallbackPath(relativeUrl) {
  if (!relativeUrl || !relativeUrl.startsWith('/') || relativeUrl.startsWith('//')) return null;
  const queryStart = relativeUrl.indexOf('?');
  const path = queryStart === -1 ? relativeUrl : relativeUrl.slice(0, queryStart);
  let pathname;
  try {
    pathname = decodeURIComponent(path).replace(/\/+$/, '') || '/';
  } catch {
    return null;
  }
  if (pathname === '/' || pathname === '/shop' ||
      /^\/(?:api|_next|admin|\.well-known)(?:\/|$)/i.test(pathname) ||
      pathname.includes('.')) return null;
  return '/shop' + (queryStart === -1 ? '' : relativeUrl.slice(queryStart));
}
