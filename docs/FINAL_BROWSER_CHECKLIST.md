# Final Browser & Launch Checklist — GitStore

## 1. Visual & Design System
- [ ] Obsidian Dark (`#040405`, `#0a0a0c`) and neon accents (`#00ff66`, `#ff2a6d`, `#05d9e8`) render consistently across all pages.
- [ ] `Syne`, `Space Grotesk`, and `Noto Sans JP` fonts load cleanly without layout shift.
- [ ] `30px` blueprint grid, tech-cut `clip-path` buttons, and corner `+` crosshairs render properly on desktop and mobile.
- [ ] Promo images transition smoothly from grayscale to full color on hover.

## 2. Functional Flows
- [ ] `index.html` and `explore.html` load `data/catalog.json` with **0 Firestore calls**.
- [ ] Search and category/platform filters update results instantly.
- [ ] `product.html?id=...` loads product details and links directly to the verified GitHub Release asset download URL.
- [ ] `login.html` signs in with GitHub OAuth and redirects back cleanly.
- [ ] `submit.html` parses `https://github.com/Rohitpvt/Cocoa-Notch.git`, fetches release assets, and creates a `queued` submission with an incremented `queueNumber`.
- [ ] `dashboard.html` displays the user's submissions and current status.

## 3. Accessibility & Responsiveness
- [ ] Tested on mobile (`375px`), tablet (`768px`), and desktop (`1280px+`) with zero horizontal overflow.
- [ ] Keyboard navigation (`Tab` / `Enter`) shows high-contrast `#05d9e8` focus rings.
- [ ] `prefers-reduced-motion: reduce` disables animations.
- [ ] All icon-only buttons have descriptive `aria-label` attributes.
