'use strict';

const { formatDateLocal, addDays } = require('./scheduler');

function standardWeek(open = '09:00', close = '17:00', breakStart = '13:00', breakEnd = '14:00', saturday = false) {
  const hrs = {};
  for (let d = 0; d < 7; d++) {
    if (d === 0) {
      hrs[String(d)] = { enabled: false, start: open, end: close, breaks: [] };
    } else if (d === 6) {
      hrs[String(d)] = { enabled: saturday, start: '10:00', end: '15:00', breaks: [] };
    } else {
      hrs[String(d)] = {
        enabled: true,
        start: open,
        end: close,
        breaks: breakStart && breakEnd ? [{ label: 'Lunch Break', start: breakStart, end: breakEnd }] : []
      };
    }
  }
  return hrs;
}

function defaultNotifications(ownerEmail = 'owner@example.com', phone = '+1 555-0100') {
  return {
    ownerChannels: {
      email: { enabled: true, recipient: ownerEmail },
      sms: { enabled: true, recipient: phone },
      whatsapp: { enabled: false, recipient: phone },
      webhook: { enabled: false, url: '' },
      inApp: { enabled: true }
    },
    customerChannels: {
      email: { enabled: true, includeIcs: true },
      sms: { enabled: true, reminderBeforeMin: 60 },
      whatsapp: { enabled: false }
    },
    triggers: {
      onNewBooking: true,
      onAutoFixed: true,
      onConflict: true,
      onCancel: true
    },
    emailSubject: 'Confirmed: {{service}} with {{business}} ({{code}})',
    messageTemplate: 'Hi {{name}}, your {{service}} appointment with {{business}} is confirmed for {{date}} at {{time}}. Reference: {{code}}.'
  };
}

function defaultFormFields(extras = []) {
  return [
    { id: 'fld-name', key: 'name', label: 'Full Name', type: 'text', required: true, placeholder: 'Jane Doe', system: true },
    { id: 'fld-email', key: 'email', label: 'Email Address', type: 'email', required: true, placeholder: 'jane@example.com', system: true },
    { id: 'fld-phone', key: 'phone', label: 'Phone Number', type: 'tel', required: false, placeholder: '+1 555-0100', system: true },
    { id: 'fld-service', key: 'service', label: 'Service', type: 'service', required: true, placeholder: 'Select a service', system: true },
    { id: 'fld-date', key: 'date', label: 'Preferred Date', type: 'date', required: true, placeholder: '', system: true },
    { id: 'fld-time', key: 'time', label: 'Preferred Time', type: 'time', required: false, placeholder: 'Leave blank for earliest open slot', system: true },
    ...extras,
    { id: 'fld-notes', key: 'notes', label: 'Notes / Details', type: 'textarea', required: false, placeholder: 'Anything we should prepare?', system: true }
  ];
}

const BUSINESS_TEMPLATES = [
  {
    id: 'clinic',
    label: 'Medical / Dental Clinic',
    description: 'Patient visits with sanitization buffer times and multi-doctor routing.',
    brandColor: '#0ea5e9',
    location: '420 Oakwood Medical Plaza, Suite 210',
    slotStepMin: 15,
    minNoticeMin: 30,
    maxAdvanceDays: 60,
    autoAssignStrategy: 'least_loaded',
    weeklyHours: standardWeek('09:00', '17:30', '13:00', '14:00', true),
    services: [
      { id: 'srv-checkup', name: 'General Consultation', durationMin: 30, bufferBeforeMin: 5, bufferAfterMin: 10, price: 85, color: '#0ea5e9', mode: 'in_person', description: 'Comprehensive checkup and treatment plan.' },
      { id: 'srv-dental', name: 'Dental Cleaning & Exam', durationMin: 45, bufferBeforeMin: 5, bufferAfterMin: 15, price: 120, color: '#14b8a6', mode: 'in_person', description: 'Routine cleaning, polish, and digital scan.' },
      { id: 'srv-tele', name: 'Telehealth Follow-Up', durationMin: 20, bufferBeforeMin: 0, bufferAfterMin: 5, price: 50, color: '#6366f1', mode: 'video', description: 'Secure video call follow-up from anywhere.' }
    ],
    staff: [
      { id: 'st-maya', name: 'Dr. Maya Patel', role: 'Lead Physician', color: '#0ea5e9', active: true },
      { id: 'st-liam', name: 'Dr. Liam Brooks', role: 'Dental Specialist', color: '#14b8a6', active: true }
    ],
    intakeFields: [
      { id: 'f-patient-type', label: 'Patient type', type: 'select', required: true, options: ['New Patient', 'Returning Patient'] },
      { id: 'f-reason', label: 'Reason for visit', type: 'textarea', required: false }
    ]
  },
  {
    id: 'salon',
    label: 'Salon, Spa & Wellness',
    description: 'Stylist bookings with prep/cleanup buffers and weekend availability.',
    brandColor: '#ec4899',
    location: '18 Mercer Ave, Studio B',
    slotStepMin: 15,
    minNoticeMin: 60,
    maxAdvanceDays: 45,
    autoAssignStrategy: 'round_robin',
    weeklyHours: standardWeek('10:00', '19:00', '14:00', '14:30', true),
    services: [
      { id: 'srv-cut', name: 'Signature Haircut & Style', durationMin: 45, bufferBeforeMin: 0, bufferAfterMin: 10, price: 65, color: '#ec4899', mode: 'in_person', description: 'Wash, tailored cut, and blowout finish.' },
      { id: 'srv-color', name: 'Color & Highlights', durationMin: 90, bufferBeforeMin: 5, bufferAfterMin: 15, price: 165, color: '#a855f7', mode: 'in_person', description: 'Custom color formula with conditioning treatment.' },
      { id: 'srv-massage', name: 'Deep Tissue Massage', durationMin: 60, bufferBeforeMin: 10, bufferAfterMin: 15, price: 110, color: '#f43f5e', mode: 'in_person', description: 'Targeted full-body recovery therapy.' }
    ],
    staff: [
      { id: 'st-sofia', name: 'Sofia Kim', role: 'Senior Stylist', color: '#ec4899', active: true },
      { id: 'st-noah', name: 'Noah Reyes', role: 'Wellness Therapist', color: '#a855f7', active: true }
    ],
    intakeFields: [
      { id: 'f-pref', label: 'Style or pressure preference', type: 'text', required: false }
    ]
  },
  {
    id: 'consulting',
    label: 'Consulting / Agency / Sales',
    description: 'Discovery calls, demos, and advisory sessions with calendar buffers.',
    brandColor: '#4f46e5',
    location: 'Online (Video Call)',
    slotStepMin: 30,
    minNoticeMin: 30,
    maxAdvanceDays: 30,
    autoAssignStrategy: 'least_loaded',
    weeklyHours: standardWeek('09:00', '18:00', '12:30', '13:30', false),
    services: [
      { id: 'srv-demo', name: 'Product Discovery Demo', durationMin: 30, bufferBeforeMin: 5, bufferAfterMin: 10, price: 0, color: '#4f46e5', mode: 'video', description: 'Live walkthrough tailored to your workflow.' },
      { id: 'srv-audit', name: 'Strategy Audit Call', durationMin: 60, bufferBeforeMin: 10, bufferAfterMin: 10, price: 199, color: '#2563eb', mode: 'video', description: 'Deep-dive roadmap & optimization review.' },
      { id: 'srv-quick', name: 'Quick Q&A Phone Sync', durationMin: 15, bufferBeforeMin: 0, bufferAfterMin: 5, price: 0, color: '#7c3aed', mode: 'phone', description: 'Fast answers on pricing, timeline, or integrations.' }
    ],
    staff: [
      { id: 'st-alex', name: 'Alex Morgan', role: 'Solutions Lead', color: '#4f46e5', active: true },
      { id: 'st-priya', name: 'Priya Nair', role: 'Senior Consultant', color: '#2563eb', active: true }
    ],
    intakeFields: [
      { id: 'f-company', label: 'Company / Website', type: 'text', required: false },
      { id: 'f-goal', label: 'What would you like to discuss?', type: 'textarea', required: false }
    ]
  },
  {
    id: 'home_auto',
    label: 'Auto Repair / Home Services',
    description: 'Service bay or technician dispatch slots with travel buffer support.',
    brandColor: '#f59e0b',
    location: 'On-site Dispatch / Main Service Bay',
    slotStepMin: 30,
    minNoticeMin: 60,
    maxAdvanceDays: 60,
    autoAssignStrategy: 'least_loaded',
    weeklyHours: standardWeek('08:00', '17:00', '12:00', '13:00', true),
    services: [
      { id: 'srv-inspect', name: 'Diagnostic Inspection', durationMin: 45, bufferBeforeMin: 10, bufferAfterMin: 15, price: 79, color: '#f59e0b', mode: 'onsite', description: 'Complete multi-point diagnostic report.' },
      { id: 'srv-tune', name: 'Full Service & Maintenance', durationMin: 90, bufferBeforeMin: 15, bufferAfterMin: 15, price: 189, color: '#ea580c', mode: 'onsite', description: 'Scheduled maintenance, fluids, and safety check.' }
    ],
    staff: [
      { id: 'st-tech1', name: 'Bay 1 — Marcus Hill', role: 'Master Technician', color: '#f59e0b', active: true },
      { id: 'st-tech2', name: 'Bay 2 — Elena Ross', role: 'Field Specialist', color: '#ea580c', active: true }
    ],
    intakeFields: [
      { id: 'f-address', label: 'Service address / Vehicle model', type: 'text', required: true }
    ]
  },
  {
    id: 'coaching',
    label: 'Fitness, Coaching & Tutoring',
    description: '1-on-1 training, tutoring, or mentoring sessions with easy rescheduling.',
    brandColor: '#10b981',
    location: 'Studio 4 / Zoom Live',
    slotStepMin: 30,
    minNoticeMin: 30,
    maxAdvanceDays: 45,
    autoAssignStrategy: 'round_robin',
    weeklyHours: standardWeek('07:00', '20:00', '13:00', '14:00', true),
    services: [
      { id: 'srv-intro', name: 'Free Intro Assessment', durationMin: 30, bufferBeforeMin: 5, bufferAfterMin: 5, price: 0, color: '#10b981', mode: 'video', description: 'Goal setting and baseline assessment.' },
      { id: 'srv-session', name: '1-on-1 Coaching Session', durationMin: 60, bufferBeforeMin: 5, bufferAfterMin: 10, price: 95, color: '#059669', mode: 'in_person', description: 'Personalized training or tutoring block.' }
    ],
    staff: [
      { id: 'st-coach1', name: 'Jordan Blake', role: 'Head Coach', color: '#10b981', active: true },
      { id: 'st-coach2', name: 'Amina Hassan', role: 'Performance Mentor', color: '#059669', active: true }
    ],
    intakeFields: [
      { id: 'f-level', label: 'Current experience level', type: 'select', required: false, options: ['Beginner', 'Intermediate', 'Advanced'] }
    ]
  }
];

function createSeedDatabase() {
  return {
    version: 2,
    businesses: [],
    forms: [],
    bookings: [],
    notificationLogs: [],
    activityLog: []
  };
}

module.exports = {
  BUSINESS_TEMPLATES,
  createSeedDatabase,
  defaultNotifications,
  defaultFormFields,
  standardWeek
};
