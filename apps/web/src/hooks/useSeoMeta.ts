import { useEffect } from 'react';

export const DEFAULT_SITE_URL = 'https://nextrate.sayedmahtab3.workers.dev';

export function getSiteBaseUrl(): string {
  const raw = (import.meta.env.VITE_SITE_URL ?? DEFAULT_SITE_URL).trim();
  return (raw || DEFAULT_SITE_URL).replace(/\/+$/, '');
}

export interface SeoMetaOptions {
  title: string;
  description: string;
  ogDescription?: string;
  canonicalPath: string;
  noindex?: boolean;
}

function upsertMetaTag(
  selectorAttr: 'name' | 'property',
  attrValue: string,
  content: string,
): void {
  let el = document.head.querySelector<HTMLMetaElement>(
    `meta[${selectorAttr}="${attrValue}"]`,
  );
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(selectorAttr, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function useSeoMeta({
  title,
  description,
  ogDescription,
  canonicalPath,
  noindex = false,
}: SeoMetaOptions): void {
  useEffect(() => {
    const baseUrl = getSiteBaseUrl();
    const cleanPath =
      canonicalPath === '/'
        ? '/'
        : `/${canonicalPath.replace(/^\/+|\/+$/g, '').split('?')[0]}`;
    const canonicalUrl = `${baseUrl}${cleanPath}`;
    const robotsValue = noindex ? 'noindex, follow' : 'index, follow';
    const socialDesc = ogDescription ?? description;

    document.title = title;

    let canonicalEl = document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalUrl);

    upsertMetaTag('name', 'description', description);
    upsertMetaTag('name', 'robots', robotsValue);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', socialDesc);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', socialDesc);
  }, [title, description, ogDescription, canonicalPath, noindex]);
}
