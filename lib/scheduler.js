'use strict';

/**
 * SlotFlow Scheduling & Automatic Conflict-Fixing Engine
 * Pure functions operating on business configs and booking lists.
 */

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseTimeToMin(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return NaN;
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 24 || min < 0 || min > 59 || (h === 24 && min > 0)) return NaN;
  return h * 60 + min;
}

function formatMinToTime(totalMin) {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

function formatTime12(hhmm) {
  const m = parseTimeToMin(hhmm);
  if (Number.isNaN(m)) return hhmm || '';
  const h24 = Math.floor(m / 60) % 24;
  const min = m % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(min)} ${ampm}`;
}

function isValidDateStr(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function parseDateLocal(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function formatDateLocal(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

function addDays(dateStr, delta) {
  const dt = parseDateLocal(dateStr);
  dt.setDate(dt.getDate() + delta);
  return formatDateLocal(dt);
}

function diffDays(dateA, dateB) {
  const a = parseDateLocal(dateA).getTime();
  const b = parseDateLocal(dateB).getTime();
  return Math.round((a - b) / 86400000);
}

function getDayOfWeek(dateStr) {
  return parseDateLocal(dateStr).getDay();
}

function getBlackoutInfo(business, dateStr) {
  const list = business.blackoutDates || [];
  for (const item of list) {
    if (typeof item === 'string' && item === dateStr) {
      return { date: dateStr, reason: 'Closed / Holiday' };
    }
    if (item && typeof item === 'object' && item.date === dateStr) {
      return { date: dateStr, reason: item.reason || 'Closed / Holiday' };
    }
  }
  return null;
}

function getWorkingWindows(business, dateStr, staffMember) {
  if (getBlackoutInfo(business, dateStr)) return [];
  const dow = getDayOfWeek(dateStr);
  const sourceHours = (staffMember && staffMember.weeklyHours && staffMember.weeklyHours[String(dow)])
    ? staffMember.weeklyHours[String(dow)]
    : (business.weeklyHours && business.weeklyHours[String(dow)]);

  if (!sourceHours || !sourceHours.enabled) return [];
  const openMin = parseTimeToMin(sourceHours.start);
  const closeMin = parseTimeToMin(sourceHours.end);
  if (Number.isNaN(openMin) || Number.isNaN(closeMin) || closeMin <= openMin) return [];

  let windows = [{ start: openMin, end: closeMin }];
  const breaks = Array.isArray(sourceHours.breaks) ? sourceHours.breaks : [];
  for (const br of breaks) {
    const bStart = parseTimeToMin(br.start);
    const bEnd = parseTimeToMin(br.end);
    if (Number.isNaN(bStart) || Number.isNaN(bEnd) || bEnd <= bStart) continue;
    const next = [];
    for (const w of windows) {
      if (bEnd <= w.start || bStart >= w.end) {
        next.push(w);
      } else {
        if (bStart > w.start) next.push({ start: w.start, end: bStart });
        if (bEnd < w.end) next.push({ start: bEnd, end: w.end });
      }
    }
    windows = next;
  }
  return windows;
}

function getServiceById(business, serviceId) {
  return (business.services || []).find(s => s.id === serviceId) || null;
}

function getEligibleStaff(business, service) {
  const allActive = (business.staff || []).filter(st => st.active !== false);
  if (!service || !Array.isArray(service.staffIds) || service.staffIds.length === 0) {
    return allActive;
  }
  const filtered = allActive.filter(st => service.staffIds.includes(st.id));
  return filtered.length > 0 ? filtered : allActive;
}

function getBookingSpan(booking, business) {
  const service = getServiceById(business, booking.serviceId);
  const startMin = parseTimeToMin(booking.startTime);
  const duration = Number(booking.durationMin) || (service ? Number(service.durationMin) : 30);
  const endMin = booking.endTime ? parseTimeToMin(booking.endTime) : startMin + duration;
  const bufferBefore = Number(service?.bufferBeforeMin || 0);
  const bufferAfter = Number(service?.bufferAfterMin || 0);
  return {
    startMin,
    endMin,
    duration,
    bufferBefore,
    bufferAfter,
    paddedStart: startMin - bufferBefore,
    paddedEnd: endMin + bufferAfter
  };
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function isInsideWindows(startMin, endMin, windows) {
  return windows.some(w => startMin >= w.start && endMin <= w.end);
}

/**
 * Returns active (non-cancelled) bookings for a business
 */
function getActiveBookings(bookings, businessId) {
  return bookings.filter(b => b.businessId === businessId && b.status !== 'cancelled' && b.status !== 'completed');
}

function getOccupyingBookings(bookings, businessId) {
  return bookings.filter(b => b.businessId === businessId && b.status !== 'cancelled');
}

/**
 * Choose staff member using configured strategy
 */
function pickStaff(candidates, dayBookings, strategy = 'least_loaded', roundRobinSeed = 0) {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  if (strategy === 'round_robin') {
    const idx = Math.abs(roundRobinSeed) % candidates.length;
    return candidates[idx];
  }
  if (strategy === 'first_available') {
    return candidates[0];
  }
  // Default: least_loaded
  const loadMap = new Map();
  for (const c of candidates) {
    loadMap.set(c.id, 0);
  }
  for (const b of dayBookings) {
    if (b.staffId && loadMap.has(b.staffId)) {
      loadMap.set(b.staffId, loadMap.get(b.staffId) + (Number(b.durationMin) || 30));
    }
  }
  return [...candidates].sort((a, b) => (loadMap.get(a.id) - loadMap.get(b.id)))[0];
}

/**
 * Check if a candidate slot fits cleanly for a specific staff member
 */
function isStaffSlotFree(staffMember, business, service, dateStr, startMin, durationMin, occupyingBookings, excludeBookingId = null) {
  const endMin = startMin + durationMin;
  const windows = getWorkingWindows(business, dateStr, staffMember);
  if (!isInsideWindows(startMin, endMin, windows)) {
    return { free: false, reason: 'Outside working hours or during break' };
  }

  const bufferBefore = Number(service?.bufferBeforeMin || 0);
  const bufferAfter = Number(service?.bufferAfterMin || 0);
  const paddedStart = startMin - bufferBefore;
  const paddedEnd = endMin + bufferAfter;

  for (const b of occupyingBookings) {
    if (excludeBookingId && b.id === excludeBookingId) continue;
    if (b.date !== dateStr) continue;
    if (b.staffId !== staffMember.id) continue;

    const sp = getBookingSpan(b, business);
    if (rangesOverlap(startMin, endMin, sp.startMin, sp.endMin)) {
      return { free: false, reason: `Overlaps ${b.customerName} (${formatTime12(b.startTime)}–${formatTime12(b.endTime)})` };
    }
    if (rangesOverlap(paddedStart, paddedEnd, sp.paddedStart, sp.paddedEnd)) {
      return { free: false, reason: `Buffer conflict with ${b.customerName}` };
    }
  }

  return { free: true, reason: null };
}

/**
 * Compute gap-tightening score for a slot (higher = tighter schedule with fewer fragmented gaps)
 */
function computeGapTightness(startMin, endMin, staffId, dateStr, dayBookings, business, service) {
  const bufferBefore = Number(service?.bufferBeforeMin || 0);
  const bufferAfter = Number(service?.bufferAfterMin || 0);
  const sameStaff = dayBookings.filter(b => b.date === dateStr && b.staffId === staffId);
  if (sameStaff.length === 0) return 0;

  let minGap = Infinity;
  let score = 0;
  for (const b of sameStaff) {
    const sp = getBookingSpan(b, business);
    let gap = Infinity;
    if (endMin + bufferAfter <= sp.startMin - sp.bufferBefore) {
      gap = (sp.startMin - sp.bufferBefore) - (endMin + bufferAfter);
    } else if (startMin - bufferBefore >= sp.endMin + sp.bufferAfter) {
      gap = (startMin - bufferBefore) - (sp.endMin + sp.bufferAfter);
    }
    if (gap < minGap) minGap = gap;
  }

  if (minGap === 0) score += 28; // Flush right after buffer!
  else if (minGap <= 15) score += 16;
  else if (minGap <= 30) score += 8;
  return score;
}

/**
 * Generate all available slots for a given date and service
 */
function getAvailableSlots(business, allBookings, {
  date,
  serviceId,
  staffId = null,
  excludeBookingId = null,
  nowDate = new Date(),
  ignoreMinNotice = false,
  includeBooked = false
}) {
  if (!isValidDateStr(date)) return [];
  const service = getServiceById(business, serviceId) || (business.services || [])[0];
  if (!service) return [];

  const blackout = getBlackoutInfo(business, date);
  if (blackout) return [];

  const step = Math.max(5, Number(business.slotStepMin || 30));
  const duration = Math.max(5, Number(service.durationMin || 30));
  const minNoticeMin = ignoreMinNotice ? 0 : Number(business.minNoticeMin || 0);
  const maxAdvanceDays = Number(business.maxAdvanceDays || 90);

  const todayStr = formatDateLocal(nowDate);
  const daysAhead = diffDays(date, todayStr);
  if (daysAhead < 0 || daysAhead > maxAdvanceDays) return [];

  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const minAllowedStartMin = daysAhead === 0 ? nowMin + minNoticeMin : -1;

  const occupying = getOccupyingBookings(allBookings, business.id);
  const dayBookings = occupying.filter(b => b.date === date && b.id !== excludeBookingId);

  let eligible = getEligibleStaff(business, service);
  if (staffId) {
    eligible = eligible.filter(st => st.id === staffId);
  }
  if (eligible.length === 0) return [];

  // Compute union of working windows across eligible staff
  const allStarts = new Set();
  for (const st of eligible) {
    const windows = getWorkingWindows(business, date, st);
    for (const w of windows) {
      for (let t = w.start; t + duration <= w.end; t += step) {
        if (t >= minAllowedStartMin) allStarts.add(t);
      }
    }
  }

  const sortedStarts = [...allStarts].sort((a, b) => a - b);
  const strategy = business.autoAssignStrategy || 'least_loaded';
  const slots = [];

  for (let i = 0; i < sortedStarts.length; i++) {
    const startMin = sortedStarts[i];
    const endMin = startMin + duration;
    const freeStaff = [];

    for (const st of eligible) {
      const check = isStaffSlotFree(st, business, service, date, startMin, duration, occupying, excludeBookingId);
      if (check.free) freeStaff.push(st);
    }

    if (freeStaff.length > 0) {
      const chosen = pickStaff(freeStaff, dayBookings, strategy, i + startMin);
      const tightness = computeGapTightness(startMin, endMin, chosen.id, date, dayBookings, business, service);
      slots.push({
        date,
        startTime: formatMinToTime(startMin),
        endTime: formatMinToTime(endMin),
        label: formatTime12(formatMinToTime(startMin)),
        startMin,
        endMin,
        durationMin: duration,
        available: true,
        booked: false,
        availableCount: freeStaff.length,
        recommendedStaffId: chosen.id,
        recommendedStaffName: chosen.name,
        availableStaff: freeStaff.map(s => ({ id: s.id, name: s.name, color: s.color })),
        gapOptimized: tightness >= 20,
        score: tightness
      });
    } else if (includeBooked) {
      slots.push({
        date,
        startTime: formatMinToTime(startMin),
        endTime: formatMinToTime(endMin),
        label: formatTime12(formatMinToTime(startMin)),
        startMin,
        endMin,
        durationMin: duration,
        available: false,
        booked: true,
        availableCount: 0,
        recommendedStaffId: null,
        recommendedStaffName: null,
        availableStaff: [],
        gapOptimized: false,
        score: -1
      });
    }
  }

  return slots;
}

/**
 * Detect all scheduling conflicts for a business
 */
function detectConflicts(business, allBookings) {
  const active = getOccupyingBookings(allBookings, business.id);
  const conflicts = [];
  const byBooking = new Map();

  function addIssue(booking, issue) {
    if (!byBooking.has(booking.id)) {
      byBooking.set(booking.id, {
        bookingId: booking.id,
        booking,
        issues: [],
        severity: 'warning'
      });
    }
    const entry = byBooking.get(booking.id);
    entry.issues.push(issue);
    if (issue.severity === 'critical') entry.severity = 'critical';
  }

  const staffMap = new Map((business.staff || []).map(s => [s.id, s]));

  // Sort chronologically so the later / newer booking is flagged as conflicting on overlaps
  const sorted = [...active].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    const sa = parseTimeToMin(a.startTime);
    const sb = parseTimeToMin(b.startTime);
    if (sa !== sb) return sa - sb;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  // Single-booking rule checks
  for (const b of sorted) {
    const service = getServiceById(business, b.serviceId);
    if (!service) {
      addIssue(b, {
        type: 'INVALID_SERVICE',
        severity: 'warning',
        message: 'Assigned service no longer exists.'
      });
    }

    const staff = staffMap.get(b.staffId);
    if (!staff || staff.active === false) {
      addIssue(b, {
        type: 'STAFF_INACTIVE',
        severity: 'critical',
        message: `Assigned resource "${b.staffName || b.staffId || 'Unassigned'}" is unavailable or inactive.`
      });
    }

    const blackout = getBlackoutInfo(business, b.date);
    if (blackout) {
      addIssue(b, {
        type: 'BLACKOUT_DATE',
        severity: 'critical',
        message: `Falls on blocked date (${blackout.reason}).`
      });
    } else if (staff && staff.active !== false) {
      const windows = getWorkingWindows(business, b.date, staff);
      const sp = getBookingSpan(b, business);
      if (!isInsideWindows(sp.startMin, sp.endMin, windows)) {
        addIssue(b, {
          type: 'OUTSIDE_HOURS',
          severity: 'critical',
          message: windows.length === 0
            ? `Business is closed on ${DAY_NAMES[getDayOfWeek(b.date)]}.`
            : `Slot ${formatTime12(b.startTime)}–${formatTime12(b.endTime)} is outside business hours or overlaps a break.`
        });
      }
    }
  }

  // Pairwise overlap and buffer checks (same date & same staff)
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (a.date !== b.date) continue;
      if (!a.staffId || !b.staffId || a.staffId !== b.staffId) continue;

      const spA = getBookingSpan(a, business);
      const spB = getBookingSpan(b, business);

      if (rangesOverlap(spA.startMin, spA.endMin, spB.startMin, spB.endMin)) {
        addIssue(b, {
          type: 'DOUBLE_BOOKING',
          severity: 'critical',
          relatedBookingId: a.id,
          message: `Double-booked with ${a.customerName} (${formatTime12(a.startTime)}–${formatTime12(a.endTime)}) for ${a.staffName || 'same resource'}.`
        });
      } else if (rangesOverlap(spA.paddedStart, spA.paddedEnd, spB.paddedStart, spB.paddedEnd)) {
        const requiredGap = Math.max(spA.bufferAfter, spB.bufferBefore);
        const actualGap = Math.max(0, spB.startMin - spA.endMin);
        addIssue(b, {
          type: 'BUFFER_VIOLATION',
          severity: 'warning',
          relatedBookingId: a.id,
          message: `Buffer gap too short (${actualGap}m vs ${requiredGap}m required) after ${a.customerName}.`
        });
      }
    }
  }

  for (const entry of byBooking.values()) {
    // Only suggest fixes for active future/current items (not completed)
    if (entry.booking.status === 'completed') continue;
    conflicts.push(entry);
  }

  return conflicts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
    if (a.booking.date !== b.booking.date) return a.booking.date.localeCompare(b.booking.date);
    return parseTimeToMin(a.booking.startTime) - parseTimeToMin(b.booking.startTime);
  });
}

/**
 * Find top ranked conflict-free replacement slots for a booking or requested slot
 */
function findBestReplacements(business, allBookings, {
  serviceId,
  preferredDate,
  preferredTime = '09:00',
  staffId = null,
  excludeBookingId = null,
  limit = 5,
  searchDays = 14,
  nowDate = new Date(),
  ignoreMinNotice = false
}) {
  const service = getServiceById(business, serviceId) || (business.services || [])[0];
  if (!service) return [];

  const todayStr = formatDateLocal(nowDate);
  const startDate = isValidDateStr(preferredDate) && diffDays(preferredDate, todayStr) >= 0
    ? preferredDate
    : todayStr;
  const targetMin = Number.isNaN(parseTimeToMin(preferredTime)) ? 9 * 60 : parseTimeToMin(preferredTime);
  const occupying = getOccupyingBookings(allBookings, business.id).filter(b => b.id !== excludeBookingId);

  const candidates = [];
  for (let dOffset = 0; dOffset <= searchDays; dOffset++) {
    const dateStr = addDays(startDate, dOffset);
    // Try preferred staff first if provided, otherwise all eligible
    const daySlots = getAvailableSlots(business, allBookings, {
      date: dateStr,
      serviceId: service.id,
      staffId: null, // allow auto-reassigning staff for best fix!
      excludeBookingId,
      nowDate,
      ignoreMinNotice
    });

    const dayBookings = occupying.filter(b => b.date === dateStr);

    for (const slot of daySlots) {
      const sameStaffPreferred = staffId && slot.availableStaff.some(s => s.id === staffId);
      const chosenStaff = sameStaffPreferred
        ? slot.availableStaff.find(s => s.id === staffId)
        : slot.availableStaff[0];

      const timeDiffMin = Math.abs(slot.startMin - targetMin);
      const dayPenalty = dOffset * 180;
      const timePenalty = timeDiffMin * 0.45;
      const staffBonus = sameStaffPreferred ? 22 : 0;
      const gapBonus = computeGapTightness(slot.startMin, slot.endMin, chosenStaff.id, dateStr, dayBookings, business, service);
      const totalScore = Math.round(1000 - dayPenalty - timePenalty + staffBonus + gapBonus);

      const tags = [];
      if (dOffset === 0) tags.push('Same day');
      else if (dOffset === 1) tags.push('Next day');
      else tags.push(`${DAY_SHORT[getDayOfWeek(dateStr)]} ${dateStr.slice(5)}`);

      if (dOffset === 0) {
        if (timeDiffMin === 0) tags.push('Exact time');
        else if (slot.startMin > targetMin) tags.push(`+${slot.startMin - targetMin}m later`);
        else tags.push(`${targetMin - slot.startMin}m earlier`);
      }
      if (gapBonus >= 20) tags.push('Closes gap');
      if (sameStaffPreferred) tags.push('Same staff');
      else if (staffId) tags.push(`Reassign → ${chosenStaff.name}`);

      candidates.push({
        date: slot.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        label: slot.label,
        durationMin: slot.durationMin,
        staffId: chosenStaff.id,
        staffName: chosenStaff.name,
        score: totalScore,
        reason: tags.join(' · '),
        dayOffset: dOffset
      });
    }

    // Stop early once we have plenty of strong options and already checked at least 2 days
    if (dOffset >= 2 && candidates.length >= limit * 3) break;
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Automatically plan or resolve all conflicts for a business sequentially.
 * Never mutates the passed array; returns plan + updated booking copies.
 */
function planAutoFixAll(business, allBookings, { nowDate = new Date(), ignoreMinNotice = true } = {}) {
  const conflicts = detectConflicts(business, allBookings);
  if (conflicts.length === 0) {
    return { fixedCount: 0, unresolvedCount: 0, actions: [], updatedBookings: [] };
  }

  // Deep clone working list for this business
  const working = allBookings.map(b => ({ ...b }));
  const actions = [];
  const updatedBookings = [];

  for (const conflict of conflicts) {
    const idx = working.findIndex(b => b.id === conflict.bookingId);
    if (idx === -1) continue;
    const target = working[idx];

    // Re-check if already fixed by an earlier move
    const remaining = detectConflicts(business, working).find(c => c.bookingId === target.id);
    if (!remaining) {
      actions.push({
        bookingId: target.id,
        customerName: target.customerName,
        resolvedByEarlierMove: true,
        issues: conflict.issues.map(i => i.message),
        from: { date: target.date, startTime: target.startTime, endTime: target.endTime, staffName: target.staffName },
        to: { date: target.date, startTime: target.startTime, endTime: target.endTime, staffName: target.staffName },
        reason: 'Automatically cleared after resolving overlapping appointment'
      });
      continue;
    }

    const suggestions = findBestReplacements(business, working, {
      serviceId: target.serviceId,
      preferredDate: target.date,
      preferredTime: target.startTime,
      staffId: target.staffId,
      excludeBookingId: target.id,
      limit: 3,
      searchDays: 21,
      nowDate,
      ignoreMinNotice
    });

    if (suggestions.length === 0) {
      actions.push({
        bookingId: target.id,
        customerName: target.customerName,
        unresolved: true,
        issues: conflict.issues.map(i => i.message),
        from: { date: target.date, startTime: target.startTime, endTime: target.endTime, staffName: target.staffName },
        reason: 'No open slot found within the next 21 days'
      });
      continue;
    }

    const best = suggestions[0];
    const from = { date: target.date, startTime: target.startTime, endTime: target.endTime, staffId: target.staffId, staffName: target.staffName };
    target.date = best.date;
    target.startTime = best.startTime;
    target.endTime = best.endTime;
    target.staffId = best.staffId;
    target.staffName = best.staffName;
    target.status = 'auto_fixed';
    target.autoFixNote = `Auto-fixed from ${from.date} ${formatTime12(from.startTime)} (${conflict.issues[0].type.toLowerCase().replace(/_/g, ' ')}) → ${best.reason}`;
    target.updatedAt = new Date().toISOString();

    updatedBookings.push(target);
    actions.push({
      bookingId: target.id,
      customerName: target.customerName,
      resolvedByEarlierMove: false,
      unresolved: false,
      issues: conflict.issues.map(i => i.message),
      from,
      to: { date: best.date, startTime: best.startTime, endTime: best.endTime, staffId: best.staffId, staffName: best.staffName },
      reason: best.reason
    });
  }

  return {
    fixedCount: actions.filter(a => !a.unresolved).length,
    unresolvedCount: actions.filter(a => a.unresolved).length,
    actions,
    updatedBookings
  };
}

/**
 * Compact / optimize a single day's schedule to eliminate idle gaps between appointments
 */
function planOptimizeDay(business, allBookings, dateStr) {
  const occupying = getOccupyingBookings(allBookings, business.id).filter(b => b.date === dateStr && b.status !== 'completed');
  if (occupying.length < 2) {
    return { date: dateStr, idleMinutesBefore: 0, idleMinutesAfter: 0, savedMinutes: 0, moves: [], updatedBookings: [] };
  }

  const measureIdle = (list) => {
    const byStaff = new Map();
    for (const b of list) {
      if (!byStaff.has(b.staffId)) byStaff.set(b.staffId, []);
      byStaff.get(b.staffId).push(b);
    }
    let total = 0;
    for (const group of byStaff.values()) {
      group.sort((a, b) => parseTimeToMin(a.startTime) - parseTimeToMin(b.startTime));
      for (let i = 1; i < group.length; i++) {
        const prev = getBookingSpan(group[i - 1], business);
        const curr = getBookingSpan(group[i], business);
        const gap = (curr.startMin - curr.bufferBefore) - (prev.endMin + prev.bufferAfter);
        if (gap > 0) total += gap;
      }
    }
    return total;
  };

  const idleBefore = measureIdle(occupying);
  const working = occupying.map(b => ({ ...b }));
  const moves = [];
  const updatedBookings = [];

  const byStaff = new Map();
  for (const b of working) {
    if (!byStaff.has(b.staffId)) byStaff.set(b.staffId, []);
    byStaff.get(b.staffId).push(b);
  }

  const staffMap = new Map((business.staff || []).map(s => [s.id, s]));
  for (const [staffId, group] of byStaff.entries()) {
    const staff = staffMap.get(staffId);
    if (!staff) continue;
    const windows = getWorkingWindows(business, dateStr, staff);
    if (windows.length === 0) continue;

    group.sort((a, b) => parseTimeToMin(a.startTime) - parseTimeToMin(b.startTime));
    const placed = [];

    for (const b of group) {
      const sp = getBookingSpan(b, business);
      // Find earliest position inside a working window >= earliest legal time after previously placed items
      let newStart = sp.startMin;
      for (const w of windows) {
        let candidate = w.start;
        for (const p of placed) {
          const pSp = getBookingSpan(p, business);
          const minAfterPrev = pSp.endMin + pSp.bufferAfter + sp.bufferBefore;
          if (candidate + sp.duration > pSp.startMin - pSp.bufferBefore && candidate < minAfterPrev) {
            candidate = minAfterPrev;
          }
        }
        // Snap to 5-min boundary cleanly
        candidate = Math.ceil(candidate / 5) * 5;
        if (candidate >= w.start && candidate + sp.duration <= w.end && candidate < sp.startMin) {
          // Verify no overlap with any already placed item
          const clash = placed.some(p => {
            const pSp = getBookingSpan(p, business);
            return rangesOverlap(candidate - sp.bufferBefore, candidate + sp.duration + sp.bufferAfter, pSp.paddedStart, pSp.paddedEnd);
          });
          if (!clash) {
            newStart = candidate;
            break;
          }
        }
      }

      if (newStart < sp.startMin) {
        const from = { startTime: b.startTime, endTime: b.endTime };
        b.startTime = formatMinToTime(newStart);
        b.endTime = formatMinToTime(newStart + sp.duration);
        b.status = 'auto_fixed';
        b.autoFixNote = `Schedule compacted: moved from ${formatTime12(from.startTime)} → ${formatTime12(b.startTime)} to eliminate idle gap.`;
        b.updatedAt = new Date().toISOString();
        moves.push({
          bookingId: b.id,
          customerName: b.customerName,
          staffName: b.staffName,
          from: from.startTime,
          to: b.startTime,
          savedMin: sp.startMin - newStart
        });
        updatedBookings.push(b);
      }
      placed.push(b);
    }
  }

  const idleAfter = measureIdle(working);
  return {
    date: dateStr,
    idleMinutesBefore: idleBefore,
    idleMinutesAfter: idleAfter,
    savedMinutes: Math.max(0, idleBefore - idleAfter),
    moves,
    updatedBookings
  };
}

/**
 * Generate RFC 5545 .ics calendar invite content
 */
function buildIcs(booking, business, service) {
  const sMin = parseTimeToMin(booking.startTime);
  const eMin = parseTimeToMin(booking.endTime);
  const fmt = (dateStr, mins) => {
    const [yy, mm, dd] = dateStr.split('-');
    const hh = pad2(Math.floor(mins / 60));
    const mi = pad2(mins % 60);
    return `${yy}${mm}${dd}T${hh}${mi}00`;
  };
  const uid = `${booking.id}@letmebook.local`;
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const summary = `${service ? service.name : 'Appointment'} — ${business.name}`;
  const desc = [
    `Booked with ${business.name} via LetMEBook.`,
    booking.staffName ? `Assigned: ${booking.staffName}` : '',
    booking.customerName ? `Guest: ${booking.customerName}` : '',
    booking.notes ? `Notes: ${booking.notes}` : '',
    booking.autoFixNote ? `Note: ${booking.autoFixNote}` : ''
  ].filter(Boolean).join('\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LetMEBook//Automatic Schedule Fixer & Booking CRM//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${fmt(booking.date, sMin)}`,
    `DTEND:${fmt(booking.date, eMin)}`,
    `SUMMARY:${summary.replace(/[,;]/g, ' ')}`,
    `DESCRIPTION:${desc.replace(/\r?\n/g, '\\n')}`,
    `LOCATION:${(business.location || service?.mode || 'Online / In-Person').replace(/[,;]/g, ' ')}`
  ];

  if (business.ownerEmail) {
    lines.push(`ORGANIZER;CN=${(business.name || 'LetMEBook').replace(/[,;]/g, ' ')}:mailto:${business.ownerEmail}`);
  }
  if (booking.customerEmail) {
    lines.push(`ATTENDEE;CN=${(booking.customerName || 'Guest').replace(/[,;]/g, ' ')};RSVP=TRUE:mailto:${booking.customerEmail}`);
  }

  lines.push('STATUS:CONFIRMED', 'END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

module.exports = {
  DAY_NAMES,
  DAY_SHORT,
  pad2,
  parseTimeToMin,
  formatMinToTime,
  formatTime12,
  isValidDateStr,
  parseDateLocal,
  formatDateLocal,
  addDays,
  diffDays,
  getDayOfWeek,
  getBlackoutInfo,
  getWorkingWindows,
  getServiceById,
  getEligibleStaff,
  getBookingSpan,
  getActiveBookings,
  getOccupyingBookings,
  isStaffSlotFree,
  getAvailableSlots,
  detectConflicts,
  findBestReplacements,
  planAutoFixAll,
  planOptimizeDay,
  buildIcs
};
