import React, { useState } from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { formatHeaderDate, formatTicketDate } from '../../components/common/TimeGreeting';
import { PageHeader } from '../../components/common/PageHeader';
import { ChartsRow, DonutCard, ColumnCard } from '../../components/common/DashboardCharts';
import { DashboardSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { Modal } from '../../components/common/Modal';
import { JobRequestPrintSheet } from '../../components/common/JobRequestPrintSheet';
import { PrintPortal } from '../../components/common/PrintPortal';
import { PrintActionControls } from '../../components/common/PrintActionControls';
import { RequestTrackingModal } from '../../components/faculty/RequestTrackingModal';
import {
  useRequestIntake,
  RequestIntakeActions,
  RequestIntakePanel,
  RequestIntake
} from '../../components/common/RequestIntake';
import { filterMyRequests } from '../../utils/myRequests';
import { getFirstName } from '../../utils/greeting';

/* Stat tiles share one surface + renderer, driven by the `tiles` array so the
   dashboard cannot drift back into copy-pasted markup. */
const cardSurface = {
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '12px',
  padding: '16px 18px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px',
  minWidth: 0
};

const StatCard = ({ label, value, accent, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    style={{
      ...cardSurface,
      borderLeft: `4px solid ${accent}`,
      cursor: 'pointer',
      textAlign: 'left'
    }}
  >
    <div style={{ fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
      {label}
    </div>
    <div style={{ fontSize: '26px', fontWeight: '800', color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
      {value}
    </div>
  </button>
);

export const FacultyStaffDashboard = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { requisitions, isLoadingRequisitions, setFocusedTicketRef } = useData();
  const showSkeleton = useDelayedLoading(Boolean(isLoadingRequisitions) && requisitions.length === 0);
  const [selectedTicketDetail, setSelectedTicketDetail] = useState(null);
  const [selectedReqForPrint, setSelectedReqForPrint] = useState(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  /* The same intake every other role uses. The header pair opens the chooser
     right here, so filing never routes away from the dashboard. */
  const intake = useRequestIntake({
    requester: currentUser,
    onTrack: () => { if (onNavigate) onNavigate('faculty-tickets'); }
  });

  const now = new Date();
  const formattedDate = formatHeaderDate(now);

  // Requests filed by this faculty / staff member. The shared predicate, so a
  // tile here never counts a request the ticket list would not show.
  const myTickets = filterMyRequests(requisitions, currentUser);

  const isOpen = (r) => r.status !== 'Completed' && r.status !== 'Rejected';
  const openTickets = myTickets.filter(isOpen);
  const pendingReview = myTickets.filter(r =>
    ['Pending', 'Pending Supervisor Approval', 'Under Review', 'For Verification', 'Pending Final Approval', 'Awaiting Signatures'].includes(r.status)
  );
  const ongoingTickets = myTickets.filter(r =>
    r.status === 'Ongoing' || r.status === 'In Progress' || r.status === 'Approved'
  );
  const completedTickets = myTickets.filter(r => r.status === 'Completed');

  const recentTickets = [...myTickets]
    .sort((a, b) => {
      // Newest requests first so newly submitted requests are immediately visible
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      const rawA = Number(a.id_raw || 0);
      const rawB = Number(b.id_raw || 0);
      if (rawA !== rawB) return rawB - rawA;
      return String(b.controlNo || b.id || '').localeCompare(String(a.controlNo || a.id || ''));
    })
    .slice(0, 5);

  const goTickets = () => onNavigate('faculty-tickets');
  const goHistory = () => onNavigate('faculty-history');

  /* The four lifecycle tiles. Labels describe a state, never a nav item. */
  const tiles = [
    { label: 'Open Requests', value: openTickets.length, accent: '#001f9c', onClick: goTickets },
    { label: 'Pending Review', value: pendingReview.length, accent: '#f59e0b', onClick: goTickets },
    { label: 'Ongoing Work', value: ongoingTickets.length, accent: '#4f46e5', onClick: goTickets },
    { label: 'Completed', value: completedTickets.length, accent: '#10b981', onClick: goHistory }
  ];

  if (showSkeleton) {
    return <DashboardSkeleton />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '16px', fontFamily: "'Inter', Verdana, Geneva, Tahoma, sans-serif" }}>
      <PageHeader
        breadcrumbs={['Faculty & Staff Portal', 'Dashboard']}
        title={`Welcome, ${getFirstName(currentUser, 'Faculty Member')}`}
        description={`Facility Service Requests · ${formattedDate}`}
        action={<RequestIntakeActions intake={intake} />}
      />

      {/* Filing confirmation — the same screen the PDAS and approver dashboards
          show, so the filer's next step reads identically from every role. */}
      {intake.filed ? (
        <div className="content-card" style={{ padding: '28px' }}>
          <RequestIntakePanel
            intake={intake}
            requesterName={currentUser?.name}
            department={currentUser?.department}
          />
        </div>
      ) : null}

      {/* Summary tiles — lifecycle counts, data-driven from the list above. */}
      <div className="role-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
        {tiles.map((tile) => (
          <StatCard key={tile.label} {...tile} />
        ))}
      </div>

      {/* Statistics — consolidated pipeline breakdown without top redundant tiles */}
        <ChartsRow
          isEmpty={myTickets.length === 0}
          emptyTitle="My request statistics"
          emptyCopy="File your first request and this fills in."
        >
          <DonutCard
            title="My Requests by Status"
            icon="status"
            list={myTickets}
            pick={(r) => r.status}
            palette="status"
            unit="REQUESTS"
            showLegend={true}
            onCardClick={goTickets}
            onSegmentClick={(label) => {
              if (label === 'Completed' || label === 'Rejected') goHistory();
              else goTickets();
            }}
          />
          <DonutCard
            title="My Requests by Urgency"
            icon="urgency"
            list={myTickets}
            pick={(r) => r.urgency}
            palette="urgency"
            unit="REQUESTS"
            showLegend={true}
            onCardClick={() => {
              try { sessionStorage.removeItem('fixit_faculty_urgency_filter'); } catch { }
              goTickets();
            }}
            onSegmentClick={(label) => {
              try {
                const s = String(label || '').toLowerCase();
                const normalized = /high|urgent|emergency/i.test(s) ? 'High' : /medium/i.test(s) ? 'Medium' : /low/i.test(s) ? 'Low' : '';
                if (normalized) sessionStorage.setItem('fixit_faculty_urgency_filter', normalized);
                else sessionStorage.removeItem('fixit_faculty_urgency_filter');
              } catch { }
              goTickets();
            }}
          />
          <ColumnCard
            title="Filed by Month"
            icon="filed"
            list={myTickets}
            dateKey="date"
            months={6}
            pick={(r) => r.status}
            palette="status"
            totalLabel="your requests in this window"
            onCardClick={goHistory}
            onColumnClick={() => goHistory()}
            footer={
            <div style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px solid var(--border-subtle, #e2e8f0)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11.5px',
              color: '#64748b'
            }}>
              <span>Monthly Average:</span>
              <span style={{ fontWeight: '700', color: '#0f172a' }}>
                {(myTickets.length / 6).toFixed(1)} requests / mo
              </span>
            </div>
          }
        />
      </ChartsRow>

      <div className="content-card" style={{ padding: '20px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: '700', color: '#0f172a', margin: 0 }}>
            Recent Requests
          </h2>
          <button
            type="button"
            onClick={goHistory}
            style={{ background: 'none', border: 'none', color: '#001f9c', fontWeight: '700', fontSize: '13.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
          >
            View Request History <ArrowRight size={15} />
          </button>
        </div>

        {recentTickets.length === 0 ? (
          /* No second call to action here. "New Request" in the header and
             "Job Request" in the sidebar already open the form; a third
             button 400px away did the identical thing. */
          <div style={{ textAlign: 'center', padding: '30px 16px', color: '#64748b' }}>
            <FileText size={26} style={{ color: '#cbd5e1', marginBottom: '10px' }} />
            <div style={{ fontSize: '14px', fontWeight: '600', color: '#334155' }}>
              No requests yet
            </div>
            <div style={{ fontSize: '12.5px', marginTop: '5px' }}>
              Use New Request to file one.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {recentTickets.map(req => (
              <div
                key={req.id}
                onClick={() => setSelectedTicketDetail(req)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  background: 'var(--bg-sunken)',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  cursor: 'pointer'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: '600', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {req.title}
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: '400', color: '#64748b', marginTop: '2px', fontFamily: 'monospace' }}>
                    {req.controlNo || req.id} &nbsp;·&nbsp; {formatTicketDate(req.date)}
                  </div>
                </div>
                <div style={{ flexShrink: 0 }}>
                  <StatusBadge status={req.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <RequestTrackingModal
        request={selectedTicketDetail}
        onClose={() => setSelectedTicketDetail(null)}
        onRevise={(ticket) => {
          setSelectedTicketDetail(null);
          if (setFocusedTicketRef) setFocusedTicketRef(ticket.controlNo || ticket.id);
          goTickets();
        }}
        onEvaluate={(ticket) => {
          setSelectedTicketDetail(null);
          if (setFocusedTicketRef) setFocusedTicketRef(ticket.controlNo || ticket.id);
          goHistory();
        }}
        onPrint={(ticket) => {
          setSelectedReqForPrint(ticket);
          setIsPrintModalOpen(true);
        }}
      />

      <Modal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        className="jr-form-modal"
        title="Official PDAS Job Request Form (QF-PDAS-DC-01)"
        maxWidth="760px"
        footer={
          <div className="jr-print-modal-footer">
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Control number: {selectedReqForPrint?.controlNo || 'PENDING'}
            </span>
            <div className="jr-print-modal-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsPrintModalOpen(false)}>
                Close
              </button>
              <PrintActionControls
                title={`QF-PDAS-DC-01 — ${selectedReqForPrint?.controlNo || selectedReqForPrint?.id || 'Job Request'}`}
                filename={`QF-PDAS-DC-01_${selectedReqForPrint?.controlNo || selectedReqForPrint?.id || 'JobRequest'}.pdf`}
              />
            </div>
          </div>
        }
      >
        <div className="jr-preview-sheet-wrap">
          <div style={{ minWidth: '600px', maxWidth: '780px', margin: '0 auto', background: 'var(--bg-card, #ffffff)' }}>
            {selectedReqForPrint && <JobRequestPrintSheet req={selectedReqForPrint} />}
          </div>
        </div>
      </Modal>

      {selectedReqForPrint && (
        <PrintPortal active={isPrintModalOpen}>
          <JobRequestPrintSheet req={selectedReqForPrint} />
        </PrintPortal>
      )}

      {/* The dialogs host — the chooser, both forms and the print sheet.
          Mounted exactly once, last, exactly as the admin dashboard does. */}
      <RequestIntake intake={intake} />

    </div>
  );
};
