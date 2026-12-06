/**
 * Scroll Effects - scroll-triggered reveals (IntersectionObserver + Web Animations)
 */

const ScrollEffects = (() => {
    let initialized = false;

    // Scroll reveals without GSAP: one IntersectionObserver per reveal set and
    // a Web Animation per element, with the timings GSAP used to have
    // (power3.out = easeOutCubic, power2.out = easeOutQuad, delay = index ×
    // stagger, start = "top bottom-=N"). Each animation is created paused on
    // its first frame, so the element waits hidden, and only fills backwards:
    // once played it leaves nothing behind (no inline transform cancelling the
    // themes' hover lift). This drops ~110 KB of GSAP + ScrollTrigger and their
    // per-frame ticker from every page load.
    const EASE = {
        'power3.out': 'cubic-bezier(0.215, 0.61, 0.355, 1)',
        'power2.out': 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
    };
    const anims = new WeakMap();
    const reduceMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // `.fade-in-up` rests at opacity 0 until `.visible`: give it its resting
    // state now (without replaying its CSS transition), the animation covers it.
    function settle(el) {
        if (!el.classList.contains('fade-in-up') || el.classList.contains('visible')) return;
        const prev = el.style.transition;
        el.style.transition = 'none';
        el.classList.add('visible');
        void el.offsetWidth;
        el.style.transition = prev;
    }

    function frame(f) {
        const t = [];
        if (f.x) t.push(`translateX(${f.x}px)`);
        if (f.y) t.push(`translateY(${f.y}px)`);
        if (f.scale !== undefined && f.scale !== 1) t.push(`scale(${f.scale})`);
        return { opacity: f.opacity ?? 1, transform: t.length ? t.join(' ') : 'none' };
    }

    function reveal(selector, opts = {}) {
        const cfg = {
            from: { opacity: 0, y: 50, scale: 0.98 },
            duration: 0.6, ease: 'power3.out', stagger: 0, offset: 100,
            ...opts
        };
        const els = [...document.querySelectorAll(selector)].filter(el => !anims.has(el));
        if (!els.length) return;
        if (reduceMotion() || !Element.prototype.animate || !('IntersectionObserver' in window)) {
            els.forEach(settle);
            return;
        }
        const keyframes = [frame(cfg.from), frame({})];
        const play = el => {
            const a = anims.get(el);
            if (a && a.playState === 'paused') a.play();
        };
        const io = new IntersectionObserver(entries => {
            entries.forEach(e => {
                // In view past the start line, or already scrolled past it.
                if (e.isIntersecting || e.boundingClientRect.top < 0) {
                    io.unobserve(e.target);
                    play(e.target);
                }
            });
        }, { rootMargin: `0px 0px -${cfg.offset}px 0px` });
        els.forEach((el, i) => {
            settle(el);
            const a = el.animate(keyframes, {
                duration: cfg.duration * 1000,
                delay: i * cfg.stagger * 1000,
                easing: EASE[cfg.ease] || cfg.ease,
                fill: 'backwards'
            });
            a.pause();
            a.onfinish = a.oncancel = () => { if (anims.get(el) === a) anims.delete(el); };
            anims.set(el, a);
            io.observe(el);
        });
    }

    // Blip Draw takes over some of these elements and draws them its own way:
    // drop the pending reveal and leave the element in its resting state.
    function release(el) {
        const a = anims.get(el);
        if (a) { anims.delete(el); a.cancel(); }
        settle(el);
    }

    function animateProjectCards() {
        reveal('.project-card', { from: { opacity: 0, y: 50, scale: 0.98 }, duration: 0.6, stagger: 0.05 });
    }

    function animateBlogCards() {
        reveal('.blog-card', { from: { opacity: 0, y: 30, scale: 0.98 }, duration: 0.5, stagger: 0.1 });
    }

    function animateSectionHeaders() {
        reveal('.section-header', { from: { opacity: 0, x: -30 }, duration: 0.5, ease: 'power2.out', offset: 50 });
    }

    function animateInfoCards() {
        reveal('.about-card, .contact-card', { from: { opacity: 0, y: 30 }, duration: 0.7 });
    }

    function initAll() {
        if (initialized) return;
        animateProjectCards();
        animateSectionHeaders();
        animateInfoCards();
        initialized = true;
    }

    // Kept for the themes' boot sequence: the observers need no refresh.
    function initResizeHandler() {}

    // Every same-page #link (nav, menu, CTAs, footer), including ones added
    // later, lands its section through ThemeInit.scrollToSection: the same
    // spot as arriving with that #hash, just below the fixed header.
    let smoothScrollBound = false;

    function initSmoothScroll() {
        if (smoothScrollBound) return;
        smoothScrollBound = true;
        document.addEventListener('click', e => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const link = e.target.closest?.('a[href^="#"]');
            if (!link) return;
            let target = null;
            try { target = document.getElementById(decodeURIComponent(link.getAttribute('href').slice(1))); } catch {}
            if (!target) return;
            e.preventDefault();
            ThemeInit.scrollToSection(target);
        });
    }

    return { initAll, initResizeHandler, initSmoothScroll, animateBlogCards, release };
})();

window.ScrollEffects = ScrollEffects;
