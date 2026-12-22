(function () {
  const api = window.SlotFlowAPI;
  const esc = api.escapeHtml;
  const card = document.getElementById('bkCard');

  const params = new URLSearchParams(window.location.search);
  const pathParts = window.location.pathname.split('/').filter(Boolean);
  const slug = pathParts[1] || params.get('business') || 'apex-clinic';
  const embedMode = params.get('embed');
  if (embedMode) document.body.classList.add('is-embed');

  const state = {
    business: null,
    step: 1,
    selectedServiceId: params.get('service') || null,
    selectedStaffId: '',
    selectedDate: api.addDaysStr(api.todayStr(), 1),
    selectedSlot: null,
    availability: null,
    loadingSlots: false,
    error: '',
    form: {
      customerName: params.get('name') || '',
      customerEmail: params.get('email') || '',
      customerPhone: '',
      notes: '',
      customFields: {}
    },
    confirmation: null
  };

  function applyBrandColor(hex) {
    const color = params.get('color') || hex || '#4f46e5';
    document.documentElement.style.setProperty('--brand', color);
    // Soft translucent tint
    if (/^#[0-9a-f]{6}$/i.test(color)) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      document.documentElement.style.setProperty('--brand-soft', `rgba(${r}, ${g}, ${b}, 0.11)`);
    }
  }

  function currentService() {
    if (!state.business) return null;
    return (state.business.services || []).find(s => s.id === state.selectedServiceId) || state.business.services[0];
  }

  async function init() {
    try {
      const data = await api.get(`/api/businesses/${encodeURIComponent(slug)}`);
      state.business = data.business;
      document.title = `Book with ${state.business.name} — LetMEBook`;
      applyBrandColor(state.business.brandColor);
      if (!state.selectedServiceId || !state.business.services.some(s => s.id === state.selectedServiceId)) {
        state.selectedServiceId = state.business.services[0]?.id || null;
      }
      await loadSlots();
      render();
    } catch (err) {
      card.innerHTML = `<div class="bk-confirm"><h2>Scheduler Not Found</h2><p class="bk-sub">${esc(err.message)}</p><br><a class="bk-btn bk-btn-primary" href="/">Open LetMEBook Studio</a></div>`;
    }
  }

  async function loadSlots() {
    if (!state.business || !state.selectedServiceId) return;
    state.loadingSlots = true;
    state.selectedSlot = null;
    try {
      const qs = new URLSearchParams({
        date: state.selectedDate,
        serviceId: state.selectedServiceId
      });
      if (state.selectedStaffId) qs.set('staffId', state.selectedStaffId);
      state.availability = await api.get(`/api/businesses/${encodeURIComponent(state.business.slug)}/availability?${qs.toString()}`);
    } catch (err) {
      state.availability = { slots: [], error: err.message };
    } finally {
      state.loadingSlots = false;
    }
  }

  function renderAside() {
    const biz = state.business;
    const srv = currentService();
    const initial = (biz.name || 'S').charAt(0).toUpperCase();
    return `
      <aside class="bk-aside">
        <div class="bk-brand-badge">
          <div class="bk-brand-dot">${esc(initial)}</div>
          <h1 class="bk-biz-name">${esc(biz.name)}</h1>
        </div>
        <p class="bk-tagline">${esc(biz.tagline || 'Pick your preferred time — our automatic schedule fixer prevents conflicts.')}</p>
        <div class="bk-meta-list">
          <div class="bk-meta-item"><span class="bk-meta-icon">📍</span><span>${esc(biz.location || 'Online / In-Person')}</span></div>
          <div class="bk-meta-item"><span class="bk-meta-icon">🌐</span><span>${esc(biz.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone)}</span></div>
          <div class="bk-meta-item"><span class="bk-meta-icon">⚡</span><span>Instant confirmation &amp; conflict auto-fix</span></div>
        </div>
        ${srv ? `
          <div class="bk-service-summary">
            <small>Selected Service</small>
            <div class="bk-sum-title">${esc(srv.name)}</div>
            <div class="bk-sum-detail">${srv.durationMin} min · ${srv.price > 0 ? `$${srv.price}` : 'Free'} · ${esc((srv.mode || 'in_person').replace('_', ' '))}</div>
            ${state.selectedSlot ? `<div class="bk-sum-detail" style="margin-top:6px;color:var(--brand);font-weight:600;">${esc(api.formatPrettyDate(state.selectedDate))} at ${esc(state.selectedSlot.label)}</div>` : ''}
          </div>
        ` : ''}
      </aside>
    `;
  }

  function renderStepsBar() {
    const s = state.step;
    return `
      <div class="bk-steps">
        <span class="bk-step-pill ${s === 1 ? 'active' : s > 1 ? 'done' : ''}">1. Service</span>
        <span>›</span>
        <span class="bk-step-pill ${s === 2 ? 'active' : s > 2 ? 'done' : ''}">2. Date &amp; Time</span>
        <span>›</span>
        <span class="bk-step-pill ${s === 3 ? 'active' : ''}">3. Details</span>
      </div>
    `;
  }

  function renderStep1() {
    const services = state.business.services || [];
    return `
      ${renderStepsBar()}
      <div>
        <h2 class="bk-title">Choose a service</h2>
        <p class="bk-sub">Select the appointment type that best fits your need.</p>
      </div>
      <div class="bk-service-grid">
        ${services.map(s => `
          <button type="button" class="bk-service-opt ${s.id === state.selectedServiceId ? 'selected' : ''}" data-pick-service="${esc(s.id)}">
            <div>
              <div class="bk-srv-name">${esc(s.name)}</div>
              <div class="bk-srv-desc">${esc(s.description || '')}</div>
            </div>
            <div class="bk-srv-right">
              <div class="bk-srv-price">${s.price > 0 ? `$${s.price}` : 'Free'}</div>
              <div class="bk-srv-dur">${s.durationMin} min</div>
            </div>
          </button>
        `).join('')}
      </div>
      <div class="bk-actions">
        <span></span>
        <button type="button" class="bk-btn bk-btn-primary" id="btnToStep2">Continue to Times →</button>
      </div>
    `;
  }

  function renderStep2() {
    const today = api.todayStr();
    const days = [];
    for (let i = 0; i < 6; i++) {
      const d = api.addDaysStr(today, i);
      const [y, m, dayNum] = d.split('-').map(Number);
      const dt = new Date(y, m - 1, dayNum);
      days.push({
        date: d,
        dw: i === 0 ? 'Today' : dt.toLocaleDateString(undefined, { weekday: 'short' }),
        dn: dayNum
      });
    }

    const avail = state.availability || { slots: [] };
    const staffList = (state.business.staff || []).filter(s => s.active !== false);

    let slotsHtml = '';
    if (state.loadingSlots) {
      slotsHtml = `<div class="bk-empty-box">Checking real-time availability…</div>`;
    } else if (avail.blackout) {
      slotsHtml = `
        <div class="bk-empty-box">
          <strong>Unavailable: ${esc(avail.blackout.reason)}</strong><br>
          ${avail.nextOpenDate ? `<button type="button" class="bk-btn bk-btn-primary" style="margin-top:10px;padding:8px 14px;font-size:13px;" data-jump-date="${esc(avail.nextOpenDate)}">Jump to next open day (${esc(api.formatPrettyDate(avail.nextOpenDate))})</button>` : 'Please try another date.'}
        </div>
      `;
    } else if (!avail.allSlots?.length && (!avail.slots || avail.slots.length === 0)) {
      slotsHtml = `
        <div class="bk-empty-box">
          No open times on ${esc(api.formatPrettyDate(state.selectedDate))}.<br>
          ${avail.nextOpenDate ? `<button type="button" class="bk-btn bk-btn-primary" style="margin-top:10px;padding:8px 14px;font-size:13px;" data-jump-date="${esc(avail.nextOpenDate)}">Jump to ${esc(api.formatPrettyDate(avail.nextOpenDate))}</button>` : 'Try selecting another day.'}
        </div>
      `;
    } else {
      const displaySlots = (avail.allSlots && avail.allSlots.length) ? avail.allSlots : avail.slots;
      slotsHtml = `
        <div class="bk-slots-grid">
          ${displaySlots.map(sl => sl.booked ? `
            <button type="button" class="bk-slot-btn is-booked" disabled aria-disabled="true" title="Already booked — unavailable">
              ${esc(sl.label)}
              <span class="bk-slot-tag">Booked</span>
            </button>
          ` : `
            <button type="button" class="bk-slot-btn ${state.selectedSlot && state.selectedSlot.startTime === sl.startTime ? 'selected' : ''}" data-pick-slot="${esc(sl.startTime)}">
              ${esc(sl.label)}
              ${sl.gapOptimized ? '<span class="bk-slot-tag">Best fit</span>' : ''}
            </button>
          `).join('')}
        </div>
      `;
    }

    return `
      ${renderStepsBar()}
      <div>
        <h2 class="bk-title">Pick a date &amp; time</h2>
        <p class="bk-sub">Only conflict-free, buffer-protected slots are shown.</p>
      </div>
      <div class="bk-date-strip">
        ${days.map(d => `
          <button type="button" class="bk-day-chip ${d.date === state.selectedDate ? 'active' : ''}" data-pick-date="${esc(d.date)}">
            <span class="dw">${esc(d.dw)}</span>
            <span class="dn">${d.dn}</span>
          </button>
        `).join('')}
      </div>
      <div class="bk-date-row">
        <input type="date" class="bk-input" style="max-width:190px;" id="customDateInput" value="${esc(state.selectedDate)}" min="${esc(today)}" />
        ${staffList.length > 1 ? `
          <select class="bk-select" style="max-width:220px;" id="staffFilterSelect">
            <option value="">Any available (${staffList.length})</option>
            ${staffList.map(st => `<option value="${esc(st.id)}" ${state.selectedStaffId === st.id ? 'selected' : ''}>${esc(st.name)}</option>`).join('')}
          </select>
        ` : ''}
      </div>
      ${slotsHtml}
      <div class="bk-actions">
        <button type="button" class="bk-btn bk-btn-ghost" id="btnBack1">← Back</button>
        <button type="button" class="bk-btn bk-btn-primary" id="btnToStep3" ${!state.selectedSlot ? 'disabled' : ''}>Continue →</button>
      </div>
    `;
  }

  function renderStep3() {
    const customFields = state.business.intakeFields || [];
    return `
      ${renderStepsBar()}
      <div>
        <h2 class="bk-title">Your details</h2>
        <p class="bk-sub">${esc(api.formatFullDate(state.selectedDate))} at <strong>${esc(state.selectedSlot?.label || '')}</strong></p>
      </div>
      ${state.error ? `<div class="bk-notice err">${esc(state.error)}</div>` : ''}
      <form id="bkDetailsForm" class="bk-form-grid">
        <div class="bk-field">
          <label for="fName">Full name *</label>
          <input class="bk-input" id="fName" name="customerName" required placeholder="Jane Doe" value="${esc(state.form.customerName)}" />
        </div>
        <div class="bk-field">
          <label for="fEmail">Email *</label>
          <input class="bk-input" type="email" id="fEmail" name="customerEmail" required placeholder="jane@example.com" value="${esc(state.form.customerEmail)}" />
        </div>
        <div class="bk-field full">
          <label for="fPhone">Phone number</label>
          <input class="bk-input" type="tel" id="fPhone" name="customerPhone" placeholder="+1 555-0100" value="${esc(state.form.customerPhone)}" />
        </div>
        ${customFields.map(cf => `
          <div class="bk-field ${cf.type === 'textarea' ? 'full' : ''}">
            <label for="cf-${esc(cf.id)}">${esc(cf.label)}${cf.required ? ' *' : ''}</label>
            ${cf.type === 'select' ? `
              <select class="bk-select" id="cf-${esc(cf.id)}" data-cf="${esc(cf.id)}" ${cf.required ? 'required' : ''}>
                <option value="">Select…</option>
                ${(cf.options || []).map(o => `<option value="${esc(o)}" ${state.form.customFields[cf.id] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
              </select>
            ` : cf.type === 'textarea' ? `
              <textarea class="bk-textarea" rows="2" id="cf-${esc(cf.id)}" data-cf="${esc(cf.id)}" ${cf.required ? 'required' : ''}>${esc(state.form.customFields[cf.id] || '')}</textarea>
            ` : `
              <input class="bk-input" type="${esc(cf.type || 'text')}" id="cf-${esc(cf.id)}" data-cf="${esc(cf.id)}" ${cf.required ? 'required' : ''} value="${esc(state.form.customFields[cf.id] || '')}" />
            `}
          </div>
        `).join('')}
        <div class="bk-field full">
          <label for="fNotes">Additional notes</label>
          <textarea class="bk-textarea" rows="2" id="fNotes" name="notes" placeholder="Anything helpful to know beforehand…">${esc(state.form.notes)}</textarea>
        </div>
        <div class="bk-notice full" style="grid-column:1/-1;">
          ⚡ <strong>Auto-Fix Guarantee:</strong> If this slot gets taken while you type, SlotFlow automatically locks the nearest open time and notifies you instantly.
        </div>
        <div class="bk-actions" style="grid-column:1/-1;">
          <button type="button" class="bk-btn bk-btn-ghost" id="btnBack2">← Back</button>
          <button type="submit" class="bk-btn bk-btn-primary" id="btnConfirmBooking">Confirm Appointment</button>
        </div>
      </form>
    `;
  }

  function renderConfirmation() {
    const c = state.confirmation;
    const bk = c.booking;
    return `
      <div class="bk-confirm">
        <div class="bk-check">✓</div>
        <h2 class="bk-title">${c.autoFixed ? 'Appointment Auto-Fixed & Confirmed!' : 'You’re all booked!'}</h2>
        <p class="bk-sub">Confirmation code: <strong>${esc(bk.code)}</strong></p>
        ${c.autoFixed ? `<div class="bk-notice" style="margin-top:14px;text-align:left;">${esc(c.autoFixReason)}</div>` : ''}
        <div class="bk-confirm-box">
          <div class="bk-confirm-row"><span>Service</span><strong>${esc(bk.serviceName)}</strong></div>
          <div class="bk-confirm-row"><span>Date</span><strong>${esc(api.formatFullDate(bk.date))}</strong></div>
          <div class="bk-confirm-row"><span>Time</span><strong>${esc(api.formatTime12(bk.startTime))} – ${esc(api.formatTime12(bk.endTime))}</strong></div>
          <div class="bk-confirm-row"><span>Assigned to</span><strong>${esc(bk.staffName)}</strong></div>
          <div class="bk-confirm-row"><span>Guest</span><strong>${esc(bk.customerName)}</strong></div>
        </div>
        ${c.inviteEmail?.sent && bk.customerEmail ? `<div class="bk-notice" style="margin-bottom:14px;background:#ecfdf5;border-color:#a7f3d0;color:#065f46;">Calendar invite (<strong>.ics</strong>) has been emailed to <strong>${esc(bk.customerEmail)}</strong>.</div>` : ''}
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
          <button type="button" class="bk-btn bk-btn-primary" id="btnBookAnother">Book Another</button>
          ${embedMode === 'popup' ? `<button type="button" class="bk-btn bk-btn-ghost" id="btnCloseModal">Done</button>` : ''}
        </div>
      </div>
    `;
  }

  function render() {
    if (state.confirmation) {
      card.innerHTML = renderConfirmation();
      document.getElementById('btnBookAnother')?.addEventListener('click', async () => {
        state.confirmation = null;
        state.step = 1;
        state.selectedSlot = null;
        await loadSlots();
        render();
      });
      document.getElementById('btnCloseModal')?.addEventListener('click', () => {
        window.parent.postMessage({ source: 'slotflow', type: 'close' }, '*');
      });
      return;
    }

    let stepContent = '';
    if (state.step === 1) stepContent = renderStep1();
    else if (state.step === 2) stepContent = renderStep2();
    else stepContent = renderStep3();

    card.innerHTML = `
      <div class="bk-layout">
        ${renderAside()}
        <main class="bk-main">${stepContent}</main>
      </div>
    `;
    bindEvents();
  }

  function bindEvents() {
    card.querySelectorAll('[data-pick-service]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.selectedServiceId = btn.dataset.pickService;
        render();
      });
    });

    document.getElementById('btnToStep2')?.addEventListener('click', async () => {
      state.step = 2;
      render();
      await loadSlots();
      render();
    });

    document.getElementById('btnBack1')?.addEventListener('click', () => {
      state.step = 1;
      render();
    });

    card.querySelectorAll('[data-pick-date]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.selectedDate = btn.dataset.pickDate;
        await loadSlots();
        render();
      });
    });

    card.querySelectorAll('[data-jump-date]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.selectedDate = btn.dataset.jumpDate;
        await loadSlots();
        render();
      });
    });

    document.getElementById('customDateInput')?.addEventListener('change', async (e) => {
      if (e.target.value) {
        state.selectedDate = e.target.value;
        await loadSlots();
        render();
      }
    });

    document.getElementById('staffFilterSelect')?.addEventListener('change', async (e) => {
      state.selectedStaffId = e.target.value;
      await loadSlots();
      render();
    });

    card.querySelectorAll('[data-pick-slot]').forEach(btn => {
      btn.addEventListener('click', () => {
        const start = btn.dataset.pickSlot;
        state.selectedSlot = (state.availability?.slots || []).find(s => s.startTime === start) || null;
        render();
      });
    });

    document.getElementById('btnToStep3')?.addEventListener('click', () => {
      if (!state.selectedSlot) return;
      state.step = 3;
      state.error = '';
      render();
    });

    document.getElementById('btnBack2')?.addEventListener('click', () => {
      state.step = 2;
      render();
    });

    document.getElementById('bkDetailsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      state.form.customerName = document.getElementById('fName').value.trim();
      state.form.customerEmail = document.getElementById('fEmail').value.trim();
      state.form.customerPhone = document.getElementById('fPhone').value.trim();
      state.form.notes = document.getElementById('fNotes').value.trim();
      card.querySelectorAll('[data-cf]').forEach(el => {
        state.form.customFields[el.dataset.cf] = el.value.trim();
      });

      const btn = document.getElementById('btnConfirmBooking');
      btn.disabled = true;
      btn.textContent = 'Locking slot…';
      state.error = '';

      try {
        const data = await api.post(`/api/businesses/${encodeURIComponent(state.business.slug)}/book`, {
          customerName: state.form.customerName,
          customerEmail: state.form.customerEmail,
          customerPhone: state.form.customerPhone,
          serviceId: state.selectedServiceId,
          staffId: state.selectedStaffId || undefined,
          formId: params.get('form') || undefined,
          hostUrl: params.get('host') || document.referrer || window.location.href,
          date: state.selectedDate,
          startTime: state.selectedSlot.startTime,
          notes: state.form.notes,
          customFields: state.form.customFields,
          source: embedMode === 'popup' ? 'widget' : embedMode === 'inline' ? 'iframe' : 'direct_link',
          autoFixIfUnavailable: true
        });
        state.confirmation = data;
        window.parent.postMessage({ source: 'letmebook', type: 'booked', payload: data }, '*');
        render();
      } catch (err) {
        state.error = err.message;
        render();
      }
    });
  }

  init();
})();
