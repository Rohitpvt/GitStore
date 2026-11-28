// Mechanical reveals, 30ms cyber text scramble, mobile nav, and subtle particle grains
// Respects prefers-reduced-motion automatically.

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_#";

export function initScrambleEffects() {
  if (REDUCED_MOTION) return;
  document.querySelectorAll("[data-scramble]").forEach((el) => {
    const original = el.dataset.scrambleText || el.textContent;
    el.dataset.scrambleText = original;
    let timer = null;

    el.addEventListener("mouseenter", () => {
      if (timer) clearInterval(timer);
      let iteration = 0;
      timer = setInterval(() => {
        el.textContent = original
          .split("")
          .map((ch, idx) => {
            if (ch === " ") return " ";
            if (idx < iteration) return original[idx];
            return SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
          })
          .join("");
        iteration += 1 / 2;
        if (iteration >= original.length) {
          clearInterval(timer);
          el.textContent = original;
        }
      }, 30);
    });
  });
}

export function initHeroSplitReveal() {
  const heroTitle = document.querySelector("[data-split-reveal]");
  if (!heroTitle) return;

  if (REDUCED_MOTION) {
    heroTitle.classList.add("is-revealed");
    return;
  }

  const lines = heroTitle.innerHTML.split(/<br\s*\/?>/i);
  let charIndex = 0;
  heroTitle.innerHTML = lines
    .map((line) => {
      const words = line.trim().split(/\s+/);
      const wordHtml = words
        .map((word) => {
          const chars = [...word]
            .map((ch) => {
              const delay = charIndex++ * 22;
              return `<span class="split-char" style="transition-delay:${delay}ms">${ch}</span>`;
            })
            .join("");
          return `<span class="split-word">${chars}</span>`;
        })
        .join(" ");
      return `<span class="split-line">${wordHtml}</span>`;
    })
    .join("");

  requestAnimationFrame(() => {
    requestAnimationFrame(() => heroTitle.classList.add("is-revealed"));
  });
}

export function initParticles() {
  if (REDUCED_MOTION) return;
  const canvas = document.getElementById("grain-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  const particles = Array.from({ length: 34 }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() * 1.4 + 0.4,
    vx: (Math.random() - 0.5) * 0.25,
    vy: -Math.random() * 0.35 - 0.1,
    alpha: Math.random() * 0.35 + 0.1
  }));

  window.addEventListener("resize", () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  function tick() {
    ctx.clearRect(0, 0, width, height);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -5) {
        p.y = height + 5;
        p.x = Math.random() * width;
      }
      if (p.x < -5) p.x = width + 5;
      if (p.x > width + 5) p.x = -5;

      ctx.fillStyle = `rgba(212, 175, 55, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }
  tick();
}

export function initMobileNav() {
  const toggle = document.getElementById("nav-toggle");
  const drawer = document.getElementById("mobile-drawer");
  if (!toggle || !drawer) return;

  toggle.addEventListener("click", () => {
    const open = drawer.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
}

export function initDesignSystem() {
  initHeroSplitReveal();
  initScrambleEffects();
  initParticles();
  initMobileNav();
}
