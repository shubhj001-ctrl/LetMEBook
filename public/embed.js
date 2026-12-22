/**
 * LetMEBook Universal Embed SDK (v2.0)
 * Embed on ANY website to add:
 *  1) Floating popup appointment scheduler (data-mode="popup")
 *  2) Inline iframe booking widget (<div data-letmebook-embed="slug">)
 *  3) Custom Form Builder embed (<div data-letmebook-form-id="frm-...">) with live view & site CRM tracking
 *  4) Existing HTML form auto-hook (<form data-letmebook-form="slug">)
 */
(function () {
  if (window.__letmebookInitialized) return;
  window.__letmebookInitialized = true;

  const currentScript = document.currentScript || (function () {
    const scripts = document.querySelectorAll('script[src*="embed.js"]');
    return scripts[scripts.length - 1];
  })();

  let baseUrl = '';
  try {
    baseUrl = currentScript && currentScript.src
      ? new URL(currentScript.src).origin
      : window.location.origin;
  } catch (e) {
    baseUrl = window.location.origin;
  }

  const defaultBiz = currentScript ? currentScript.getAttribute('data-business') : '';
  const defaultMode = currentScript ? (currentScript.getAttribute('data-mode') || 'popup') : 'popup';
  const defaultLabel = currentScript ? (currentScript.getAttribute('data-label') || 'LetMEBook · Reserve') : 'LetMEBook · Reserve';
  const defaultColor = currentScript ? (currentScript.getAttribute('data-color') || '#4f46e5') : '#4f46e5';

  const style = document.createElement('style');
  style.id = 'letmebook-sdk-styles';
  style.textContent = `
    .lmb-launcher {
      position: fixed;
      right: 22px;
      bottom: 22px;
      z-index: 2147483000;
      border: 0;
      border-radius: 999px;
      padding: 13px 20px;
      color: #fff;
      font: 600 14px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: inline-flex;
      align-items: center;
      gap: 9px;
      cursor: pointer;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.24), 0 2px 6px rgba(15, 23, 42, 0.12);
      transition: transform 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease;
    }
    .lmb-launcher:hover { transform: translateY(-2px); filter: brightness(1.06); }
    .lmb-overlay {
      position: fixed; inset: 0; z-index: 2147483001;
      background: rgba(15, 23, 42, 0.56); backdrop-filter: blur(4px);
      display: flex; align-items: center; justify-content: center; padding: 18px;
      opacity: 0; pointer-events: none; transition: opacity 0.2s ease;
    }
    .lmb-overlay.lmb-open { opacity: 1; pointer-events: auto; }
    .lmb-modal {
      position: relative; width: 100%; max-width: 840px; height: min(700px, 92vh);
      background: #fff; border-radius: 18px; overflow: hidden;
      box-shadow: 0 28px 70px rgba(15, 23, 42, 0.32);
      transform: translateY(10px) scale(0.985); transition: transform 0.22s ease;
    }
    .lmb-overlay.lmb-open .lmb-modal { transform: translateY(0) scale(1); }
    .lmb-close {
      position: absolute; top: 12px; right: 12px; z-index: 2;
      width: 34px; height: 34px; border-radius: 999px;
      border: 1px solid #e2e8f0; background: rgba(255,255,255,0.95);
      color: #334155; font-size: 18px; cursor: pointer; display: grid; place-items: center;
    }
    .lmb-close:hover { background: #f1f5f9; }
    .lmb-iframe { width: 100%; height: 100%; border: 0; display: block; background: #f8fafc; }
    .lmb-inline-wrap {
      width: 100%; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0;
      background: #fff; box-shadow: 0 6px 24px rgba(15, 23, 42, 0.06);
    }
    .lmb-form-card {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px;
      box-shadow: 0 8px 26px rgba(15, 23, 42, 0.05); color: #0f172a;
    }
    .lmb-form-card h3 { margin: 0 0 6px; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
    .lmb-form-card p.lmb-sub { margin: 0 0 18px; font-size: 13.5px; color: #64748b; line-height: 1.45; }
    .lmb-fgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 13px; }
    .lmb-ffield { display: flex; flex-direction: column; gap: 5px; }
    .lmb-ffield.lmb-full { grid-column: 1 / -1; }
    .lmb-ffield label { font-size: 12.5px; font-weight: 600; color: #334155; }
    .lmb-ffield input, .lmb-ffield select, .lmb-ffield textarea {
      width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px;
      font: inherit; font-size: 14px; color: #0f172a; background: #fff; box-sizing: border-box;
    }
    .lmb-ffield input:focus, .lmb-ffield select:focus, .lmb-ffield textarea:focus {
      outline: none; border-color: var(--lmb-brand, #4f46e5);
      box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.12);
    }
    .lmb-submit {
      border: 0; border-radius: 10px; padding: 12px 20px; color: #fff;
      background: var(--lmb-brand, #4f46e5); font: 600 14px/1 inherit; cursor: pointer;
      transition: filter 0.15s ease;
    }
    .lmb-submit:hover { filter: brightness(1.07); }
    .lmb-submit:disabled { opacity: 0.6; cursor: not-allowed; }
    .lmb-powered { margin-top: 12px; font-size: 11.5px; color: #94a3b8; text-align: right; }
    .lmb-form-result {
      margin-top: 14px; padding: 14px 16px; border-radius: 12px;
      font: 400 13.5px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .lmb-form-result.lmb-ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; }
    .lmb-form-result.lmb-fixed { background: #eef2ff; border: 1px solid #c7d2fe; color: #312e81; }
    .lmb-form-result.lmb-err { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
    .lmb-form-result strong { display: block; font-size: 14px; margin-bottom: 4px; }
    .lmb-cal-status {
      display: inline-flex; align-items: center; gap: 6px; margin-top: 8px;
      font-size: 12px; font-weight: 600; opacity: 0.9;
    }
    .lmb-slots-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 7px;
      max-height: 170px; overflow-y: auto; padding: 2px 2px 2px 0;
    }
    .lmb-slot-btn {
      padding: 8px 6px; border-radius: 9px; border: 1.5px solid #cbd5e1;
      background: #fff; color: #0f172a; font: 600 12px/1.1 inherit; cursor: pointer;
      text-align: center; transition: all 0.14s ease;
    }
    .lmb-slot-btn:hover { border-color: var(--lmb-brand, #4f46e5); color: var(--lmb-brand, #4f46e5); }
    .lmb-slot-btn.lmb-selected {
      background: var(--lmb-brand, #4f46e5); border-color: var(--lmb-brand, #4f46e5); color: #fff;
    }
    .lmb-slot-btn.lmb-booked, .lmb-slot-btn:disabled {
      background: #f1f5f9; border-color: #e2e8f0; color: #94a3b8;
      cursor: not-allowed; text-decoration: line-through; opacity: 0.85;
    }
    .lmb-slot-btn .lmb-booked-tag {
      display: block; font-size: 9px; font-weight: 600; text-decoration: none;
      margin-top: 2px; color: #94a3b8;
    }
    .lmb-slots-empty {
      padding: 12px; border-radius: 9px; background: #f8fafc; border: 1px dashed #cbd5e1;
      font-size: 12.5px; color: #64748b; text-align: center;
    }
    .lmb-step-bar { display: flex; gap: 6px; margin-bottom: 15px; flex-wrap: wrap; }
    .lmb-step-pill {
      font-size: 11.5px; font-weight: 600; padding: 4px 11px; border-radius: 999px;
      background: #f1f5f9; color: #64748b;
    }
    .lmb-step-pill.lmb-active { background: #eef2ff; color: var(--lmb-brand, #4f46e5); }
    .lmb-step-pill.lmb-done { background: #ecfdf5; color: #059669; }
    .lmb-step-pane { display: none; }
    .lmb-step-pane.lmb-current { display: grid; grid-template-columns: 1fr 1fr; gap: 13px; }
    .lmb-step-nav { display: flex; justify-content: space-between; gap: 10px; margin-top: 16px; }
    .lmb-btn-back {
      border: 1px solid #cbd5e1; border-radius: 10px; padding: 11px 18px;
      background: #fff; color: #334155; font: 600 13.5px/1 inherit; cursor: pointer;
    }
    .lmb-btn-back:hover { background: #f8fafc; }
    @media (max-width: 640px) {
      .lmb-fgrid, .lmb-step-pane.lmb-current { grid-template-columns: 1fr; }
    }
  `;
  document.head.appendChild(style);

  let overlayEl = null;
  let iframeEl = null;

  function esc(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function ensureModal() {
    if (overlayEl) return;
    overlayEl = document.createElement('div');
    overlayEl.className = 'lmb-overlay';
    overlayEl.innerHTML = `
      <div class="lmb-modal" role="dialog" aria-modal="true" aria-label="LetMEBook Appointment">
        <button class="lmb-close" type="button" aria-label="Close">&times;</button>
        <iframe class="lmb-iframe" title="LetMEBook Scheduler" loading="lazy"></iframe>
      </div>
    `;
    document.body.appendChild(overlayEl);
    iframeEl = overlayEl.querySelector('.lmb-iframe');
    overlayEl.querySelector('.lmb-close').addEventListener('click', close);
    overlayEl.addEventListener('click', (e) => { if (e.target === overlayEl) close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlayEl.classList.contains('lmb-open')) close();
    });
  }

  function open(slug, opts = {}) {
    const biz = slug || defaultBiz;
    if (!biz) return;
    ensureModal();
    const params = new URLSearchParams({ embed: 'popup', host: window.location.href });
    if (opts.serviceId) params.set('service', opts.serviceId);
    if (opts.formId) params.set('form', opts.formId);
    if (opts.color) params.set('color', opts.color);
    iframeEl.src = `${baseUrl}/book/${encodeURIComponent(biz)}?${params.toString()}`;
    requestAnimationFrame(() => overlayEl.classList.add('lmb-open'));
  }

  function close() {
    if (overlayEl) overlayEl.classList.remove('lmb-open');
  }

  function mountLauncher(slug, label, color) {
    if (document.querySelector('.lmb-launcher')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lmb-launcher';
    btn.style.background = color || defaultColor;
    btn.innerHTML = `
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="3"></rect>
        <line x1="16" y1="2" x2="16" y2="6"></line>
        <line x1="8" y1="2" x2="8" y2="6"></line>
        <line x1="3" y1="10" x2="21" y2="10"></line>
      </svg>
      <span></span>
    `;
    btn.querySelector('span').textContent = label || defaultLabel;
    btn.addEventListener('click', () => open(slug));
    document.body.appendChild(btn);
  }

  function mountInline(container, slug, opts = {}) {
    if (!container || container.dataset.lmbMounted) return;
    container.dataset.lmbMounted = '1';
    const height = opts.height || container.getAttribute('data-height') || '660px';
    const color = opts.color || container.getAttribute('data-color') || '';
    const params = new URLSearchParams({ embed: 'inline', host: window.location.href });
    if (color) params.set('color', color);
    if (opts.serviceId || container.getAttribute('data-service')) {
      params.set('service', opts.serviceId || container.getAttribute('data-service'));
    }
    if (opts.formId || container.getAttribute('data-form')) {
      params.set('form', opts.formId || container.getAttribute('data-form'));
    }
    const wrap = document.createElement('div');
    wrap.className = 'lmb-inline-wrap';
    wrap.style.height = height;
    const frame = document.createElement('iframe');
    frame.className = 'lmb-iframe';
    frame.title = `LetMEBook — ${slug}`;
    frame.src = `${baseUrl}/book/${encodeURIComponent(slug)}?${params.toString()}`;
    wrap.appendChild(frame);
    container.innerHTML = '';
    container.appendChild(wrap);
  }

  function renderResultBanner(container, data, customSuccess) {
    let box = container.querySelector('.lmb-form-result');
    if (!box) {
      box = document.createElement('div');
      container.appendChild(box);
    }
    const bk = data.booking;
    box.className = `lmb-form-result ${data.autoFixed ? 'lmb-fixed' : 'lmb-ok'}`;
    const channels = (data.notificationChannels || []).join(', ');
    box.innerHTML = '';
    const title = document.createElement('strong');
    title.textContent = data.autoFixed
      ? `⚡ Auto-Fixed & Confirmed (${bk.code})`
      : `✓ Registration Confirmed (${bk.code})`;
    const msg = document.createElement('div');
    msg.textContent = data.autoFixed
      ? data.autoFixReason
      : (customSuccess || `Reserved for ${bk.customerName} on ${bk.date} at ${bk.startTime}–${bk.endTime} with ${bk.staffName}.`);
    const meta = document.createElement('div');
    meta.style.cssText = 'font-size:12px;opacity:0.85;margin-top:4px;';
    meta.textContent = channels ? `Notifications triggered via: ${channels}` : 'Saved to LetMEBook CRM.';
    box.appendChild(title);
    box.appendChild(msg);
    box.appendChild(meta);
    if (data.inviteEmail && data.inviteEmail.sent && bk.customerEmail) {
      const calNote = document.createElement('div');
      calNote.className = 'lmb-cal-status';
      calNote.textContent = `Calendar invite (.ics) emailed to ${bk.customerEmail}`;
      box.appendChild(calNote);
    }
  }

  function renderErrorBanner(container, message) {
    let box = container.querySelector('.lmb-form-result');
    if (!box) {
      box = document.createElement('div');
      container.appendChild(box);
    }
    box.className = 'lmb-form-result lmb-err';
    box.innerHTML = `<strong>Registration Failed</strong><div>${esc(message)}</div>`;
  }

  async function mountCustomForm(container, formId) {
    if (!container || container.dataset.lmbFormMounted) return;
    container.dataset.lmbFormMounted = '1';
    container.innerHTML = `<div class="lmb-form-card"><p class="lmb-sub" style="margin:0;">Loading LetMEBook form…</p></div>`;

    try {
      const res = await fetch(`${baseUrl}/api/forms/${encodeURIComponent(formId)}`);
      if (!res.ok) throw new Error('Form not found or unavailable.');
      const { form, business } = await res.json();
      if (!business) throw new Error('Parent business account missing.');

      // Track live form impression & host site URL in LetMEBook CRM!
      fetch(`${baseUrl}/api/forms/${encodeURIComponent(formId)}/view`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostUrl: window.location.href })
      }).catch(() => {});

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tmrStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

      const card = document.createElement('div');
      card.className = 'lmb-form-card';
      card.style.setProperty('--lmb-brand', business.brandColor || '#4f46e5');

      const renderFieldHtml = (f) => {
        const isFull = f.type === 'textarea' || f.key === 'notes';
        const req = f.required ? 'required' : '';
        const star = f.required ? ' *' : '';
        let inputHtml = '';
        if (f.type === 'service') {
          inputHtml = `<select name="service" ${req}>${(business.services || []).map(s =>
            `<option value="${esc(s.id)}" ${form.serviceId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.durationMin}m${s.price > 0 ? ` · $${s.price}` : ''})</option>`
          ).join('')}</select>`;
        } else if (f.type === 'select') {
          inputHtml = `<select name="${esc(f.key)}" ${req}><option value="">Select…</option>${(f.options || []).map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`;
        } else if (f.type === 'textarea') {
          inputHtml = `<textarea name="${esc(f.key)}" rows="2" placeholder="${esc(f.placeholder || '')}" ${req}></textarea>`;
        } else if (f.type === 'date') {
          inputHtml = `<input type="date" name="${esc(f.key)}" value="${tmrStr}" ${req} />`;
        } else if (f.type === 'time') {
          return `<div class="lmb-ffield lmb-full"><label>${esc(f.label)}${star}</label><input type="hidden" name="${esc(f.key)}" value="" ${req} /><div class="lmb-slots-container" data-lmb-slots><div class="lmb-slots-empty">Loading live time slots…</div></div></div>`;
        } else if (f.type === 'checkbox') {
          return `<div class="lmb-ffield lmb-full"><label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" name="${esc(f.key)}" style="width:auto;" ${req} /> ${esc(f.label)}${star}</label></div>`;
        } else {
          inputHtml = `<input type="${esc(f.type || 'text')}" name="${esc(f.key)}" placeholder="${esc(f.placeholder || '')}" ${req} />`;
        }
        return `<div class="lmb-ffield ${isFull ? 'lmb-full' : ''}"><label>${esc(f.label)}${star}</label>${inputHtml}</div>`;
      };

      const isMultiStep = form.layout === 'multi_step';
      const allFields = form.fields || [];
      const steps = [];
      if (isMultiStep) {
        if (Array.isArray(form.steps) && form.steps.length > 0) {
          form.steps.forEach((st, idx) => {
            const stFields = allFields.filter(f => f.stepId === st.id || (!f.stepId && idx === 0));
            if (stFields.length > 0) {
              steps.push({ title: st.title || `Step ${idx + 1}`, fields: stFields });
            }
          });
        } else {
          const detailFields = allFields.filter(f => f.type !== 'date' && f.type !== 'time' && f.type !== 'textarea' && f.key !== 'notes');
          const scheduleFields = allFields.filter(f => f.type === 'date' || f.type === 'time');
          const extraFields = allFields.filter(f => f.type === 'textarea' || f.key === 'notes');
          if (detailFields.length) steps.push({ title: 'Your Details', fields: detailFields });
          if (scheduleFields.length) steps.push({ title: 'Date & Time', fields: scheduleFields });
          if (extraFields.length) steps.push({ title: 'Notes & Confirm', fields: extraFields });
        }
      }

      const useWizard = isMultiStep && steps.length > 1;
      const formBodyHtml = useWizard
        ? `
          <div class="lmb-step-bar" data-lmb-step-bar>
            ${steps.map((st, idx) => `<span class="lmb-step-pill${idx === 0 ? ' lmb-active' : ''}" data-lmb-pill="${idx}">${idx + 1}. ${esc(st.title)}</span>`).join('')}
          </div>
          ${steps.map((st, idx) => `
            <div class="lmb-step-pane${idx === 0 ? ' lmb-current' : ''}" data-lmb-pane="${idx}">
              ${st.fields.map(renderFieldHtml).join('')}
            </div>
          `).join('')}
          <div class="lmb-step-nav">
            <button type="button" class="lmb-btn-back" data-lmb-prev style="visibility:hidden;">← Back</button>
            <div style="display:flex;gap:8px;">
              <button type="button" class="lmb-submit" data-lmb-next>Next →</button>
              <button type="submit" class="lmb-submit" data-lmb-submit style="display:none;">${esc(form.submitLabel || 'Confirm & Book')}</button>
            </div>
          </div>
        `
        : `
          <div class="lmb-fgrid">
            ${allFields.map(renderFieldHtml).join('')}
            <div class="lmb-ffield lmb-full" style="margin-top:4px;">
              <button type="submit" class="lmb-submit">${esc(form.submitLabel || 'Confirm & Book')}</button>
            </div>
          </div>
        `;

      card.innerHTML = `
        <h3>${esc(form.heading || form.name)}</h3>
        <p class="lmb-sub">${esc(form.subheading || '')}</p>
        <form>${formBodyHtml}</form>
        <div class="lmb-powered">Powered by <strong>LetMEBook</strong> · Auto-Schedule Protected</div>
      `;

      container.innerHTML = '';
      container.appendChild(card);

      const formEl = card.querySelector('form');

      if (useWizard) {
        let curStep = 0;
        const panes = [...formEl.querySelectorAll('[data-lmb-pane]')];
        const pills = [...formEl.querySelectorAll('[data-lmb-pill]')];
        const prevBtn = formEl.querySelector('[data-lmb-prev]');
        const nextBtn = formEl.querySelector('[data-lmb-next]');
        const submitBtn = formEl.querySelector('[data-lmb-submit]');

        const syncStepUI = () => {
          panes.forEach((p, i) => p.classList.toggle('lmb-current', i === curStep));
          pills.forEach((p, i) => {
            p.classList.toggle('lmb-active', i === curStep);
            p.classList.toggle('lmb-done', i < curStep);
          });
          prevBtn.style.visibility = curStep === 0 ? 'hidden' : 'visible';
          const isLast = curStep === panes.length - 1;
          nextBtn.style.display = isLast ? 'none' : 'inline-block';
          submitBtn.style.display = isLast ? 'inline-block' : 'none';
        };

        prevBtn.addEventListener('click', () => {
          if (curStep > 0) { curStep -= 1; syncStepUI(); }
        });
        nextBtn.addEventListener('click', () => {
          // Validate required inputs in current step
          const inputs = [...panes[curStep].querySelectorAll('input, select, textarea')];
          for (const inp of inputs) {
            if (inp.type === 'hidden' && inp.required && !inp.value) {
              alert('Please select an available time slot to continue.');
              return;
            }
            if (inp.type !== 'hidden' && !inp.checkValidity()) {
              inp.reportValidity();
              return;
            }
          }
          if (curStep < panes.length - 1) { curStep += 1; syncStepUI(); }
        });
      }
      const hiddenTimeInput = formEl.querySelector('input[type="hidden"][name="time"]');
      const slotsContainer = formEl.querySelector('[data-lmb-slots]');
      const dateInput = formEl.querySelector('input[name="date"]');
      const serviceSelect = formEl.querySelector('select[name="service"]');

      async function refreshFormSlots() {
        if (!slotsContainer || !hiddenTimeInput) return;
        const chosenDate = (dateInput && dateInput.value) || tmrStr;
        const chosenService = (serviceSelect && serviceSelect.value) || form.serviceId || (business.services?.[0]?.id || '');
        const prevSelected = hiddenTimeInput.value;
        slotsContainer.innerHTML = `<div class="lmb-slots-empty">Checking live availability…</div>`;
        try {
          const qs = new URLSearchParams({ date: chosenDate, serviceId: chosenService });
          const availRes = await fetch(`${baseUrl}/api/businesses/${encodeURIComponent(business.slug)}/availability?${qs.toString()}`);
          const avail = await availRes.json();
          if (avail.blackout) {
            hiddenTimeInput.value = '';
            slotsContainer.innerHTML = `<div class="lmb-slots-empty">Closed: ${esc(avail.blackout.reason)}</div>`;
            return;
          }
          const list = (avail.allSlots && avail.allSlots.length) ? avail.allSlots : (avail.slots || []);
          if (!list.length) {
            hiddenTimeInput.value = '';
            slotsContainer.innerHTML = `<div class="lmb-slots-empty">No time slots available on this date.</div>`;
            return;
          }
          const stillFree = list.some(s => !s.booked && s.startTime === prevSelected);
          if (!stillFree) hiddenTimeInput.value = '';

          const grid = document.createElement('div');
          grid.className = 'lmb-slots-grid';
          list.forEach(sl => {
            const btn = document.createElement('button');
            btn.type = 'button';
            if (sl.booked) {
              btn.className = 'lmb-slot-btn lmb-booked';
              btn.disabled = true;
              btn.setAttribute('aria-disabled', 'true');
              btn.title = 'Already booked — unavailable';
              btn.innerHTML = `${esc(sl.label)}<span class="lmb-booked-tag">Booked</span>`;
            } else {
              btn.className = `lmb-slot-btn${hiddenTimeInput.value === sl.startTime ? ' lmb-selected' : ''}`;
              btn.textContent = sl.label;
              btn.addEventListener('click', () => {
                hiddenTimeInput.value = sl.startTime;
                grid.querySelectorAll('.lmb-slot-btn').forEach(b => b.classList.remove('lmb-selected'));
                btn.classList.add('lmb-selected');
              });
            }
            grid.appendChild(btn);
          });
          slotsContainer.innerHTML = '';
          slotsContainer.appendChild(grid);
        } catch (e) {
          slotsContainer.innerHTML = `<div class="lmb-slots-empty">Could not load live times.</div>`;
        }
      }

      if (slotsContainer) {
        refreshFormSlots();
        if (dateInput) dateInput.addEventListener('change', refreshFormSlots);
        if (serviceSelect) serviceSelect.addEventListener('change', refreshFormSlots);
      }

      formEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = formEl.querySelector('.lmb-submit');
        const orig = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Checking schedule & notifying…';

        try {
          const fd = new FormData(formEl);
          const payload = {
            source: 'form_embed',
            formId: form.id,
            hostUrl: window.location.href,
            autoFixIfUnavailable: form.autoFixIfUnavailable !== false
          };
          fd.forEach((val, key) => { payload[key] = val; });

          const submitRes = await fetch(`${baseUrl}/api/businesses/${encodeURIComponent(business.slug)}/book`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await submitRes.json();
          if (!submitRes.ok) throw new Error(data.error || 'Could not submit form.');

          const bk = data.booking;
          const channels = (data.notificationChannels || []).join(', ');
          // Hide the entire form & Confirm Appointment button once confirmed!
          card.innerHTML = `
            <div style="text-align:center;padding:18px 8px 10px;">
              <div style="width:54px;height:54px;border-radius:999px;background:#ecfdf5;color:#059669;font-size:26px;display:grid;place-items:center;margin:0 auto 14px;">✓</div>
              <h3 style="margin:0 0 6px;">${data.autoFixed ? 'Auto-Fixed &amp; Confirmed!' : 'Appointment Confirmed!'}</h3>
              <p class="lmb-sub" style="margin:0 0 14px;">Reference: <strong>${esc(bk.code)}</strong></p>
              <div class="lmb-form-result ${data.autoFixed ? 'lmb-fixed' : 'lmb-ok'}" style="text-align:left;margin:0 auto 16px;max-width:460px;">
                <div>${esc(data.autoFixed ? data.autoFixReason : (form.successMessage || 'Your appointment request is registered!'))}</div>
                <div style="margin-top:8px;font-size:12.5px;line-height:1.6;">
                  <div><strong>Guest:</strong> ${esc(bk.customerName)}</div>
                  <div><strong>Date &amp; Time:</strong> ${esc(bk.date)} · ${esc(bk.startTime)}–${esc(bk.endTime)}</div>
                  ${channels ? `<div><strong>Notifications:</strong> ${esc(channels)}</div>` : ''}
                </div>
                ${data.inviteEmail && data.inviteEmail.sent && bk.customerEmail
                  ? `<div class="lmb-cal-status">Calendar invite (.ics) emailed to ${esc(bk.customerEmail)}</div>`
                  : ''}
              </div>
              <button type="button" class="lmb-btn-back" data-lmb-reset-form>Book Another Appointment</button>
              <div class="lmb-powered" style="text-align:center;margin-top:14px;">Powered by <strong>LetMEBook</strong> · Auto-Schedule Protected</div>
            </div>
          `;
          card.querySelector('[data-lmb-reset-form]')?.addEventListener('click', () => {
            delete container.dataset.lmbFormMounted;
            mountCustomForm(container, formId);
          });
          card.dispatchEvent(new CustomEvent('letmebook:booked', { detail: data, bubbles: true }));
        } catch (err) {
          renderErrorBanner(card, err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = orig;
        }
      });
    } catch (err) {
      container.innerHTML = `<div class="lmb-form-card"><div class="lmb-form-result lmb-err"><strong>Form Unavailable</strong><div>${esc(err.message)}</div></div></div>`;
    }
  }

  function hookForm(form) {
    if (!form || form.dataset.lmbHooked) return;
    form.dataset.lmbHooked = '1';
    const slug = form.getAttribute('data-letmebook-form') || form.getAttribute('data-slotflow-form') || defaultBiz;
    if (!slug) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
      const originalText = submitBtn ? (submitBtn.textContent || submitBtn.value) : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        if (submitBtn.tagName === 'BUTTON') submitBtn.textContent = 'Finding best slot…';
        else submitBtn.value = 'Finding best slot…';
      }

      try {
        const fd = new FormData(form);
        const payload = {
          source: 'form_hook',
          hostUrl: window.location.href,
          autoFixIfUnavailable: form.getAttribute('data-autofix') !== 'false'
        };
        fd.forEach((value, key) => { payload[key] = value; });
        const staticService = form.getAttribute('data-service');
        const staticFormId = form.getAttribute('data-form-id');
        if (staticService && !payload.service && !payload.serviceId) payload.serviceId = staticService;
        if (staticFormId) payload.formId = staticFormId;

        const res = await fetch(`${baseUrl}/api/businesses/${encodeURIComponent(slug)}/book`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not schedule appointment');

        renderResultBanner(form, data);
        form.dispatchEvent(new CustomEvent('letmebook:booked', { detail: data, bubbles: true }));
      } catch (err) {
        renderErrorBanner(form, err.message);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          if (submitBtn.tagName === 'BUTTON') submitBtn.textContent = originalText;
          else submitBtn.value = originalText;
        }
      }
    });
  }

  function scanAndInit() {
    if (defaultBiz && defaultMode === 'popup') {
      mountLauncher(defaultBiz, defaultLabel, defaultColor);
    }
    document.querySelectorAll('[data-letmebook-embed], [data-slotflow-embed]').forEach((el) => {
      const slug = el.getAttribute('data-letmebook-embed') || el.getAttribute('data-slotflow-embed') || defaultBiz;
      if (slug) mountInline(el, slug);
    });
    document.querySelectorAll('[data-letmebook-form-id]').forEach((el) => {
      const fid = el.getAttribute('data-letmebook-form-id');
      if (fid) mountCustomForm(el, fid);
    });
    document.querySelectorAll('form[data-letmebook-form], form[data-slotflow-form]').forEach(hookForm);
    document.querySelectorAll('[data-letmebook-open], [data-slotflow-open]').forEach((btn) => {
      if (btn.dataset.lmbBound) return;
      btn.dataset.lmbBound = '1';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        open(btn.getAttribute('data-letmebook-open') || btn.getAttribute('data-slotflow-open') || defaultBiz, {
          serviceId: btn.getAttribute('data-service'),
          formId: btn.getAttribute('data-form')
        });
      });
    });
  }

  window.addEventListener('message', (event) => {
    if (!event.data || !['letmebook', 'slotflow'].includes(event.data.source)) return;
    if (event.data.type === 'close') close();
    if (event.data.type === 'booked') {
      window.dispatchEvent(new CustomEvent('letmebook:booked', { detail: event.data.payload }));
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanAndInit);
  } else {
    scanAndInit();
  }

  const sdk = { open, close, mountInline, mountCustomForm, hookForm, rescan: scanAndInit, baseUrl };
  window.LetMEBook = sdk;
  window.SlotFlow = sdk;
})();
