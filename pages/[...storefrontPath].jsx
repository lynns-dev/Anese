import { shopFallbackPath } from '../lib/shop-fallback';

// Specific pages, dynamic product routes, and real files take priority.
export function getServerSideProps({ req, resolvedUrl }) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return { notFound: true };
  const destination = shopFallbackPath(resolvedUrl);
  if (!destination) return { notFound: true };
  return { redirect: { destination, permanent: false } };
}

export default function StorefrontFallback() {
  return null;
}
