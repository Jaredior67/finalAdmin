import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

export const TOKEN_STORAGE_KEY = 'fixit_pdas_token_v1';
export const USER_STORAGE_KEY = 'fixit_pdas_active_user_v3';

export const PERSONAS = {
  superadmin: {
    id: 1,
    first_name: 'Aurelia',
    last_name: 'Mendoza',
    name: 'Aurelia Mendoza',
    email: 'superadmin@isatu.edu.ph',
    role: 'superadmin',
    roleTitle: 'Super Administrator',
    department: 'MIS Office',
    office: 'Office of the Management Information System (MIS)',
    status: 'active',
    is_supervisor: 0,
    isSupervisor: false,
    token: 'e2e-token-superadmin'
  },
  admin: {
    id: 2,
    first_name: 'Kristine',
    middle_name: 'J.',
    last_name: 'Amar',
    name: 'Kristine J. Amar',
    email: 'admin@isatu.edu.ph',
    role: 'admin',
    roleTitle: 'PDAS Director',
    department: 'PDAS',
    office: 'Planning Development and Auxiliary Services Office',
    status: 'active',
    is_supervisor: 0,
    isSupervisor: false,
    token: 'e2e-token-admin'
  },
  campus_admin: {
    id: 3,
    first_name: 'Ramon',
    last_name: 'Villareal',
    name: 'Ramon Villareal',
    email: 'campusadmin@isatu.edu.ph',
    role: 'campus_admin',
    roleTitle: 'Campus Administrator',
    department: 'Administration',
    office: 'Office of the Campus Administrator',
    status: 'active',
    is_supervisor: 0,
    isSupervisor: false,
    token: 'e2e-token-campus-admin'
  },
  faculty: {
    id: 4,
    first_name: 'Elena',
    last_name: 'Ramos',
    name: 'Dr. Elena Ramos',
    email: 'faculty@isatu.edu.ph',
    role: 'faculty',
    roleTitle: 'Faculty',
    department: 'BSIT',
    office: 'Office of the BSIT Coordinator',
    status: 'active',
    is_supervisor: 0,
    isSupervisor: false,
    supervisor_id: 5,
    supervisor_name: 'Prof. Mateo Dela Cruz',
    token: 'e2e-token-faculty'
  },
  staff: {
    id: 5,
    first_name: 'Mateo',
    last_name: 'Dela Cruz',
    name: 'Prof. Mateo Dela Cruz',
    email: 'supervisor.staff@isatu.edu.ph',
    role: 'staff',
    roleTitle: 'Staff',
    department: 'BSIT',
    office: 'Office of the BSIT Coordinator',
    status: 'active',
    is_supervisor: 1,
    isSupervisor: true,
    token: 'e2e-token-staff-supervisor'
  },
  maintenance: {
    id: 6,
    first_name: 'Mark',
    last_name: 'Villanueva',
    name: 'Mark Villanueva',
    email: 'maintenance@isatu.edu.ph',
    role: 'maintenance',
    roleTitle: 'Maintenance Personnel',
    department: 'PDAS',
    office: 'Planning Development and Auxiliary Services Office',
    specialization: 'Electrical & HVAC',
    availability_status: 'available',
    status: 'active',
    is_supervisor: 0,
    isSupervisor: false,
    token: 'e2e-token-maintenance'
  },
  technician: {
    id: 7,
    first_name: 'Rina',
    last_name: 'Santos',
    name: 'Rina Santos',
    email: 'technician@isatu.edu.ph',
    role: 'technician',
    roleTitle: 'Maintenance Personnel',
    department: 'PDAS',
    office: 'Planning Development and Auxiliary Services Office',
    specialization: 'Plumbing & Drainage',
    availability_status: 'available',
    status: 'active',
    is_supervisor: 0,
    isSupervisor: false,
    token: 'e2e-token-technician'
  }
};

export function createFixtureStore({
  extraNotifications = 0,
  emptyNotifications = false,
  emptyUsers = false,
  emptyLocations = false,
  emptyMessages = false,
  zeroReplacementFlags = false,
  longUserName = false
} = {}) {
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  const users = emptyUsers
    ? [
        { ...PERSONAS.superadmin },
        { ...PERSONAS.admin }
      ]
    : [
        { ...PERSONAS.superadmin },
        { ...PERSONAS.admin },
        { ...PERSONAS.campus_admin },
        {
          ...PERSONAS.faculty,
          ...(longUserName ? { name: 'Dr. Elena Maria Concepcion-Ramos-Villanueva III' } : {})
        },
        { ...PERSONAS.staff },
        { ...PERSONAS.maintenance },
        { ...PERSONAS.technician },
        {
          id: 8,
          first_name: 'Carlos',
          last_name: 'Navarro',
          name: 'Carlos Navarro',
          email: 'inactive.staff@isatu.edu.ph',
          role: 'staff',
          department: 'BSHM',
          office: 'Commercial Kitchen & Food Laboratory',
          status: 'inactive',
          is_supervisor: 0,
          term_start_year: 2021,
          term_end_year: 2023
        }
      ];

  const pendingRegistrations = [
    {
      id: 901,
      first_name: 'Lia',
      last_name: 'Fernandez',
      name: 'Lia Fernandez',
      email: 'lia.fernandez@isatu.edu.ph',
      role: 'faculty',
      department: 'BSE',
      office: 'Office of the BSE Coordinator',
      id_number: '2026-0192',
      contact_number: '09054213984',
      gender: 'Female',
      status: 'pending',
      created_at: nowIso
    }
  ];

  const rejectedRegistrations = [
    {
      id: 902,
      first_name: 'Dante',
      last_name: 'Soriano',
      name: 'Dante Soriano',
      email: 'dante.soriano@isatu.edu.ph',
      role: 'staff',
      department: 'BSIT',
      office: 'Records Section',
      rejection_reason: 'Unreadable institutional ID image.',
      status: 'rejected',
      created_at: nowIso
    }
  ];

  const orgUnits = [
    {
      id: 11,
      name: 'BSIT',
      type: 'department',
      supervisor_id: 5,
      supervisorName: 'Prof. Mateo Dela Cruz',
      supervisorTermStartYear: 2024,
      supervisorTermEndYear: 2027,
      isArchived: false
    },
    {
      id: 12,
      name: 'College of Industrial Technology & Engineering Systems',
      type: 'department',
      supervisor_id: 5,
      supervisorName: 'Prof. Mateo Dela Cruz',
      supervisorTermStartYear: 2024,
      supervisorTermEndYear: 2027,
      isArchived: false
    },
    {
      id: 13,
      name: 'Planning Development and Auxiliary Services Office',
      type: 'office',
      supervisor_id: 2,
      supervisorName: 'Kristine J. Amar',
      supervisorTermStartYear: 2024,
      supervisorTermEndYear: 2028,
      isArchived: false
    },
    {
      id: 14,
      name: 'Legacy Extension Annex',
      type: 'office',
      supervisor_id: null,
      supervisorName: null,
      isArchived: true
    }
  ];

  const campusLocations = emptyLocations
    ? []
    : [
        {
          id: 101,
          building: 'Technology Building',
          floor: '2nd Floor',
          room: 'Computer Laboratory 2 & Cisco Networking Center',
          description: 'Network racks and split-type air conditioning units',
          qr_code: 'ISATU-TECH-COMPLAB-2'
        },
        {
          id: 102,
          building: 'Administration Building',
          floor: 'Ground Floor',
          room: 'Planning Development and Auxiliary Services Office',
          description: 'PDAS front desk and dispatch center',
          qr_code: 'ISATU-ADM-PDAS'
        },
        {
          id: 103,
          building: 'Science Building',
          floor: 'Ground Floor',
          room: 'Chemistry & Biology Laboratory',
          description: 'Fume hoods and emergency eyewash lines',
          qr_code: 'ISATU-SCI-CHEMLAB'
        }
      ];

  const jobRequests = [
    {
      id: 1,
      ticket_no: 'REQ-2026-001',
      official_tracking_no: 'REQ-2026-001',
      title: 'Split-Type Air Conditioner Compressor Failure & Electrical Breaker Tripping in Cisco Lab',
      description: 'Compressor trips main 30A breaker after 5 minutes of cooling operation during laboratory sessions.',
      category: 'Air Conditioning',
      urgency_level: 'High Risk',
      status: 'Ongoing',
      building: 'Technology Building',
      floor: '2nd Floor',
      room: 'Computer Laboratory 2 & Cisco Networking Center',
      qr_code_ref: 'ISATU-TECH-COMPLAB-2',
      location_id: 101,
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'BSIT',
      immediate_supervisor: 'Prof. Mateo Dela Cruz',
      supervisor_approved: 1,
      admin_approved: 1,
      campus_admin_approved: 1,
      assigned_to: 6,
      assignee_name: 'Mark Villanueva',
      assignment_status: 'accepted',
      verification_status: 'verified',
      scheduled_date: todayStr,
      scheduled_start_time: '09:00',
      scheduled_end_time: '11:30',
      is_replacement_flagged: zeroReplacementFlags ? 0 : 1,
      replacement_reason: zeroReplacementFlags ? '' : 'Burned compressor capacitor and corroded evaporator coils.',
      replacement_item_specs: zeroReplacementFlags ? '' : '2.5HP Inverter Compressor + 45uF Capacitor',
      replacement_procurement_status: zeroReplacementFlags ? 'None' : 'Pending Purchase Request (PR)',
      replacement_disposition: 'replacement',
      replacement_flagged_by: 'Mark Villanueva',
      replacement_flagged_at: nowIso,
      is_archived: 0,
      created_at: nowIso,
      request_details: JSON.stringify({
        title: 'Split-Type Air Conditioner Compressor Failure & Electrical Breaker Tripping in Cisco Lab',
        notes: 'Isolated breaker and checked refrigerant pressure.'
      })
    },
    {
      id: 2,
      ticket_no: 'REQ-2026-002',
      official_tracking_no: '',
      title: 'Ceiling Fan & Power Outlet Sparks Near Lecture Podium',
      description: 'Exposed wiring sparks intermittently when ceiling fan switch is toggled.',
      category: 'Electrical',
      urgency_level: 'Urgent',
      status: 'Pending Supervisor Approval',
      building: 'Technology Building',
      floor: '2nd Floor',
      room: 'Room 201 Lecture Hall',
      qr_code_ref: 'ISATU-TECH-201',
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'BSIT',
      immediate_supervisor: 'Prof. Mateo Dela Cruz',
      supervisor_approved: 0,
      admin_approved: 0,
      campus_admin_approved: 0,
      is_replacement_flagged: 0,
      is_archived: 0,
      created_at: nowIso
    },
    {
      id: 3,
      ticket_no: 'REQ-2026-003',
      official_tracking_no: 'REQ-2026-003',
      title: 'Laboratory Sink Drain Pipe Leak & Valve Replacement',
      description: 'Main PVC trap leaks onto floor cabinet during lab washdowns.',
      category: 'Plumbing',
      urgency_level: 'Medium Risk',
      status: 'Pending Final Approval',
      building: 'Science Building',
      floor: 'Ground Floor',
      room: 'Chemistry & Biology Laboratory',
      qr_code_ref: 'ISATU-SCI-CHEMLAB',
      location_id: 103,
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'College of Industrial Technology & Engineering Systems',
      immediate_supervisor: 'Prof. Mateo Dela Cruz',
      supervisor_approved: 1,
      admin_approved: 1,
      campus_admin_approved: 0,
      assigned_to: 7,
      assignee_name: 'Rina Santos',
      assignment_status: 'pending',
      verification_status: 'unverified',
      is_replacement_flagged: 0,
      is_archived: 0,
      created_at: nowIso
    },
    {
      id: 4,
      ticket_no: 'REQ-2026-004',
      official_tracking_no: 'REQ-2026-004',
      title: 'LED Floodlight Replacement at Multi-Purpose Hall Entrance',
      description: 'Replaced 100W waterproof LED floodlight and tested photocell relay.',
      category: 'Electrical',
      urgency_level: 'Low Risk',
      status: 'Completed',
      building: 'Multi-purpose Hall',
      floor: 'Main Hall',
      room: 'Main Gymnasium & Auditorium Stage',
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'BSIT',
      immediate_supervisor: 'Prof. Mateo Dela Cruz',
      supervisor_approved: 1,
      admin_approved: 1,
      campus_admin_approved: 1,
      assigned_to: 6,
      assignee_name: 'Mark Villanueva',
      assignment_status: 'accepted',
      verification_status: 'verified',
      signed_form_confirmed: 1,
      is_replacement_flagged: 0,
      is_archived: 0,
      created_at: nowIso
    },
    {
      id: 5,
      ticket_no: 'REQ-2026-005',
      official_tracking_no: 'REQ-2026-005',
      title: 'Broken Door Hinge on Records Section Cabinet',
      description: 'Needs clarification on cabinet inventory asset number before approval.',
      category: 'Carpentry',
      urgency_level: 'Low Risk',
      status: 'Returned',
      building: 'Administration Building',
      floor: 'Ground Floor',
      room: 'Records Section',
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'BSIT',
      immediate_supervisor: 'Prof. Mateo Dela Cruz',
      supervisor_approved: 0,
      rejection_remarks: 'Please attach photo showing the cabinet asset sticker and hinge mount.',
      is_archived: 0,
      created_at: nowIso
    },
    {
      id: 6,
      ticket_no: 'REQ-2026-006',
      official_tracking_no: 'REQ-2026-006',
      title: 'Main Gate Intercom Wiring Check & Guardhouse Panel Inspection',
      description: 'Inspect intercom power supply and test buzzer continuity.',
      category: 'Electrical',
      urgency_level: 'Medium Risk',
      status: 'Pending',
      building: 'GuardHouse',
      floor: 'Ground Floor',
      room: 'Main Campus Gate Security Post & CCTV Desk',
      requester_id: 5,
      requester_name: 'Prof. Mateo Dela Cruz',
      requester_email: 'supervisor.staff@isatu.edu.ph',
      requester_dept: 'BSIT',
      immediate_supervisor: 'Prof. Mateo Dela Cruz',
      supervisor_approved: 1,
      assigned_to: 6,
      assignee_name: 'Mark Villanueva',
      assignment_status: 'pending',
      verification_status: 'unverified',
      scheduled_date: todayStr,
      scheduled_start_time: '13:30',
      scheduled_end_time: '15:00',
      is_archived: 0,
      created_at: nowIso
    },
    {
      id: 7,
      ticket_no: 'REQ-2026-007',
      official_tracking_no: 'REQ-2026-007',
      title: 'Completed Roof Gutter Cleaning (Archived Historical Record)',
      description: 'Cleared leaves and resealed flashing joints.',
      category: 'Civil / Plumbing',
      urgency_level: 'Low Risk',
      status: 'Completed',
      building: 'Library',
      floor: '2nd Floor',
      room: 'Periodicals & Archive Wing',
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'BSIT',
      assigned_to: 6,
      assignee_name: 'Mark Villanueva',
      is_archived: 1,
      archived_at: nowIso,
      created_at: nowIso
    },
    {
      id: 8,
      ticket_no: 'REQ-2026-008',
      official_tracking_no: 'REQ-2026-008',
      title: 'Canteen Grease Trap Drain Line Unclogging',
      description: 'Slow drainage at main kitchen sink outlet.',
      category: 'Plumbing',
      urgency_level: 'Medium Risk',
      status: 'Ongoing',
      building: 'Canteen',
      floor: 'Ground Floor',
      room: 'Kitchen & Food Preparation Section',
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'BSIT',
      assigned_to: 7,
      assignee_name: 'Rina Santos',
      assignment_status: 'accepted',
      verification_status: 'unverified',
      scheduled_date: todayStr,
      is_archived: 0,
      created_at: nowIso
    }
  ];

  const baseNotifications = emptyNotifications
    ? []
    : [
        {
          id: 501,
          title: 'Urgent Job Request Update: REQ-2026-001',
          message: 'REQ-2026-001 (Split-Type Air Conditioner Compressor Failure) assigned to Mark Villanueva.',
          is_read: 0,
          link: '/job-requests/REQ-2026-001',
          created_at: nowIso
        },
        {
          id: 502,
          title: 'Immediate Supervisor Endorsement Needed: REQ-2026-002',
          message: 'REQ-2026-002 submitted by Dr. Elena Ramos awaits endorsement.',
          is_read: 0,
          link: '/job-requests/REQ-2026-002',
          created_at: nowIso
        },
        {
          id: 503,
          title: 'Campus Administrator Final Approval Pending: REQ-2026-003',
          message: 'REQ-2026-003 endorsed by PDAS Director and ready for final approval.',
          is_read: 1,
          link: '/job-requests/REQ-2026-003',
          created_at: nowIso
        }
      ];

  for (let i = 0; i < extraNotifications; i++) {
    baseNotifications.push({
      id: 600 + i,
      title: `Facility Maintenance Update #${i + 1}`,
      message: `Routine inspection checkpoint ${i + 1} logged for REQ-2026-001.`,
      is_read: i % 2,
      link: '/job-requests/REQ-2026-001',
      created_at: nowIso
    });
  }

  const archivedNotifications = [
    {
      id: 599,
      title: 'Archived Notice: REQ-2026-007 Closed',
      message: 'Historical record archived after verification.',
      is_read: 1,
      archived_at: nowIso,
      created_at: nowIso
    }
  ];

  const messages = emptyMessages
    ? []
    : [
        {
          id: 701,
          sender_id: 4,
          sender_name: 'Dr. Elena Ramos',
          recipient_id: 2,
          subject: 'Cisco Lab Split-Type Air Conditioner Breaker Follow-Up & Coordination Thread',
          body: 'Good morning PDAS, classes resume at 1:00 PM in Computer Laboratory 2. Can the technician check breaker capacity?',
          is_read: 0,
          created_at: nowIso,
          replies: [
            {
              id: 7011,
              sender_id: 2,
              sender_name: 'Kristine J. Amar',
              body: 'Acknowledged Dr. Ramos. Mark Villanueva is scheduled at 9:00 AM with a clamp meter.',
              created_at: nowIso
            }
          ]
        }
      ];

  const preventiveSchedules = [
    {
      id: 801,
      title: 'Monthly HVAC Filter & Drain Cleaning',
      building: 'Technology Building',
      room: 'Computer Laboratory 2 & Cisco Networking Center',
      location: 'Technology Building - 2nd Floor - Computer Laboratory 2 & Cisco Networking Center',
      scheduled_date: todayStr,
      date: todayStr,
      time: '08:30',
      in_charge: 'Mark Villanueva',
      inCharge: 'Mark Villanueva',
      frequency: 'Monthly',
      status: 'Scheduled',
      notes: 'Inspect condensate pump and clean filter screens.'
    }
  ];

  const auditLog = [
    {
      id: 951,
      action: 'APPROVER_APPROVED',
      actor_name: 'Ramon Villareal',
      actor_role: 'campus_admin',
      target_type: 'job_request',
      target_id: 1,
      ticket_no: 'REQ-2026-001',
      details: 'Approved work order for immediate HVAC repair.',
      created_at: nowIso
    },
    {
      id: 952,
      action: 'SUPERVISOR_APPROVED',
      actor_name: 'Prof. Mateo Dela Cruz',
      actor_role: 'staff',
      target_type: 'job_request',
      target_id: 3,
      ticket_no: 'REQ-2026-003',
      details: 'Endorsed Chemistry Lab sink valve replacement.',
      created_at: nowIso
    }
  ];

  const evaluations = [];

  return {
    users,
    pendingRegistrations,
    rejectedRegistrations,
    orgUnits,
    campusLocations,
    jobRequests,
    notifications: baseNotifications,
    archivedNotifications,
    messages,
    preventiveSchedules,
    auditLog,
    evaluations,
    nextSeq: 1000
  };
}

function parseJsonBody(rawBody) {
  if (!rawBody) return {};
  if (typeof rawBody === 'object') return rawBody;
  try {
    return JSON.parse(rawBody);
  } catch {
    return {};
  }
}

export function handleApiRequest(store, { method = 'GET', pathWithQuery = '/', body = null }) {
  const cleanUrl = pathWithQuery.startsWith('/api') ? pathWithQuery.slice(4) || '/' : pathWithQuery;
  const parsed = new URL(cleanUrl, 'http://127.0.0.1');
  const pathname = parsed.pathname;
  const m = method.toUpperCase();
  const data = parseJsonBody(body);

  if (m === 'GET' && pathname === '/health') {
    return { status: 200, json: { ok: true, status: 'ok', database: 'mocked' } };
  }

  if (m === 'POST' && pathname === '/auth/login') {
    const email = String(data.email || '').toLowerCase();
    const roleHint = String(data.role || '').toLowerCase();
    const match = Object.values(PERSONAS).find(
      (p) => p.email.toLowerCase() === email || p.role.toLowerCase() === roleHint
    ) || PERSONAS.faculty;
    return { status: 200, json: { token: match.token, user: match } };
  }

  if (m === 'POST' && pathname === '/auth/logout') {
    return { status: 200, json: { ok: true } };
  }

  if (m === 'POST' && pathname === '/auth/register') {
    const id = ++store.nextSeq;
    const reg = {
      id,
      first_name: data.firstName || 'New',
      last_name: data.lastName || 'Applicant',
      email: data.email || `applicant${id}@isatu.edu.ph`,
      role: data.role || 'faculty',
      department: data.department || 'BSIT',
      office: data.office || '',
      status: 'pending',
      created_at: new Date().toISOString()
    };
    store.pendingRegistrations.unshift(reg);
    return { status: 201, json: { ok: true, registration: reg, message: 'Registration submitted for verification.' } };
  }

  if (m === 'GET' && pathname === '/auth/registration-status') {
    return { status: 200, json: { status: 'pending', submittedAt: new Date().toISOString() } };
  }

  if (m === 'POST' && pathname === '/auth/forgot-password') {
    return { status: 200, json: { ok: true, message: 'A 6-digit security code was sent to your Gmail.' } };
  }

  if (m === 'POST' && pathname === '/auth/verify-reset-code') {
    if (String(data.otp || '').trim() !== '123456') {
      return { status: 400, json: { error: 'Incorrect verification code. Use 123456 in test mode.' } };
    }
    return { status: 200, json: { ok: true, message: 'Verification code confirmed.' } };
  }

  if (m === 'POST' && pathname === '/auth/verify-reset-password') {
    return { status: 200, json: { ok: true, message: 'Password updated successfully.' } };
  }

  if (m === 'PUT' && pathname === '/auth/password') {
    return { status: 200, json: { ok: true, message: 'Password updated.' } };
  }

  if (m === 'PUT' && pathname === '/auth/availability') {
    return { status: 200, json: { ok: true, availability_status: data.availabilityStatus || 'available' } };
  }

  if (m === 'GET' && pathname === '/org-units') {
    const includeArchived = parsed.searchParams.get('includeArchived') === 'true';
    const rows = includeArchived ? store.orgUnits : store.orgUnits.filter((u) => !u.isArchived);
    return { status: 200, json: rows };
  }

  if (m === 'POST' && pathname === '/org-units') {
    const id = ++store.nextSeq;
    const unit = { id, ...data, isArchived: false };
    store.orgUnits.push(unit);
    return { status: 201, json: unit };
  }

  if (m === 'PUT' && pathname.startsWith('/org-units/')) {
    return { status: 200, json: { ok: true } };
  }

  if (m === 'GET' && pathname === '/users') {
    return { status: 200, json: store.users };
  }

  if (m === 'GET' && pathname === '/users/registrations') {
    const st = parsed.searchParams.get('status') || 'pending';
    return {
      status: 200,
      json: st === 'rejected' ? store.rejectedRegistrations : store.pendingRegistrations
    };
  }

  if (m === 'GET' && pathname === '/users/my-supervisors') {
    return { status: 200, json: { supervisors: [PERSONAS.staff] } };
  }

  if (m === 'GET' && (pathname === '/users/supervisors' || pathname === '/users/supervisors/list')) {
    return { status: 200, json: [PERSONAS.staff] };
  }

  if (m === 'GET' && pathname === '/users/supervisor-assignments') {
    return { status: 200, json: { supervisors: [PERSONAS.staff], employees: [PERSONAS.faculty], unassigned: [] } };
  }

  if (pathname.startsWith('/users')) {
    if (m === 'PUT' && pathname.endsWith('/status')) {
      const idNum = Number(pathname.split('/')[2]);
      const target = store.users.find((u) => Number(u.id) === idNum);
      if (target) target.status = data.status === 'inactive' ? 'inactive' : 'active';
      return { status: 200, json: { ok: true, user: target } };
    }
    if (m === 'PUT') {
      return { status: 200, json: { ok: true } };
    }
    if (m === 'POST') {
      const id = ++store.nextSeq;
      const created = { id, ...data, status: 'active' };
      store.users.push(created);
      return { status: 201, json: created };
    }
    return { status: 200, json: { ok: true } };
  }

  if (m === 'GET' && pathname === '/job-requests/stats') {
    const byStatus = {};
    for (const r of store.jobRequests) {
      if (!r.is_archived) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    }
    return { status: 200, json: { byStatus, total: store.jobRequests.length } };
  }

  if (m === 'GET' && pathname === '/job-requests') {
    const wantArchived = parsed.searchParams.get('archived') === 'true';
    const rows = store.jobRequests.filter((r) => Boolean(r.is_archived) === wantArchived);
    return { status: 200, json: { rows, total: rows.length, limit: 200, offset: 0 } };
  }

  if (m === 'POST' && pathname === '/job-requests') {
    const id = ++store.nextSeq;
    const ticketNo = `REQ-2026-${String(id).slice(-3)}`;
    const row = {
      id,
      ticket_no: ticketNo,
      official_tracking_no: ticketNo,
      title: data.title || data.description || 'Facility Service Request',
      description: data.description || '',
      category: data.category || 'Electrical',
      urgency_level: data.urgency || data.urgency_level || 'Medium Risk',
      status: 'Pending Supervisor Approval',
      building: data.building || 'Technology Building',
      floor: data.floor || '2nd Floor',
      room: data.room || 'Computer Laboratory 2 & Cisco Networking Center',
      requester_id: 4,
      requester_name: 'Dr. Elena Ramos',
      requester_email: 'faculty@isatu.edu.ph',
      requester_dept: 'BSIT',
      immediate_supervisor: 'Prof. Mateo Dela Cruz',
      is_archived: 0,
      created_at: new Date().toISOString()
    };
    store.jobRequests.unshift(row);
    return { status: 201, json: row };
  }

  if (pathname.startsWith('/job-requests/')) {
    const parts = pathname.split('/');
    const idOrTicket = parts[2];
    const sub = parts[3] || '';
    const target = store.jobRequests.find(
      (r) => String(r.id) === String(idOrTicket) || String(r.ticket_no) === String(idOrTicket)
    );
    if (target) {
      if (sub === 'supervisor-action') {
        target.supervisor_approved = data.action === 'approve' ? 1 : 0;
        target.status = data.action === 'approve' ? 'Pending' : 'Rejected';
        target.supervisor_remarks = data.remarks || '';
      } else if (sub === 'admin-action') {
        target.admin_approved = 1;
        target.status = 'Pending Final Approval';
      } else if (sub === 'approver-action') {
        target.campus_admin_approved = data.decision === 'Approved' ? 1 : 0;
        target.status = data.decision === 'Approved' ? 'Approved' : 'Rejected';
      } else if (sub === 'assign-technician') {
        target.assigned_to = data.assigneeId || 6;
        target.assignee_name = data.assigneeName || 'Mark Villanueva';
        target.assignment_status = 'pending';
      } else if (sub === 'assignment-response') {
        target.assignment_status = data.response === 'accept' ? 'accepted' : 'declined';
      } else if (sub === 'verify') {
        target.verification_status = data.status || 'verified';
      } else if (sub === 'status') {
        target.status = data.status || target.status;
      } else if (sub === 'archive') {
        target.is_archived = 1;
        target.archived_at = new Date().toISOString();
      } else if (sub === 'unarchive') {
        target.is_archived = 0;
        target.archived_at = null;
      } else if (sub === 'replacement-flag') {
        if (data.procurementStatus) target.replacement_procurement_status = data.procurementStatus;
      }
    }
    return { status: 200, json: target || { ok: true } };
  }

  if (m === 'GET' && pathname === '/notifications') {
    const wantArchived = parsed.searchParams.get('archived') === 'true';
    const list = wantArchived ? store.archivedNotifications : store.notifications;
    const unreadCount = store.notifications.filter((n) => !n.is_read).length;
    return { status: 200, json: { notifications: list, unread_count: unreadCount } };
  }

  if (pathname.startsWith('/notifications')) {
    if (m === 'PUT' && pathname === '/notifications/read-all') {
      store.notifications.forEach((n) => {
        n.is_read = 1;
      });
      return { status: 200, json: { ok: true } };
    }
    const idNum = Number(pathname.split('/')[2]);
    if (m === 'PUT' && pathname.endsWith('/read')) {
      const n = store.notifications.find((x) => Number(x.id) === idNum);
      if (n) n.is_read = 1;
    } else if (m === 'PUT' && pathname.endsWith('/archive')) {
      const idx = store.notifications.findIndex((x) => Number(x.id) === idNum);
      if (idx >= 0) {
        const [removed] = store.notifications.splice(idx, 1);
        store.archivedNotifications.unshift({ ...removed, is_read: 1, archived_at: new Date().toISOString() });
      }
    } else if (m === 'PUT' && pathname.endsWith('/unarchive')) {
      const idx = store.archivedNotifications.findIndex((x) => Number(x.id) === idNum);
      if (idx >= 0) {
        const [removed] = store.archivedNotifications.splice(idx, 1);
        store.notifications.unshift({ ...removed, archived_at: null });
      }
    } else if (m === 'DELETE') {
      if (idNum) {
        store.notifications = store.notifications.filter((x) => Number(x.id) !== idNum);
        store.archivedNotifications = store.archivedNotifications.filter((x) => Number(x.id) !== idNum);
      } else {
        store.notifications = [];
      }
    }
    return { status: 200, json: { ok: true } };
  }

  if (m === 'GET' && pathname === '/messages/participants') {
    return { status: 200, json: store.users.filter((u) => u.status === 'active') };
  }

  if (m === 'GET' && pathname === '/messages') {
    return { status: 200, json: store.messages };
  }

  if (m === 'POST' && pathname === '/messages/contact') {
    return { status: 201, json: { ok: true, message: 'Message delivered to PDAS.' } };
  }

  if (m === 'POST' && pathname === '/messages') {
    const id = ++store.nextSeq;
    const thread = {
      id,
      sender_id: 2,
      sender_name: 'Kristine J. Amar',
      subject: data.subject || 'Direct Message',
      body: data.body || '',
      is_read: 0,
      created_at: new Date().toISOString(),
      replies: []
    };
    store.messages.unshift(thread);
    return { status: 201, json: thread };
  }

  if (pathname.startsWith('/messages/')) {
    return { status: 200, json: { ok: true } };
  }

  if (m === 'GET' && pathname === '/evaluations') {
    return { status: 200, json: store.evaluations };
  }

  if (m === 'POST' && pathname === '/evaluations') {
    const ev = { id: ++store.nextSeq, ...data, created_at: new Date().toISOString() };
    store.evaluations.push(ev);
    return { status: 201, json: ev };
  }

  if (m === 'GET' && pathname === '/lookups/campus-locations') {
    return { status: 200, json: store.campusLocations };
  }

  if (pathname.startsWith('/lookups/campus-locations')) {
    if (m === 'POST') {
      const loc = { id: ++store.nextSeq, ...data, qr_code: data.qrCode || `ISATU-NEW-${store.nextSeq}` };
      store.campusLocations.push(loc);
      return { status: 201, json: loc };
    }
    return { status: 200, json: { ok: true } };
  }

  if (m === 'GET' && pathname === '/preventive-schedules') {
    return { status: 200, json: store.preventiveSchedules };
  }

  if (pathname.startsWith('/preventive-schedules')) {
    if (m === 'POST') {
      const item = { id: ++store.nextSeq, ...data };
      store.preventiveSchedules.push(item);
      return { status: 201, json: item };
    }
    return { status: 200, json: { ok: true } };
  }

  if (m === 'GET' && pathname === '/audit-log') {
    return { status: 200, json: store.auditLog };
  }

  return { status: 200, json: { ok: true } };
}

export function createApiMiddleware(getStore) {
  return (req, res, next) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const store = typeof getStore === 'function' ? getStore() : getStore;
      const result = handleApiRequest(store, {
        method: req.method,
        pathWithQuery: req.url || '/',
        body: rawBody,
        headers: req.headers
      });
      res.statusCode = result.status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(result.json));
    });
    req.on('error', next);
  };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

export async function createDistStaticServer(distDir) {
  const indexHtmlPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(`--dist specified, but built artifact is missing: ${indexHtmlPath}. Run "npm.cmd run build" first.`);
  }

  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
    const relPath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    let filePath = path.resolve(distDir, relPath);
    if (!filePath.startsWith(path.resolve(distDir)) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = indexHtmlPath;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const addr = server.address();
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  };
}
