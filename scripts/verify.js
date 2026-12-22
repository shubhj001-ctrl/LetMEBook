'use strict';

const assert = require('assert');
const scheduler = require('../lib/scheduler');
const { createSeedDatabase } = require('../lib/seed');

const db = createSeedDatabase();
const clinic = db.businesses.find(b => b.slug === 'apex-clinic');
assert(clinic, 'Seed clinic must exist');

// 1. Seed data intentionally contains 2 conflicts on apex-clinic
const conflictsBefore = scheduler.detectConflicts(clinic, db.bookings);
console.log('Conflicts detected before auto-fix:', conflictsBefore.length);
assert(conflictsBefore.length >= 2, 'Expected at least 2 seeded conflicts');

// 2. Plan & apply Auto-Fix All
const plan = scheduler.planAutoFixAll(clinic, db.bookings, { ignoreMinNotice: true });
console.log('Auto-fix plan:', { fixedCount: plan.fixedCount, unresolvedCount: plan.unresolvedCount });
assert(plan.fixedCount === conflictsBefore.length, 'All conflicts should be fixable');
assert(plan.unresolvedCount === 0, 'No conflicts should remain unresolved');

const updateMap = new Map(plan.updatedBookings.map(b => [b.id, b]));
const afterBookings = db.bookings.map(b => updateMap.get(b.id) || b);
const conflictsAfter = scheduler.detectConflicts(clinic, afterBookings);
console.log('Conflicts detected after auto-fix:', conflictsAfter.length);
assert(conflictsAfter.length === 0, 'Zero conflicts must remain after Auto-Fix All');

// 3. Verify availability endpoint logic returns slots on tomorrow
const tomorrow = scheduler.addDays(scheduler.formatDateLocal(new Date()), 1);
const slots = scheduler.getAvailableSlots(clinic, afterBookings, {
  date: tomorrow,
  serviceId: clinic.services[0].id
});
console.log('Available slots tomorrow after fix:', slots.length);
assert(slots.length > 0, 'Should have open slots tomorrow');

// 4. Verify .ics generation
const ics = scheduler.buildIcs(afterBookings[0], clinic, clinic.services[0]);
assert(ics.includes('BEGIN:VCALENDAR') && ics.includes('END:VEVENT'), 'Valid ICS must be generated');

// 5. Verify Day Gap Optimizer runs cleanly
const opt = scheduler.planOptimizeDay(clinic, afterBookings, tomorrow);
console.log('Optimize day result:', { before: opt.idleMinutesBefore, after: opt.idleMinutesAfter, saved: opt.savedMinutes });
assert(opt.idleMinutesAfter <= opt.idleMinutesBefore, 'Optimization must never worsen idle time');

console.log('All scheduler engine checks passed!');
