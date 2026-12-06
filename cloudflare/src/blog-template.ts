// Generated once from backend/handlers/templates/blog.html (the Go SSR template)
// by a conversion script, then kept by hand. Edit this file, not the old template.
import { esc, truncate, formatDate, isoDate, truthy } from './html';
import type { TemplateData } from './ssr';

export function renderBlogTemplate(d: TemplateData): string {
  let o = '';
  o += "<!DOCTYPE html>\r\n<html lang=\"";
  o += esc(d.Lang);
  o += "\">\r\n<head>\r\n  <meta charset=\"UTF-8\" />\r\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\r\n\r\n  <!-- Hreflang for multilingual SEO -->\r\n  <link rel=\"canonical\" href=\"";
  o += esc(d.CanonicalURL);
  o += "\" />\r\n  <link rel=\"alternate\" hreflang=\"";
  o += esc(d.Lang);
  o += "\" href=\"";
  o += esc(d.CanonicalURL);
  o += "\" />\r\n  ";
  if (truthy(d.AltURL)) {
    o += "<link rel=\"alternate\" hreflang=\"";
    o += esc(d.AltLang);
    o += "\" href=\"";
    o += esc(d.AltURL);
    o += "\" />";
  }
  o += "\r\n  <link rel=\"alternate\" hreflang=\"x-default\" href=\"";
  o += esc(d.FrontendURL);
  o += "/blog/";
  if (truthy((d.PageType === "article"))) {
    o += esc(d.Article.Slug);
    o += "/";
  }
  o += "\" />\r\n\r\n  ";
  if (truthy((d.PageType === "article"))) {
    o += "\r\n  ";
    if (truthy(d.NoIndex)) {
      o += "\r\n  ";
      o += "\r\n  <title>Private Article - Tom Andrieu</title>\r\n  <meta name=\"description\" content=\"This article requires authentication to access.\" />\r\n  ";
    } else {
      o += "\r\n  ";
      o += "\r\n  <title>";
      o += esc(d.Article.Title);
      o += " - Tom Andrieu</title>\r\n  <meta name=\"description\" content=\"";
      o += esc(truncate(d.Article.Excerpt, 155));
      o += "\" />\r\n\r\n  <!-- Open Graph -->\r\n  <meta property=\"og:type\" content=\"article\" />\r\n  <meta property=\"og:title\" content=\"";
      o += esc(d.Article.Title);
      o += "\" />\r\n  <meta property=\"og:description\" content=\"";
      o += esc(truncate(d.Article.Excerpt, 155));
      o += "\" />\r\n  <meta property=\"og:url\" content=\"";
      o += esc(d.CanonicalURL);
      o += "\" />\r\n  <meta property=\"og:site_name\" content=\"Tom Andrieu\" />\r\n  <meta property=\"og:locale\" content=\"";
      if (truthy((d.Lang === "fr"))) {
        o += "fr_FR";
      } else {
        o += "en_US";
      }
      o += "\" />\r\n  ";
      if (truthy(d.Article.CoverImage)) {
        o += "<meta property=\"og:image\" content=\"";
        o += esc(d.Article.CoverImage);
        o += "\" />";
      }
      o += "\r\n  <meta property=\"article:published_time\" content=\"";
      o += esc(isoDate(d.Article.PublishedAt));
      o += "\" />\r\n  <meta property=\"article:author\" content=\"Tom Andrieu\" />\r\n\r\n  <!-- Twitter Card -->\r\n  <meta name=\"twitter:card\" content=\"";
      if (truthy(d.Article.CoverImage)) {
        o += "summary_large_image";
      } else {
        o += "summary";
      }
      o += "\" />\r\n  <meta name=\"twitter:title\" content=\"";
      o += esc(d.Article.Title);
      o += "\" />\r\n  <meta name=\"twitter:description\" content=\"";
      o += esc(truncate(d.Article.Excerpt, 155));
      o += "\" />\r\n  ";
      if (truthy(d.Article.CoverImage)) {
        o += "<meta name=\"twitter:image\" content=\"";
        o += esc(d.Article.CoverImage);
        o += "\" />";
      }
      o += "\r\n\r\n  <!-- JSON-LD Structured Data (pre-built in Go to avoid template escaping issues) -->\r\n  ";
      o += d.JSONLD;
      o += "\r\n  ";
    }
    o += "\r\n  ";
  } else {
    o += "\r\n  <title>Blog - Tom Andrieu</title>\r\n  <meta name=\"description\" content=\"Articles and thoughts on product engineering, building meaningful products, and technology.\" />\r\n\r\n  <!-- Open Graph -->\r\n  <meta property=\"og:type\" content=\"website\" />\r\n  <meta property=\"og:title\" content=\"Blog - Tom Andrieu\" />\r\n  <meta property=\"og:description\" content=\"Articles and thoughts on product engineering, building meaningful products, and technology.\" />\r\n  <meta property=\"og:url\" content=\"";
    o += esc(d.FrontendURL);
    o += "/blog/\" />\r\n  <meta property=\"og:site_name\" content=\"Tom Andrieu\" />\r\n\r\n  <!-- Twitter Card -->\r\n  <meta name=\"twitter:card\" content=\"summary\" />\r\n  <meta name=\"twitter:title\" content=\"Blog - Tom Andrieu\" />\r\n  <meta name=\"twitter:description\" content=\"Articles and thoughts on product engineering, building meaningful products, and technology.\" />\r\n  ";
  }
  o += "\r\n\r\n  ";
  if (truthy(d.NoIndex)) {
    o += "<meta name=\"robots\" content=\"noindex, nofollow\" />";
  }
  o += "\r\n\r\n  <!-- PostHog Analytics (centralized) -->\r\n  <script src=\"/js/analytics.js\"></script>\r\n\r\n  <!-- Base Styles (always loaded) -->\r\n  <link rel=\"stylesheet\" href=\"/css/base.css?v=2026-10-05\" />\r\n\r\n  <!-- CRO Styles (conversion optimization) -->\r\n  <link rel=\"stylesheet\" href=\"/css/cro.css\" />\r\n\r\n  <!-- Theme Switcher UI Styles -->\r\n  <link rel=\"stylesheet\" href=\"/css/theme-switcher.css\" />\r\n\r\n  <!-- Language Switcher UI Styles -->\r\n  <link rel=\"stylesheet\" href=\"/css/language-switcher.css\" />\r\n\r\n  <!-- Blog Styles -->\r\n  <link rel=\"stylesheet\" href=\"/css/blog.css\" />\r\n\r\n  <!-- Auth Modal Styles (for private articles) -->\r\n  <link rel=\"stylesheet\" href=\"/css/auth-modal.css\" />\r\n\r\n  <!-- Theme CSS (dynamically loaded) -->\r\n  <link id=\"theme-css\" rel=\"stylesheet\" href=\"\" />\r\n\r\n  <!-- Fonts — self-hosted, same file as index.html (no third-party font requests). -->\r\n  <link rel=\"stylesheet\" href=\"/assets/fonts/fonts.css\" />\r\n\r\n  <!-- Critical CSS -->\r\n  <style id=\"critical-css\">\r\n    body.loading #main-content,\r\n    body.loading .theme-overlay,\r\n    body.loading .theme-switcher {\r\n      opacity: 0 !important;\r\n      visibility: hidden !important;\r\n    }\r\n\r\n    #loading-screen {\r\n      position: fixed;\r\n      top: 0;\r\n      left: 0;\r\n      width: 100%;\r\n      height: 100%;\r\n      background: #f8f7f4;\r\n      display: flex;\r\n      flex-direction: column;\r\n      align-items: center;\r\n      justify-content: center;\r\n      z-index: 99999;\r\n      transition: opacity 0.5s ease, visibility 0.5s ease;\r\n    }\r\n\r\n    #loading-screen.hidden {\r\n      opacity: 0;\r\n      visibility: hidden;\r\n      pointer-events: none;\r\n    }\r\n\r\n    .loading-spinner {\r\n      width: 36px;\r\n      height: 36px;\r\n      border: 2px solid rgba(61, 122, 115, 0.15);\r\n      border-top-color: #3d7a73;\r\n      border-radius: 50%;\r\n      animation: spin 1s linear infinite;\r\n    }\r\n\r\n    .loading-text {\r\n      margin-top: 1.25rem;\r\n      font-family: 'Inter', -apple-system, sans-serif;\r\n      font-size: 0.8125rem;\r\n      color: #8a8279;\r\n    }\r\n\r\n    @keyframes spin {\r\n      to { transform: rotate(360deg); }\r\n    }\r\n\r\n    body:not(.loading) #main-content,\r\n    body:not(.loading) .theme-overlay,\r\n    body:not(.loading) .theme-switcher {\r\n      opacity: 1;\r\n      visibility: visible;\r\n      transition: opacity 0.4s ease;\r\n    }\r\n  </style>\r\n</head>\r\n<body class=\"loading\" data-theme=\"default\">\r\n<!-- Loading Screen -->\r\n<div id=\"loading-screen\">\r\n  <div class=\"loading-spinner\"></div>\r\n  <div class=\"loading-text\">Loading...</div>\r\n</div>\r\n\r\n<!-- Theme Overlay -->\r\n<div id=\"theme-overlay\" class=\"theme-overlay\"></div>\r\n\r\n<main id=\"main-content\">\r\n  <!-- Header — same links, order and numbers as the home nav (index.html),\r\n       nothing marked: the blog is hidden from the menu.\r\n       Keep in sync with frontend/blog.html (ssr_test.go checks it). -->\r\n  <header class=\"header\" role=\"banner\">\r\n    <div class=\"header-brand\">\r\n      <a href=\"/\" class=\"brand-link\" aria-label=\"Go to homepage\">\r\n        <span class=\"brand-prefix\"></span>\r\n        <span class=\"brand-name\" data-content=\"meta.name\">TOM ANDRIEU</span>\r\n        <span class=\"brand-suffix\"></span>\r\n      </a>\r\n    </div>\r\n    <div class=\"header-right\">\r\n      <nav class=\"nav\" id=\"main-nav\" role=\"navigation\" aria-label=\"Main navigation\">\r\n        <a href=\"/#now\" class=\"nav-link\" data-section=\"01\">\r\n          <span class=\"nav-prefix\"></span>\r\n          <span class=\"nav-text\" data-i18n=\"nav.now\">Now</span>\r\n        </a>\r\n        <a href=\"/#work\" class=\"nav-link\" data-section=\"02\">\r\n          <span class=\"nav-prefix\"></span>\r\n          <span class=\"nav-text\" data-i18n=\"nav.work\">Work</span>\r\n        </a>\r\n        <a href=\"/#timeline\" class=\"nav-link\" data-section=\"03\">\r\n          <span class=\"nav-prefix\"></span>\r\n          <span class=\"nav-text\" data-i18n=\"nav.history\">History</span>\r\n        </a>\r\n        <a href=\"/#about\" class=\"nav-link\" data-section=\"04\">\r\n          <span class=\"nav-prefix\"></span>\r\n          <span class=\"nav-text\" data-i18n=\"nav.about\">About</span>\r\n        </a>\r\n        <!-- #contact lives in the home footer (#site-footer) -->\r\n        <a href=\"/#contact\" class=\"nav-link\" data-section=\"05\">\r\n          <span class=\"nav-prefix\"></span>\r\n          <span class=\"nav-text\" data-i18n=\"nav.contact\">Contact</span>\r\n        </a>\r\n        <a href=\"/things\" class=\"nav-link\" data-section=\"06\">\r\n          <span class=\"nav-prefix\"></span>\r\n          <span class=\"nav-text\" data-i18n=\"nav.things\">Things</span>\r\n        </a>\r\n        <a href=\"/posts\" class=\"nav-link\" data-section=\"07\">\r\n          <span class=\"nav-prefix\"></span>\r\n          <span class=\"nav-text\" data-i18n=\"nav.posts\">Posts</span>\r\n        </a>\r\n      </nav>\r\n      <!-- Theme and language switchers will be inserted here by JS -->\r\n      <div class=\"header-controls\" id=\"header-controls\">\r\n        <!-- Theme switcher and language switcher moved here on mobile -->\r\n      </div>\r\n      <!-- Mobile hamburger menu button -->\r\n      <button class=\"hamburger-menu\" id=\"hamburger-menu\" aria-label=\"Toggle navigation menu\" aria-expanded=\"false\">\r\n        <span class=\"hamburger-line\"></span>\r\n        <span class=\"hamburger-line\"></span>\r\n        <span class=\"hamburger-line\"></span>\r\n      </button>\r\n    </div>\r\n  </header>\r\n\r\n  <!-- Blog Listing View -->\r\n  <section id=\"blog-listing\" class=\"blog-page\" ";
  if (truthy((d.PageType === "article"))) {
    o += "style=\"display: none;\"";
  }
  o += ">\r\n    <div class=\"blog-page-header\">\r\n      <h1 class=\"blog-page-title\" data-i18n=\"sections.blog\">BLOG</h1>\r\n      <p class=\"blog-page-subtitle\" data-i18n=\"blog.subtitle\">Thoughts on product engineering, building meaningful products, and technology.</p>\r\n    </div>\r\n\r\n    <div id=\"blog-list\" class=\"blog-list\">\r\n      ";
  if (truthy((d.PageType === "listing"))) {
    o += "\r\n        ";
    if (truthy(d.Articles)) {
      o += "\r\n          ";
      for (const it1 of (d.Articles || [])) {
        o += "\r\n          <a class=\"blog-card blog-list-card fade-in-up";
        if (truthy(!truthy(it1.CoverImage))) {
          o += " no-image";
        }
        o += "\" href=\"/blog/";
        o += esc(it1.Slug);
        o += "/\">\r\n            ";
        if (truthy(it1.CoverImage)) {
          o += "\r\n            <div class=\"blog-card-image\">\r\n              <img src=\"";
          o += esc(it1.CoverImage);
          o += "\" alt=\"";
          o += esc(it1.Title);
          o += "\" loading=\"lazy\">\r\n            </div>\r\n            ";
        }
        o += "\r\n            <div class=\"blog-card-content\">\r\n              <h3 class=\"blog-card-title\">";
        o += esc(it1.Title);
        o += "</h3>\r\n              <p class=\"blog-card-excerpt\">";
        o += esc(it1.Excerpt);
        o += "</p>\r\n              <div class=\"blog-card-meta\">\r\n                <span class=\"blog-date\">";
        o += esc(formatDate(it1.PublishedAt, d.Lang));
        o += "</span>\r\n                <span class=\"blog-reading-time\">";
        o += esc(it1.ReadingTime);
        o += " ";
        if (truthy((d.Lang === "fr"))) {
          o += "min de lecture";
        } else {
          o += "min read";
        }
        o += "</span>\r\n              </div>\r\n            </div>\r\n          </a>\r\n          ";
      }
      o += "\r\n        ";
    } else {
      o += "\r\n          <p class=\"no-articles\">";
      if (truthy((d.Lang === "fr"))) {
        o += "Pas encore d'articles. Revenez bientôt !";
      } else {
        o += "No articles yet. Check back soon!";
      }
      o += "</p>\r\n        ";
    }
    o += "\r\n      ";
  } else if (truthy((d.PageType === "not-found"))) {
    o += "\r\n        <div class=\"not-found\">\r\n          <h2>Article Not Found</h2>\r\n          <p>Sorry, the article you're looking for doesn't exist.</p>\r\n          <a href=\"/blog/\" class=\"back-link\">&larr; Back to Blog</a>\r\n        </div>\r\n      ";
  } else {
    o += "\r\n        <div class=\"blog-list-loading\">\r\n          <span class=\"loading-text\">Loading articles...</span>\r\n          <span class=\"loading-spinner-text\">...</span>\r\n        </div>\r\n      ";
  }
  o += "\r\n    </div>\r\n\r\n    <div id=\"pagination\" class=\"pagination\">\r\n      <!-- Pagination controls inserted by JS -->\r\n    </div>\r\n  </section>\r\n\r\n  <!-- Article Detail View -->\r\n  <article id=\"article-view\" class=\"article-page\" ";
  if (truthy((d.PageType !== "article"))) {
    o += "style=\"display: none;\"";
  }
  o += ">\r\n    ";
  if (truthy((d.PageType === "article"))) {
    o += "\r\n    <div class=\"article-header\">\r\n      <a href=\"/blog/\" class=\"back-link\">\r\n        <span class=\"back-arrow\">&larr;</span>\r\n        <span data-i18n=\"blog.backToBlog\">Back to Blog</span>\r\n      </a>\r\n      ";
    if (truthy(!truthy(d.NoIndex))) {
      o += "\r\n      ";
      o += "\r\n      <div class=\"article-meta\">\r\n        <span id=\"article-date\" class=\"article-date\">";
      o += esc(formatDate(d.Article.PublishedAt, d.Lang));
      o += "</span>\r\n        <span class=\"meta-separator\">|</span>\r\n        <span id=\"article-reading-time\" class=\"article-reading-time\" data-reading-time=\"";
      o += esc(d.Article.ReadingTime);
      o += "\">";
      o += esc(d.Article.ReadingTime);
      o += " ";
      if (truthy((d.Lang === "fr"))) {
        o += "min de lecture";
      } else {
        o += "min read";
      }
      o += "</span>\r\n      </div>\r\n      <h1 id=\"article-title\" class=\"article-title\">";
      o += esc(d.Article.Title);
      o += "</h1>\r\n      ";
    } else {
      o += "\r\n      ";
      o += "\r\n      <div class=\"article-meta\">\r\n        <span id=\"article-date\" class=\"article-date\"></span>\r\n        <span class=\"meta-separator\">|</span>\r\n        <span id=\"article-reading-time\" class=\"article-reading-time\"></span>\r\n      </div>\r\n      <h1 id=\"article-title\" class=\"article-title\"></h1>\r\n      ";
    }
    o += "\r\n    </div>\r\n\r\n    ";
    if (truthy(!truthy(d.NoIndex))) {
      o += "\r\n    <div id=\"article-cover\" class=\"article-cover\" ";
      if (truthy(!truthy(d.Article.CoverImage))) {
        o += "style=\"display: none;\"";
      }
      o += ">\r\n      ";
      if (truthy(d.Article.CoverImage)) {
        o += "\r\n      <img src=\"";
        o += esc(d.Article.CoverImage);
        o += "\" alt=\"";
        o += esc(d.Article.Title);
        o += "\" class=\"article-cover-img\">\r\n      ";
      }
      o += "\r\n    </div>\r\n    ";
    } else {
      o += "\r\n    <div id=\"article-cover\" class=\"article-cover\" style=\"display: none;\"></div>\r\n    ";
    }
    o += "\r\n\r\n    <div id=\"article-content\" class=\"article-content\">\r\n      ";
    if (truthy(d.Article.Content)) {
      o += "\r\n        ";
      o += String(d.Article.Content ?? '');
      o += "\r\n      ";
    }
    o += "\r\n    </div>\r\n\r\n    <div class=\"article-footer\">\r\n      <a href=\"/blog/\" class=\"back-link\">\r\n        <span class=\"back-arrow\">&larr;</span>\r\n        <span data-i18n=\"blog.backToBlog\">Back to Blog</span>\r\n      </a>\r\n    </div>\r\n    ";
  } else {
    o += "\r\n    <div class=\"article-header\">\r\n      <a href=\"/blog/\" class=\"back-link\">\r\n        <span class=\"back-arrow\">&larr;</span>\r\n        <span data-i18n=\"blog.backToBlog\">Back to Blog</span>\r\n      </a>\r\n      <div class=\"article-meta\">\r\n        <span id=\"article-date\" class=\"article-date\"></span>\r\n        <span class=\"meta-separator\">|</span>\r\n        <span id=\"article-reading-time\" class=\"article-reading-time\"></span>\r\n      </div>\r\n      <h1 id=\"article-title\" class=\"article-title\"></h1>\r\n    </div>\r\n    <div id=\"article-cover\" class=\"article-cover\"></div>\r\n    <div id=\"article-content\" class=\"article-content\"></div>\r\n    <div class=\"article-footer\">\r\n      <a href=\"/blog/\" class=\"back-link\">\r\n        <span class=\"back-arrow\">&larr;</span>\r\n        <span data-i18n=\"blog.backToBlog\">Back to Blog</span>\r\n      </a>\r\n    </div>\r\n    ";
  }
  o += "\r\n  </article>\r\n\r\n  <!-- Footer -->\r\n  <footer class=\"footer blog-footer\">\r\n    <div class=\"footer-content\">\r\n      <div class=\"footer-copyright\">\r\n        &copy; 2026 TOM ANDRIEU\r\n      </div>\r\n    </div>\r\n  </footer>\r\n</main>\r\n\r\n<!-- SSR Data for JS hydration -->\r\n<script>\r\n  window.__SSR_DATA__ = ";
  o += d.SSRDataJSON;
  o += ";\r\n  window.APP_CONFIG = ";
  o += d.ConfigJSON;
  o += ";\r\n</script>\r\n\r\n<!-- GSAP for animations — self-hosted, same files as index.html (no third-party CDN request). -->\r\n<script src=\"/assets/vendor/gsap.min.js\"></script>\r\n<script src=\"/assets/vendor/ScrollTrigger.min.js\"></script>\r\n\r\n<!-- App Config (fallback for client-side navigation) -->\r\n<script src=\"/config.js\"></script>\r\n\r\n<!-- Core Modules -->\r\n<script src=\"/js/core/utils.js\"></script>\r\n<script src=\"/js/core/content-loader.js\"></script>\r\n<script src=\"/js/core/card-renderer.js\"></script>\r\n<script src=\"/js/core/effects/header-scroll.js\"></script>\r\n<script src=\"/js/core/effects/mobile-menu.js\"></script>\r\n<script src=\"/js/core/theme-init.js?v=2026-10-05\"></script>\r\n\r\n<!-- i18n / Language Manager -->\r\n<script src=\"/i18n/language-manager.js?v=2026-10-05\"></script>\r\n\r\n<!-- Theme Manager (loads before language-switcher for correct order) -->\r\n<script src=\"/js/theme-manager.js?v=2026-10-05\"></script>\r\n\r\n<!-- Language Switcher UI -->\r\n<script src=\"/i18n/language-switcher.js?v=2026-10-05\"></script>\r\n\r\n<!-- Blog Scripts -->\r\n<script>\r\n// Cache-busting for development\r\n(function() {\r\n    const script = document.createElement('script');\r\n    const cacheBuster = window.location.hostname === 'localhost' ? '?v=' + Date.now() : '?v=2026-10-05';\r\n    script.src = '/js/blog.js' + cacheBuster;\r\n    document.body.appendChild(script);\r\n})();\r\n</script>\r\n\r\n<!-- Theme JS (dynamically loaded) -->\r\n<script id=\"theme-js\" src=\"\"></script>\r\n</body>\r\n</html>\r\n";
  return o;
}
