(function () {
  // 1. Subtle Interactive Particle Constellation Canvas
  const canvas = document.getElementById('heroCanvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  let w = 0, h = 0;
  let mouse = { x: -999, y: -999 };
  const pts = [];

  function resize() {
    if (!canvas) return;
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }

  if (ctx && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
    for (let i = 0; i < 42; i++) {
      pts.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        vx: (Math.random() - 0.5) * 0.45,
        vy: (Math.random() - 0.5) * 0.45,
        r: 1.5 + Math.random() * 1.8
      });
    }
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(118, 125, 242, 0.25)';
        ctx.fill();

        for (let j = i + 1; j < pts.length; j++) {
          const q = pts[j];
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < 130) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(118, 125, 242, ${(1 - d / 130) * 0.14})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        const dm = Math.hypot(p.x - mouse.x, p.y - mouse.y);
        if (dm < 140) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - dm / 140) * 0.25})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // 2. Sticky Navbar Scroll-Morph + Active Section Pill Spy
  const nav = document.getElementById('lpNav');
  const navAnchors = [...document.querySelectorAll('.lp-links a[href^="#"]')];
  const watchedSections = navAnchors
    .map(a => ({ a, sec: document.querySelector(a.getAttribute('href')) }))
    .filter(x => x.sec);

  function syncNavOnScroll() {
    const y = window.scrollY;
    if (nav) nav.classList.toggle('scrolled', y > 36);

    let activeHref = '';
    for (const { a, sec } of watchedSections) {
      const top = sec.offsetTop - 160;
      if (y >= top) activeHref = a.getAttribute('href');
    }
    navAnchors.forEach(a => {
      a.classList.toggle('active-pill', Boolean(activeHref) && a.getAttribute('href') === activeHref);
    });
  }
  window.addEventListener('scroll', syncNavOnScroll, { passive: true });
  syncNavOnScroll();

  // 3. Scroll-Reveal Choreography
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal-up').forEach((el, idx) => {
    el.style.transitionDelay = `${(idx % 4) * 60}ms`;
    io.observe(el);
  });

  // 4. Interactive Mini Live Demo (Multi-Step vs Single-Page)
  const demoShell = document.getElementById('interactiveDemoShell');
  let demoMode = 'multi';
  let demoStep = 0;
  let demoSlot = '10:00 AM';

  function renderInteractiveDemo() {
    if (!demoShell) return;
    const slotsHtml = ['9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM'].map(t => {
      const taken = t === '9:30 AM' || t === '11:00 AM';
      return `<button type="button" class="fc-slot ${taken ? 'booked' : demoSlot === t ? 'selected' : ''}" ${taken ? 'disabled' : `data-demo-slot="${t}"`} style="cursor:${taken ? 'not-allowed' : 'pointer'};background:${taken ? '#f1f5f9' : demoSlot === t ? '' : '#fff'};">${t}</button>`;
    }).join('');

    if (demoMode === 'multi') {
      demoShell.innerHTML = `
        <div class="fc-head">
          <img src="/assets/icons/brand-3d.jpg" alt="" />
          <div><strong>Book with Your Business</strong><span>Multi-Step Wizard Preview</span></div>
          <span class="fc-live-pill">LIVE</span>
        </div>
        <div class="fc-steps">
          <span class="fc-pill ${demoStep === 0 ? 'active' : 'done'}" style="cursor:pointer;" data-dstep="0">1. Contact Info</span>
          <span class="fc-pill ${demoStep === 1 ? 'active' : ''}" style="cursor:pointer;" data-dstep="1">2. Date &amp; Time</span>
        </div>
        ${demoStep === 0 ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">
            <div class="lp-field"><label>First Name *</label><input value="Jordan" readonly /></div>
            <div class="lp-field"><label>Last Name *</label><input value="Lee" readonly /></div>
            <div class="lp-field" style="grid-column:1/-1;"><label>Email *</label><input value="jordan@example.com" readonly /></div>
          </div>
          <div style="display:flex;justify-content:flex-end;">
            <button type="button" class="lp-btn lp-btn-primary" data-dstep="1">Next: Pick Date &amp; Time →</button>
          </div>
        ` : `
          <div class="lp-field" style="margin-bottom:12px;"><label>Date *</label><input type="date" value="2026-12-25" /></div>
          <label style="font-size:12.5px;font-weight:600;color:#334155;display:block;margin-bottom:6px;">Time Slots (taken times automatically grayed out)</label>
          <div class="fc-slots" style="margin-bottom:16px;">${slotsHtml}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <button type="button" class="lp-btn" style="background:#f1f5f9;color:#334155;" data-dstep="0">← Back</button>
            <button type="button" class="lp-btn lp-btn-primary" data-open-auth="register">Try With Your Business →</button>
          </div>
        `}
      `;
    } else {
      demoShell.innerHTML = `
        <div class="fc-head">
          <img src="/assets/icons/forms-3d.jpg" alt="" />
          <div><strong>Book with Your Business</strong><span>Single-Page Form Preview</span></div>
          <span class="fc-live-pill">LIVE</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
          <div class="lp-field"><label>First Name *</label><input value="Jordan" readonly /></div>
          <div class="lp-field"><label>Email *</label><input value="jordan@example.com" readonly /></div>
        </div>
        <label style="font-size:12.5px;font-weight:600;color:#334155;display:block;margin-bottom:6px;">Time Slots</label>
        <div class="fc-slots" style="margin-bottom:14px;">${slotsHtml}</div>
        <button type="button" class="lp-btn lp-btn-primary lp-full" data-open-auth="register">Build Your Own Form →</button>
      `;
    }

    demoShell.querySelectorAll('[data-dstep]').forEach(el => {
      el.addEventListener('click', () => { demoStep = Number(el.dataset.dstep); renderInteractiveDemo(); });
    });
    demoShell.querySelectorAll('[data-demo-slot]').forEach(el => {
      el.addEventListener('click', () => { demoSlot = el.dataset.demoSlot; renderInteractiveDemo(); });
    });
    demoShell.querySelectorAll('[data-open-auth]').forEach(el => {
      el.addEventListener('click', () => openAuthModal(el.dataset.openAuth));
    });
  }

  document.querySelectorAll('[data-demo-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      demoMode = btn.dataset.demoMode;
      demoStep = 0;
      document.querySelectorAll('[data-demo-mode]').forEach(b => b.classList.toggle('active', b === btn));
      renderInteractiveDemo();
    });
  });
  renderInteractiveDemo();

  // 5. Inline Auth Tabs
  function syncTabGroup(mode, tabsSel, gliderId, regId, logId) {
    document.querySelectorAll(tabsSel).forEach(t => {
      t.classList.toggle('active', t.dataset.inlineTab === mode || t.dataset.modalTab === mode);
    });
    document.getElementById(gliderId)?.classList.toggle('right', mode === 'login');
    document.getElementById(regId)?.classList.toggle('hidden', mode !== 'register');
    document.getElementById(logId)?.classList.toggle('hidden', mode !== 'login');
  }

  document.querySelectorAll('[data-inline-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      syncTabGroup(btn.dataset.inlineTab, '[data-inline-tab]', 'inlineGlider', 'inlineRegisterForm', 'inlineLoginForm');
    });
  });

  // 6. Modal Auth
  const modalBackdrop = document.getElementById('authModalBackdrop');
  function openAuthModal(mode = 'register') {
    syncTabGroup(mode, '[data-modal-tab]', 'modalGlider', 'modalRegisterForm', 'modalLoginForm');
    modalBackdrop?.classList.remove('hidden');
  }
  function closeAuthModal() {
    modalBackdrop?.classList.add('hidden');
  }
  document.querySelectorAll('[data-open-auth]').forEach(btn => {
    btn.addEventListener('click', () => openAuthModal(btn.dataset.openAuth));
  });
  document.querySelectorAll('[data-modal-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      syncTabGroup(btn.dataset.modalTab, '[data-modal-tab]', 'modalGlider', 'modalRegisterForm', 'modalLoginForm');
    });
  });
  document.getElementById('authModalClose')?.addEventListener('click', closeAuthModal);
  modalBackdrop?.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeAuthModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAuthModal(); });

  // 7. Wire Real Register & Login Form Submissions
  function bindAuthForm(formId, endpoint, msgKey) {
    const form = document.getElementById(formId);
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msgEl = form.querySelector(`[data-msg="${msgKey}"]`);
      const btn = form.querySelector('button[type="submit"]');
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = endpoint.includes('register') ? 'Creating account…' : 'Signing in…';
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'lp-auth-msg'; }

      const fd = new FormData(form);
      const payload = {};
      fd.forEach((v, k) => { payload[k] = v; });

      const apiBase = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? ''
        : 'https://letmebook-api.onrender.com';

      try {
        const res = await fetch(`${apiBase}${endpoint}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Authentication failed.');
        if (msgEl) {
          msgEl.className = 'lp-auth-msg ok';
          msgEl.textContent = 'Success! Opening LetMEBook Studio…';
        }
        setTimeout(() => { window.location.href = data.redirect || '/app'; }, 450);
      } catch (err) {
        if (msgEl) { msgEl.className = 'lp-auth-msg err'; msgEl.textContent = err.message; }
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  }

  bindAuthForm('inlineRegisterForm', '/api/auth/register', 'register');
  bindAuthForm('inlineLoginForm', '/api/auth/login', 'login');
  bindAuthForm('modalRegisterForm', '/api/auth/register', 'm-register');
  bindAuthForm('modalLoginForm', '/api/auth/login', 'm-login');

  // Auto-open modal if URL hash is #login or #register
  if (window.location.hash === '#login') openAuthModal('login');
  if (window.location.hash === '#register') openAuthModal('register');
})();
