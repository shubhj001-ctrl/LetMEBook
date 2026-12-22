# LetMEBook — Business Scheduling, Embeddable Forms, Notifications & Live CRM

A zero-dependency web app built from a **business owner's perspective**: create business accounts, build custom embeddable registration forms for any website, choose exactly how you and your registrants get notified, automatically fix schedule conflicts, and track everything inside a **Live Niche CRM**.

## Quick Start

```bash
node server.js
```

Open:
- **LetMEBook Studio & Live CRM:** http://localhost:3456/
- **Public Booking Page:** http://localhost:3456/book/apex-clinic
- **Live Third-Party Website Demo:** http://localhost:3456/demo-site
- **Universal Embed SDK:** http://localhost:3456/embed.js

## Core Modules

1. **Business Accounts (`+ Create Business Account`)**: Own slug, owner name/email, phone, website, services, duration/buffers, staff/resources, working hours, breaks, blackout dates, and brand color.
2. **Form Builder**: Create unlimited custom forms targeted to different websites/ads. Tracks live **views**, **registrations**, and **conversion %** per form, with 1-line embed codes:
   ```html
   <div data-letmebook-form-id="frm-apex-main"></div>
   <script src="http://localhost:3456/embed.js"></script>
   ```
3. **Notification Preferences & Delivery Log**: Choose owner channels (**Email, SMS, WhatsApp, Webhook/Slack/Zapier, In-App Alert**) and customer confirmation channels (**Email + .ics, SMS reminder timing, WhatsApp**), event triggers, and message templates with merge tags (`{{name}}`, `{{service}}`, `{{date}}`, `{{time}}`, `{{code}}`).
4. **Live Niche CRM & Analytics**: Auto-refreshing dashboard showing KPIs, 7-day registration trend chart, pipeline funnel, **where each form is being used (host domains)**, searchable leads table, **Slide-over Lead Detail Drawer** (stage updates, tags, owner notes, manual follow-up alert, timeline), and **CSV Export**.
5. **Automatic Schedule Fixer Engine (`lib/scheduler.js`)**: Detects overlaps, buffer violations, break/blackout hits, ranks best conflict-free replacements, supports **Preview Plan**, **Auto-Fix All**, and **Daily Gap Optimizer**.
