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

  // 4. Interactive Auto-Playing Mini Live Demo (Multi-Step vs Single-Page)
  const demoShell = document.getElementById('interactiveDemoShell');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let demoMode = 'multi';
  let demoStep = 0;
  let demoSlot = '';
  let demoConfirmed = false;
  let demoRunId = 0;
  let demoHasStarted = false;
  let demoTimers = [];

  function clearDemoTimers() {
    demoTimers.forEach(id => clearTimeout(id));
    demoTimers = [];
  }

  function demoSleep(ms, runId) {
    return new Promise(resolve => {
      const id = setTimeout(() => resolve(runId === demoRunId), ms);
      demoTimers.push(id);
    });
  }

  async function typeInto(el, text, runId, speed = 48) {
    if (!el || runId !== demoRunId) return false;
    el.classList.add('is-typing');
    el.value = '';
    for (let i = 1; i <= text.length; i++) {
      el.value = text.slice(0, i);
      const ok = await demoSleep(speed, runId);
      if (!ok) return false;
    }
    el.classList.remove('is-typing');
    return true;
  }

  function renderInteractiveDemo(prefilled = false) {
    if (!demoShell) return;
    const fName = prefilled ? 'Jordan' : '';
    const lName = prefilled ? 'Lee' : '';
    const email = prefilled ? 'jordan@example.com' : '';

    if (demoConfirmed) {
      demoShell.innerHTML = `
        <div class="lp-demo-confirm">
          <div class="lp-demo-check">✓</div>
          <h3 style="margin:0 0 6px;font-size:20px;">Appointment Confirmed!</h3>
          <p style="margin:0 0 12px;font-size:13.5px;color:#64748b;">Ref: <strong>LMB-DEMO</strong> · Dec 25 at <strong>${demoSlot || '10:00 AM'}</strong></p>
          <div style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:10px;background:#ecfdf5;color:#065f46;font-size:12.5px;font-weight:600;">
            Calendar invite (.ics) emailed to jordan@example.com
          </div>
        </div>
      `;
      return;
    }

    const slotsHtml = ['9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM'].map(t => {
      const taken = t === '9:30 AM' || t === '11:00 AM';
      const active = !taken && demoSlot === t;
      return `<button type="button" class="fc-slot ${taken ? 'booked' : active ? 'selected' : ''}" ${taken ? 'disabled' : `data-demo-slot="${t}"`} style="cursor:${taken ? 'not-allowed' : 'pointer'};background:${taken ? '#f1f5f9' : active ? '' : '#fff'};">${t}</button>`;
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
            <div class="lp-field"><label>First Name *</label><input id="demoFirstName" value="${fName}" placeholder="First name" readonly /></div>
            <div class="lp-field"><label>Last Name *</label><input id="demoLastName" value="${lName}" placeholder="Last name" readonly /></div>
            <div class="lp-field" style="grid-column:1/-1;"><label>Email *</label><input id="demoEmail" value="${email}" placeholder="you@example.com" readonly /></div>
          </div>
          <div style="display:flex;justify-content:flex-end;">
            <button type="button" class="lp-btn lp-btn-primary" id="demoNextBtn" data-dstep="1">Next: Pick Date &amp; Time →</button>
          </div>
        ` : `
          <div class="lp-field" style="margin-bottom:12px;"><label>Date *</label><input type="date" value="2026-12-25" /></div>
          <label style="font-size:12.5px;font-weight:600;color:#334155;display:block;margin-bottom:6px;">Time Slots (taken times automatically grayed out)</label>
          <div class="fc-slots" style="margin-bottom:16px;">${slotsHtml}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <button type="button" class="lp-btn" style="background:#f1f5f9;color:#334155;" data-dstep="0">← Back</button>
            <button type="button" class="lp-btn lp-btn-primary" id="demoConfirmBtn">Confirm Appointment ✓</button>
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
          <div class="lp-field"><label>First Name *</label><input id="demoFirstName" value="${fName}" placeholder="First name" readonly /></div>
          <div class="lp-field"><label>Last Name *</label><input id="demoLastName" value="${lName}" placeholder="Last name" readonly /></div>
          <div class="lp-field" style="grid-column:1/-1;"><label>Email *</label><input id="demoEmail" value="${email}" placeholder="you@example.com" readonly /></div>
        </div>
        <label style="font-size:12.5px;font-weight:600;color:#334155;display:block;margin-bottom:6px;">Time Slots (taken times grayed out)</label>
        <div class="fc-slots" style="margin-bottom:14px;">${slotsHtml}</div>
        <button type="button" class="lp-btn lp-btn-primary lp-full" id="demoConfirmBtn">Confirm Appointment ✓</button>
      `;
    }

    demoShell.querySelectorAll('[data-dstep]').forEach(el => {
      el.addEventListener('click', () => {
        demoRunId += 1;
        clearDemoTimers();
        demoStep = Number(el.dataset.dstep);
        demoConfirmed = false;
        renderInteractiveDemo(true);
      });
    });
    demoShell.querySelectorAll('[data-demo-slot]').forEach(el => {
      el.addEventListener('click', () => {
        demoRunId += 1;
        clearDemoTimers();
        demoSlot = el.dataset.demoSlot;
        renderInteractiveDemo(true);
      });
    });
    document.getElementById('demoConfirmBtn')?.addEventListener('click', () => {
      demoRunId += 1;
      clearDemoTimers();
      if (!demoSlot) demoSlot = '10:00 AM';
      demoConfirmed = true;
      renderInteractiveDemo(true);
    });
    document.getElementById('lpReplayDemo')?.addEventListener('click', () => startDemoPlayback());
  }

  async function startDemoPlayback() {
    demoRunId += 1;
    const runId = demoRunId;
    clearDemoTimers();
    demoStep = 0;
    demoSlot = '';
    demoConfirmed = false;

    if (reduceMotion) {
      demoSlot = '10:00 AM';
      renderInteractiveDemo(true);
      return;
    }

    renderInteractiveDemo(false);
    if (!(await demoSleep(350, runId))) return;

    if (!(await typeInto(document.getElementById('demoFirstName'), 'Jordan', runId, 55))) return;
    if (!(await demoSleep(140, runId))) return;
    if (!(await typeInto(document.getElementById('demoLastName'), 'Lee', runId, 60))) return;
    if (!(await demoSleep(140, runId))) return;
    if (!(await typeInto(document.getElementById('demoEmail'), 'jordan@example.com', runId, 38))) return;
    if (!(await demoSleep(380, runId))) return;

    if (demoMode === 'multi') {
      const nextBtn = document.getElementById('demoNextBtn');
      if (nextBtn) nextBtn.classList.add('lp-demo-btn-pulse');
      if (!(await demoSleep(320, runId))) return;
      demoStep = 1;
      renderInteractiveDemo(true);
      if (!(await demoSleep(480, runId))) return;
    }

    demoSlot = '10:00 AM';
    renderInteractiveDemo(true);
    if (!(await demoSleep(680, runId))) return;

    const confirmBtn = document.getElementById('demoConfirmBtn');
    if (confirmBtn) confirmBtn.classList.add('lp-demo-btn-pulse');
    if (!(await demoSleep(340, runId))) return;

    demoConfirmed = true;
    renderInteractiveDemo(true);

    // Gently loop preview after pause
    if (!(await demoSleep(3800, runId))) return;
    startDemoPlayback();
  }

  document.querySelectorAll('[data-demo-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      demoMode = btn.dataset.demoMode;
      document.querySelectorAll('[data-demo-mode]').forEach(b => b.classList.toggle('active', b === btn));
      startDemoPlayback();
    });
  });

  // Render initial state & auto-play when user scrolls into view!
  renderInteractiveDemo(false);
  if (demoShell) {
    const demoObserver = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting) && !demoHasStarted) {
        demoHasStarted = true;
        startDemoPlayback();
        demoObserver.disconnect();
      }
    }, { threshold: 0.35 });
    demoObserver.observe(demoShell);
  }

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

  // 7. Password Show/Hide + Live Password Strength Checklist
  document.querySelectorAll('.lp-pw-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = btn.parentElement.querySelector('input');
      if (!inp) return;
      const isPw = inp.type === 'password';
      inp.type = isPw ? 'text' : 'password';
      btn.style.opacity = isPw ? '1' : '0.6';
    });
  });

  function checkPwRules(pw, confirmPw) {
    return {
      len: pw.length >= 8,
      upper: /[A-Z]/.test(pw),
      lower: /[a-z]/.test(pw),
      num: /[0-9]/.test(pw),
      sym: /[^A-Za-z0-9]/.test(pw),
      match: pw.length > 0 && confirmPw.length > 0 && pw === confirmPw
    };
  }

  ['inline', 'modal'].forEach(group => {
    const pwEl = document.querySelector(`[data-pw-source="${group}"]`);
    const cfEl = document.querySelector(`[data-pw-confirm="${group}"]`);
    const rulesBox = document.querySelector(`[data-pw-rules="${group}"]`);
    if (!pwEl || !cfEl || !rulesBox) return;

    const syncRules = () => {
      const status = checkPwRules(pwEl.value, cfEl.value);
      Object.entries(status).forEach(([key, ok]) => {
        const pill = rulesBox.querySelector(`[data-rule="${key}"]`);
        if (!pill) return;
        pill.classList.toggle('met', ok);
        pill.classList.toggle('bad', key === 'match' && cfEl.value.length > 0 && !ok);
      });
    };
    pwEl.addEventListener('input', syncRules);
    cfEl.addEventListener('input', syncRules);
  });

  // 8. Wire Real Register & Login Form Submissions
  function bindAuthForm(formId, endpoint, msgKey) {
    const form = document.getElementById(formId);
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msgEl = form.querySelector(`[data-msg="${msgKey}"]`);
      const btn = form.querySelector('button[type="submit"]');
      const orig = btn.textContent;
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'lp-auth-msg'; }

      const fd = new FormData(form);
      const payload = {};
      fd.forEach((v, k) => { payload[k] = v; });

      // Client-side validation for registration
      if (endpoint.includes('register')) {
        if (!String(payload.name || '').trim()) {
          msgEl.className = 'lp-auth-msg err';
          msgEl.textContent = 'Full name is required.';
          return;
        }
        if (!String(payload.email || '').trim().includes('@')) {
          msgEl.className = 'lp-auth-msg err';
          msgEl.textContent = 'Please enter a valid email address.';
          return;
        }
        if (!String(payload.phone || '').trim()) {
          msgEl.className = 'lp-auth-msg err';
          msgEl.textContent = 'Phone number is required.';
          return;
        }
        const r = checkPwRules(String(payload.password || ''), String(payload.confirmPassword || ''));
        if (!r.len || !r.upper || !r.lower || !r.num || !r.sym) {
          msgEl.className = 'lp-auth-msg err';
          msgEl.textContent = 'Password needs 8+ chars with uppercase, lowercase, number & special symbol.';
          return;
        }
        if (!r.match) {
          msgEl.className = 'lp-auth-msg err';
          msgEl.textContent = 'Passwords do not match.';
          return;
        }
      }

      btn.disabled = true;
      btn.textContent = endpoint.includes('register') ? 'Creating account…' : 'Signing in…';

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
