import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Modal } from './Modal';
import { useAuth } from '../../context/AuthContext';

const LIFECYCLE_STEPS = [
  {
    step: 1,
    title: 'Submitted',
    desc: 'Faculty or Staff files a request with location details and an optional photo. If an Immediate Supervisor is assigned, it routes to them first.'
  },
  {
    step: 2,
    title: 'PDAS Review',
    desc: 'The PDAS Director reviews the request and assigns Maintenance personnel to inspect the site.'
  },
  {
    step: 3,
    title: 'On-Site Verification',
    desc: 'Maintenance checks the reported issue on-site and marks it Valid or Not Valid with remarks.'
  },
  {
    step: 4,
    title: 'Final Approval',
    desc: 'Once verified valid, the PDAS Director endorses the request to the Campus Administrator for approval.'
  },
  {
    step: 5,
    title: 'Work Order Issued',
    desc: 'The PDAS Director schedules Maintenance personnel and a read-only tracking number (TRK-YYYY-NNNN) is assigned.'
  },
  {
    step: 6,
    title: 'Completed & Recorded',
    desc: 'Maintenance finishes the job with notes and an optional photo, and the completed record is logged in history.'
  }
];

const ROLE_GUIDES = {
  faculty: {
    label: 'Faculty / Staff',
    steps: [
      {
        title: 'Submit a maintenance request',
        desc: 'Open Submit Request from your Dashboard. Scan a room QR tag or choose the Building, Floor, and Room manually.'
      },
      {
        title: 'Office hours & auto-saved drafts',
        desc: 'Live submissions are open Monday to Friday, 8:00 AM – 5:00 PM. Outside office hours, your draft is saved automatically.'
      },
      {
        title: 'Revise returned requests',
        desc: 'If a request is marked Returned, open it from My Requests to edit details and resubmit.'
      },
      {
        title: 'Manage your account',
        desc: 'Update your contact details, profile photo, or password anytime under Settings.'
      }
    ]
  },
  supervisor: {
    label: 'Immediate Supervisor',
    steps: [
      {
        title: 'Review unit requests',
        desc: 'Open Requests to Endorse to see maintenance requests filed by personnel in your department or office.'
      },
      {
        title: 'Endorse or return with remarks',
        desc: 'Endorse valid requests onward to the PDAS Director, or return them with clear remarks for revision.'
      },
      {
        title: 'Separation of duties',
        desc: 'Requests you submit yourself cannot be self-approved and follow normal institutional routing.'
      }
    ]
  },
  admin: {
    label: 'PDAS Director',
    steps: [
      {
        title: 'Review & send for verification',
        desc: 'Move incoming requests to Under Review and assign Maintenance personnel using Send for Verification.'
      },
      {
        title: 'Endorse to Campus Administrator',
        desc: 'Once Maintenance confirms the issue as Valid on-site, endorse the request for final approval.'
      },
      {
        title: 'Schedule & issue work orders',
        desc: 'After approval, pick a schedule date, time window, and available technician to issue the Work Order.'
      },
      {
        title: 'Undo or restore archived records',
        desc: 'Use Undo in the confirmation banner within 10 seconds, or restore archived records anytime from Archives.'
      }
    ]
  },
  campus_admin: {
    label: 'Campus Administrator',
    steps: [
      {
        title: 'Review endorsed requests',
        desc: 'Open Final Approvals to inspect requests endorsed by the PDAS Director after on-site verification.'
      },
      {
        title: 'Approve or decline',
        desc: 'Approve to authorize the work order, or decline with remarks to return the request to PDAS.'
      },
      {
        title: 'Track campus performance',
        desc: 'Use Approval History and Reports & Summary to monitor turnaround times and facility trends.'
      }
    ]
  },
  maintenance: {
    label: 'Maintenance Personnel',
    steps: [
      {
        title: 'Complete on-site verifications',
        desc: 'Check the For Verification view in Assigned Tasks to inspect new requests and mark them Valid or Not Valid.'
      },
      {
        title: 'Log work & completion proof',
        desc: 'Confirm assigned work orders, record materials or work notes, and attach a completion photo when done.'
      },
      {
        title: 'Flag irreparable items',
        desc: 'If equipment cannot be repaired, use Report Issue so the PDAS Director can review or return it to maintenance.'
      },
      {
        title: 'Preventive schedule tasks',
        desc: 'Mark assigned preventive tasks done on their scheduled day. Overdue tasks require the PDAS Director to resolve.'
      }
    ]
  },
  superadmin: {
    label: 'Super Administrator',
    steps: [
      {
        title: 'Register campus accounts',
        desc: 'Create accounts for all roles in User Accounts → Register User and share their temporary password.'
      },
      {
        title: 'Assign department & office heads',
        desc: 'Use Manage Offices to assign Immediate Supervisors to academic departments and administrative offices.'
      },
      {
        title: 'Manage QR labels & activity log',
        desc: 'Register rooms and print QR labels in QR Labels, and review system actions in Activity Log.'
      }
    ]
  }
};

const FAQ_ITEMS = [
  {
    q: 'Why can’t I submit a new request in the evening?',
    a: 'Live submissions follow PDAS office hours (Monday to Friday, 8:00 AM – 5:00 PM). You can still fill out the form and your draft will be saved automatically in your browser.'
  },
  {
    q: 'What if I accidentally archived a request or notification?',
    a: 'Click Undo in the confirmation banner (available for 10 seconds), or restore the record anytime from Archives or the Archived tab in Notifications.'
  },
  {
    q: 'How do room QR codes work?',
    a: 'Scanning a room QR tag in the Submit Request form automatically fills in the Building, Floor, Room, and location tag reference.'
  },
  {
    q: 'Why is the Tracking Number read-only?',
    a: 'Tracking numbers are generated and locked by the system to keep official QF-PDAS-DC-01 control numbers unique and tamper-free.'
  },
  {
    q: 'Why can’t Maintenance mark an overdue schedule task as done?',
    a: 'Preventive schedules are tracked in real time. Maintenance can mark tasks done on their scheduled day; overdue tasks must be marked done (with remarks) or rescheduled by the PDAS Director.'
  }
];

function resolveRoleKey(user) {
  const r = String(user?.role || '').toLowerCase();
  if (r === 'superadmin' || r === 'super_admin') return 'superadmin';
  if (r === 'admin') return 'admin';
  if (r === 'campus_admin') return 'campus_admin';
  if (r === 'maintenance' || r === 'technician') return 'maintenance';
  if (r === 'supervisor' || user?.isSupervisor || user?.is_supervisor) return 'supervisor';
  return 'faculty';
}

export const HelpGuideModal = ({ isOpen, onClose }) => {
  const { currentUser } = useAuth();
  const [tab, setTab] = useState('role'); // 'role' | 'workflow' | 'faq'
  const [openFaqIdx, setOpenFaqIdx] = useState(0);
  const roleKey = resolveRoleKey(currentUser);
  const roleGuide = ROLE_GUIDES[roleKey] || ROLE_GUIDES.faculty;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Help & User Guide"
      subtitle="ISAT U Dumangas Campus — PDAS FixIT Portal"
      maxWidth="660px"
      footer={
        <div className="help-guide-footer">
          <span className="help-guide-hours">
            PDAS Office · Mon–Fri, 8:00 AM – 5:00 PM
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      {/* Standard Flat Underline Tabs */}
      <div role="tablist" aria-label="Help sections" className="help-guide-tabs">
        {[
          { id: 'role', label: 'Getting Started' },
          { id: 'workflow', label: 'How It Works' },
          { id: 'faq', label: 'FAQs' },
        ].map(({ id, label }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`help-guide-tab${active ? ' is-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Getting Started (Role-specific numbered steps) */}
      {tab === 'role' && (
        <div className="help-guide-panel">
          <div className="help-guide-section-meta">
            Guide for <strong>{roleGuide.label}</strong>
          </div>
          <ol className="help-guide-steps">
            {roleGuide.steps.map((item, index) => (
              <li key={item.title} className="help-guide-step">
                <span className="help-guide-step-num" aria-hidden="true">{index + 1}</span>
                <div className="help-guide-step-body">
                  <div className="help-guide-step-title">{item.title}</div>
                  <p className="help-guide-step-desc">{item.desc}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="help-guide-note">
            Every list screen has its own search box — Job Requests, Archives, Personnel, Notifications.
            Type a tracking number, room, or requester to narrow the list.
          </p>
        </div>
      )}

      {/* Tab 2: How It Works (Clean vertical 6-step workflow) */}
      {tab === 'workflow' && (
        <div className="help-guide-panel">
          <div className="help-guide-section-meta">
            Standard 6-step maintenance request workflow
          </div>
          <ol className="help-guide-timeline">
            {LIFECYCLE_STEPS.map((item) => (
              <li key={item.step} className="help-guide-timeline-item">
                <span className="help-guide-step-num" aria-hidden="true">{item.step}</span>
                <div className="help-guide-step-body">
                  <div className="help-guide-step-title">{item.title}</div>
                  <p className="help-guide-step-desc">{item.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Tab 3: FAQs (Standard collapsible accordion) */}
      {tab === 'faq' && (
        <div className="help-guide-panel">
          <div className="help-guide-faq-list">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="help-guide-faq-item">
                  <button
                    type="button"
                    className="help-guide-faq-btn"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className={`help-guide-faq-chevron${isOpen ? ' is-open' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="help-guide-faq-answer">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
};
