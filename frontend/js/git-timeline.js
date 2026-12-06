/**
 * GitTimeline - Horizontal git-style career visualization
 *
 * Renders career history as a git graph with:
 * - Main trunk (horizontal timeline) at the bottom
 * - Branches for each job/project (up, horizontal, merge back down)
 * - Commits on branches
 * - CDK-style overlay popups for details
 */
const GitTimeline = (() => {
    // ═══════════════════════════════════════════════════════════════
    // STATE
    // ═══════════════════════════════════════════════════════════════
    let data = null;
    let overlay = null;
    let activeCommit = null;
    let scrollContainer = null;
    // Guards listeners attached to persistent objects (window/document/the
    // scroll container). render() re-runs on every resize, so without this
    // flag those listeners would stack on each render — and because the
    // resize handler itself calls render(), the count would compound on
    // every resize until the tab runs out of memory and reloads.
    let globalListenersBound = false;

    // ═══════════════════════════════════════════════════════════════
    // CONFIGURATION
    // ═══════════════════════════════════════════════════════════════
    const CONFIG = {
        // Dimensions (yearWidth calculated dynamically to fit viewport)
        yearWidth: 130,          // Default, will be recalculated
        laneHeight: 50,          // Height per branch lane (compact)
        trunkPadding: 40,        // Padding below trunk for year axis
        padding: { left: 20, right: 0},  // Minimal padding for full-width

        // Node sizes
        commitRadius: 8,
        trunkNodeRadius: 10,

        // Branch curves
        curveRadius: 20,
        lineWidth: 3,

        // Fallback colors by type, used only when the active theme leaves
        // the matching --git-<type>-color custom property undefined
        // (see themeColor()). Commit markers and the mobile list take their
        // color from their .git-commit-<type> / .mobile-commit-<type> class.
        colors: {
            work: '#33ff00',
            project: '#ff6b6b',
            education: '#4ecdc4',
            trunk: 'rgba(255, 255, 255, 0.3)'
        }
    };

    /**
     * Extra class for a branch that wears its own brand colours whatever the
     * theme (git-history.json "brand": "alcoria" -> "git-brand-alcoria").
     * Styled in css/timeline.css.
     */
    function brandClass(branch) {
        return branch.brand && /^[a-z0-9-]+$/.test(branch.brand) ? ` git-brand-${branch.brand}` : '';
    }

    /**
     * Color of a branch type ('work', 'project', 'education', 'trunk') in the
     * active theme: its --git-<type>-color custom property, else CONFIG.colors.
     */
    function themeColor(type) {
        const value = getComputedStyle(document.body).getPropertyValue(`--git-${type}-color`).trim();
        return value || CONFIG.colors[type] || CONFIG.colors.work;
    }

    /**
     * Calculate yearWidth dynamically to fit timeline in viewport
     */
    function calculateYearWidth() {
        const viewport = document.querySelector('.git-timeline-viewport');
        if (!viewport || !data) return CONFIG.yearWidth;

        const availableWidth = viewport.clientWidth;
        const startYear = data.config?.startYear || 2017;
        // Use +2 to match renderSvg (current year + some future buffer)
        const endYear = data.config?.endYear || new Date().getFullYear() + 2;
        // +1 because we need intervals from startYear to endYear inclusive
        const yearCount = endYear - startYear + 1;

        // Calculate width per year to fit everything in viewport
        // Account for left and right padding only
        const totalPadding = CONFIG.padding.left + CONFIG.padding.right;
        const yearWidth = (availableWidth - totalPadding) / yearCount;

        // Pure fit-to-viewport, no minimum floor: the timeline always
        // tiles the available width exactly, so it never overflows and
        // never shows a horizontal scrollbar — at any zoom level. The
        // trade-off is that very small viewports may compress markers,
        // but on desktop (>=1025px, where the horizontal timeline shows)
        // the natural fit stays comfortable.
        return Math.max(yearWidth, 30);
    }

    // ═══════════════════════════════════════════════════════════════
    // DATA LOADING
    // ═══════════════════════════════════════════════════════════════

    /**
     * Load git history data based on current language
     */
    async function loadData() {
        const lang = window.LanguageManager?.currentLang || 'en';
        try {
            const response = await fetch(`/data/${lang}/git-history.json`);
            if (!response.ok) throw new Error('Failed to load git history');
            data = await response.json();
            return data;
        } catch (err) {
            console.error('[GitTimeline] Failed to load data:', err);
            return null;
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // DATE UTILITIES
    // ═══════════════════════════════════════════════════════════════

    /**
     * Parse date string (YYYY-MM or "ongoing") to year decimal
     */
    function parseDate(dateStr) {
        if (!dateStr || dateStr === 'ongoing') return null;
        const [year, month] = dateStr.split('-').map(Number);
        return year + (month - 1) / 12;
    }

    /**
     * Convert year decimal to X position
     */
    function yearToX(year) {
        const startYear = data?.config?.startYear || 2017;
        return CONFIG.padding.left + (year - startYear) * CONFIG.yearWidth;
    }

    /**
     * Check if branch is ongoing
     */
    function isOngoing(branch) {
        return branch.endDate === 'ongoing';
    }

    // ═══════════════════════════════════════════════════════════════
    // LANE ASSIGNMENT
    // ═══════════════════════════════════════════════════════════════

    /**
     * Assign lanes to branches to prevent overlap
     * Reuses lanes when a branch ends before another begins
     * Returns branches with _lane property assigned
     */
    function assignLanes(branches) {
        // Sort by start date
        const sorted = [...branches].sort((a, b) => {
            return parseDate(a.startDate) - parseDate(b.startDate);
        });

        // Lane end times and usage count tracker
        const laneEnds = [];
        const laneUsageCount = []; // Track how many times each lane has been used
        const endYear = data?.config?.endYear || new Date().getFullYear() + 1;

        sorted.forEach(branch => {
            const start = parseDate(branch.startDate);
            const end = isOngoing(branch) ? endYear + 1 : parseDate(branch.endDate);

            // Find first available lane (reuse if previous branch ended)
            let lane = -1;
            for (let i = 0; i < laneEnds.length; i++) {
                if (laneEnds[i] < start) {
                    lane = i;
                    break;
                }
            }

            // Create new lane if needed
            if (lane === -1) {
                lane = laneEnds.length;
                laneEnds.push(0);
                laneUsageCount.push(0);
            }

            laneEnds[lane] = end;
            branch._lane = lane;
            branch._lanePosition = laneUsageCount[lane]; // 0, 1, 2... for alternating positions
            laneUsageCount[lane]++;
            branch._startX = yearToX(start);
            branch._endX = isOngoing(branch) ? null : yearToX(end);
        });

        return { branches: sorted, laneCount: laneEnds.length };
    }

    // ═══════════════════════════════════════════════════════════════
    // SVG RENDERING
    // ═══════════════════════════════════════════════════════════════

    /**
     * Create SVG element with attributes
     */
    function createSvgElement(tag, attrs = {}) {
        const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
        Object.entries(attrs).forEach(([key, value]) => {
            el.setAttribute(key, value);
        });
        return el;
    }

    /**
     * Generate branch path with smooth S-curve bezier transitions
     * Uses cubic bezier (C command) for smoother curves than quadratic (Q)
     * Branches go UP from trunk, then merge back DOWN
     */
    function createBranchPath(branch, laneY, trunkY, totalWidth) {
        const startX = branch._startX;
        const r = CONFIG.curveRadius;
        const ongoing = isOngoing(branch);
        const endX = ongoing ? totalWidth - CONFIG.padding.right : branch._endX;

        // Calculate vertical distance for smooth S-curve (laneY is above trunkY)
        const verticalDist = trunkY - laneY;
        const curveControl = Math.min(r * 1.5, verticalDist * 0.4);

        let path = '';

        // Start: S-curve from trunk UP to lane
        path += `M ${startX} ${trunkY}`;
        // Cubic bezier: C x1 y1, x2 y2, x y
        // Control point 1: straight up from start
        // Control point 2: from end point, going down
        path += ` C ${startX} ${trunkY - curveControl}, ${startX + r} ${laneY + curveControl}, ${startX + r} ${laneY}`;

        // Horizontal line along lane
        if (ongoing) {
            // Ongoing: go to the end
            path += ` L ${endX} ${laneY}`;
        } else {
            // Completed: go to merge point
            path += ` L ${endX - r} ${laneY}`;

            // S-curve from lane back DOWN to trunk
            path += ` C ${endX - r} ${laneY + curveControl}, ${endX} ${trunkY - curveControl}, ${endX} ${trunkY}`;
        }

        return path;
    }

    /**
     * Render the complete SVG graph
     * Trunk is at the bottom, branches go UP
     */
    function renderSvg(container, branches, laneCount) {
        const startYear = data?.config?.startYear || 2017;
        const endYear = data?.config?.endYear || new Date().getFullYear() + 2;
        const totalWidth = CONFIG.padding.left + CONFIG.padding.right +
                          (endYear - startYear + 1) * CONFIG.yearWidth;

        // Calculate total height: lanes at top, trunk at bottom
        const lanesHeight = (laneCount + 1) * CONFIG.laneHeight;
        const totalHeight = lanesHeight + CONFIG.trunkPadding;

        // Trunk Y is at the bottom (after all lanes)
        const trunkY = lanesHeight;

        // Create SVG
        const svg = createSvgElement('svg', {
            class: 'git-timeline-svg',
            width: totalWidth,
            height: totalHeight,
            viewBox: `0 0 ${totalWidth} ${totalHeight}`
        });

        // Defs for glow filter
        const defs = createSvgElement('defs');
        defs.innerHTML = `
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3" result="blur"/>
                <feMerge>
                    <feMergeNode in="blur"/>
                    <feMergeNode in="SourceGraphic"/>
                </feMerge>
            </filter>
        `;
        svg.appendChild(defs);

        // Main trunk line (at the bottom)
        const trunk = createSvgElement('line', {
            class: 'git-trunk',
            x1: CONFIG.padding.left - 30,
            y1: trunkY,
            x2: totalWidth - CONFIG.padding.right + 30,
            y2: trunkY,
            stroke: themeColor('trunk'),
            'stroke-width': CONFIG.lineWidth,
            'stroke-linecap': 'round'
        });
        svg.appendChild(trunk);

        // Draw branches (reverse order for z-index)
        // laneY goes UP from trunk (smaller Y values)
        [...branches].reverse().forEach(branch => {
            const laneY = trunkY - (branch._lane + 1) * CONFIG.laneHeight;
            const color = themeColor(branch.type);
            const ongoing = isOngoing(branch);

            // Branch path (now passes trunkY)
            const pathD = createBranchPath(branch, laneY, trunkY, totalWidth);
            const path = createSvgElement('path', {
                class: `git-branch git-branch-${branch.type}${brandClass(branch)}`,
                d: pathD,
                stroke: color,
                'stroke-width': CONFIG.lineWidth,
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
                fill: 'none'
            });
            svg.appendChild(path);

            // Start node on trunk
            const startNode = createSvgElement('circle', {
                class: `git-node git-node-${branch.type}${brandClass(branch)}`,
                cx: branch._startX,
                cy: trunkY,
                r: CONFIG.trunkNodeRadius,
                fill: color,
                filter: 'url(#glow)'
            });
            svg.appendChild(startNode);

            // End node: on trunk if merged, on lane if ongoing
            if (ongoing) {
                const endX = totalWidth - CONFIG.padding.right;
                const endNode = createSvgElement('circle', {
                    class: `git-node git-node-ongoing git-node-${branch.type}${brandClass(branch)}`,
                    cx: endX,
                    cy: laneY,
                    r: CONFIG.commitRadius,
                    fill: color
                });
                svg.appendChild(endNode);
            } else {
                const endNode = createSvgElement('circle', {
                    class: `git-node git-node-${branch.type}${brandClass(branch)}`,
                    cx: branch._endX,
                    cy: trunkY,
                    r: CONFIG.trunkNodeRadius,
                    fill: color,
                    filter: 'url(#glow)'
                });
                svg.appendChild(endNode);
            }
        });

        // Brand branches draw on top, so their nodes are not hidden under a
        // branch that ends the same month (CBA ends as Alcoria starts).
        svg.querySelectorAll('[class*="git-brand-"]').forEach(el => svg.appendChild(el));

        container.appendChild(svg);
        // Store trunkY for use by commit cards
        container.dataset.trunkY = trunkY;
        return { totalWidth, totalHeight, trunkY };
    }

    // ═══════════════════════════════════════════════════════════════
    // COMMIT MARKERS (HTML)
    // ═══════════════════════════════════════════════════════════════

    /**
     * Render compact commit markers for each branch
     * Shows only hash + title pill to prevent overlap
     * Full details appear in overlay on hover (in fixed corner position)
     * Branches are now ABOVE the trunk
     */
    function renderCommitCards(container, branches, totalWidth, trunkY) {
        // Natural X position of a commit (its true date on the timeline).
        function commitXFor(branch, commit, idx) {
            if (idx === 0) return branch._startX + CONFIG.curveRadius + 10;
            const commitDate = parseDate(commit.date);
            if (commitDate != null) return yearToX(commitDate);
            return branch._startX + CONFIG.curveRadius + 10 + (idx * 220);
        }

        // Minimum horizontal gap between adjacent markers on the same branch
        // (in px). When two commits would visually collide at their natural
        // dates, the later one is nudged right just enough to clear the prev.
        const MARKER_GAP = 8;

        // Collect every marker PER LANE (two different branches can share a
        // lane) and resolve label collisions after the loop with a two-pass
        // sweep, so late markers can also push earlier ones left instead of
        // burying them when the right edge clamp kicks in.
        const laneMarkers = new Map();

        branches.forEach(branch => {
            // laneY is above the trunk (smaller Y value)
            const laneY = trunkY - (branch._lane + 1) * CONFIG.laneHeight;
            const ongoing = isOngoing(branch);

            branch.commits.forEach((commit, idx) => {
                let commitX = commitXFor(branch, commit, idx);

                const marker = document.createElement('div');
                marker.className = `git-commit-marker git-commit-${branch.type}${brandClass(branch)} ${ongoing ? 'ongoing' : ''}`;
                marker.dataset.branchId = branch.id;
                // Reachable and operable from the keyboard (see setupEvents())
                marker.tabIndex = 0;
                marker.setAttribute('role', 'button');
                marker.setAttribute('aria-expanded', 'false');
                //Do not show hash for the first one
                //marker.dataset.commitHash = commit.hash;
                // All markers sit centered on the branch line — keeping them
                // on a single horizontal line. If two commits are too close
                // horizontally, the second one shifts right (see below) so
                // they sit side-by-side instead of stacking vertically.
                marker.style.left = `${commitX}px`;
                marker.style.top = `${laneY - 14}px`;
                // No inline --branch-color: the .git-commit-<type> class maps
                // it to the theme's --git-<type>-color (css/timeline.css).

                // Format date range — commit-level override (commit.details.dateRange)
                // wins, so a sub-mission with bounded dates (e.g. "Apr 2026 → Sept 2026")
                // can override its parent branch's open-ended "2024 - Present".
                let dateRange;
                if (commit.details.dateRange) {
                    dateRange = commit.details.dateRange;
                } else {
                    const startYear = branch.startDate.split('-')[0];
                    const endYear = ongoing ? 'Present' : branch.endDate.split('-')[0];
                    dateRange = `${startYear} - ${endYear}`;
                }

                // Compact marker label, in priority order:
                // 1. commit.details.markerLabel (per-commit override, e.g. "Skoolbook")
                // 2. branch.name (for single-commit branches: "Ride My Park")
                // 3. commit.details.title (final fallback)
                // The full title always shows in the hover overlay for context.
                let displayTitle;
                if (commit.details.markerLabel) {
                    displayTitle = commit.details.markerLabel;
                } else if (branch.type === 'project') {
                    displayTitle = branch.name;
                } else {
                    displayTitle = commit.details.title;
                }

                marker.innerHTML = `
                    <!-- Do not show for first one <span class="marker-hash">${commit.hash.substring(0, 7)}</span>-->
                    <span class="marker-title">${displayTitle}</span>
                    ${ongoing ? '<span class="marker-badge" aria-hidden="true"></span>' : ''}
                `;

                // Store data for overlay
                marker.dataset.title = commit.details.title;
                marker.dataset.company = commit.details.company;
                marker.dataset.location = commit.details.location;
                marker.dataset.description = commit.details.description;
                marker.dataset.tags = JSON.stringify(commit.details.tags);
                marker.dataset.dateRange = dateRange;
                //Do not show hash for the first one
                //marker.dataset.hash = commit.hash;

                container.appendChild(marker);

                // Register for the per-lane collision sweep below (width is
                // only known once the marker is in the DOM).
                if (!laneMarkers.has(branch._lane)) laneMarkers.set(branch._lane, []);
                laneMarkers.get(branch._lane).push({ marker, x: commitX, w: marker.offsetWidth });
            });
        });

        // Two-pass label placement per lane (no vertical stacking — Tom
        // prefers single-line lanes):
        // 1. forward: nudge overlapping labels right just enough to clear;
        // 2. clamp to the timeline's right edge (a label past it would create
        //    a horizontal scrollbar) and sweep backward so a clamped label
        //    pushes its predecessors LEFT instead of rendering on top of them.
        laneMarkers.forEach(items => {
            items.sort((a, b) => a.x - b.x);
            for (let i = 1; i < items.length; i++) {
                const minX = items[i - 1].x + items[i - 1].w + MARKER_GAP;
                if (items[i].x < minX) items[i].x = minX;
            }
            const last = items[items.length - 1];
            last.x = Math.max(0, Math.min(last.x, totalWidth - last.w));
            for (let i = items.length - 2; i >= 0; i--) {
                const maxX = items[i + 1].x - items[i].w - MARKER_GAP;
                if (items[i].x > maxX) items[i].x = Math.max(0, maxX);
            }
            items.forEach(it => { it.marker.style.left = `${it.x}px`; });
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // YEAR AXIS
    // ═══════════════════════════════════════════════════════════════

    /**
     * Render year markers (now at the bottom, ticks point up)
     */
    function renderYearAxis(container, totalWidth) {
        const startYear = data?.config?.startYear || 2017;
        const endYear = data?.config?.endYear || new Date().getFullYear() + 1;
        const currentYear = new Date().getFullYear();

        const axis = document.createElement('div');
        axis.className = 'git-timeline-axis';
        axis.style.width = `${totalWidth}px`;

        for (let year = startYear; year <= endYear; year++) {
            const x = yearToX(year);
            const isCurrent = year === currentYear;
            const isFuture = year > currentYear;

            const marker = document.createElement('div');
            marker.className = `git-year-marker ${isCurrent ? 'current' : ''} ${isFuture ? 'future' : ''}`;
            marker.style.left = `${x}px`;
            // Tick now comes BEFORE label (tick points up to trunk)
            marker.innerHTML = `
                <div class="git-year-tick"></div>
                <span class="git-year-label">${year}</span>
            `;
            axis.appendChild(marker);
        }

        // NOW marker (positioned above the axis)
        const nowX = yearToX(currentYear) + (CONFIG.yearWidth * (new Date().getMonth() / 12));
        const nowMarker = document.createElement('div');
        nowMarker.className = 'git-now-marker';
        nowMarker.style.left = `${nowX}px`;
        nowMarker.innerHTML = '<span>NOW</span>';
        axis.appendChild(nowMarker);

        container.appendChild(axis);
    }

    // ═══════════════════════════════════════════════════════════════
    // CDK-STYLE OVERLAY
    // ═══════════════════════════════════════════════════════════════

    /**
     * Create overlay element (appended to timeline section for proper positioning)
     */
    function createOverlay() {
        if (overlay) overlay.remove();
        activeCommit = null; // its marker went away with the previous render

        overlay = document.createElement('div');
        overlay.className = 'git-timeline-overlay';
        overlay.innerHTML = `
            <div class="overlay-content">
                <div class="overlay-header">
                    <span class="overlay-hash"></span>
                    <span class="overlay-date"></span>
                </div>
                <h4 class="overlay-title"></h4>
                <div class="overlay-meta">
                    <span class="overlay-company"></span>
                    <span class="overlay-location"></span>
                </div>
                <p class="overlay-description"></p>
                <div class="overlay-tags"></div>
            </div>
        `;
        // Append to timeline section for relative positioning below header
        const section = document.getElementById('timeline');
        if (section) {
            section.appendChild(overlay);
        } else {
            document.body.appendChild(overlay);
        }
    }

    /**
     * Show overlay for a commit marker
     * Positions in a corner of the section, away from the marker it describes
     */
    function showOverlay(card) {
        if (!overlay) createOverlay();

        // Populate content ('' not "undefined" when the hash is unset, so the
        // header's :empty slot can collapse)
        overlay.querySelector('.overlay-hash').textContent = card.dataset.hash || '';
        overlay.querySelector('.overlay-date').textContent = card.dataset.dateRange;
        overlay.querySelector('.overlay-title').textContent = card.dataset.title;
        overlay.querySelector('.overlay-company').textContent = card.dataset.company;
        overlay.querySelector('.overlay-location').textContent = card.dataset.location;
        overlay.querySelector('.overlay-description').textContent = card.dataset.description;

        const tags = JSON.parse(card.dataset.tags || '[]');
        overlay.querySelector('.overlay-tags').innerHTML =
            tags.map(t => `<span class="overlay-tag">${t}</span>`).join('');

        // Get branch type for styling. Explicit alternation: /git-commit-(\w+)/
        // matched the base class "git-commit-marker" first, so the type-accent
        // border rules (.git-overlay-work/project/education) never applied.
        const branchType = card.className.match(/git-commit-(work|project|education)/)?.[1] || 'work';

        // Corner position set by the theme CSS (top-left of the section)
        const brand = card.className.match(/git-brand-[a-z0-9-]+/)?.[0];
        overlay.className = `git-timeline-overlay active git-overlay-${branchType} fixed-corner${brand ? ' ' + brand : ''}`;
        placeOverlay(card);

        if (activeCommit && activeCommit !== card) activeCommit.setAttribute('aria-expanded', 'false');
        card.setAttribute('aria-expanded', 'true');
        activeCommit = card;
    }

    /**
     * Keep the marker being read visible: when the theme's corner placement
     * would cover it, mirror the panel to the section's right edge (same
     * gutter). Offsets, not getBoundingClientRect(), for the panel itself so
     * its entry translate doesn't skew the measure.
     */
    function placeOverlay(card) {
        overlay.style.left = '';
        const host = overlay.offsetParent;
        if (!host) return; // overlay not displayed (mobile)

        const hostRect = host.getBoundingClientRect();
        const m = card.getBoundingClientRect();
        const width = overlay.offsetWidth;
        const top = hostRect.top + host.clientTop + overlay.offsetTop;
        const bottom = top + overlay.offsetHeight;
        const gutter = overlay.offsetLeft;
        const mirrored = host.clientWidth - gutter - width;
        const covers = left => {
            const x = hostRect.left + host.clientLeft + left;
            return x < m.right && x + width > m.left && top < m.bottom && bottom > m.top;
        };

        if (covers(gutter) && !covers(mirrored)) {
            overlay.style.left = `${mirrored}px`;
        }
    }

    /**
     * Hide overlay
     */
    function hideOverlay() {
        if (overlay) {
            overlay.classList.remove('active');
        }
        activeCommit?.setAttribute('aria-expanded', 'false');
        activeCommit = null;
    }

    /**
     * Click / tap / Enter / Space on a marker: open it, or close it when it
     * is the one already shown.
     */
    function toggleOverlay(marker) {
        if (activeCommit === marker && overlay?.classList.contains('active')) {
            hideOverlay();
        } else {
            showOverlay(marker);
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // EVENT HANDLING
    // ═══════════════════════════════════════════════════════════════

    /**
     * Set up per-render event listeners.
     *
     * These bind to nodes that render() recreates every time (the commit
     * markers and the overlay), so re-binding here is correct: the previous
     * nodes are discarded with the old innerHTML and their listeners are
     * garbage-collected along with them. Listeners on persistent objects
     * (window/document/scroll container) must NOT live here — see
     * setupGlobalListeners().
     */
    function setupEvents() {
        // Commit marker hover/click.
        // Hover-to-preview is for a real mouse only (pointerType 'mouse').
        // A tap on a touch screen also fires the compatibility mouseenter
        // before its click: with mouseenter listeners that opened the overlay
        // and the click right after toggled it shut, so on a touch device
        // with the desktop layout (iPad landscape) it only flashed. Touch and
        // pen now go through the click toggle alone: tap opens, tap again
        // closes.
        document.querySelectorAll('.git-commit-marker').forEach(marker => {
            marker.addEventListener('pointerenter', (e) => {
                if (e.pointerType === 'mouse') showOverlay(marker);
            });
            marker.addEventListener('pointerleave', (e) => {
                if (e.pointerType === 'mouse' && !overlay?.contains(e.relatedTarget)) {
                    hideOverlay();
                }
            });
            marker.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleOverlay(marker);
            });
            marker.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault(); // Space would scroll the page
                    toggleOverlay(marker);
                }
            });
        });

        // Overlay hover (overlay is recreated by createOverlay() each render,
        // and the old one is removed, so this does not accumulate)
        if (overlay) {
            overlay.addEventListener('pointerleave', (e) => {
                if (e.pointerType === 'mouse') hideOverlay();
            });
        }

        // Listeners on window/document/scroll container — bound exactly once
        setupGlobalListeners();
    }

    /**
     * Set up listeners on persistent objects (window, document, the scroll
     * container). These survive re-renders, so they are bound a single time.
     * Binding them per render() would stack duplicates and, via the resize
     * handler that re-invokes render(), compound on every resize — the memory
     * leak that made the page lag and eventually reload.
     */
    function setupGlobalListeners() {
        if (globalListenersBound) return;
        globalListenersBound = true;

        // Click outside → hide overlay
        const isOutside = (target) =>
            !target.closest?.('.git-commit-marker') && !target.closest?.('.git-timeline-overlay');
        document.addEventListener('click', (e) => {
            if (isOutside(e.target)) hideOverlay();
        });
        // Tap outside → hide overlay. iOS Safari does not fire click on a tap
        // over a non-interactive element, so the click listener above can
        // miss it. pointerup only ends a tap: a scroll gesture ends in
        // pointercancel, so scrolling the page leaves the overlay open.
        document.addEventListener('pointerup', (e) => {
            if (e.pointerType !== 'mouse' && isOutside(e.target)) hideOverlay();
        });

        // Escape → hide overlay
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && activeCommit) hideOverlay();
        });

        // Update overlay position on scroll (reads the module-scoped
        // scrollContainer / overlay / activeCommit at event time)
        scrollContainer?.addEventListener('scroll', () => {
            if (activeCommit && overlay?.classList.contains('active')) {
                showOverlay(activeCommit);
            }
        });

        // Scroll-jacking for horizontal scroll + resize re-render
        setupScrollJacking();
    }

    /**
     * Horizontal scroll-jacking when timeline is in view
     * Only active if content exceeds viewport width
     */
    function setupScrollJacking() {
        const section = document.getElementById('timeline');
        const viewport = document.querySelector('.git-timeline-viewport');

        if (!section || !scrollContainer || !viewport) return;

        window.addEventListener('wheel', (e) => {
            const maxScroll = scrollContainer.scrollWidth - scrollContainer.clientWidth;

            // Skip scroll-jacking if content fits in viewport (no horizontal scroll needed)
            if (maxScroll <= 1) return;

            const rect = viewport.getBoundingClientRect();
            const vh = window.innerHeight;

            // Active when viewport is in view
            const inView = rect.top <= vh * 0.3 && rect.bottom > vh * 0.2;

            if (!inView) {
                section.classList.remove('scroll-locked');
                return;
            }

            const currentScroll = scrollContainer.scrollLeft;
            const scrollingRight = e.deltaY > 0;
            const scrollingLeft = e.deltaY < 0;
            const atStart = currentScroll <= 0;
            const atEnd = currentScroll >= maxScroll - 1;

            if ((atStart && scrollingLeft) || (atEnd && scrollingRight)) {
                section.classList.remove('scroll-locked');
                return;
            }

            e.preventDefault();
            section.classList.add('scroll-locked');
            scrollContainer.scrollLeft += e.deltaY * 1.5;
        }, { passive: false });

        // Re-render on resize to recalculate yearWidth. Width only: the layout
        // does not depend on the height, and touch browsers fire height-only
        // resizes when their toolbars slide on scroll — re-rendering then
        // would close an overlay the user just opened.
        let resizeTimeout;
        let lastWidth = window.innerWidth;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimeout);
            resizeTimeout = setTimeout(() => {
                if (window.innerWidth === lastWidth) return;
                lastWidth = window.innerWidth;
                if (data) render();
            }, 250);
        });
    }

    // ═══════════════════════════════════════════════════════════════
    // MOBILE TIMELINE
    // ═══════════════════════════════════════════════════════════════

    /**
     * Render mobile vertical timeline
     */
    function renderMobileTimeline() {
        // Create or get mobile container
        let mobileContainer = document.querySelector('.git-timeline-mobile');
        if (!mobileContainer) {
            mobileContainer = document.createElement('div');
            mobileContainer.className = 'git-timeline-mobile';
            const section = document.getElementById('timeline');
            const viewport = section?.querySelector('.git-timeline-viewport');
            if (viewport) {
                viewport.after(mobileContainer);
            }
        }

        // Sort branches by start date (most recent first for mobile)
        const sortedBranches = [...data.branches].sort((a, b) => {
            return parseDate(b.startDate) - parseDate(a.startDate);
        });

        const timeline = document.createElement('div');
        timeline.className = 'mobile-timeline';

        sortedBranches.forEach(branch => {
            const ongoing = isOngoing(branch);

            branch.commits.forEach(commit => {
                const startYear = branch.startDate.split('-')[0];
                const endYear = ongoing ? 'Present' : branch.endDate.split('-')[0];
                const dateRange = `${startYear} - ${endYear}`;

                // Format title (mirror desktop logic):
                // markerLabel > branch.name (for projects) > details.title
                let displayTitle;
                if (commit.details.markerLabel) {
                    displayTitle = commit.details.markerLabel;
                } else if (branch.type === 'project') {
                    displayTitle = branch.name;
                } else {
                    displayTitle = commit.details.title;
                }

                const commitEl = document.createElement('div');
                commitEl.className = `mobile-commit mobile-commit-${branch.type}${brandClass(branch)}`;

                commitEl.innerHTML = `
                    <div class="mobile-commit-card">
                        <div class="mobile-commit-header">
                            <span class="mobile-commit-title">${displayTitle}</span>
                            <span class="mobile-commit-date">${dateRange}</span>
                            ${ongoing ? '<span class="mobile-commit-badge" aria-hidden="true"></span>' : ''}
                            <span class="mobile-commit-chevron">›</span>
                        </div>
                        <div class="mobile-commit-details">
                            <div class="mobile-commit-company">${commit.details.company}</div>
                            <div class="mobile-commit-location">${commit.details.location}</div>
                            <p class="mobile-commit-description">${commit.details.description}</p>
                            <div class="mobile-commit-tags">
                                ${commit.details.tags.map(tag => `<span class="mobile-commit-tag">${tag}</span>`).join('')}
                            </div>
                        </div>
                    </div>
                `;

                // Click to expand
                const card = commitEl.querySelector('.mobile-commit-card');
                card.addEventListener('click', () => {
                    // Close other expanded cards
                    document.querySelectorAll('.mobile-commit.expanded').forEach(el => {
                        if (el !== commitEl) el.classList.remove('expanded');
                    });
                    // Toggle this card
                    commitEl.classList.toggle('expanded');
                });

                timeline.appendChild(commitEl);
            });
        });

        mobileContainer.innerHTML = '';
        mobileContainer.appendChild(timeline);
    }

    // ═══════════════════════════════════════════════════════════════
    // MAIN RENDER
    // ═══════════════════════════════════════════════════════════════

    /**
     * Render the complete timeline
     */
    function render() {
        const lanesContainer = document.getElementById('git-timeline-lanes');
        const axisContainer = document.getElementById('git-timeline-axis');
        scrollContainer = document.querySelector('.git-timeline-scroll');

        if (!lanesContainer || !axisContainer || !data) {
            console.error('[GitTimeline] Missing containers or data');
            return;
        }

        // Calculate yearWidth to fit viewport (no horizontal scroll)
        CONFIG.yearWidth = calculateYearWidth();

        // Clear containers
        lanesContainer.innerHTML = '';
        axisContainer.innerHTML = '';

        // Process branches
        const { branches, laneCount } = assignLanes(data.branches);

        // Render SVG graph first to get dimensions and trunkY
        const { totalWidth, totalHeight, trunkY } = renderSvg(lanesContainer, branches, laneCount);

        // Set container size. Width must be explicit so absolute markers
        // beyond the viewport contribute to scrollWidth (auto-scroll right).
        lanesContainer.style.height = `${totalHeight}px`;
        lanesContainer.style.width = `${totalWidth}px`;

        // Render commit cards (with trunkY for positioning)
        renderCommitCards(lanesContainer, branches, totalWidth, trunkY);

        // Render year axis (now at the bottom)
        renderYearAxis(axisContainer, totalWidth);

        // Render mobile timeline
        renderMobileTimeline();

        // Update subtitle
        const subtitle = document.querySelector('.git-timeline-subtitle');
        if (subtitle && data.config?.subtitle) {
            subtitle.textContent = data.config.subtitle;
        }

        // Create overlay and setup events (desktop only)
        createOverlay();
        setupEvents();

        // Auto-scroll horizontally to the right so the latest events are
        // visible by default. Older events stay accessible by scrolling left.
        // Wait one frame for layout to settle before reading scrollWidth.
        requestAnimationFrame(() => {
            if (scrollContainer) {
                scrollContainer.scrollLeft = scrollContainer.scrollWidth;
            }
        });

        console.log('%c[GitTimeline] Rendered', 'color: #33ff00');
    }

    // ═══════════════════════════════════════════════════════════════
    // PUBLIC API
    // ═══════════════════════════════════════════════════════════════

    /**
     * Initialize the timeline
     */
    async function init() {
        console.log('%c[GitTimeline] Initializing...', 'color: #ffb000');

        const loaded = await loadData();
        if (!loaded) {
            console.error('[GitTimeline] No data loaded');
            return;
        }

        render();
        console.log('%c[GitTimeline] Ready', 'color: #33ff00');
    }

    /**
     * Refresh (reload data and re-render)
     */
    async function refresh() {
        await loadData();
        render();
    }

    return { init, refresh, render };
})();

// Export to window
window.GitTimeline = GitTimeline;
