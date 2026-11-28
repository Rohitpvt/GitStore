# Frontend Style Architecture — GitStore

Visual language derived from [brew-coffee-shop-DESIGN.md](./Sample%20Design%20MD/brew-coffee-shop-DESIGN.md) (`https://brew-coffee-shop.aura.build/`), adapted into a high-contrast **Obsidian Neo-Brutalist** software depot.

## 1. Design Tokens (`assets/css/tokens.css`)
- **Colors:**
  - `--bg-primary: #040405`
  - `--bg-secondary: #0a0a0c`
  - `--accent-green: #00ff66` (Verified / System Ready / Published)
  - `--accent-pink: #ff2a6d` (Primary Download & Submit CTAs)
  - `--accent-cyan: #05d9e8` (Focus rings, active filters, links)
  - `--text-primary: #f0f0f0`
  - `--text-muted: #888888`
  - `--glass-border: rgba(255, 255, 255, 0.08)`
- **Typography (Google Fonts):**
  - Display / Hero: `'Syne', sans-serif` (weights 700, 800)
  - Body / UI: `'Space Grotesk', sans-serif` (weights 400, 500, 700)
  - Technical / Vertical Labels: `'Noto Sans JP', sans-serif` (weight 400, `0.75rem`)
- **Spacing & Container:**
  - `--space-xs: 4px`, `--space-sm: 12px`, `--space-md: 24px`, `--space-lg: 48px`, `--space-xl: 80px`
  - `--container-max: 1200px`

## 2. Surfaces, Shapes & Layout
- **30px Blueprint Grid:** Subtle `background-size: 30px 30px` linear-gradient grid on `body`.
- **Glassmorphism:** Cards and fixed header use `background: rgba(10, 10, 12, 0.72); backdrop-filter: blur(16px); border: 1px solid var(--glass-border);`.
- **Tech-Cut Polygons:** Primary buttons and featured cards use 45-degree chamfered `clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px));` instead of large border-radius.
- **Corner Crosshairs:** Reusable `.crosshair-box` utility renders `+` markers at container corners.
- **Image Transitions:** Product promo thumbnails start slightly desaturated (`grayscale(60%)`) and transition to full color on hover.

## 3. Accessibility & Motion
- **Focus States:** `:focus-visible` uses a `2px solid var(--accent-cyan)` outline with `2px` offset.
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` disables reveal animations and transitions.
- **ARIA:** All icon-only terminal buttons include `aria-label`.
