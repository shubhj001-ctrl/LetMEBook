(function () {
  const api = window.SlotFlowAPI;
  const esc = api.escapeHtml;
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const state = {
    view: 'crm',
    setupTab: 'account',
    businesses: [],
    templates: [],
    activeBizId: null,
    bookings: [],
    conflicts: [],
    activity: [],
    forms: [],
    crm: null,
    notifications: null,
    notificationLogs: [],
    livePolling: true,
    pollTimer: null,
    crmSearch: '',
    crmStageFilter: 'all',
    filters: { date: '', status: 'all', search: '' },
    optimizeDate: api.addDaysStr(api.todayStr(), 1),
    embedColor: '#4f46e5',
    embedLabel: 'LetMEBook · Reserve',
    apiTestResult: null
  };

  const mainContent = document.getElementById('mainContent');
  const bizSelect = document.getElementById('bizSelect');
  const pageTitle = document.getElementById('pageTitle');
  const pageSubtitle = document.getElementById('pageSubtitle');
  const navConflictBadge = document.getElementById('navConflictBadge');
  const sidebarBookLink = document.getElementById('sidebarBookLink');
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalDialog = document.getElementById('modalDialog');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const drawerBackdrop = document.getElementById('drawerBackdrop');
  const drawerTitle = document.getElementById('drawerTitle');
  const drawerBody = document.getElementById('drawerBody');

  function activeBiz() {
    return state.businesses.find(b => b.id === state.activeBizId) || state.businesses[0] || null;
  }

  function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    document.getElementById('toastStack').appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function openModal(title, html, opts = {}) {
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modalDialog.classList.toggle('wide', Boolean(opts.wide));
    modalBackdrop.classList.remove('hidden');
  }
  function closeModal() {
    modalBackdrop.classList.add('hidden');
    modalDialog.classList.remove('wide');
    modalBody.innerHTML = '';
  }

  function openDrawer(title, html) {
    drawerTitle.textContent = title;
    drawerBody.innerHTML = html;
    drawerBackdrop.classList.remove('hidden');
  }
  function closeDrawer() {
    drawerBackdrop.classList.add('hidden');
    drawerBody.innerHTML = '';
  }

  function startLivePolling() {
    stopLivePolling();
    if (!state.livePolling) return;
    state.pollTimer = setInterval(async () => {
      if (document.hidden || !activeBiz()) return;
      if (!modalBackdrop.classList.contains('hidden') || !drawerBackdrop.classList.contains('hidden')) return;
      if (state.view === 'crm' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        try {
          await refreshBusinessesList();
          await refreshActiveData();
          renderCrm(true);
        } catch (e) {}
      }
    }, 6000);
  }

  function stopLivePolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  async function bootstrap() {
    try {
      const [bizRes, tplRes] = await Promise.all([
        api.get('/api/businesses'),
        api.get('/api/templates')
      ]);
      state.businesses = bizRes.businesses || [];
      state.templates = tplRes.templates || [];
      if (!state.activeBizId || !state.businesses.some(b => b.id === state.activeBizId)) {
        state.activeBizId = state.businesses[0]?.id || null;
      }
      const biz = activeBiz();
      if (biz) state.embedColor = biz.brandColor || '#4f46e5';
      renderBizSelect();
      await refreshActiveData();
      render();
      startLivePolling();
    } catch (err) {
      mainContent.innerHTML = `<div class="empty-state">Failed to load LetMEBook: ${esc(err.message)}</div>`;
    }
  }

  async function refreshBusinessesList() {
    const bizRes = await api.get('/api/businesses');
    state.businesses = bizRes.businesses || [];
    if (!state.businesses.some(b => b.id === state.activeBizId)) {
      state.activeBizId = state.businesses[0]?.id || null;
    }
    renderBizSelect();
  }

  async function refreshActiveData() {
    const biz = activeBiz();
    if (!biz) return;
    const qs = new URLSearchParams();
    if (state.filters.date) qs.set('date', state.filters.date);
    if (state.filters.status && state.filters.status !== 'all') qs.set('status', state.filters.status);
    if (state.filters.search) qs.set('search', state.filters.search);

    const [bkRes, cfRes, actRes, frmRes, crmRes, ntfRes] = await Promise.all([
      api.get(`/api/businesses/${encodeURIComponent(biz.id)}/bookings?${qs.toString()}`),
      api.get(`/api/businesses/${encodeURIComponent(biz.id)}/conflicts`),
      api.get(`/api/businesses/${encodeURIComponent(biz.id)}/activity`),
      api.get(`/api/businesses/${encodeURIComponent(biz.id)}/forms`),
      api.get(`/api/businesses/${encodeURIComponent(biz.id)}/crm`),
      api.get(`/api/businesses/${encodeURIComponent(biz.id)}/notifications`)
    ]);
    state.bookings = bkRes.bookings || [];
    state.conflicts = cfRes.conflicts || [];
    state.activity = actRes.activity || [];
    state.forms = frmRes.forms || [];
    state.crm = crmRes;
    state.notifications = ntfRes.notifications;
    state.notificationLogs = ntfRes.logs || [];
    updateBadges();
  }

  function renderBizSelect() {
    if (state.businesses.length === 0) {
      bizSelect.innerHTML = `<option value="">No business accounts</option>`;
      sidebarBookLink.classList.add('hidden');
      return;
    }
    bizSelect.innerHTML = state.businesses.map(b =>
      `<option value="${esc(b.id)}" ${b.id === state.activeBizId ? 'selected' : ''}>${esc(b.name)}${b.stats?.conflictCount ? ` (${b.stats.conflictCount}⚠)` : ''}</option>`
    ).join('');
    const biz = activeBiz();
    if (biz) {
      sidebarBookLink.href = `/book/${encodeURIComponent(biz.slug)}`;
      sidebarBookLink.classList.remove('hidden');
    }
  }

  function updateBadges() {
    const count = state.conflicts.length;
    if (count > 0) {
      navConflictBadge.textContent = String(count);
      navConflictBadge.classList.remove('hidden');
    } else {
      navConflictBadge.classList.add('hidden');
    }
    const topFixBtn = document.getElementById('btnTopAutoFix');
    topFixBtn.textContent = count > 0 ? `⚡ Auto-Fix (${count})` : '⚡ Auto-Fix Schedule';
  }

  function setHeader() {
    const biz = activeBiz();
    const titles = {
      crm: ['Live CRM & Analytics', `Real-time registrations, form impressions, source websites & lead pipeline for ${biz ? biz.name : ''}`],
      forms: ['Form Builder', `Build custom embeddable registration forms for different websites & landing pages`],
      notifications: ['Notifications', `Choose how your team & registrants are notified when a booking is registered`],
      overview: ['Schedule & Agenda', `${biz ? biz.name : ''} — Appointments, conflict alerts & calendar invites`],
      autofixer: ['Auto-Fixer Console', `Detect double-bookings, buffer violations, break/blackout hits & compact idle gaps`],
      setup: ['Business Account', `Account profile, services, staff, hours & blackout dates for ${biz ? biz.name : ''}`],
      integrations: ['Embed & API Hub', `Embed LetMEBook popups, calendars, form hooks, or REST webhooks on any site`]
    };
    const [t, s] = titles[state.view] || titles.crm;
    pageTitle.textContent = t;
    pageSubtitle.textContent = s;

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === state.view);
    });
  }

  function triggerViewTransition() {
    mainContent.classList.remove('view-entering');
    void mainContent.offsetWidth; // force reflow so animation replays smoothly
    mainContent.classList.add('view-entering');
  }

  function render() {
    setHeader();
    if (!activeBiz()) {
      pageSubtitle.textContent = 'Create your first business account to start building forms & tracking registrations';
      mainContent.innerHTML = `
        <div class="card" style="text-align:center;padding:54px 28px;max-width:720px;margin:26px auto;">
          <img src="/assets/icons/brand-3d.jpg" alt="LetMEBook 3D" class="icon-3d-hero" />
          <h2 style="margin:0 0 8px;font-size:26px;letter-spacing:-0.03em;">Welcome to LetMEBook</h2>
          <p style="margin:0 auto;max-width:460px;font-size:14.5px;color:var(--muted);line-height:1.58;">
            Your workspace is completely clean with no test data. Create your first business account to build embeddable forms, configure instant alerts, and track live registrations.
          </p>
          <div class="icon-3d-strip">
            <span class="icon-3d-pill"><img src="/assets/icons/forms-3d.jpg" alt="" /> Form Builder</span>
            <span class="icon-3d-pill"><img src="/assets/icons/autofix-3d.jpg" alt="" /> Auto-Fixer</span>
            <span class="icon-3d-pill"><img src="/assets/icons/notify-3d.jpg" alt="" /> Alerts</span>
            <span class="icon-3d-pill"><img src="/assets/icons/crm-3d.jpg" alt="" /> Live CRM</span>
            <span class="icon-3d-pill"><img src="/assets/icons/embed-3d.jpg" alt="" /> Any Website</span>
          </div>
          <button type="button" class="btn btn-primary" id="emptyCreateBizBtn" style="margin-top:22px;padding:12px 22px;font-size:14px;">+ Create Your First Business Account</button>
        </div>
      `;
      document.getElementById('emptyCreateBizBtn')?.addEventListener('click', openNewBusinessModal);
      triggerViewTransition();
      return;
    }
    if (state.view === 'crm') renderCrm();
    else if (state.view === 'forms') renderForms();
    else if (state.view === 'notifications') renderNotifications();
    else if (state.view === 'overview') renderOverview();
    else if (state.view === 'autofixer') renderAutoFixer();
    else if (state.view === 'setup') renderSetup();
    else if (state.view === 'integrations') renderIntegrations();
    triggerViewTransition();
  }

  // ==================== VIEW 1: LIVE CRM & ANALYTICS ====================
  function renderCrm(isSilentRefresh = false) {
    const biz = activeBiz();
    const crm = state.crm;
    if (!crm) {
      mainContent.innerHTML = `<div class="loading-state">Loading live CRM data…</div>`;
      return;
    }

    const k = crm.kpis || {};
    const maxTrend = Math.max(1, ...(crm.trend || []).map(t => t.count));
    const maxFormSubs = Math.max(1, ...(crm.forms || []).map(f => f.submissions));

    const filteredLeads = (crm.leads || []).filter(l => {
      if (state.crmStageFilter !== 'all' && l.crmStage !== state.crmStageFilter) return false;
      if (state.crmSearch) {
        const q = state.crmSearch.toLowerCase();
        return (l.customerName || '').toLowerCase().includes(q)
          || (l.customerEmail || '').toLowerCase().includes(q)
          || (l.sourceDomain || '').toLowerCase().includes(q)
          || (l.formName || '').toLowerCase().includes(q)
          || (l.code || '').toLowerCase().includes(q);
      }
      return true;
    });

    const html = `
      ${k.conflictCount > 0 ? `
        <div class="alert-banner">
          <div>
            <h4>⚠ ${k.conflictCount} Conflict${k.conflictCount > 1 ? 's' : ''} Need Attention</h4>
            <p>Incoming registrations overlap or fall inside breaks/blackouts.</p>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="crmGoFixer">Inspect in Auto-Fixer</button>
            <button type="button" class="btn btn-primary btn-sm" id="crmFixAll">⚡ Auto-Fix All</button>
          </div>
        </div>
      ` : ''}

      <div class="kpi-strip">
        <div class="kpi-card-modern kpi-purple">
          <div class="kpi-icon-circle">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
          </div>
          <div class="kpi-body">
            <div class="kpi-label">Registrations</div>
            <div class="kpi-value">${k.totalRegistrations ?? 0}</div>
            <div class="kpi-hint">${k.autoFixedCount ?? 0} auto-fixed (${k.autoFixRate ?? 0}%)</div>
          </div>
        </div>
        <div class="kpi-card-modern kpi-mint">
          <div class="kpi-icon-circle">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
          </div>
          <div class="kpi-body">
            <div class="kpi-label">Form Views</div>
            <div class="kpi-value">${k.totalViews ?? 0}</div>
            <div class="kpi-hint">${k.activeForms ?? 0} active form${k.activeForms === 1 ? '' : 's'}</div>
          </div>
        </div>
        <div class="kpi-card-modern kpi-blue">
          <div class="kpi-icon-circle">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
          </div>
          <div class="kpi-body">
            <div class="kpi-label">Conversion Rate</div>
            <div class="kpi-value">${k.conversionRate ?? 0}%</div>
            <div class="kpi-hint">Submissions ÷ views</div>
          </div>
        </div>
        <div class="kpi-card-modern kpi-peach">
          <div class="kpi-icon-circle">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
          </div>
          <div class="kpi-body">
            <div class="kpi-label">Websites Active</div>
            <div class="kpi-value">${k.activeWebsites ?? 0}</div>
            <div class="kpi-hint">Distinct host domains</div>
          </div>
        </div>
        <div class="kpi-card-modern kpi-green">
          <div class="kpi-icon-circle">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>
          </div>
          <div class="kpi-body">
            <div class="kpi-label">Notifications</div>
            <div class="kpi-value">${k.notificationsSent ?? 0}</div>
            <div class="kpi-hint">Delivered alerts</div>
          </div>
        </div>
      </div>

      <!-- Stage Funnel -->
      <section class="card" style="padding:18px 20px;">
        <div class="card-header" style="margin-bottom:14px;">
          <div>
            <h2 class="card-title card-title-row">
              <svg class="title-ico" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5h18l-7 8v6l-4-2v-4L3 5z"/></svg>
              <span>Registration Pipeline Funnel</span>
            </h2>
            <p class="card-desc">Track every registrant from initial form submission through completion.</p>
          </div>
          <div class="toolbar">
            <a href="/api/businesses/${encodeURIComponent(biz.id)}/export-csv" class="btn btn-secondary btn-xs">↓ Export CSV</a>
            <button type="button" class="btn btn-primary btn-xs" id="crmNewFormBtn">+ Create Embeddable Form</button>
          </div>
        </div>
        <div class="funnel-row">
          <div class="funnel-step funnel-blue"><div class="fs-count">${crm.stages.new || 0}</div><div class="fs-label">New Leads</div></div>
          <div class="funnel-step funnel-mint"><div class="fs-count">${crm.stages.contacted || 0}</div><div class="fs-label">Contacted</div></div>
          <div class="funnel-step funnel-purple"><div class="fs-count">${crm.stages.confirmed || 0}</div><div class="fs-label">Confirmed</div></div>
          <div class="funnel-step funnel-peach"><div class="fs-count">${crm.stages.completed || 0}</div><div class="fs-label">Completed</div></div>
          <div class="funnel-step funnel-slate"><div class="fs-count">${(crm.stages.no_show || 0) + (crm.stages.cancelled || 0)}</div><div class="fs-label">Cancelled / No-Show</div></div>
        </div>
      </section>

      <div class="two-col">
        <!-- 7-Day Registration Trend -->
        <section class="card">
          <div class="card-header" style="margin-bottom:8px;">
            <div>
              <h2 class="card-title card-title-row">
                <svg class="title-ico" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M4 13h4v8H4zm6-8h4v16h-4zm6 5h4v11h-4z"/></svg>
                <span>Registrations (Last 7 Days)</span>
              </h2>
              <p class="card-desc">Live submission trend across all embedded forms &amp; websites.</p>
            </div>
          </div>
          <div class="chart-bars">
            ${(crm.trend || []).map(t => {
              const pct = Math.max(8, Math.round((t.count / maxTrend) * 100));
              const lbl = t.date.slice(5);
              return `
                <div class="chart-col" title="${esc(t.date)}: ${t.count} registration(s)">
                  <div class="chart-bar-val">${t.count}</div>
                  <div class="chart-bar ${t.count === 0 ? 'is-zero' : ''}" style="height:${t.count === 0 ? 5 : pct}%;"></div>
                  <div class="chart-label">${esc(lbl)}</div>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <!-- Form Performance -->
        <section class="card">
          <div class="card-header" style="margin-bottom:14px;">
            <div>
              <h2 class="card-title card-title-row">
                <svg class="title-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
                <span>Performance by Form</span>
              </h2>
              <p class="card-desc">Views, registrations &amp; conversion %.</p>
            </div>
          </div>
          <div class="source-bar-list">
            ${(crm.forms || []).length === 0 ? `<div style="color:var(--muted);font-size:13px;">No forms created yet.</div>` : crm.forms.map(f => {
              const w = f.submissions === 0 && f.views === 0 ? 4 : Math.max(12, Math.round((f.submissions / maxFormSubs) * 100));
              return `
                <div class="source-bar-item">
                  <div class="source-bar-top">
                    <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(f.name)}</strong>
                    <span style="color:var(--muted);white-space:nowrap;">${f.submissions} regs · ${f.views} views · <strong style="color:#0b1130;">${f.conversionRate}%</strong></span>
                  </div>
                  <div class="source-bar-track"><div class="source-bar-fill" style="width:${w}%;"></div></div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>

      <!-- Where Forms Are Being Used (Websites Table) -->
      <section class="card">
        <div class="card-header" style="margin-bottom:12px;">
          <div>
            <h2 class="card-title card-title-row">
              <svg class="title-ico" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>
              <span>Where Your Forms Are Used (Live Websites)</span>
            </h2>
            <p class="card-desc">Every website domain sending views or registrations into ${esc(biz.name)}.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="crm-table">
            <thead>
              <tr>
                <th>Website / Host Domain</th>
                <th>Forms Used</th>
                <th>Views</th>
                <th>Registrations</th>
                <th>Auto-Fixed</th>
                <th>Conversion</th>
                <th>Last Active</th>
              </tr>
            </thead>
            <tbody>
              ${(crm.websites || []).length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:24px;">No website activity tracked yet. Embed a form or open the Live Demo Site!</td></tr>` : crm.websites.map(w => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                      <div>
                        <div style="font-weight:700;color:#0f172a;">${esc(w.domain)}</div>
                        ${w.url ? `<div style="font-size:11.5px;color:var(--muted);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(w.url)}</div>` : ''}
                      </div>
                    </div>
                  </td>
                  <td>${(w.forms || []).map(fn => `<span class="form-badge-chip">${esc(fn)}</span>`).join(' ') || '<span style="color:var(--muted);">—</span>'}</td>
                  <td>${w.views}</td>
                  <td><strong>${w.registrations}</strong></td>
                  <td>${w.autoFixed > 0 ? `<span class="badge badge-auto_fixed">${w.autoFixed}</span>` : '0'}</td>
                  <td>${w.conversionRate !== null ? `<strong>${w.conversionRate}%</strong>` : '—'}</td>
                  <td style="color:var(--muted);font-size:12px;">${w.lastAt ? esc(api.relativeTime(w.lastAt)) : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <!-- Live CRM Leads / Registrations Table -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Live Registrations CRM</h2>
            <p class="card-desc">Click any row to open the lead drawer, update stage, add notes, or send a follow-up alert.</p>
          </div>
          <div class="toolbar">
            <input type="search" class="input" id="crmSearchInput" placeholder="Search person, site, form…" style="width:190px;padding:7px 10px;font-size:12.5px;" value="${esc(state.crmSearch)}" />
            <select class="select" id="crmStageSelect" style="padding:6px 10px;font-size:12.5px;">
              <option value="all" ${state.crmStageFilter === 'all' ? 'selected' : ''}>All stages</option>
              <option value="new" ${state.crmStageFilter === 'new' ? 'selected' : ''}>New</option>
              <option value="contacted" ${state.crmStageFilter === 'contacted' ? 'selected' : ''}>Contacted</option>
              <option value="confirmed" ${state.crmStageFilter === 'confirmed' ? 'selected' : ''}>Confirmed</option>
              <option value="completed" ${state.crmStageFilter === 'completed' ? 'selected' : ''}>Completed</option>
              <option value="cancelled" ${state.crmStageFilter === 'cancelled' ? 'selected' : ''}>Cancelled</option>
            </select>
          </div>
        </div>
        <div class="table-wrap">
          <table class="crm-table">
            <thead>
              <tr>
                <th>Registrant</th>
                <th>Service &amp; Slot</th>
                <th>Form &amp; Website</th>
                <th>Stage</th>
                <th>Alerts Sent</th>
                <th>Registered</th>
                <th style="text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${filteredLeads.length === 0 ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:26px;">No matching registrations found.</td></tr>` : filteredLeads.map(l => `
                <tr class="clickable-row" data-open-lead="${esc(l.id)}">
                  <td>
                    <div style="font-weight:600;">${esc(l.customerName)} ${l.hasConflict ? '<span class="badge badge-conflict" style="margin-left:4px;">⚠ Conflict</span>' : ''}</div>
                    <div style="font-size:11.5px;color:var(--muted);">${esc(l.customerEmail || l.customerPhone || l.code)}</div>
                  </td>
                  <td>
                    <div style="font-weight:500;">${esc(l.serviceName)}</div>
                    <div style="font-size:11.5px;color:var(--muted);">${esc(api.formatPrettyDate(l.date))} · ${esc(api.formatTime12(l.startTime))}</div>
                  </td>
                  <td>
                    <div style="font-size:12.5px;font-weight:500;">${esc(l.formName || l.source)}</div>
                    <div style="font-size:11.5px;color:var(--muted);">🌐 ${esc(l.sourceDomain || 'direct')}</div>
                  </td>
                  <td><span class="stage-pill stage-${esc(l.crmStage)}">${esc(l.crmStage.replace('_', ' '))}</span></td>
                  <td><span class="site-chip">🔔 ${l.notificationSummary?.sentCount || 0}</span></td>
                  <td style="font-size:12px;color:var(--muted);">${esc(api.relativeTime(l.createdAt))}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    ${l.crmStage === 'cancelled' || l.status === 'cancelled'
                      ? `<span style="font-size:11.5px;color:var(--muted);">Cancelled</span>`
                      : `<button type="button" class="btn btn-danger btn-xs" data-cancel-lead="${esc(l.id)}">Cancel</button>`}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    mainContent.innerHTML = html;
    if (isSilentRefresh) {
      // keep silent
    }
    document.getElementById('crmGoFixer')?.addEventListener('click', () => switchView('autofixer'));
    document.getElementById('crmFixAll')?.addEventListener('click', () => runAutoFixAll(false));
    document.getElementById('crmNewFormBtn')?.addEventListener('click', () => openFormBuilderModal(null));

    document.getElementById('crmSearchInput')?.addEventListener('input', (e) => {
      state.crmSearch = e.target.value;
      renderCrm();
      const inp = document.getElementById('crmSearchInput');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    document.getElementById('crmStageSelect')?.addEventListener('change', (e) => {
      state.crmStageFilter = e.target.value;
      renderCrm();
    });
    mainContent.querySelectorAll('[data-cancel-lead]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const leadId = btn.dataset.cancelLead;
        btn.disabled = true;
        btn.textContent = 'Cancelling…';
        try {
          await api.patch(`/api/bookings/${encodeURIComponent(leadId)}`, {
            crmStage: 'cancelled',
            status: 'cancelled'
          });
          toast('Registration cancelled — time slot is open again.', 'success');
          await refreshBusinessesList();
          await refreshActiveData();
          renderCrm();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
          btn.textContent = 'Cancel';
        }
      });
    });
    mainContent.querySelectorAll('[data-open-lead]').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-cancel-lead]')) return;
        openLeadDrawer(row.dataset.openLead);
      });
    });
  }

  function openLeadDrawer(leadId) {
    const lead = (state.crm?.leads || []).find(l => l.id === leadId) || state.bookings.find(b => b.id === leadId);
    if (!lead) return;

    openDrawer(`${lead.customerName} (${lead.code})`, `
      <div class="drawer-section">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
          <span class="stage-pill stage-${esc(lead.crmStage || 'confirmed')}">${esc((lead.crmStage || 'confirmed').replace('_', ' '))}</span>
          ${lead.hasConflict ? `<span class="badge badge-conflict">⚠ Schedule Conflict</span>` : `<span class="badge badge-${esc(lead.status)}">${esc(lead.status.replace('_', ' '))}</span>`}
        </div>
        <div style="font-size:13px;line-height:1.6;">
          <div><strong>Email:</strong> ${esc(lead.customerEmail || '—')}</div>
          <div><strong>Phone:</strong> ${esc(lead.customerPhone || '—')}</div>
          <div><strong>Service:</strong> ${esc(lead.serviceName)} (${lead.durationMin}m)</div>
          <div><strong>Appointment:</strong> ${esc(api.formatFullDate(lead.date))} at ${esc(api.formatTime12(lead.startTime))}–${esc(api.formatTime12(lead.endTime))}</div>
          <div><strong>Assigned:</strong> ${esc(lead.staffName || 'Unassigned')}</div>
          <div><strong>Form Used:</strong> ${esc(lead.formName || lead.source)}</div>
          <div><strong>Source Website:</strong> ${esc(lead.sourceUrl || lead.sourceDomain || 'Direct')}</div>
        </div>
        ${lead.autoFixNote ? `<div class="bk-autofix-note" style="margin-top:8px;">⚡ ${esc(lead.autoFixNote)}</div>` : ''}
      </div>

      <div class="drawer-section">
        <h4>Update CRM Record</h4>
        <form id="leadUpdateForm" style="display:flex;flex-direction:column;gap:10px;">
          <div class="field">
            <label>Pipeline Stage</label>
            <select class="select" name="crmStage">
              ${['new', 'contacted', 'confirmed', 'completed', 'no_show', 'cancelled'].map(st =>
                `<option value="${st}" ${(lead.crmStage || 'confirmed') === st ? 'selected' : ''}>${st.replace('_', ' ')}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label>Tags (comma-separated)</label>
            <input class="input" name="tags" value="${esc((lead.tags || []).join(', '))}" placeholder="VIP, Follow-up, Ad Lead" />
          </div>
          <div class="field">
            <label>Internal CRM Notes</label>
            <textarea class="textarea" name="ownerNotes" rows="3" placeholder="Private notes about this registrant…">${esc(lead.ownerNotes || '')}</textarea>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Save CRM Changes</button>
        </form>
      </div>

      <div class="drawer-section">
        <h4>Quick Actions &amp; Notifications</h4>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-xs" id="drNotifyBtn">🔔 Send Follow-Up Alert</button>
          <a href="/api/bookings/${esc(lead.id)}/ics" class="btn btn-secondary btn-xs">↓ Calendar Invite (.ics)</a>
          ${lead.hasConflict ? `<button type="button" class="btn btn-primary btn-xs" id="drFixBtn">⚡ Auto-Fix Slot</button>` : ''}
        </div>
      </div>

      <div class="drawer-section">
        <h4>Custom Submitted Fields</h4>
        ${Object.keys(lead.customFields || {}).length === 0 ? `<div style="font-size:12.5px;color:var(--muted);">No extra custom fields submitted.</div>` : Object.entries(lead.customFields).map(([k, v]) =>
          `<div style="font-size:12.5px;margin-bottom:4px;"><strong>${esc(k)}:</strong> ${esc(v)}</div>`
        ).join('')}
      </div>

      <div class="drawer-section">
        <h4>Activity Timeline</h4>
        <div class="activity-list">
          ${(lead.timeline || []).slice().reverse().map(ev => `
            <div class="activity-item">
              <div class="activity-dot"></div>
              <div>
                <div>${esc(ev.message)}</div>
                <div class="activity-time">${esc(api.relativeTime(ev.at))}</div>
              </div>
            </div>
          `).join('') || '<div style="font-size:12.5px;color:var(--muted);">No events logged yet.</div>'}
        </div>
      </div>
    `);

    document.getElementById('leadUpdateForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const tags = String(fd.get('tags') || '').split(',').map(s => s.trim()).filter(Boolean);
      try {
        await api.patch(`/api/bookings/${encodeURIComponent(lead.id)}`, {
          crmStage: fd.get('crmStage'),
          tags,
          ownerNotes: fd.get('ownerNotes').trim()
        });
        toast('CRM record updated!', 'success');
        closeDrawer();
        await refreshBusinessesList();
        await refreshActiveData();
        render();
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('drNotifyBtn')?.addEventListener('click', async () => {
      try {
        const res = await api.post(`/api/bookings/${encodeURIComponent(lead.id)}/notify`, {});
        toast(`Sent ${res.sentCount} follow-up notification(s)!`, 'success');
        await refreshActiveData();
        openLeadDrawer(lead.id);
      } catch (err) { toast(err.message, 'error'); }
    });

    document.getElementById('drFixBtn')?.addEventListener('click', async () => {
      try {
        await api.post(`/api/bookings/${encodeURIComponent(lead.id)}/autofix`, {});
        toast('Conflict auto-fixed & notifications sent!', 'success');
        closeDrawer();
        await refreshBusinessesList();
        await refreshActiveData();
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  // ==================== VIEW 2: FORM BUILDER ====================
  function generateStandaloneFormHtml(form, biz, origin) {
    const brand = biz.brandColor || '#4f46e5';
    const fieldsHtml = (form.fields || []).map(fl => {
      const req = fl.required ? ' required' : '';
      const star = fl.required ? ' *' : '';
      const label = esc(fl.label || fl.key);
      const key = esc(fl.key || 'field');
      const ph = esc(fl.placeholder || '');
      if (fl.type === 'textarea') {
        return `    <div style="grid-column:1/-1;">\n      <label style="display:block;font-size:13px;font-weight:600;margin-bottom:5px;">${label}${star}</label>\n      <textarea name="${key}" rows="3" placeholder="${ph}"${req} style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;"></textarea>\n    </div>`;
      }
      if (fl.type === 'select') {
        const opts = (fl.options || []).map(o => `        <option value="${esc(o)}">${esc(o)}</option>`).join('\n');
        return `    <div>\n      <label style="display:block;font-size:13px;font-weight:600;margin-bottom:5px;">${label}${star}</label>\n      <select name="${key}"${req} style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;background:#fff;">\n        <option value="">Select...</option>\n${opts}\n      </select>\n    </div>`;
      }
      if (fl.type === 'checkbox') {
        return `    <div style="grid-column:1/-1;">\n      <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:500;">\n        <input type="checkbox" name="${key}"${req} /> ${label}${star}\n      </label>\n    </div>`;
      }
      const inpType = fl.type === 'service' ? 'text' : esc(fl.type || 'text');
      return `    <div>\n      <label style="display:block;font-size:13px;font-weight:600;margin-bottom:5px;">${label}${star}</label>\n      <input type="${inpType}" name="${key}" placeholder="${ph}"${req} style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;" />\n    </div>`;
    }).join('\n');

    return `<div style="max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;background:#fff;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;">
  <h3 style="margin:0 0 6px;font-size:20px;">${esc(form.heading || form.name)}</h3>
  <p style="margin:0 0 18px;font-size:13.5px;color:#64748b;">${esc(form.subheading || '')}</p>
  <form id="lmb-form-${esc(form.id)}" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
${fieldsHtml}
    <div style="grid-column:1/-1;margin-top:6px;">
      <button type="submit" style="width:100%;border:0;border-radius:10px;padding:12px 18px;background:${esc(brand)};color:#fff;font-weight:600;font-size:14px;cursor:pointer;">${esc(form.submitLabel || 'Confirm & Book')}</button>
    </div>
  </form>
  <div id="lmb-msg-${esc(form.id)}" style="margin-top:12px;font-size:13.5px;"></div>
</div>
<script>
document.getElementById('lmb-form-${esc(form.id)}').addEventListener('submit', async function (e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = { formId: '${esc(form.id)}', source: 'standalone_html', hostUrl: location.href, autoFixIfUnavailable: ${form.autoFixIfUnavailable !== false} };
  fd.forEach((v, k) => payload[k] = v);
  const box = document.getElementById('lmb-msg-${esc(form.id)}');
  try {
    const res = await fetch('${origin}/api/businesses/${encodeURIComponent(biz.slug)}/book', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not submit.');
    e.target.style.display = 'none';
    box.style.cssText = 'margin-top:12px;padding:12px;border-radius:10px;background:#ecfdf5;color:#065f46;font-size:13.5px;';
    box.textContent = 'Confirmed (' + data.booking.code + ') — ' + data.booking.date + ' at ' + data.booking.startTime;
  } catch (err) {
    box.style.cssText = 'margin-top:12px;padding:12px;border-radius:10px;background:#fef2f2;color:#991b1b;font-size:13.5px;';
    box.textContent = err.message;
  }
});
</script>`;
  }

  function renderForms() {
    const biz = activeBiz();
    const origin = window.location.origin;

    mainContent.innerHTML = `
      <div class="alert-banner" style="background:linear-gradient(90deg,#eef2ff 0%,#ecfdf5 100%);border-color:#c7d2fe;">
        <div>
          <h4 style="color:#312e81;">Build Forms for Any Website</h4>
          <p>Create unlimited custom registration forms for different sites, ads, or landing pages — each form tracks its own live views, submissions, and source domains in your CRM.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btnCreateFormTop">+ Create New Form</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:18px;">
        ${state.forms.length === 0 ? `<div class="empty-state">No forms yet. Create your first embeddable form!</div>` : state.forms.map(f => {
          const mode = (state.formSnippetMode && state.formSnippetMode[f.id]) || 'embed';
          const embedSnippet = `<div data-letmebook-form-id="${f.id}"></div>\n<script src="${origin}/embed.js"></script>`;
          const iframeSnippet = `<iframe src="${origin}/book/${encodeURIComponent(biz.slug)}?form=${encodeURIComponent(f.id)}&embed=inline" style="width:100%;height:680px;border:0;border-radius:16px;" title="${esc(f.name)}"></iframe>`;
          const rawHtmlSnippet = generateStandaloneFormHtml(f, biz, origin);
          const activeSnippet = mode === 'iframe' ? iframeSnippet : mode === 'html' ? rawHtmlSnippet : embedSnippet;
          const comp = f.computed || { views: f.stats?.views || 0, submissions: f.stats?.submissions || 0, conversionRate: 0 };
          return `
            <div class="form-builder-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong style="font-size:15.5px;">${esc(f.name)}</strong>
                    <span class="badge ${f.status === 'paused' ? 'badge-cancelled' : 'badge-confirmed'}">${f.status === 'paused' ? 'Paused' : 'Active'}</span>
                    <span class="badge badge-source">${f.layout === 'multi_step' ? 'Multi-Step' : 'Single-Page'}</span>
                  </div>
                  <div style="font-size:12px;color:var(--muted);margin-top:3px;">
                    ${f.targetWebsite ? `🌐 Embedded on: ${esc(f.targetWebsite)}` : 'Ready to embed on any website'}
                  </div>
                </div>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-secondary btn-xs" data-edit-form="${esc(f.id)}">Edit</button>
                  <button type="button" class="btn btn-danger btn-xs" data-del-form="${esc(f.id)}">✕</button>
                </div>
              </div>

              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:10px;text-align:center;">
                <div><div style="font-size:18px;font-weight:800;">${comp.views}</div><div style="font-size:10.5px;color:var(--muted);text-transform:uppercase;">Views</div></div>
                <div><div style="font-size:18px;font-weight:800;">${comp.submissions}</div><div style="font-size:10.5px;color:var(--muted);text-transform:uppercase;">Registrations</div></div>
                <div><div style="font-size:18px;font-weight:800;color:var(--primary);">${comp.conversionRate}%</div><div style="font-size:10.5px;color:var(--muted);text-transform:uppercase;">Conversion</div></div>
              </div>

              <div style="font-size:12px;color:var(--text-soft);">
                <strong>Fields (${(f.fields || []).length}):</strong>
                ${(f.fields || []).map(fl => `<span class="tag-pill">${esc(fl.label)}${fl.required ? '*' : ''}</span>`).join('')}
              </div>

              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <div style="font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase;">Copy Code</div>
                  <div class="snippet-tabs">
                    <button type="button" class="snippet-tab ${mode === 'embed' ? 'active' : ''}" data-snip-form="${esc(f.id)}" data-snip-mode="embed">Embed (JS)</button>
                    <button type="button" class="snippet-tab ${mode === 'iframe' ? 'active' : ''}" data-snip-form="${esc(f.id)}" data-snip-mode="iframe">Iframe</button>
                    <button type="button" class="snippet-tab ${mode === 'html' ? 'active' : ''}" data-snip-form="${esc(f.id)}" data-snip-mode="html">Exact HTML Form</button>
                  </div>
                </div>
                <div class="code-box" style="font-size:11px;padding:11px;max-height:${mode === 'html' ? '155px' : '90px'};overflow:auto;">${esc(activeSnippet)}<button type="button" class="copy-btn" data-copy-snippet="${esc(activeSnippet)}">Copy</button></div>
              </div>

              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <a class="btn btn-secondary btn-xs" href="/book/${encodeURIComponent(biz.slug)}?form=${encodeURIComponent(f.id)}" target="_blank" rel="noopener">↗ Open Direct Link</a>
                <a class="btn btn-secondary btn-xs" href="/demo-site?form=${encodeURIComponent(f.id)}" target="_blank" rel="noopener">↗ See Live on Demo Site</a>
                <label class="demo-toggle-pill ${f.isDemoForm ? 'is-on' : ''}" title="Show this form live on /demo-site">
                  <span class="switch-xs">
                    <input type="checkbox" data-demo-toggle="${esc(f.id)}" ${f.isDemoForm ? 'checked' : ''} />
                    <span class="slider-xs"></span>
                  </span>
                  <span>${f.isDemoForm ? 'Live on Demo' : 'Demo Site'}</span>
                </label>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    document.getElementById('btnCreateFormTop')?.addEventListener('click', () => openFormBuilderModal(null));
    mainContent.querySelectorAll('[data-edit-form]').forEach(btn => {
      btn.addEventListener('click', () => {
        const f = state.forms.find(x => x.id === btn.dataset.editForm);
        if (f) openFormBuilderModal(f);
      });
    });
    mainContent.querySelectorAll('[data-del-form]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await api.del(`/api/forms/${encodeURIComponent(btn.dataset.delForm)}`);
          toast('Form deleted.');
          await refreshActiveData();
          renderForms();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    mainContent.querySelectorAll('[data-snip-form]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!state.formSnippetMode) state.formSnippetMode = {};
        state.formSnippetMode[btn.dataset.snipForm] = btn.dataset.snipMode;
        renderForms();
      });
    });
    mainContent.querySelectorAll('[data-demo-toggle]').forEach(inp => {
      inp.addEventListener('change', async () => {
        const fid = inp.dataset.demoToggle;
        try {
          await api.put('/api/demo-config', { formId: inp.checked ? fid : null });
          toast(inp.checked ? 'This form is now live on the Demo Site!' : 'Demo Site form disabled.', 'success');
          await refreshActiveData();
          renderForms();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    bindCopyButtons();
  }

  function openFormBuilderModal(existingForm) {
    const biz = activeBiz();
    const isEdit = Boolean(existingForm);
    let previewDevice = 'desktop';
    let previewStep = 0;
    let showSuccessPreview = false;

    const draft = {
      name: existingForm?.name || '',
      targetWebsite: existingForm?.targetWebsite || '',
      heading: existingForm?.heading || '',
      subheading: existingForm?.subheading || '',
      submitLabel: existingForm?.submitLabel || '',
      successMessage: existingForm?.successMessage || '',
      serviceId: existingForm?.serviceId || '',
      status: existingForm?.status || 'active',
      layout: existingForm?.layout === 'multi_step' ? 'multi_step' : 'single_page',
      autoFixIfUnavailable: existingForm ? existingForm.autoFixIfUnavailable !== false : true
    };

    let workingFields = existingForm
      ? (existingForm.fields || []).map(f => ({ ...f }))
      : [];

    let workingSteps = (existingForm && Array.isArray(existingForm.steps) && existingForm.steps.length > 0)
      ? existingForm.steps.map(st => ({ ...st }))
      : [{ id: `stp-${Date.now().toString(36)}-1`, title: 'Step 1' }];

    // Assign any unlinked existing fields to Step 1
    if (workingSteps.length > 0) {
      workingFields.forEach(f => {
        if (!f.stepId || !workingSteps.some(st => st.id === f.stepId)) {
          f.stepId = workingSteps[0].id;
        }
      });
    }
    let activeStepIdx = 0;

    const TOOLBOX_PRESETS = [
      { key: 'first_name', label: 'First Name', type: 'text', required: true, placeholder: 'First name', unique: true },
      { key: 'last_name', label: 'Last Name', type: 'text', required: true, placeholder: 'Last name', unique: true },
      { key: 'email', label: 'Email', type: 'email', required: true, placeholder: 'you@example.com', unique: true },
      { key: 'phone', label: 'Phone', type: 'tel', required: false, placeholder: '+1 555-0100', unique: true },
      { key: 'date', label: 'Date', type: 'date', required: true, placeholder: '', unique: true },
      { key: 'time', label: 'Time Slots', type: 'time', required: false, placeholder: '', unique: true },
      { key: 'notes', label: 'Notes', type: 'textarea', required: false, placeholder: 'Additional details', unique: true },
      { key: 'dropdown', label: 'Dropdown', type: 'select', required: false, options: [], placeholder: 'Select…', unique: false },
      { key: 'number', label: 'Number', type: 'number', required: false, placeholder: '0', unique: false },
      { key: 'checkbox', label: 'Checkbox', type: 'checkbox', required: false, placeholder: '', unique: false }
    ];

    const brandColor = biz.brandColor || '#4f46e5';
    const tmrStr = api.addDaysStr(api.todayStr(), 1);

    function currentStepObj() {
      if (activeStepIdx >= workingSteps.length) activeStepIdx = Math.max(0, workingSteps.length - 1);
      return workingSteps[activeStepIdx];
    }

    function renderStepBuilderBar() {
      const container = document.getElementById('fbStepBuilderArea');
      if (!container) return;
      if (draft.layout !== 'multi_step') {
        container.innerHTML = '';
        return;
      }
      const cur = currentStepObj();
      container.innerHTML = `
        <div class="fb-step-builder-tabs">
          ${workingSteps.map((st, idx) => `
            <div class="fb-sb-tab ${idx === activeStepIdx ? 'active' : ''}" data-sel-step="${idx}" title="Double-click to rename">
              <span>${idx + 1}. ${esc(st.title || `Step ${idx + 1}`)}</span>
              <button type="button" class="fb-sb-edit" data-rename-step="${idx}" title="Rename step">✎</button>
              ${workingSteps.length > 1 ? `<button type="button" class="fb-sb-del" data-del-step="${idx}" title="Delete step">×</button>` : ''}
            </div>
          `).join('')}
          <button type="button" class="fb-sb-add" id="fbAddStepBtn">+ Add Step</button>
        </div>
        <div class="fb-step-meta-row">
          <label style="margin:0;white-space:nowrap;font-size:12px;">Rename Step ${activeStepIdx + 1}:</label>
          <input class="input" id="fbStepTitleInput" value="${esc(cur.title || '')}" placeholder="e.g. Contact Info, Date & Time" style="padding:6px 10px;font-size:12.5px;flex:1;" />
        </div>
      `;

      const startInlineRename = (idx) => {
        const tab = container.querySelector(`[data-sel-step="${idx}"]`);
        const span = tab?.querySelector('span');
        if (!tab || !span) return;
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'fb-sb-inline-input';
        inp.value = workingSteps[idx].title || `Step ${idx + 1}`;
        span.replaceWith(inp);
        inp.focus();
        inp.select();

        let finished = false;
        const commit = () => {
          if (finished) return;
          finished = true;
          workingSteps[idx].title = inp.value.trim() || `Step ${idx + 1}`;
          renderStepBuilderBar();
          renderFieldsEditorList();
          updateLivePreview();
        };
        inp.addEventListener('blur', commit);
        inp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
          if (ev.key === 'Escape') { finished = true; renderStepBuilderBar(); }
        });
      };

      container.querySelectorAll('[data-sel-step]').forEach(tab => {
        tab.addEventListener('click', (e) => {
          if (e.target.closest('[data-del-step]') || e.target.closest('[data-rename-step]') || e.target.tagName === 'INPUT') return;
          activeStepIdx = Number(tab.dataset.selStep);
          previewStep = activeStepIdx;
          renderStepBuilderBar();
          renderFieldsEditorList();
          updateLivePreview();
        });
        tab.addEventListener('dblclick', (e) => {
          if (e.target.closest('[data-del-step]')) return;
          e.stopPropagation();
          startInlineRename(Number(tab.dataset.selStep));
        });
      });

      container.querySelectorAll('[data-rename-step]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          startInlineRename(Number(btn.dataset.renameStep));
        });
      });

      container.querySelectorAll('[data-del-step]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (workingSteps.length <= 1) return;
          const delIdx = Number(btn.dataset.delStep);
          const delId = workingSteps[delIdx].id;
          workingSteps.splice(delIdx, 1);
          const fallbackId = workingSteps[0].id;
          workingFields.forEach(f => { if (f.stepId === delId) f.stepId = fallbackId; });
          if (activeStepIdx >= workingSteps.length) activeStepIdx = workingSteps.length - 1;
          previewStep = activeStepIdx;
          renderStepBuilderBar();
          renderToolbox();
          renderFieldsEditorList();
          updateLivePreview();
        });
      });

      document.getElementById('fbAddStepBtn')?.addEventListener('click', () => {
        const nextNum = workingSteps.length + 1;
        workingSteps.push({ id: `stp-${Date.now().toString(36)}-${nextNum}`, title: `Step ${nextNum}` });
        activeStepIdx = workingSteps.length - 1;
        previewStep = activeStepIdx;
        renderStepBuilderBar();
        renderFieldsEditorList();
        updateLivePreview();
        document.getElementById('fbStepTitleInput')?.focus();
      });

      document.getElementById('fbStepTitleInput')?.addEventListener('input', (e) => {
        const curSt = currentStepObj();
        curSt.title = e.target.value;
        const activeTabLabel = container.querySelector('.fb-sb-tab.active span');
        if (activeTabLabel) activeTabLabel.textContent = `${activeStepIdx + 1}. ${curSt.title || `Step ${activeStepIdx + 1}`}`;
        updateLivePreview();
      });
    }

    function renderToolbox() {
      const box = document.getElementById('fbToolboxGrid');
      if (!box) return;
      const usedKeys = new Set(workingFields.map(f => String(f.key || '').toLowerCase()));
      const usedLabels = new Set(workingFields.map(f => String(f.label || '').toLowerCase()));

      const available = TOOLBOX_PRESETS.filter(p => {
        if (!p.unique) return true;
        return !usedKeys.has(p.key.toLowerCase()) && !usedLabels.has(p.label.toLowerCase());
      });

      box.innerHTML = available.length === 0
        ? `<span style="font-size:12px;color:var(--muted);">All preset fields added — use the custom row below to add more.</span>`
        : available.map(p => {
            const idx = TOOLBOX_PRESETS.indexOf(p);
            return `<button type="button" class="fb-tool-chip" data-add-preset="${idx}">+ ${esc(p.label)}</button>`;
          }).join('');

      box.querySelectorAll('[data-add-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = TOOLBOX_PRESETS[Number(btn.dataset.addPreset)];
          if (!p) return;
          const uniqueKey = workingFields.some(f => f.key === p.key)
            ? `${p.key}_${workingFields.length + 1}`
            : p.key;
          workingFields.push({
            id: `fld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            key: uniqueKey,
            label: p.label,
            type: p.type,
            required: p.required,
            placeholder: p.placeholder || '',
            stepId: currentStepObj().id,
            ...(p.options ? { options: [...p.options] } : {})
          });
          renderToolbox();
          renderFieldsEditorList();
          updateLivePreview();
        });
      });
    }

    function renderFieldsEditorList() {
      const wrap = document.getElementById('fbFieldsList');
      if (!wrap) return;
      const isMulti = draft.layout === 'multi_step';
      const curStep = currentStepObj();
      const visibleEntries = workingFields
        .map((fl, globalIdx) => ({ fl, globalIdx }))
        .filter(({ fl }) => !isMulti || fl.stepId === curStep.id);

      wrap.innerHTML = visibleEntries.length === 0
        ? `<div class="fb-empty-preview" style="padding:14px 12px;">${isMulti ? `No fields in <strong>${esc(curStep.title || `Step ${activeStepIdx + 1}`)}</strong> yet.` : 'No fields added yet.'} Click a toolbox button above to add fields.</div>`
        : visibleEntries.map(({ fl, globalIdx }, pos) => `
        <div class="fb-field-item">
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            <strong>${esc(fl.label)}</strong>
            <span style="color:var(--muted);">(${esc(fl.type)}${fl.required ? ' · req' : ''})</span>
          </span>
          <span class="fb-field-actions">
            <button type="button" class="btn btn-secondary btn-xs" style="padding:3px 6px;" data-move-up="${globalIdx}" ${pos === 0 ? 'disabled' : ''} title="Move up">↑</button>
            <button type="button" class="btn btn-secondary btn-xs" style="padding:3px 6px;" data-move-dn="${globalIdx}" ${pos === visibleEntries.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
            <button type="button" class="btn btn-secondary btn-xs" style="padding:3px 7px;" data-toggle-req="${globalIdx}" title="Toggle required">${fl.required ? 'Req' : 'Opt'}</button>
            <button type="button" class="btn btn-danger btn-xs" style="padding:3px 7px;" data-rm-fld="${globalIdx}" title="Remove">✕</button>
          </span>
        </div>
      `).join('');

      const doneWrap = document.getElementById('fbDoneStepWrap');
      if (doneWrap) {
        if (isMulti) {
          const isLast = activeStepIdx === workingSteps.length - 1;
          doneWrap.innerHTML = `<button type="button" class="fb-done-step-btn" id="fbDoneStepBtn">${isLast ? `Done with ${esc(curStep.title || `Step ${activeStepIdx + 1}`)} → Add Step ${workingSteps.length + 1}` : `Done with ${esc(curStep.title || `Step ${activeStepIdx + 1}`)} → Edit ${esc(workingSteps[activeStepIdx + 1].title)}`}</button>`;
          document.getElementById('fbDoneStepBtn')?.addEventListener('click', () => {
            if (isLast) {
              const nextNum = workingSteps.length + 1;
              workingSteps.push({ id: `stp-${Date.now().toString(36)}-${nextNum}`, title: `Step ${nextNum}` });
              activeStepIdx = workingSteps.length - 1;
            } else {
              activeStepIdx += 1;
            }
            previewStep = activeStepIdx;
            renderStepBuilderBar();
            renderFieldsEditorList();
            updateLivePreview();
          });
        } else {
          doneWrap.innerHTML = '';
        }
      }

      wrap.querySelectorAll('[data-rm-fld]').forEach(btn => btn.addEventListener('click', () => {
        workingFields.splice(Number(btn.dataset.rmFld), 1);
        renderToolbox();
        renderFieldsEditorList();
        updateLivePreview();
      }));
      wrap.querySelectorAll('[data-toggle-req]').forEach(btn => btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.toggleReq);
        workingFields[idx].required = !workingFields[idx].required;
        renderFieldsEditorList();
        updateLivePreview();
      }));
      wrap.querySelectorAll('[data-move-up]').forEach(btn => btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.moveUp);
        if (idx <= 0) return;
        [workingFields[idx - 1], workingFields[idx]] = [workingFields[idx], workingFields[idx - 1]];
        renderFieldsEditorList();
        updateLivePreview();
      }));
      wrap.querySelectorAll('[data-move-dn]').forEach(btn => btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.moveDn);
        if (idx >= workingFields.length - 1) return;
        [workingFields[idx], workingFields[idx + 1]] = [workingFields[idx + 1], workingFields[idx]];
        renderFieldsEditorList();
        updateLivePreview();
      }));

      const countLbl = document.getElementById('fbFieldsCount');
      if (countLbl) countLbl.textContent = String(workingFields.length);
    }

    function updateLivePreview() {
      const card = document.getElementById('fbLivePreviewCard');
      if (!card) return;
      card.classList.toggle('mobile', previewDevice === 'mobile');

      const renderPrevField = (f) => {
        const isFull = f.type === 'textarea' || f.key === 'notes';
        const star = f.required ? ' *' : '';
        if (f.type === 'checkbox') {
          return `<div class="fb-live-field full"><label style="display:flex;align-items:center;gap:7px;font-weight:500;"><input type="checkbox" style="width:auto;" disabled /> ${esc(f.label)}${star}</label></div>`;
        }
        let inp = '';
        if (f.type === 'service') {
          inp = `<select>${(biz.services || []).map(s => `<option ${draft.serviceId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.durationMin}m${s.price > 0 ? ` · $${s.price}` : ''})</option>`).join('')}</select>`;
        } else if (f.type === 'select') {
          inp = `<select><option>${esc(f.placeholder || 'Select…')}</option>${(f.options || []).map(o => `<option>${esc(o)}</option>`).join('')}</select>`;
        } else if (f.type === 'textarea') {
          inp = `<textarea rows="2" placeholder="${esc(f.placeholder || '')}"></textarea>`;
        } else if (f.type === 'date') {
          inp = `<input type="date" value="${tmrStr}" />`;
        } else if (f.type === 'time') {
          return `<div class="fb-live-field full"><label>${esc(f.label)}${star}</label>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:6px;">
              <button type="button" style="padding:7px 4px;border-radius:8px;border:1.5px solid #cbd5e1;background:#fff;font-size:11.5px;font-weight:600;color:#0f172a;">9:00 AM</button>
              <button type="button" disabled style="padding:7px 4px;border-radius:8px;border:1.5px solid #e2e8f0;background:#f1f5f9;font-size:11.5px;font-weight:600;color:#94a3b8;text-decoration:line-through;cursor:not-allowed;" title="Already booked">9:30 AM</button>
              <button type="button" style="padding:7px 4px;border-radius:8px;border:1.5px solid ${esc(brandColor)};background:${esc(brandColor)};font-size:11.5px;font-weight:600;color:#fff;">10:00 AM</button>
              <button type="button" style="padding:7px 4px;border-radius:8px;border:1.5px solid #cbd5e1;background:#fff;font-size:11.5px;font-weight:600;color:#0f172a;">10:30 AM</button>
            </div>
            <span style="font-size:10.5px;color:#64748b;">Taken times appear grayed out &amp; unclickable automatically</span>
          </div>`;
        } else {
          inp = `<input type="${esc(f.type || 'text')}" placeholder="${esc(f.placeholder || '')}" />`;
        }
        return `<div class="fb-live-field ${isFull ? 'full' : ''}"><label>${esc(f.label)}${star}</label>${inp}</div>`;
      };

      const isMulti = draft.layout === 'multi_step';
      const steps = isMulti
        ? workingSteps.map((st, idx) => ({
            title: st.title || `Step ${idx + 1}`,
            fields: workingFields.filter(f => f.stepId === st.id)
          }))
        : [];
      if (previewStep >= steps.length) previewStep = 0;

      let innerPreviewHtml = '';
      if (isMulti) {
        const cur = steps[previewStep] || { title: 'Step 1', fields: [] };
        innerPreviewHtml = `
          <div class="fb-step-bar">
            ${steps.map((st, idx) => `<span class="fb-step-pill ${idx === previewStep ? 'active' : idx < previewStep ? 'done' : ''}" data-prev-jump="${idx}" style="cursor:pointer;">${idx + 1}. ${esc(st.title)}</span>`).join('')}
          </div>
          <div class="fb-live-grid">
            ${cur.fields.length === 0
              ? `<div class="fb-live-field full"><div class="fb-empty-preview"><strong>${esc(cur.title)}</strong> is empty.<br>Add fields from the toolbox on the left.</div></div>`
              : cur.fields.map(renderPrevField).join('')}
          </div>
          <div class="fb-step-nav">
            <button type="button" class="btn btn-secondary btn-xs" id="fbPrevStepBtn" ${previewStep === 0 ? 'style="visibility:hidden;"' : ''}>← Back</button>
            ${previewStep < steps.length - 1
              ? `<button type="button" class="fb-live-submit" style="width:auto;padding:10px 18px;background:${esc(brandColor)};" id="fbNextStepBtn">Next →</button>`
              : `<button type="button" class="fb-live-submit" style="width:auto;padding:10px 18px;background:${esc(brandColor)};" id="fbPreviewSubmitBtn">${esc(draft.submitLabel || 'Submit')}</button>`}
          </div>
        `;
      } else if (workingFields.length === 0) {
        innerPreviewHtml = `
          <div class="fb-live-grid">
            <div class="fb-live-field full"><div class="fb-empty-preview"><strong>Blank Form Preview</strong><br>Add fields from the toolbox on the left to see them appear here live.</div></div>
            <div class="fb-live-field full"><button type="button" class="fb-live-submit" style="background:${esc(brandColor)};" id="fbPreviewSubmitBtn">${esc(draft.submitLabel || 'Submit')}</button></div>
          </div>
        `;
      } else {
        innerPreviewHtml = `
          <div class="fb-live-grid">
            ${workingFields.map(renderPrevField).join('')}
            <div class="fb-live-field full"><button type="button" class="fb-live-submit" style="background:${esc(brandColor)};" id="fbPreviewSubmitBtn">${esc(draft.submitLabel || 'Submit')}</button></div>
          </div>
        `;
      }

      card.innerHTML = `
        <h3>${esc(draft.heading || draft.name || 'Untitled Form')}</h3>
        ${draft.subheading ? `<p class="fb-live-sub">${esc(draft.subheading)}</p>` : ''}
        ${innerPreviewHtml}
        ${showSuccessPreview ? `
          <div class="fb-live-success">
            <strong>✓ Registration Confirmed (LMB-PREVIEW)</strong><br>
            ${esc(draft.successMessage || 'Thank you! Your registration is confirmed.')}
            <div style="font-size:11px;margin-top:4px;opacity:0.85;">${draft.autoFixIfUnavailable ? '⚡ Auto-Fix enabled for busy slots' : 'Strict slot matching'}</div>
          </div>
        ` : ''}
        <div class="fb-live-powered">Powered by <strong>Let<span style="color:#767DF2;">ME</span>Book</strong> · Live Preview</div>
      `;

      document.getElementById('fbPrevStepBtn')?.addEventListener('click', () => { previewStep = Math.max(0, previewStep - 1); activeStepIdx = previewStep; renderStepBuilderBar(); renderFieldsEditorList(); updateLivePreview(); });
      document.getElementById('fbNextStepBtn')?.addEventListener('click', () => { previewStep = Math.min(steps.length - 1, previewStep + 1); activeStepIdx = previewStep; renderStepBuilderBar(); renderFieldsEditorList(); updateLivePreview(); });
      card.querySelectorAll('[data-prev-jump]').forEach(p => p.addEventListener('click', () => { previewStep = Number(p.dataset.prevJump); activeStepIdx = previewStep; renderStepBuilderBar(); renderFieldsEditorList(); updateLivePreview(); }));

      document.getElementById('fbPreviewSubmitBtn')?.addEventListener('click', () => {
        showSuccessPreview = !showSuccessPreview;
        updateLivePreview();
      });

      const siteHint = document.getElementById('fbPreviewSite');
      if (siteHint) siteHint.textContent = draft.targetWebsite || 'any-website.com';
    }

    openModal(isEdit ? `Edit Form: ${existingForm.name}` : 'Create Embeddable Form', `
      <form id="formBuilderForm" class="fb-split">
        <!-- LEFT: Form Editor Controls -->
        <div class="form-grid">
          <div class="field full">
            <label>Form Layout Style</label>
            <div class="layout-picker">
              <button type="button" class="layout-opt ${draft.layout === 'single_page' ? 'selected' : ''}" data-pick-layout="single_page">
                <strong>Single-Page Form</strong>
                <span>All fields together on one card</span>
              </button>
              <button type="button" class="layout-opt ${draft.layout === 'multi_step' ? 'selected' : ''}" data-pick-layout="multi_step">
                <strong>Multi-Step Wizard</strong>
                <span>Details → Date &amp; Time → Notes</span>
              </button>
            </div>
          </div>
          <div class="field full"><label>Form Name (internal) *</label><input class="input" name="name" required value="${esc(draft.name)}" placeholder="e.g. Homepage Booking Form" /></div>
          <div class="field full"><label>Target Website URL (where you will embed it)</label><input class="input" name="targetWebsite" value="${esc(draft.targetWebsite)}" placeholder="https://yourbusiness.com/book" /></div>
          <div class="field"><label>Form Heading</label><input class="input" name="heading" value="${esc(draft.heading)}" placeholder="e.g. Book an Appointment" /></div>
          <div class="field"><label>Submit Button Label</label><input class="input" name="submitLabel" value="${esc(draft.submitLabel)}" placeholder="e.g. Confirm & Book" /></div>
          <div class="field full"><label>Subheading</label><input class="input" name="subheading" value="${esc(draft.subheading)}" placeholder="Optional short helper line" /></div>
          <div class="field full"><label>Status</label>
            <select class="select" name="status">
              <option value="active" ${draft.status !== 'paused' ? 'selected' : ''}>Active</option>
              <option value="paused" ${draft.status === 'paused' ? 'selected' : ''}>Paused</option>
            </select>
          </div>
          <div class="field full"><label>Confirmation Message</label><input class="input" name="successMessage" value="${esc(draft.successMessage)}" placeholder="Shown after the form is submitted" /></div>
          <div class="field full">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" name="autoFixIfUnavailable" ${draft.autoFixIfUnavailable ? 'checked' : ''} />
              Automatically fix requested time to closest free slot if busy
            </label>
          </div>

          <div class="field full" style="border-top:1px solid var(--border);padding-top:12px;">
            <div id="fbStepBuilderArea"></div>
            <label>Field Toolbox — click to add fields to your form</label>
            <div class="fb-toolbox-grid" id="fbToolboxGrid"></div>
            <label style="margin-top:4px;">Added Fields (<span id="fbFieldsCount">${workingFields.length}</span> total)</label>
            <div id="fbFieldsList" style="display:flex;flex-direction:column;gap:6px;margin-bottom:6px;max-height:200px;overflow-y:auto;"></div>
            <div id="fbDoneStepWrap" style="margin-bottom:10px;"></div>
            <div style="display:grid;grid-template-columns:1.2fr 0.8fr 1fr auto;gap:6px;align-items:center;">
              <input class="input" id="newFldLabel" placeholder="Custom field label" style="padding:7px 9px;font-size:12.5px;" />
              <select class="select" id="newFldType" style="padding:7px 7px;font-size:12.5px;">
                <option value="text">Text</option><option value="email">Email</option><option value="tel">Phone</option><option value="date">Date</option><option value="time">Time Slots</option><option value="select">Dropdown</option><option value="textarea">Long text</option><option value="number">Number</option><option value="checkbox">Checkbox</option>
              </select>
              <input class="input" id="newFldOpts" placeholder="Options (a, b)" style="padding:7px 9px;font-size:12.5px;" />
              <button type="button" class="btn btn-secondary btn-xs" id="btnPushField">+ Add</button>
            </div>
          </div>

          <div class="field full" style="display:flex;justify-content:flex-end;gap:8px;flex-direction:row;margin-top:6px;">
            <button type="button" class="btn btn-secondary btn-sm" id="btnCancelFormModal">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm">${isEdit ? 'Save Form Changes' : 'Create Embeddable Form'}</button>
          </div>
        </div>

        <!-- RIGHT: Real-Time Live Preview -->
        <aside class="fb-preview-pane">
          <div class="fb-preview-bar">
            <span class="fb-preview-label"><span class="pulse-dot"></span> Live Form Preview</span>
            <div class="fb-preview-controls">
              <button type="button" class="fb-device-btn active" data-dev="desktop">Desktop</button>
              <button type="button" class="fb-device-btn" data-dev="mobile">Mobile</button>
            </div>
          </div>
          <div style="font-size:11.5px;color:var(--muted);background:rgba(255,255,255,0.75);border:1px solid var(--border);border-radius:8px;padding:5px 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            🌐 Embed target: <strong id="fbPreviewSite">${esc(draft.targetWebsite || 'any-website.com')}</strong>
          </div>
          <div class="fb-preview-stage">
            <div class="fb-live-card" id="fbLivePreviewCard"></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--muted);">
            <span>Updates instantly as you type</span>
            <button type="button" class="btn-link-sm" id="fbToggleSuccessBtn">Toggle confirmation preview</button>
          </div>
        </aside>
      </form>
    `, { wide: true });

    renderStepBuilderBar();
    renderToolbox();
    renderFieldsEditorList();
    updateLivePreview();

    // Instant live bindings (no flicker, preserves focus!)
    const formEl = document.getElementById('formBuilderForm');
    formEl.addEventListener('input', (e) => {
      const name = e.target.name;
      if (!name) return;
      if (e.target.type === 'checkbox') draft[name] = e.target.checked;
      else draft[name] = e.target.value;
      updateLivePreview();
    });
    formEl.addEventListener('change', (e) => {
      const name = e.target.name;
      if (!name) return;
      if (e.target.type === 'checkbox') draft[name] = e.target.checked;
      else draft[name] = e.target.value;
      updateLivePreview();
    });

    modalBody.querySelectorAll('[data-pick-layout]').forEach(btn => {
      btn.addEventListener('click', () => {
        draft.layout = btn.dataset.pickLayout;
        activeStepIdx = 0;
        previewStep = 0;
        modalBody.querySelectorAll('[data-pick-layout]').forEach(b => b.classList.toggle('selected', b.dataset.pickLayout === draft.layout));
        renderStepBuilderBar();
        renderFieldsEditorList();
        updateLivePreview();
      });
    });

    modalBody.querySelectorAll('[data-dev]').forEach(btn => {
      btn.addEventListener('click', () => {
        previewDevice = btn.dataset.dev;
        modalBody.querySelectorAll('[data-dev]').forEach(b => b.classList.toggle('active', b.dataset.dev === previewDevice));
        updateLivePreview();
      });
    });

    document.getElementById('fbToggleSuccessBtn')?.addEventListener('click', () => {
      showSuccessPreview = !showSuccessPreview;
      updateLivePreview();
    });

    document.getElementById('btnPushField')?.addEventListener('click', () => {
      const lbl = document.getElementById('newFldLabel').value.trim();
      if (!lbl) return;
      const type = document.getElementById('newFldType').value;
      const opts = document.getElementById('newFldOpts').value.split(',').map(s => s.trim()).filter(Boolean);
      workingFields.push({
        id: `fld-${Date.now().toString(36)}`,
        key: lbl.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        label: lbl,
        type,
        required: false,
        placeholder: '',
        stepId: currentStepObj().id,
        ...(type === 'select' && opts.length ? { options: opts } : {})
      });
      document.getElementById('newFldLabel').value = '';
      document.getElementById('newFldOpts').value = '';
      renderToolbox();
      renderFieldsEditorList();
      updateLivePreview();
    });

    document.getElementById('btnCancelFormModal')?.addEventListener('click', closeModal);
    formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        name: draft.name.trim(),
        targetWebsite: draft.targetWebsite.trim(),
        heading: draft.heading.trim(),
        subheading: draft.subheading.trim(),
        submitLabel: draft.submitLabel.trim(),
        successMessage: draft.successMessage.trim(),
        serviceId: draft.serviceId,
        status: draft.status,
        layout: draft.layout,
        steps: draft.layout === 'multi_step' ? workingSteps : [],
        autoFixIfUnavailable: draft.autoFixIfUnavailable,
        fields: workingFields
      };
      try {
        if (isEdit) await api.put(`/api/forms/${encodeURIComponent(existingForm.id)}`, payload);
        else await api.post(`/api/businesses/${encodeURIComponent(biz.id)}/forms`, payload);
        closeModal();
        toast(isEdit ? 'Form updated!' : 'New embeddable form created!', 'success');
        await refreshActiveData();
        renderForms();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  // ==================== VIEW 3: NOTIFICATIONS ====================
  function renderNotifications() {
    const biz = activeBiz();
    const n = state.notifications || {
      ownerChannels: { email: { enabled: true }, sms: { enabled: true }, whatsapp: { enabled: false }, webhook: { enabled: false }, inApp: { enabled: true } },
      customerChannels: { email: { enabled: true, includeIcs: true }, sms: { enabled: true, reminderBeforeMin: 60 }, whatsapp: { enabled: false } },
      triggers: { onNewBooking: true, onAutoFixed: true, onConflict: true, onCancel: true },
      emailSubject: 'Confirmed: {{service}} with {{business}} ({{code}})',
      messageTemplate: 'Hi {{name}}, your {{service}} appointment with {{business}} is confirmed for {{date}} at {{time}}. Reference: {{code}}.'
    };
    const oc = n.ownerChannels || {};
    const cc = n.customerChannels || {};
    const tr = n.triggers || {};

    mainContent.innerHTML = `
      <form id="notifConfigForm" style="display:flex;flex-direction:column;gap:18px;">
        <div class="two-col">
          <!-- Owner / Team Notification Preferences -->
          <section class="card">
            <div class="card-header" style="margin-bottom:14px;">
              <div>
                <h2 class="card-title">How YOU Get Notified</h2>
                <p class="card-desc">Choose where new registration &amp; auto-fix alerts are sent for ${esc(biz.name)}.</p>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:10px;">
              <div class="channel-card">
                <div class="channel-card-left">
                  <div class="channel-icon">✉️</div>
                  <div><strong>Email Alert</strong><div style="font-size:12px;color:var(--muted);">Instant summary email</div></div>
                </div>
                <input class="input" style="flex:1;min-width:180px;padding:7px 10px;font-size:12.5px;" name="oc_email_val" value="${esc(oc.email?.recipient || biz.ownerEmail || '')}" placeholder="team@company.com" />
                <label class="switch"><input type="checkbox" name="oc_email_en" ${oc.email?.enabled ? 'checked' : ''} /><span class="slider"></span></label>
              </div>

              <div class="channel-card">
                <div class="channel-card-left">
                  <div class="channel-icon">📱</div>
                  <div><strong>SMS Text Alert</strong><div style="font-size:12px;color:var(--muted);">Fast mobile alert</div></div>
                </div>
                <input class="input" style="flex:1;min-width:180px;padding:7px 10px;font-size:12.5px;" name="oc_sms_val" value="${esc(oc.sms?.recipient || biz.phone || '')}" placeholder="+1 555-0100" />
                <label class="switch"><input type="checkbox" name="oc_sms_en" ${oc.sms?.enabled ? 'checked' : ''} /><span class="slider"></span></label>
              </div>

              <div class="channel-card">
                <div class="channel-card-left">
                  <div class="channel-icon">💬</div>
                  <div><strong>WhatsApp Alert</strong><div style="font-size:12px;color:var(--muted);">WhatsApp Business ping</div></div>
                </div>
                <input class="input" style="flex:1;min-width:180px;padding:7px 10px;font-size:12.5px;" name="oc_wa_val" value="${esc(oc.whatsapp?.recipient || biz.phone || '')}" placeholder="+1 555-0100" />
                <label class="switch"><input type="checkbox" name="oc_wa_en" ${oc.whatsapp?.enabled ? 'checked' : ''} /><span class="slider"></span></label>
              </div>

              <div class="channel-card">
                <div class="channel-card-left">
                  <div class="channel-icon">🔗</div>
                  <div><strong>Webhook / Slack / Zapier</strong><div style="font-size:12px;color:var(--muted);">POST JSON on registration</div></div>
                </div>
                <input class="input" style="flex:1;min-width:180px;padding:7px 10px;font-size:12.5px;" name="oc_wh_val" value="${esc(oc.webhook?.url || '')}" placeholder="https://hooks.slack.com/..." />
                <label class="switch"><input type="checkbox" name="oc_wh_en" ${oc.webhook?.enabled ? 'checked' : ''} /><span class="slider"></span></label>
              </div>

              <div class="channel-card">
                <div class="channel-card-left">
                  <div class="channel-icon">🔔</div>
                  <div><strong>In-App Live Alert</strong><div style="font-size:12px;color:var(--muted);">Show inside LetMEBook CRM</div></div>
                </div>
                <label class="switch"><input type="checkbox" name="oc_inapp_en" ${oc.inApp?.enabled !== false ? 'checked' : ''} /><span class="slider"></span></label>
              </div>
            </div>
          </section>

          <!-- Customer Confirmation & Triggers -->
          <div style="display:flex;flex-direction:column;gap:18px;">
            <section class="card">
              <div class="card-header" style="margin-bottom:14px;">
                <div>
                  <h2 class="card-title">Customer Confirmations</h2>
                  <p class="card-desc">Automatically notify the person right after registration.</p>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;gap:10px;">
                <div class="channel-card">
                  <div class="channel-card-left">
                    <div class="channel-icon">📨</div>
                    <div><strong>Email + Calendar Invite (.ics)</strong></div>
                  </div>
                  <label class="switch"><input type="checkbox" name="cc_email_en" ${cc.email?.enabled !== false ? 'checked' : ''} /><span class="slider"></span></label>
                </div>
                <div class="channel-card">
                  <div class="channel-card-left">
                    <div class="channel-icon">💬</div>
                    <div><strong>SMS Reminder</strong></div>
                  </div>
                  <select class="select" name="cc_sms_min" style="padding:6px 8px;font-size:12.5px;">
                    <option value="30" ${Number(cc.sms?.reminderBeforeMin) === 30 ? 'selected' : ''}>30 min before</option>
                    <option value="60" ${Number(cc.sms?.reminderBeforeMin || 60) === 60 ? 'selected' : ''}>1 hour before</option>
                    <option value="1440" ${Number(cc.sms?.reminderBeforeMin) === 1440 ? 'selected' : ''}>24 hours before</option>
                  </select>
                  <label class="switch"><input type="checkbox" name="cc_sms_en" ${cc.sms?.enabled ? 'checked' : ''} /><span class="slider"></span></label>
                </div>
                <div class="channel-card">
                  <div class="channel-card-left">
                    <div class="channel-icon">📲</div>
                    <div><strong>WhatsApp Confirmation</strong></div>
                  </div>
                  <label class="switch"><input type="checkbox" name="cc_wa_en" ${cc.whatsapp?.enabled ? 'checked' : ''} /><span class="slider"></span></label>
                </div>
              </div>
            </section>

            <section class="card">
              <div class="card-header" style="margin-bottom:10px;"><h2 class="card-title">Event Triggers</h2></div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px;">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="tr_new" ${tr.onNewBooking !== false ? 'checked' : ''} /> On New Registration</label>
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="tr_fix" ${tr.onAutoFixed !== false ? 'checked' : ''} /> On Auto-Fixed Slot</label>
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="tr_conflict" ${tr.onConflict !== false ? 'checked' : ''} /> On Conflict Detected</label>
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="tr_cancel" ${tr.onCancel !== false ? 'checked' : ''} /> On Cancellation</label>
              </div>
            </section>
          </div>
        </div>

        <section class="card">
          <div class="card-header" style="margin-bottom:12px;">
            <div>
              <h2 class="card-title">Automatic Email Calendar Invite (SMTP + .ics)</h2>
              <p class="card-desc">Automatically emails a real <code>.ics</code> calendar invite (with Yes / Maybe / No RSVP buttons in Gmail, Outlook &amp; Apple Mail) to the registrant's email.</p>
            </div>
            <label class="switch" title="Enable real SMTP email invites"><input type="checkbox" name="smtp_enabled" ${n.smtp?.enabled ? 'checked' : ''} /><span class="slider"></span></label>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
            <button type="button" class="fb-tool-chip" data-smtp-preset="gmail">Gmail Preset</button>
            <button type="button" class="fb-tool-chip" data-smtp-preset="outlook">Outlook / 365 Preset</button>
            <button type="button" class="fb-tool-chip" data-smtp-preset="brevo">Brevo Preset</button>
          </div>
          <div class="form-grid">
            <div class="field"><label>SMTP Host</label><input class="input" name="smtp_host" id="smtpHost" value="${esc(n.smtp?.host || '')}" placeholder="smtp.gmail.com" /></div>
            <div class="field"><label>Port</label><input class="input" type="number" name="smtp_port" id="smtpPort" value="${esc(n.smtp?.port || 587)}" placeholder="587 (STARTTLS) or 465 (TLS)" /></div>
            <div class="field"><label>SMTP Username / Email</label><input class="input" name="smtp_user" value="${esc(n.smtp?.user || '')}" placeholder="you@gmail.com" /></div>
            <div class="field"><label>App Password / API Key</label><input class="input" type="password" name="smtp_pass" value="${esc(n.smtp?.pass || '')}" placeholder="16-char Gmail App Password" /></div>
            <div class="field"><label>From Name</label><input class="input" name="smtp_fromName" value="${esc(n.smtp?.fromName || biz.name || '')}" placeholder="Redz" /></div>
            <div class="field"><label>From Email</label><input class="input" type="email" name="smtp_fromEmail" value="${esc(n.smtp?.fromEmail || biz.ownerEmail || '')}" placeholder="you@gmail.com" /></div>
          </div>
        </section>

        <section class="card">
          <div class="card-header" style="margin-bottom:12px;">
            <div>
              <h2 class="card-title">Confirmation Message Template</h2>
              <p class="card-desc">Merge tags supported: <code>{{name}}</code>, <code>{{service}}</code>, <code>{{business}}</code>, <code>{{date}}</code>, <code>{{time}}</code>, <code>{{code}}</code></p>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="btnSendTestNotif">Send Test Notification</button>
              <button type="submit" class="btn btn-primary btn-sm">Save Notification Settings</button>
            </div>
          </div>
          <div class="form-grid">
            <div class="field full"><label>Email Subject</label><input class="input" name="emailSubject" value="${esc(n.emailSubject || '')}" /></div>
            <div class="field full"><label>Message Body (Email / SMS / WhatsApp)</label><textarea class="textarea" rows="3" name="messageTemplate">${esc(n.messageTemplate || '')}</textarea></div>
          </div>
        </section>
      </form>

      <section class="card">
        <div class="card-header" style="margin-bottom:12px;">
          <div>
            <h2 class="card-title">Recent Notification Delivery Log</h2>
            <p class="card-desc">Live log of alerts triggered across your enabled channels (simulated locally for safe testing).</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="crm-table">
            <thead>
              <tr><th>Channel</th><th>Recipient</th><th>Target</th><th>Subject / Message</th><th>Status</th><th>Time</th></tr>
            </thead>
            <tbody>
              ${state.notificationLogs.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px;">No notifications sent yet. Click "Send Test Notification" above!</td></tr>` : state.notificationLogs.slice(0, 20).map(l => `
                <tr>
                  <td><span class="site-chip">${esc(l.channel)}</span></td>
                  <td style="text-transform:capitalize;font-weight:500;">${esc(l.recipientType)}</td>
                  <td style="font-size:12px;color:var(--muted);">${esc(l.target)}</td>
                  <td>
                    <div style="font-weight:600;font-size:12.5px;">${esc(l.subject)}</div>
                    <div style="font-size:11.5px;color:var(--muted);max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(l.message)}</div>
                  </td>
                  <td><span class="badge badge-confirmed">${esc(l.status)}</span></td>
                  <td style="font-size:12px;color:var(--muted);">${esc(api.relativeTime(l.createdAt))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.getElementById('notifConfigForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const updated = {
        ownerChannels: {
          email: { enabled: fd.get('oc_email_en') === 'on', recipient: fd.get('oc_email_val').trim() },
          sms: { enabled: fd.get('oc_sms_en') === 'on', recipient: fd.get('oc_sms_val').trim() },
          whatsapp: { enabled: fd.get('oc_wa_en') === 'on', recipient: fd.get('oc_wa_val').trim() },
          webhook: { enabled: fd.get('oc_wh_en') === 'on', url: fd.get('oc_wh_val').trim() },
          inApp: { enabled: fd.get('oc_inapp_en') === 'on' }
        },
        customerChannels: {
          email: { enabled: fd.get('cc_email_en') === 'on', includeIcs: true },
          sms: { enabled: fd.get('cc_sms_en') === 'on', reminderBeforeMin: Number(fd.get('cc_sms_min') || 60) },
          whatsapp: { enabled: fd.get('cc_wa_en') === 'on' }
        },
        triggers: {
          onNewBooking: fd.get('tr_new') === 'on',
          onAutoFixed: fd.get('tr_fix') === 'on',
          onConflict: fd.get('tr_conflict') === 'on',
          onCancel: fd.get('tr_cancel') === 'on'
        },
        emailSubject: fd.get('emailSubject').trim(),
        messageTemplate: fd.get('messageTemplate').trim(),
        smtp: {
          enabled: fd.get('smtp_enabled') === 'on',
          host: fd.get('smtp_host').trim(),
          port: Number(fd.get('smtp_port') || 587),
          secure: Number(fd.get('smtp_port') || 587) === 465,
          user: fd.get('smtp_user').trim(),
          pass: fd.get('smtp_pass'),
          fromName: fd.get('smtp_fromName').trim(),
          fromEmail: fd.get('smtp_fromEmail').trim()
        }
      };
      try {
        await api.put(`/api/businesses/${encodeURIComponent(biz.id)}/notifications`, { notifications: updated });
        toast('Notification preferences saved!', 'success');
        await refreshActiveData();
        renderNotifications();
      } catch (err) { toast(err.message, 'error'); }
    });

    mainContent.querySelectorAll('[data-smtp-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hostEl = document.getElementById('smtpHost');
        const portEl = document.getElementById('smtpPort');
        const p = btn.dataset.smtpPreset;
        if (p === 'gmail') { hostEl.value = 'smtp.gmail.com'; portEl.value = '465'; }
        else if (p === 'outlook') { hostEl.value = 'smtp.office365.com'; portEl.value = '587'; }
        else if (p === 'brevo') { hostEl.value = 'smtp-relay.brevo.com'; portEl.value = '587'; }
        toast(`Applied ${p} SMTP host & port — save and send a test invite.`, 'info');
      });
    });

    document.getElementById('btnSendTestNotif')?.addEventListener('click', async () => {
      try {
        const res = await api.post(`/api/businesses/${encodeURIComponent(biz.id)}/notifications/test`, {});
        if (res.smtp?.attempted) {
          toast(res.smtp.sent ? 'Real .ics calendar invite emailed!' : `SMTP error: ${res.smtp.error}`, res.smtp.sent ? 'success' : 'error');
        } else {
          toast(`Sent ${res.sentCount} simulated alert(s). Enable SMTP above to send real .ics email invites.`, 'info');
        }
        await refreshActiveData();
        renderNotifications();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  // ==================== VIEW 4: SCHEDULE & AGENDA ====================
  function renderOverview() {
    const biz = activeBiz();
    const st = biz.stats || {};
    const conflictCount = state.conflicts.length;

    mainContent.innerHTML = `
      ${conflictCount > 0 ? `
        <div class="alert-banner">
          <div>
            <h4>⚠ ${conflictCount} Scheduling Conflict${conflictCount > 1 ? 's' : ''} Detected</h4>
            <p>Overlaps, buffer violations, or break/blackout collisions were found in ${esc(biz.name)}.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="ovPreviewFix">Preview Fix Plan</button>
            <button type="button" class="btn btn-primary btn-sm" id="ovAutoFixNow">⚡ Auto-Fix All Now</button>
          </div>
        </div>
      ` : `
        <div class="ok-banner">
          <span><strong>✓ Schedule Healthy</strong> — Zero conflicts detected across ${esc(biz.name)}.</span>
          <button type="button" class="btn btn-secondary btn-xs" id="ovSimConflict">Simulate Conflict Test</button>
        </div>
      `}

      <div class="stats-grid">
        <div class="stat-card"><div class="stat-label">Upcoming</div><div class="stat-value">${st.upcomingBookings ?? 0}</div><div class="stat-hint">${st.totalBookings ?? 0} total registrations</div></div>
        <div class="stat-card clickable ${conflictCount > 0 ? 'alert' : ''}" id="statConflictCard"><div class="stat-label">Active Conflicts</div><div class="stat-value" style="color:${conflictCount > 0 ? 'var(--danger)' : 'var(--success)'};">${conflictCount}</div><div class="stat-hint">${conflictCount > 0 ? 'Click to resolve →' : 'All slots protected'}</div></div>
        <div class="stat-card"><div class="stat-label">Auto-Fixed</div><div class="stat-value" style="color:var(--primary);">${st.autoFixedCount ?? 0}</div><div class="stat-hint">Resolved automatically</div></div>
        <div class="stat-card clickable" id="statServicesCard"><div class="stat-label">Services / Staff</div><div class="stat-value">${(biz.services || []).length} / ${(biz.staff || []).filter(s => s.active !== false).length}</div><div class="stat-hint">Manage account →</div></div>
      </div>

      <section class="card">
        <div class="card-header">
          <div><h2 class="card-title">Appointments Agenda</h2><p class="card-desc">Click a booking to open it in the CRM drawer, download .ics, or resolve conflicts.</p></div>
          <div class="toolbar">
            <input type="search" class="input" id="filterSearch" placeholder="Search name, site…" style="width:165px;padding:7px 10px;font-size:12.5px;" value="${esc(state.filters.search)}" />
            <input type="date" class="input" id="filterDate" style="padding:6px 10px;font-size:12.5px;" value="${esc(state.filters.date)}" />
            <select class="select" id="filterStatus" style="padding:6px 10px;font-size:12.5px;">
              <option value="all" ${state.filters.status === 'all' ? 'selected' : ''}>All statuses</option>
              <option value="conflict" ${state.filters.status === 'conflict' ? 'selected' : ''}>Conflicts only</option>
              <option value="confirmed" ${state.filters.status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
              <option value="auto_fixed" ${state.filters.status === 'auto_fixed' ? 'selected' : ''}>Auto-Fixed</option>
              <option value="completed" ${state.filters.status === 'completed' ? 'selected' : ''}>Completed</option>
            </select>
          </div>
        </div>
        <div class="booking-list">
          ${state.bookings.length === 0 ? `<div class="empty-state">No appointments match the current filter.</div>` : state.bookings.map(renderBookingRow).join('')}
        </div>
      </section>
    `;

    document.getElementById('ovPreviewFix')?.addEventListener('click', () => runAutoFixAll(true));
    document.getElementById('ovAutoFixNow')?.addEventListener('click', () => runAutoFixAll(false));
    document.getElementById('ovSimConflict')?.addEventListener('click', simulateConflict);
    document.getElementById('statConflictCard')?.addEventListener('click', () => switchView('autofixer'));
    document.getElementById('statServicesCard')?.addEventListener('click', () => switchView('setup'));
    document.getElementById('filterSearch')?.addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      clearTimeout(window.__lmbSearch);
      window.__lmbSearch = setTimeout(async () => { await refreshActiveData(); renderOverview(); }, 220);
    });
    document.getElementById('filterDate')?.addEventListener('change', async (e) => { state.filters.date = e.target.value; await refreshActiveData(); renderOverview(); });
    document.getElementById('filterStatus')?.addEventListener('change', async (e) => { state.filters.status = e.target.value; await refreshActiveData(); renderOverview(); });
    bindBookingRowActions();
  }

  function renderBookingRow(b) {
    const hasConflict = Boolean(b.conflict);
    const statusLabel = { confirmed: 'Confirmed', auto_fixed: 'Auto-Fixed', completed: 'Completed', cancelled: 'Cancelled' }[b.status] || b.status;
    return `
      <div class="booking-row ${hasConflict ? 'has-conflict' : ''}">
        <div class="bk-time-col">
          <div class="bk-time-main">${esc(api.formatTime12(b.startTime))}</div>
          <div class="bk-time-date">${esc(api.formatPrettyDate(b.date))}</div>
        </div>
        <div>
          <div class="bk-info-top">
            <span class="bk-customer">${esc(b.customerName)}</span>
            <span class="badge badge-${hasConflict ? 'conflict' : esc(b.status)}">${hasConflict ? '⚠ Conflict' : statusLabel}</span>
            <span class="badge badge-source">🌐 ${esc(b.sourceDomain || b.source)}</span>
            <span style="font-size:11.5px;color:var(--muted);">${esc(b.code || '')}</span>
          </div>
          <div class="bk-meta">${esc(b.serviceName)} (${b.durationMin}m) · ${esc(b.staffName || 'Unassigned')}${b.formName ? ` · ${esc(b.formName)}` : ''}</div>
          ${hasConflict ? `<div class="bk-conflict-note">${b.conflict.issues.map(i => esc(i.message)).join(' · ')}</div>` : ''}
          ${!hasConflict && b.autoFixNote ? `<div class="bk-autofix-note">⚡ ${esc(b.autoFixNote)}</div>` : ''}
        </div>
        <div class="bk-row-actions">
          ${hasConflict ? `<button type="button" class="btn btn-primary btn-xs" data-fix-booking="${esc(b.id)}">⚡ Fix</button>` : ''}
          <button type="button" class="btn btn-secondary btn-xs" data-crm-booking="${esc(b.id)}">CRM</button>
          <a class="btn btn-secondary btn-xs" href="/api/bookings/${esc(b.id)}/ics">.ics</a>
          <button type="button" class="btn btn-danger btn-xs" data-del-booking="${esc(b.id)}">✕</button>
        </div>
      </div>
    `;
  }

  function bindBookingRowActions() {
    mainContent.querySelectorAll('[data-fix-booking]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const res = await api.post(`/api/bookings/${encodeURIComponent(btn.dataset.fixBooking)}/autofix`, {});
          toast(`Auto-fixed ${res.booking.customerName} → ${res.booking.date} ${api.formatTime12(res.booking.startTime)}`, 'success');
          await refreshBusinessesList(); await refreshActiveData(); render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    mainContent.querySelectorAll('[data-crm-booking]').forEach(btn => {
      btn.addEventListener('click', () => openLeadDrawer(btn.dataset.crmBooking));
    });
    mainContent.querySelectorAll('[data-del-booking]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await api.del(`/api/bookings/${encodeURIComponent(btn.dataset.delBooking)}`);
          toast('Registration deleted.');
          await refreshBusinessesList(); await refreshActiveData(); render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  // ==================== VIEW 5: AUTO-FIXER CONSOLE ====================
  function renderAutoFixer() {
    const biz = activeBiz();
    mainContent.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">Conflict Resolution Engine</h2><p class="card-desc">Automatically detects double-bookings, buffer overlaps, closed hours/breaks &amp; blackout collisions.</p></div>
          <div class="toolbar">
            <button type="button" class="btn btn-secondary btn-sm" id="afSimulateBtn">+ Simulate Conflict</button>
            <button type="button" class="btn btn-secondary btn-sm" id="afPreviewBtn" ${state.conflicts.length === 0 ? 'disabled' : ''}>Preview Plan</button>
            <button type="button" class="btn btn-primary btn-sm" id="afRunAllBtn" ${state.conflicts.length === 0 ? 'disabled' : ''}>⚡ Auto-Fix All (${state.conflicts.length})</button>
          </div>
        </div>
        ${state.conflicts.length === 0 ? `
          <div class="empty-state"><strong style="color:var(--success);font-size:15px;">✓ Zero conflicts detected!</strong><br><br>Click <strong>"+ Simulate Conflict"</strong> above to test automatic resolution.</div>
        ` : `
          <div style="display:flex;flex-direction:column;gap:14px;">
            ${state.conflicts.map(c => {
              const b = c.booking;
              return `
                <div class="conflict-card ${c.severity === 'warning' ? 'warning' : ''}">
                  <div class="conflict-head">
                    <div>
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <span class="badge ${c.severity === 'critical' ? 'badge-conflict' : 'badge-warning'}">${c.severity === 'critical' ? 'Critical Conflict' : 'Buffer Warning'}</span>
                        <strong>${esc(b.customerName)}</strong>
                        <span style="font-size:12px;color:var(--muted);">${esc(b.code)} · ${esc(b.serviceName)}</span>
                      </div>
                      <div style="font-size:12.5px;color:var(--text-soft);margin-top:4px;">Current: <strong>${esc(api.formatPrettyDate(b.date))} at ${esc(api.formatTime12(b.startTime))}–${esc(api.formatTime12(b.endTime))}</strong> (${esc(b.staffName)})</div>
                      <div class="issue-list">${c.issues.map(i => `<div>• ${esc(i.message)}</div>`).join('')}</div>
                    </div>
                    <button type="button" class="btn btn-primary btn-xs" data-auto-one="${esc(b.id)}">Apply Best Fix</button>
                  </div>
                  <div class="suggestion-grid">
                    ${(c.suggestions || []).map((sug, idx) => `
                      <button type="button" class="suggestion-btn" data-apply-slot="${esc(b.id)}" data-sug-idx="${idx}">
                        <strong>${esc(api.formatPrettyDate(sug.date))} · ${esc(sug.label)}</strong>
                        <span>${esc(sug.staffName)} · ${esc(sug.reason)}</span>
                      </button>
                    `).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>

      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">Daily Gap Optimizer</h2><p class="card-desc">Compact a day's schedule to recover dead time while protecting all buffers.</p></div>
          <div class="toolbar">
            <input type="date" class="input" id="optDateInput" value="${esc(state.optimizeDate)}" />
            <button type="button" class="btn btn-secondary btn-sm" id="optPreviewBtn">Preview</button>
            <button type="button" class="btn btn-primary btn-sm" id="optApplyBtn">Compact Schedule</button>
          </div>
        </div>
        <div id="optResultArea" style="font-size:13px;color:var(--muted);">Select a date to optimize ${esc(biz.name)}.</div>
      </div>
    `;

    document.getElementById('afSimulateBtn')?.addEventListener('click', simulateConflict);
    document.getElementById('afPreviewBtn')?.addEventListener('click', () => runAutoFixAll(true));
    document.getElementById('afRunAllBtn')?.addEventListener('click', () => runAutoFixAll(false));
    mainContent.querySelectorAll('[data-auto-one]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const res = await api.post(`/api/bookings/${encodeURIComponent(btn.dataset.autoOne)}/autofix`, {});
        toast(`Fixed ${res.booking.customerName} → ${res.booking.date} ${api.formatTime12(res.booking.startTime)}`, 'success');
        await refreshBusinessesList(); await refreshActiveData(); renderAutoFixer();
      });
    });
    mainContent.querySelectorAll('[data-apply-slot]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const c = state.conflicts.find(x => x.bookingId === btn.dataset.applySlot);
        const slot = c?.suggestions?.[Number(btn.dataset.sugIdx)];
        if (!slot) return;
        await api.post(`/api/bookings/${encodeURIComponent(btn.dataset.applySlot)}/autofix`, { slot });
        toast(`Moved to ${api.formatPrettyDate(slot.date)} at ${slot.label}`, 'success');
        await refreshBusinessesList(); await refreshActiveData(); renderAutoFixer();
      });
    });
    document.getElementById('optDateInput')?.addEventListener('change', (e) => { state.optimizeDate = e.target.value; });
    document.getElementById('optPreviewBtn')?.addEventListener('click', () => runOptimizeDay(true));
    document.getElementById('optApplyBtn')?.addEventListener('click', () => runOptimizeDay(false));
  }

  async function runAutoFixAll(dryRun) {
    const biz = activeBiz();
    try {
      const res = await api.post(`/api/businesses/${encodeURIComponent(biz.id)}/autofix`, { dryRun });
      if (dryRun) {
        openModal('Auto-Fix Plan Preview', `
          <p style="margin-top:0;font-size:13.5px;color:var(--text-soft);">LetMEBook can resolve <strong>${res.fixedCount}</strong> conflict(s) and notify affected registrants.</p>
          <div style="display:flex;flex-direction:column;gap:10px;margin:16px 0;">
            ${(res.actions || []).map(a => `
              <div class="item-card" style="flex-direction:column;align-items:flex-start;">
                <strong>${esc(a.customerName)}</strong>
                <div style="font-size:12.5px;color:var(--muted);">From: ${esc(a.from.date)} ${esc(api.formatTime12(a.from.startTime))} → To: <strong style="color:var(--primary);">${esc(a.to?.date || '')} ${esc(api.formatTime12(a.to?.startTime || ''))}</strong> (${esc(a.reason)})</div>
              </div>
            `).join('')}
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="mCancelFix">Cancel</button>
            <button type="button" class="btn btn-primary btn-sm" id="mApplyFix">Apply All Fixes</button>
          </div>
        `);
        document.getElementById('mCancelFix')?.addEventListener('click', closeModal);
        document.getElementById('mApplyFix')?.addEventListener('click', async () => { closeModal(); await runAutoFixAll(false); });
      } else {
        toast(`Auto-Fixed ${res.fixedCount} conflict(s) & dispatched notifications!`, 'success');
        await refreshBusinessesList(); await refreshActiveData(); render();
      }
    } catch (err) { toast(err.message, 'error'); }
  }

  async function runOptimizeDay(dryRun) {
    const biz = activeBiz();
    const area = document.getElementById('optResultArea');
    const res = await api.post(`/api/businesses/${encodeURIComponent(biz.id)}/optimize-day`, { date: state.optimizeDate, dryRun });
    area.innerHTML = res.moves.length === 0
      ? `<div class="ok-banner"><strong>Already compact!</strong> Idle gap: ${res.idleMinutesBefore}m.</div>`
      : `<div class="ok-banner" style="background:#eef2ff;border-color:#c7d2fe;color:#312e81;flex-direction:column;align-items:flex-start;"><strong>${dryRun ? 'Preview:' : 'Applied!'} Saved ${res.savedMinutes} min (${res.idleMinutesBefore}m → ${res.idleMinutesAfter}m)</strong><div>${res.moves.map(m => `• ${esc(m.customerName)}: ${esc(api.formatTime12(m.from))} → <strong>${esc(api.formatTime12(m.to))}</strong>`).join('<br>')}</div></div>`;
    if (!dryRun && res.moves.length > 0) { toast(`Saved ${res.savedMinutes} minutes!`, 'success'); await refreshActiveData(); }
  }

  async function simulateConflict() {
    const biz = activeBiz();
    await api.post(`/api/businesses/${encodeURIComponent(biz.id)}/simulate-conflict`, {});
    toast('Simulated overlap conflict added!', 'info');
    await refreshBusinessesList(); await refreshActiveData(); render();
  }

  // ==================== VIEW 6: BUSINESS ACCOUNT SETUP ====================
  function renderSetup() {
    const biz = activeBiz();
    const tabs = [
      ['account', 'Account Profile'],
      ['services', 'Services'],
      ['staff', 'Staff / Resources'],
      ['hours', 'Hours & Breaks'],
      ['blackouts', 'Blackout Dates']
    ];
    let body = '';
    if (state.setupTab === 'account') body = renderSetupAccount(biz);
    else if (state.setupTab === 'services') body = renderSetupServices(biz);
    else if (state.setupTab === 'staff') body = renderSetupStaff(biz);
    else if (state.setupTab === 'hours') body = renderSetupHours(biz);
    else body = renderSetupBlackouts(biz);

    mainContent.innerHTML = `
      <div class="card">
        <div class="subtabs">
          ${tabs.map(([id, label]) => `<button type="button" class="subtab ${state.setupTab === id ? 'active' : ''}" data-setup-tab="${id}">${label}</button>`).join('')}
        </div>
        <div style="margin-top:18px;">${body}</div>
      </div>
    `;
    mainContent.querySelectorAll('[data-setup-tab]').forEach(btn => {
      btn.addEventListener('click', () => { state.setupTab = btn.dataset.setupTab; renderSetup(); });
    });
    bindSetupEvents(biz);
  }

  function renderSetupAccount(biz) {
    return `
      <form id="accountForm" class="form-grid">
        <div class="field"><label>Business Name *</label><input class="input" name="name" value="${esc(biz.name)}" required /></div>
        <div class="field"><label>URL Slug (used in /book/slug)</label><input class="input" name="slug" value="${esc(biz.slug)}" required /></div>
        <div class="field"><label>Owner / Contact Name</label><input class="input" name="ownerName" value="${esc(biz.ownerName || '')}" /></div>
        <div class="field"><label>Owner Email (default notifications)</label><input class="input" type="email" name="ownerEmail" value="${esc(biz.ownerEmail || '')}" /></div>
        <div class="field"><label>Business Phone (SMS / WhatsApp)</label><input class="input" name="phone" value="${esc(biz.phone || '')}" /></div>
        <div class="field"><label>Primary Website URL</label><input class="input" name="website" value="${esc(biz.website || '')}" placeholder="https://yourbusiness.com" /></div>
        <div class="field full"><label>Tagline / Welcome Message</label><input class="input" name="tagline" value="${esc(biz.tagline || '')}" /></div>
        <div class="field"><label>Location / Meeting Type</label><input class="input" name="location" value="${esc(biz.location || '')}" /></div>
        <div class="field"><label>Brand Color</label><input class="input" type="color" name="brandColor" style="height:40px;padding:4px;" value="${esc(biz.brandColor || '#4f46e5')}" /></div>
        <div class="field"><label>Slot Interval</label>
          <select class="select" name="slotStepMin">${[15, 20, 30, 45, 60].map(n => `<option value="${n}" ${Number(biz.slotStepMin) === n ? 'selected' : ''}>Every ${n} min</option>`).join('')}</select>
        </div>
        <div class="field"><label>Staff Auto-Assign Strategy</label>
          <select class="select" name="autoAssignStrategy">
            <option value="least_loaded" ${biz.autoAssignStrategy === 'least_loaded' ? 'selected' : ''}>Least Loaded</option>
            <option value="round_robin" ${biz.autoAssignStrategy === 'round_robin' ? 'selected' : ''}>Round Robin</option>
            <option value="first_available" ${biz.autoAssignStrategy === 'first_available' ? 'selected' : ''}>First Available</option>
          </select>
        </div>
        <div class="field full"><label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="autoFixOnSubmit" ${biz.autoFixOnSubmit !== false ? 'checked' : ''} /> Auto-fix incoming form submissions to closest open slot when busy</label></div>
        <div class="field full" style="display:flex;flex-direction:row;justify-content:space-between;padding-top:8px;">
          <button type="button" class="btn btn-danger btn-sm" id="btnDeleteBiz">Delete Business Account</button>
          <button type="submit" class="btn btn-primary btn-sm">Save Business Account</button>
        </div>
      </form>
    `;
  }

  function renderSetupServices(biz) {
    return `
      <div class="card-header"><div><h3 class="card-title">Services</h3><p class="card-desc">Durations &amp; buffers drive the LetMEBook auto-scheduler.</p></div><button type="button" class="btn btn-primary btn-sm" id="btnAddService">+ Add Service</button></div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${(biz.services || []).map((s, idx) => `
          <div class="item-card">
            <div style="display:flex;align-items:center;gap:12px;"><div class="color-dot" style="background:${esc(s.color || biz.brandColor)};"></div><div><strong>${esc(s.name)}</strong><div style="font-size:12.5px;color:var(--muted);">${s.durationMin}m · Buffer ${s.bufferBeforeMin || 0}m/${s.bufferAfterMin || 0}m · ${s.price > 0 ? `$${s.price}` : 'Free'}</div></div></div>
            <button type="button" class="btn btn-danger btn-xs" data-del-service="${idx}">Remove</button>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderSetupStaff(biz) {
    return `
      <div class="card-header"><div><h3 class="card-title">Staff / Resources</h3><p class="card-desc">Team members, rooms, or bays that accept bookings in parallel.</p></div><button type="button" class="btn btn-primary btn-sm" id="btnAddStaff">+ Add Resource</button></div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${(biz.staff || []).map((st, idx) => `
          <div class="item-card">
            <div style="display:flex;align-items:center;gap:12px;"><div class="color-dot" style="background:${esc(st.color || biz.brandColor)};"></div><div><strong>${esc(st.name)}</strong> ${st.active === false ? '<span class="badge badge-cancelled">Inactive</span>' : '<span class="badge badge-confirmed">Active</span>'}<div style="font-size:12.5px;color:var(--muted);">${esc(st.role || 'Team Member')}</div></div></div>
            <div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-xs" data-toggle-staff="${idx}">${st.active === false ? 'Enable' : 'Pause'}</button><button type="button" class="btn btn-danger btn-xs" data-del-staff="${idx}">Remove</button></div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderSetupHours(biz) {
    return `
      <form id="hoursForm">
        <div class="card-header"><div><h3 class="card-title">Working Hours &amp; Breaks</h3></div><button type="submit" class="btn btn-primary btn-sm">Save Hours</button></div>
        ${DAY_NAMES.map((dayName, d) => {
          const cfg = (biz.weeklyHours && biz.weeklyHours[String(d)]) || { enabled: false, start: '09:00', end: '17:00', breaks: [] };
          const br = (cfg.breaks && cfg.breaks[0]) || { start: '', end: '' };
          return `<div class="hours-row"><label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13.5px;"><input type="checkbox" name="en_${d}" ${cfg.enabled ? 'checked' : ''} /> ${dayName}</label><div class="hours-controls"><input type="time" class="input" style="padding:6px 8px;" name="start_${d}" value="${esc(cfg.start || '09:00')}" /><span>to</span><input type="time" class="input" style="padding:6px 8px;" name="end_${d}" value="${esc(cfg.end || '17:00')}" /><span style="color:var(--muted);margin-left:8px;">Break:</span><input type="time" class="input" style="padding:6px 8px;" name="bstart_${d}" value="${esc(br.start || '')}" /><span>–</span><input type="time" class="input" style="padding:6px 8px;" name="bend_${d}" value="${esc(br.end || '')}" /></div></div>`;
        }).join('')}
      </form>
    `;
  }

  function renderSetupBlackouts(biz) {
    const list = biz.blackoutDates || [];
    return `
      <form id="addBlackoutForm" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
        <input type="date" class="input" id="boDate" required min="${api.todayStr()}" />
        <input type="text" class="input" id="boReason" placeholder="Reason (Holiday, Training)" style="flex:1;min-width:200px;" />
        <button type="submit" class="btn btn-primary btn-sm">Add Blackout Date</button>
      </form>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${list.length === 0 ? `<div class="empty-state">No blackout dates configured.</div>` : list.map((bo, idx) => {
          const date = typeof bo === 'string' ? bo : bo.date;
          const reason = typeof bo === 'string' ? 'Closed' : (bo.reason || 'Closed');
          return `<div class="item-card"><div><strong>${esc(api.formatFullDate(date))}</strong> — <span style="color:var(--muted);">${esc(reason)}</span></div><button type="button" class="btn btn-danger btn-xs" data-del-bo="${idx}">Remove</button></div>`;
        }).join('')}
      </div>
    `;
  }

  async function saveBusinessPatch(patch, msg = 'Saved!') {
    const biz = activeBiz();
    try {
      const res = await api.put(`/api/businesses/${encodeURIComponent(biz.id)}`, patch);
      toast(res.conflictsFound > 0 ? `${msg} (${res.conflictsFound} conflict(s) detected)` : msg, res.conflictsFound > 0 ? 'info' : 'success');
      await refreshBusinessesList(); await refreshActiveData(); renderSetup();
    } catch (err) { toast(err.message, 'error'); }
  }

  function bindSetupEvents(biz) {
    document.getElementById('accountForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      saveBusinessPatch({
        name: fd.get('name').trim(),
        slug: fd.get('slug').trim(),
        ownerName: fd.get('ownerName').trim(),
        ownerEmail: fd.get('ownerEmail').trim(),
        phone: fd.get('phone').trim(),
        website: fd.get('website').trim(),
        tagline: fd.get('tagline').trim(),
        location: fd.get('location').trim(),
        brandColor: fd.get('brandColor'),
        slotStepMin: Number(fd.get('slotStepMin')),
        autoAssignStrategy: fd.get('autoAssignStrategy'),
        autoFixOnSubmit: fd.get('autoFixOnSubmit') === 'on'
      }, 'Business account updated!');
    });
    document.getElementById('btnDeleteBiz')?.addEventListener('click', async () => {
      await api.del(`/api/businesses/${encodeURIComponent(biz.id)}`);
      toast('Business account deleted.');
      await refreshBusinessesList(); await refreshActiveData(); render();
    });
    document.getElementById('btnAddService')?.addEventListener('click', () => {
      openModal('Add Service', `
        <form id="newSrvForm" class="form-grid">
          <div class="field full"><label>Service Name *</label><input class="input" name="name" required /></div>
          <div class="field"><label>Duration (min)</label><input class="input" type="number" name="durationMin" value="30" required /></div>
          <div class="field"><label>Price ($)</label><input class="input" type="number" name="price" value="0" /></div>
          <div class="field"><label>Buffer Before (min)</label><input class="input" type="number" name="bufferBeforeMin" value="5" /></div>
          <div class="field"><label>Buffer After (min)</label><input class="input" type="number" name="bufferAfterMin" value="10" /></div>
          <div class="field full" style="display:flex;justify-content:flex-end;flex-direction:row;"><button type="submit" class="btn btn-primary btn-sm">Add Service</button></div>
        </form>
      `);
      document.getElementById('newSrvForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const srv = { id: `srv-${Date.now().toString(36)}`, name: fd.get('name').trim(), durationMin: Number(fd.get('durationMin')), price: Number(fd.get('price')), bufferBeforeMin: Number(fd.get('bufferBeforeMin')), bufferAfterMin: Number(fd.get('bufferAfterMin')), mode: 'in_person', color: biz.brandColor, description: '', staffIds: [] };
        closeModal(); await saveBusinessPatch({ services: [...(biz.services || []), srv] }, 'Service added!');
      });
    });
    mainContent.querySelectorAll('[data-del-service]').forEach(btn => btn.addEventListener('click', () => {
      const next = [...(biz.services || [])];
      if (next.length <= 1) return toast('Keep at least one service.', 'error');
      next.splice(Number(btn.dataset.delService), 1); saveBusinessPatch({ services: next }, 'Service removed.');
    }));
    document.getElementById('btnAddStaff')?.addEventListener('click', () => {
      openModal('Add Staff / Resource', `
        <form id="newStaffForm" class="form-grid">
          <div class="field full"><label>Name *</label><input class="input" name="name" required /></div>
          <div class="field full"><label>Role</label><input class="input" name="role" placeholder="Specialist" /></div>
          <div class="field full" style="display:flex;justify-content:flex-end;flex-direction:row;"><button type="submit" class="btn btn-primary btn-sm">Add Resource</button></div>
        </form>
      `);
      document.getElementById('newStaffForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        closeModal();
        await saveBusinessPatch({ staff: [...(biz.staff || []), { id: `st-${Date.now().toString(36)}`, name: fd.get('name').trim(), role: fd.get('role').trim() || 'Team Member', color: biz.brandColor, active: true }] }, 'Resource added!');
      });
    });
    mainContent.querySelectorAll('[data-toggle-staff]').forEach(btn => btn.addEventListener('click', () => {
      const next = (biz.staff || []).map(s => ({ ...s }));
      const i = Number(btn.dataset.toggleStaff);
      next[i].active = next[i].active === false;
      saveBusinessPatch({ staff: next }, 'Resource updated.');
    }));
    mainContent.querySelectorAll('[data-del-staff]').forEach(btn => btn.addEventListener('click', () => {
      const next = [...(biz.staff || [])];
      if (next.length <= 1) return toast('Keep at least one resource.', 'error');
      next.splice(Number(btn.dataset.delStaff), 1); saveBusinessPatch({ staff: next }, 'Resource removed.');
    }));
    document.getElementById('hoursForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const weeklyHours = {};
      for (let d = 0; d < 7; d++) {
        const bs = fd.get(`bstart_${d}`), be = fd.get(`bend_${d}`);
        weeklyHours[String(d)] = { enabled: fd.get(`en_${d}`) === 'on', start: fd.get(`start_${d}`) || '09:00', end: fd.get(`end_${d}`) || '17:00', breaks: (bs && be && be > bs) ? [{ label: 'Break', start: bs, end: be }] : [] };
      }
      saveBusinessPatch({ weeklyHours }, 'Working hours saved.');
    });
    document.getElementById('addBlackoutForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const date = document.getElementById('boDate').value;
      const reason = document.getElementById('boReason').value.trim() || 'Closed';
      saveBusinessPatch({ blackoutDates: [...(biz.blackoutDates || []), { date, reason }] }, 'Blackout date added.');
    });
    mainContent.querySelectorAll('[data-del-bo]').forEach(btn => btn.addEventListener('click', () => {
      const next = [...(biz.blackoutDates || [])];
      next.splice(Number(btn.dataset.delBo), 1); saveBusinessPatch({ blackoutDates: next }, 'Blackout removed.');
    }));
  }

  // ==================== VIEW 7: EMBED & API HUB ====================
  function renderIntegrations() {
    const biz = activeBiz();
    const origin = window.location.origin;
    const firstForm = state.forms[0];
    const popupSnippet = `<script src="${origin}/embed.js"\n  data-business="${biz.slug}"\n  data-mode="popup"\n  data-label="${state.embedLabel}"\n  data-color="${state.embedColor}"></script>`;
    const customFormSnippet = `<div data-letmebook-form-id="${firstForm ? firstForm.id : 'YOUR_FORM_ID'}"></div>\n<script src="${origin}/embed.js"></script>`;
    const inlineSnippet = `<div data-letmebook-embed="${biz.slug}" data-height="640px"></div>\n<script src="${origin}/embed.js"></script>`;
    const hookSnippet = `<form data-letmebook-form="${biz.slug}" data-autofix="true">\n  <input name="name" placeholder="Full Name" required />\n  <input name="email" type="email" placeholder="Email" required />\n  <input name="phone" placeholder="Phone" />\n  <input name="date" type="date" required />\n  <input name="time" type="time" />\n  <button type="submit">Book Now</button>\n</form>\n<script src="${origin}/embed.js"></script>`;

    mainContent.innerHTML = `
      <div class="alert-banner" style="background:linear-gradient(90deg,#eef2ff 0%,#ecfdf5 100%);border-color:#c7d2fe;">
        <div><h4 style="color:#312e81;">Universal LetMEBook Embed Hub</h4><p>Works on WordPress, Webflow, Shopify, Wix, React, Next.js, or plain HTML.</p></div>
        <div style="display:flex;gap:8px;">
          <a href="/book/${encodeURIComponent(biz.slug)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">↗ Direct Link</a>
          <a href="/demo-site" target="_blank" rel="noopener" class="btn btn-primary btn-sm">↗ Open Live Demo Site</a>
        </div>
      </div>

      <div class="integration-grid">
        <div class="card">
          <h3 class="card-title">1. Custom Form Builder Embed</h3>
          <p class="card-desc" style="margin:4px 0 12px;">Renders your custom form and tracks live views &amp; source sites in the CRM.</p>
          <div class="code-box">${esc(customFormSnippet)}<button type="button" class="copy-btn" data-copy-snippet="${esc(customFormSnippet)}">Copy</button></div>
        </div>
        <div class="card">
          <h3 class="card-title">2. Floating Popup Widget</h3>
          <p class="card-desc" style="margin:4px 0 10px;">Adds a floating LetMEBook launcher button anywhere on your site.</p>
          <div style="display:flex;gap:8px;margin-bottom:10px;">
            <input class="input" id="intLabel" value="${esc(state.embedLabel)}" style="flex:1;" />
            <input class="input" id="intColor" type="color" value="${esc(state.embedColor)}" style="width:48px;height:39px;padding:3px;" />
          </div>
          <div class="code-box">${esc(popupSnippet)}<button type="button" class="copy-btn" data-copy-snippet="${esc(popupSnippet)}">Copy</button></div>
        </div>
        <div class="card">
          <h3 class="card-title">3. Inline Full Scheduler</h3>
          <p class="card-desc" style="margin:4px 0 12px;">Embeds the full service + time-slot picker directly in a section.</p>
          <div class="code-box">${esc(inlineSnippet)}<button type="button" class="copy-btn" data-copy-snippet="${esc(inlineSnippet)}">Copy</button></div>
        </div>
        <div class="card">
          <h3 class="card-title">4. Hook ANY Existing HTML Form</h3>
          <p class="card-desc" style="margin:4px 0 12px;">Keep your own design — LetMEBook intercepts submit, auto-fixes busy slots &amp; fires alerts.</p>
          <div class="code-box">${esc(hookSnippet)}<button type="button" class="copy-btn" data-copy-snippet="${esc(hookSnippet)}">Copy</button></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Live API / Webhook Tester</h3><button type="button" class="btn btn-primary btn-sm" id="btnRunApiTest">Send Test Registration</button></div>
        <textarea class="textarea" id="apiTestPayload" rows="6" style="width:100%;font-family:ui-monospace,monospace;font-size:12px;">${esc(JSON.stringify({
          name: 'Webhook Lead',
          email: 'lead@partner-site.com',
          phone: '+1 555-0192',
          date: api.addDaysStr(api.todayStr(), 1),
          time: '09:30',
          sourceUrl: 'https://partner-site.com/landing',
          autoFixIfUnavailable: true
        }, null, 2))}</textarea>
        ${state.apiTestResult ? `<div class="code-box" style="margin-top:10px;max-height:220px;font-size:11.5px;">${esc(JSON.stringify(state.apiTestResult, null, 2))}</div>` : ''}
      </div>
    `;

    document.getElementById('intLabel')?.addEventListener('change', (e) => { state.embedLabel = e.target.value.trim() || 'LetMEBook · Reserve'; renderIntegrations(); });
    document.getElementById('intColor')?.addEventListener('change', (e) => { state.embedColor = e.target.value; renderIntegrations(); });
    document.getElementById('btnRunApiTest')?.addEventListener('click', async () => {
      try {
        const payload = JSON.parse(document.getElementById('apiTestPayload').value);
        const res = await api.post(`/api/businesses/${encodeURIComponent(biz.slug)}/book`, payload);
        state.apiTestResult = res;
        toast(res.autoFixed ? 'Auto-Fixed & notified!' : 'Confirmed & tracked in CRM!', 'success');
        await refreshBusinessesList(); await refreshActiveData(); renderIntegrations();
      } catch (err) { state.apiTestResult = { error: err.message }; toast(err.message, 'error'); renderIntegrations(); }
    });
    bindCopyButtons();
  }

  function bindCopyButtons() {
    mainContent.querySelectorAll('[data-copy-snippet]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await api.copyText(btn.dataset.copySnippet);
        const prev = btn.textContent; btn.textContent = 'Copied!';
        toast('Snippet copied to clipboard.', 'success');
        setTimeout(() => { btn.textContent = prev; }, 1400);
      });
    });
  }

  // ==================== CREATE BUSINESS ACCOUNT MODAL ====================
  function openNewBusinessModal() {
    let selectedTpl = state.templates[0]?.id || 'consulting';
    openModal('Create LetMEBook Business Account', `
      <form id="newBizForm" class="form-grid">
        <div class="field full">
          <label>Select Business Category</label>
          <div class="template-grid">
            ${state.templates.map(t => `<button type="button" class="template-card ${t.id === selectedTpl ? 'selected' : ''}" data-pick-tpl="${esc(t.id)}"><strong>${esc(t.label)}</strong><span>${esc(t.description)}</span></button>`).join('')}
          </div>
        </div>
        <div class="field full"><label>Business Name *</label><input class="input" name="name" required placeholder="e.g. Harbor Dental Studio" /></div>
        <div class="field"><label>Owner / Manager Name</label><input class="input" name="ownerName" placeholder="e.g. Priya Shah" /></div>
        <div class="field"><label>Notification Email *</label><input class="input" type="email" name="ownerEmail" required placeholder="team@yourbusiness.com" /></div>
        <div class="field"><label>Phone (SMS / WhatsApp)</label><input class="input" name="phone" placeholder="+1 555-0100" /></div>
        <div class="field"><label>Your Website URL</label><input class="input" name="website" placeholder="https://yourbusiness.com" /></div>
        <div class="field full" style="display:flex;justify-content:flex-end;gap:8px;flex-direction:row;">
          <button type="button" class="btn btn-secondary btn-sm" id="cancelNewBiz">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">Create Account &amp; Starter Form</button>
        </div>
      </form>
    `);
    modalBody.querySelectorAll('[data-pick-tpl]').forEach(btn => btn.addEventListener('click', () => {
      selectedTpl = btn.dataset.pickTpl;
      modalBody.querySelectorAll('[data-pick-tpl]').forEach(x => x.classList.toggle('selected', x.dataset.pickTpl === selectedTpl));
    }));
    document.getElementById('cancelNewBiz')?.addEventListener('click', closeModal);
    document.getElementById('newBizForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api.post('/api/businesses', {
          name: fd.get('name').trim(),
          ownerName: fd.get('ownerName').trim(),
          ownerEmail: fd.get('ownerEmail').trim(),
          phone: fd.get('phone').trim(),
          website: fd.get('website').trim(),
          templateId: selectedTpl
        });
        state.activeBizId = res.business.id;
        state.embedColor = res.business.brandColor || '#4f46e5';
        closeModal();
        toast(`Created "${res.business.name}" with starter embeddable form!`, 'success');
        await refreshBusinessesList(); await refreshActiveData();
        switchView('forms');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  function openQuickBookModal() {
    const biz = activeBiz();
    if (!biz) return;
    openModal('Add Registration', `
      <form id="quickBookForm" class="form-grid">
        <div class="field"><label>Customer Name *</label><input class="input" name="customerName" required /></div>
        <div class="field"><label>Email</label><input class="input" type="email" name="customerEmail" /></div>
        <div class="field"><label>Phone</label><input class="input" name="customerPhone" /></div>
        <div class="field"><label>Form Source</label>
          <select class="select" name="formId"><option value="">Manual Entry</option>${state.forms.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select>
        </div>
        <div class="field full"><label>Service</label>
          <select class="select" name="serviceId">${(biz.services || []).map(s => `<option value="${esc(s.id)}">${esc(s.name)} (${s.durationMin}m)</option>`).join('')}</select>
        </div>
        <div class="field"><label>Preferred Date</label><input class="input" type="date" name="date" value="${api.addDaysStr(api.todayStr(), 1)}" required /></div>
        <div class="field"><label>Preferred Time</label><input class="input" type="time" name="startTime" value="10:00" /></div>
        <div class="field full"><label>Source Website URL (optional)</label><input class="input" name="sourceUrl" placeholder="https://example.com/landing" /></div>
        <div class="field full"><label style="display:flex;align-items:center;gap:8px;"><input type="checkbox" name="autoFixIfUnavailable" checked /> Auto-fix if slot is busy</label></div>
        <div class="field full" style="display:flex;justify-content:flex-end;flex-direction:row;"><button type="submit" class="btn btn-primary btn-sm">Register &amp; Notify</button></div>
      </form>
    `);
    document.getElementById('quickBookForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api.post(`/api/businesses/${encodeURIComponent(biz.id)}/book`, {
          customerName: fd.get('customerName').trim(),
          customerEmail: fd.get('customerEmail').trim(),
          customerPhone: fd.get('customerPhone').trim(),
          formId: fd.get('formId') || undefined,
          serviceId: fd.get('serviceId'),
          date: fd.get('date'),
          startTime: fd.get('startTime'),
          sourceUrl: fd.get('sourceUrl').trim() || undefined,
          source: 'manual',
          autoFixIfUnavailable: fd.get('autoFixIfUnavailable') === 'on'
        });
        closeModal();
        toast(res.autoFixed ? res.autoFixReason : `Registered ${res.booking.code} & sent ${res.notificationsSent} alert(s)!`, 'success');
        await refreshBusinessesList(); await refreshActiveData(); render();
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  function switchView(v) {
    state.view = v;
    document.getElementById('sidebar').classList.remove('open');
    render();
  }

  document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  bizSelect.addEventListener('change', async (e) => {
    state.activeBizId = e.target.value;
    const biz = activeBiz();
    if (biz) state.embedColor = biz.brandColor || '#4f46e5';
    renderBizSelect();
    await refreshActiveData();
    render();
  });
  document.getElementById('btnNewBiz').addEventListener('click', openNewBusinessModal);
  document.getElementById('btnQuickBook').addEventListener('click', openQuickBookModal);
  document.getElementById('btnTopAutoFix').addEventListener('click', () => state.conflicts.length > 0 ? runAutoFixAll(true) : switchView('autofixer'));
  document.getElementById('btnLiveToggle').addEventListener('click', () => {
    state.livePolling = !state.livePolling;
    document.getElementById('liveDot').classList.toggle('paused', !state.livePolling);
    document.getElementById('liveToggleText').textContent = state.livePolling ? 'Live On' : 'Live Paused';
    if (state.livePolling) startLivePolling(); else stopLivePolling();
  });
  document.getElementById('btnResetDemo').addEventListener('click', async () => {
    await api.post('/api/reset-demo', {});
    state.activeBizId = null;
    state.bookings = [];
    state.forms = [];
    state.conflicts = [];
    state.crm = null;
    state.notificationLogs = [];
    toast('All portal data cleared.', 'success');
    await bootstrap();
  });
  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    if (window.innerWidth <= 820) {
      document.getElementById('sidebar').classList.toggle('open');
    } else {
      document.querySelector('.app-shell').classList.toggle('sidebar-collapsed');
    }
  });
  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeModal(); });
  document.getElementById('drawerCloseBtn').addEventListener('click', closeDrawer);
  drawerBackdrop.addEventListener('click', (e) => { if (e.target === drawerBackdrop) closeDrawer(); });

  document.getElementById('btnSignOut')?.addEventListener('click', async () => {
    await api.post('/api/auth/logout', {});
    window.location.href = '/';
  });

  // Show signed-in user info if logged in
  const _apiBase = window.LETMEBOOK_API_BASE || '';
  fetch(`${_apiBase}/api/auth/me`, { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(d => {
    if (d && d.user) {
      const btn = document.getElementById('btnSignOut');
      const lbl = document.getElementById('signOutLabel');
      if (btn) btn.classList.remove('hidden');
      if (lbl) lbl.textContent = `Sign Out (${d.user.name})`;
    }
  }).catch(() => {});

  bootstrap();
})();
