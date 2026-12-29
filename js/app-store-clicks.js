'use strict';

(function () {
  var APP_STORE_HOST = /(^|\.)apps\.apple\.com$/i;

  function closestAnchor(node) {
    if (!node) return null;
    if (node.closest) return node.closest('a');
    while (node && node.nodeType === 1) {
      if (node.tagName === 'A') return node;
      node = node.parentNode;
    }
    return null;
  }

  function parseUrl(href) {
    try {
      return new URL(href, window.location.href);
    } catch (e) {
      return null;
    }
  }

  function isAppStoreLink(anchor) {
    if (!anchor) return false;
    var url = parseUrl(anchor.getAttribute('href') || anchor.href);
    return !!(url && APP_STORE_HOST.test(url.hostname));
  }

  function campaignToken(anchor) {
    var url = parseUrl(anchor.getAttribute('href') || anchor.href);
    return url ? (url.searchParams.get('ct') || '') : '';
  }

  function linkLocation(anchor) {
    var explicit = anchor.getAttribute('data-link-location');
    if (explicit) return explicit;
    var ct = campaignToken(anchor);
    if (ct) return ct;
    if (anchor.closest && (anchor.closest('.site-nav') || anchor.closest('nav') || anchor.closest('header'))) return 'nav';
    if (anchor.closest && (anchor.closest('.site-footer') || anchor.closest('footer'))) return 'footer';
    if (anchor.closest && anchor.closest('#pricing')) return 'pricing';
    if (anchor.closest && anchor.closest('.hero')) return 'hero';
    if (anchor.closest && (anchor.closest('.inline-cta') || anchor.closest('aside'))) return 'guide-cta';
    return 'app-store';
  }

  function pagePath() {
    return window.location.pathname || '/';
  }

  function trackClick(anchor) {
    if (typeof window.gtag !== 'function') return;
    window.gtag('event', 'app_store_click', {
      link_location: linkLocation(anchor),
      page_path: pagePath(),
      transport_type: 'beacon'
    });
  }

  document.addEventListener('click', function (event) {
    var anchor = closestAnchor(event.target);
    if (!isAppStoreLink(anchor)) return;
    trackClick(anchor);
  }, true);
})();
