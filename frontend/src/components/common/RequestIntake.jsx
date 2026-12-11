/* ============================================================================
   RequestIntake — the single "file a request" flow, shared by every role.

   Faculty, Staff and PDAS Administration all start a request from here, so the
   entry points can no longer diverge: same two header buttons (Scan QR, New
   Request), same chooser, same form, same location capture, same word limit,
   same print sheet, same confirmation screen.

   Use the hook for state and the two components for markup:

     const intake = useRequestIntake({ requester, onFiled, onTrack });
     <PageHeader action={<RequestIntakeActions intake={intake} />} ... />
     <RequestIntakePanel intake={intake} requesterName={...} showLauncher />
     <RequestIntake intake={intake} />            // modals — mount once
   ========================================================================== */
import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import {
  FileText,
  AlertTriangle,
  Printer,
  Clock,
  CheckCircle2,
  Plus
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { Modal } from './Modal';
import { JobRequestFormOverlay } from './JobRequestFormOverlay';
import { JobRequestPrintSheet } from './JobRequestPrintSheet';
import { PrintPortal } from './PrintPortal';
import { PrintActionControls } from './PrintActionControls';
import { buildBuildingIndex, joinLocation } from './JobRequestLocationStep';
import { buildRequisitionPayload, requesterDisplayName } from '../../utils/jobRequestIntake';

const QrCodeScannerModal = lazy(() =>
  import('./QrCodeScannerModal').then((m) => ({ default: m.QrCodeScannerModal }))
);

/* The ticket lifecycle, shown as a neutral reference under the launcher. */
export const REQUEST_LIFECYCLE = [
  'Pending',
  'Under Review',
  'Pending Final Approval',
  'Approved',
  'Ongoing',
  'Completed'
];

const todayISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/* ---------------------------------------------------------------------------
   useRequestIntake — all of the flow's state in one place.
   --------------------------------------------------------------------------- */
export function useRequestIntake({
  requester = {},
  office = '',
  onFiled = null,
  onTrack = null
} = {}) {
  const {
    addRequisition,
    campusLocations,
    pendingScannedLocation,
    setPendingScannedLocation
  } = useData();

  const [isStandardOpen, setIsStandardOpen] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [isScanQrOpen, setIsScanQrOpen] = useState(false);
  const [isChooserOpen, setIsChooserOpen] = useState(false);
  const [pendingScanIntent, setPendingScanIntent] = useState(false);
  const [autoOpenScanner, setAutoOpenScanner] = useState(false);
  const [requestType, setRequestType] = useState('Standard Request');
  const [urgency, setUrgency] = useState('');
  const [filed, setFiled] = useState(null);

  /* Location pre-filled from a QR URL deep-link (?qr= param on page load)
     or from an in-app camera scan. */
  const [entryLocation, setEntryLocation] = useState(null);

  const openScanQr = () => {
    openStandard({ autoScan: true });
  };

  /* Header hand-off: screens with a Scan QR button message the intake flow
     to open the Standard Form directly with in-form location scanning active. */
  const requestScan = () => setPendingScanIntent(true);

  const closeScanQr = () => {
    setIsScanQrOpen(false);
    setAutoOpenScanner(false);
  };

  const handleScanSuccess = (scanData) => {
    setIsScanQrOpen(false);
    setAutoOpenScanner(false);
    if (!scanData) return;
    const resolvedEntry = {
      building: scanData.building || '',
      floor: scanData.floor || '',
      room: scanData.room || '',
      location: scanData.location || joinLocation(scanData.building, scanData.floor, scanData.room),
      qrCodeRef: scanData.qrCodeRef || '',
      locationId: /^\d+$/.test(String(scanData.locationId ?? scanData.id ?? ''))
        ? Number(scanData.locationId ?? scanData.id)
        : null,
    };
    setEntryLocation(resolvedEntry);
    setIsStandardOpen(true);
  };

  const clearEntryLocation = () => setEntryLocation(null);

  const openStandard = ({ autoScan = false } = {}) => {
    setIsChooserOpen(false);
    setRequestType('Standard Request');
    setAutoOpenScanner(Boolean(autoScan));
    setIsStandardOpen(true);
  };

  // Direct unified intake: clicking New Request opens the Standard Form directly.
  const openChooser = () => {
    setIsChooserOpen(false);
    openStandard({ autoScan: false });
  };

  const closeAll = () => {
    setIsStandardOpen(false);
    setIsPrintOpen(false);
    setIsScanQrOpen(false);
    setIsChooserOpen(false);
    setAutoOpenScanner(false);
    setEntryLocation(null);
  };

  const resetIntake = () => {
    setRequestType('Standard Request');
    setUrgency('');
    setAutoOpenScanner(false);
  };

  /* QR URL deep-link: a ?qr= param was detected on page load and the resolved
     location was parked in DataContext. Directly open the Standard Form with that
     room pre-detected! */
  useEffect(() => {
    if (!pendingScannedLocation) return;
    const loc = pendingScannedLocation;
    setPendingScannedLocation(null);  // consume immediately
    setEntryLocation({
      building: loc.building || '',
      floor: loc.floor || '',
      room: loc.room || '',
      location: joinLocation(loc.building, loc.floor, loc.room),
      qrCodeRef: loc.qrCodeRef || '',
      locationId: /^\d+$/.test(String(loc.locationId ?? loc.id ?? ''))
        ? Number(loc.locationId ?? loc.id)
        : null,
    });
    setRequestType('Standard Request');
    setUrgency('');
    setAutoOpenScanner(false);
    setIsStandardOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingScannedLocation]);

  /* Open the form with in-form scanner active when a header button asked for it */
  useEffect(() => {
    if (!pendingScanIntent) return;
    setPendingScanIntent(false);
    openStandard({ autoScan: true });
  }, [pendingScanIntent]);

  const file = async (payload, { print = false } = {}) => {
    const created = await addRequisition(payload);
    if (!created) return null;
    closeAll();
    resetIntake();
    setFiled(created);
    if (print) setIsPrintOpen(true);
    if (onFiled) onFiled(created, { print });
    return created;
  };

  const requesterId = requester?.id ?? null;
  const requesterNameValue = requesterDisplayName(requester);
  const resolvedDepartment = requester?.role === 'staff'
    ? (requester?.office || requester?.department || office || '')
    : (requester?.department || requester?.office || office || '');
  const resolvedOffice = requester?.role === 'staff'
    ? (requester?.office || requester?.department || office || '')
    : (requester?.office || requester?.department || office || '');
  const requesterPhone = requester?.phone || '';
  const requesterSupName = requester?.assignedSupervisor || requester?.supervisorName || requester?.immediateSupervisor || '';

  const buildingIndex = useMemo(
    () => buildBuildingIndex(campusLocations || []),
    [campusLocations]
  );

  const initialDraft = useMemo(() => ({
    date: todayISO(),
    requestedBy: requesterNameValue,
    department: resolvedDepartment,
    office: resolvedOffice,
    building: entryLocation?.building || '',
    floor: entryLocation?.floor || '',
    room: entryLocation?.room || '',
    location: entryLocation?.location || joinLocation(entryLocation?.building, entryLocation?.floor, entryLocation?.room),
    qrCodeRef: entryLocation?.qrCodeRef || '',
    locationId: entryLocation?.locationId ?? null,
    immediateSupervisor: requesterSupName,
    contactNumber: requesterPhone,
    title: '',
    category: '',
    urgency: urgency || 'Low',
    description: '',
    controlNo: null
  }), [requesterId, requesterNameValue, resolvedDepartment, resolvedOffice, requesterPhone, requesterSupName, entryLocation, urgency]);

  const draft = useCallback(() => initialDraft, [initialDraft]);

  const submitStandard = async (edited, printAfter = false) => {
    const payload = buildRequisitionPayload({
      form: edited,
      requestType: 'Standard Request',
      urgency: edited.urgency || urgency,
      requester,
      office: resolvedOffice,
      isDraft: Boolean(edited.isDraft)
    });
    if (payload.isDraft) {
      const saved = await addRequisition({ ...payload, isDraft: true });
      if (!saved) return null;
      closeAll();
      resetIntake();
      if (onFiled) onFiled(null, { draft: true });
      return saved;
    }
    return file(payload, { print: printAfter });
  };

  return {
    requestType,
    urgency,
    setUrgency,
    isStandardOpen,
    isChooserOpen,
    isPrintOpen,
    isScanQrOpen,
    autoOpenScanner,
    entryLocation,
    clearEntryLocation,
    openScanQr,
    requestScan,
    closeScanQr,
    handleScanSuccess,
    filed,
    buildingIndex,
    requesterName: requesterNameValue,
    requesterDepartment: resolvedDepartment,
    initialDraft,
    openChooser,
    openStandard,
    openPrint: () => setIsPrintOpen(true),
    closeAll,
    clearFiled: () => setFiled(null),
    draft,
    submitStandard,
    onTrack
  };
}

/* ---------------------------------------------------------------------------
   RequestIntakeActions — the single header action.
   QR scanning is embedded in Step 1 of the form; no separate header button needed.
   --------------------------------------------------------------------------- */
export const RequestIntakeActions = ({ intake }) => (
  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
    <button
      type="button"
      className="btn btn-primary"
      onClick={intake.openChooser}
      style={{
        padding: '10px 18px',
        borderRadius: '8px',
        background: '#001f9c',
        color: '#ffffff',
        border: 'none',
        fontWeight: '700',
        fontSize: '14px',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px'
      }}
    >
      <Plus size={16} /> New Request
    </button>
  </div>
);

/* ---------------------------------------------------------------------------
   RequestFiledConfirmation — unified, professional confirmation.
   --------------------------------------------------------------------------- */
export const RequestFiledConfirmation = ({ intake, onTrack }) => {
  const rec = intake.filed;
  if (!rec) return null;
  const isPriority = /high|urgent|emergency|critical/i.test(String(rec.urgency || rec.urgency_level || ''));

  return (
    <div style={{ maxWidth: '580px', margin: '12px auto', padding: '20px', background: 'var(--bg-card, #ffffff)', border: '1px solid var(--border-subtle, #e2e8f0)', borderRadius: '10px', textAlign: 'left' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', paddingBottom: '14px', borderBottom: '1px solid var(--border-subtle, #e2e8f0)', marginBottom: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
          <div style={{
            width: '32px', height: '32px', borderRadius: '8px',
            background: '#ecfdf5', color: '#059669',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            border: '1px solid #a7f3d0', flexShrink: 0, marginTop: '2px'
          }}>
            <CheckCircle2 size={18} />
          </div>
          <div>
            <h2 style={{ fontSize: '16.5px', fontWeight: '700', color: '#0f172a', margin: 0 }}>
              Job Request Submitted
            </h2>
            <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '2px' }}>
              Tracking No: <strong style={{ color: '#001f9c', fontFamily: 'monospace' }}>{rec.controlNo || rec.id}</strong>
            </div>
          </div>
        </div>

        {isPriority && (
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '5px',
            background: '#fff1f2', border: '1px solid #fecdd3', color: '#991b1b',
            padding: '3px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '600'
          }}>
            <AlertTriangle size={13} color="#dc2626" />
            High Priority
          </span>
        )}
      </div>

      <div style={{ marginBottom: '18px', fontSize: '13px', color: '#475569', lineHeight: 1.55 }}>
        Sent to your Immediate Supervisor for review, then PDAS and the Campus Administrator. Track updates in My Requests.
      </div>

      <div className="jr-filed-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', paddingTop: '12px', borderTop: '1px solid var(--border-subtle, #e2e8f0)' }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={intake.clearFiled}>
          New Request
        </button>
        {onTrack && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => { intake.clearFiled(); onTrack(); }}
          >
            <Clock size={14} />
            View My Requests
          </button>
        )}
        <button type="button" className="btn btn-primary btn-sm" onClick={intake.openPrint}>
          <Printer size={14} />
          Print Form
        </button>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------------------------
   RequestIntakePanel — page panel launcher & status tracking.
   --------------------------------------------------------------------------- */
export const RequestIntakePanel = ({
  intake,
  requesterName,
  department,
  onTrack,
  showLauncher = true
}) => {
  if (intake.filed) {
    return <RequestFiledConfirmation intake={intake} onTrack={onTrack || intake.onTrack} />;
  }
  if (!showLauncher) return null;

  return (
    <>
      <div
        onClick={intake.openStandard}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: '16px', padding: '20px 24px', background: '#eff6ff',
          border: '1.5px solid #bfdbfe', borderRadius: '12px', cursor: 'pointer',
          marginBottom: '16px', transition: 'all 0.15s'
        }}
        onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#93c5fd'; e.currentTarget.style.background = '#e0e7ff'; }}
        onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#bfdbfe'; e.currentTarget.style.background = '#eff6ff'; }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{
            width: '48px', height: '48px', borderRadius: '12px',
            background: '#001f9c', color: '#ffffff',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
          }}>
            <FileText size={24} />
          </div>
          <div>
            <div style={{ fontSize: '16px', fontWeight: '800', color: '#001f9c' }}>
              Standard Job Request Form (QF-PDAS-DC-01)
            </div>
            <div style={{ fontSize: '13px', color: '#475569', marginTop: '2px' }}>
              {intake.entryLocation
                ? `Location selected: ${intake.entryLocation.building} — ${intake.entryLocation.room}`
                : 'Submit a facility repair or maintenance request for a campus room or area.'}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          style={{ whiteSpace: 'nowrap', padding: '10px 18px', fontWeight: '700' }}
        >
          <Plus size={16} /> File Request
        </button>
      </div>

      <div style={{ background: 'var(--bg-sunken)', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px 20px' }}>
        <div style={{ fontSize: '13px', color: '#475569' }}>
          Filing as <strong style={{ color: '#0f172a' }}>{requesterName || 'Requester'}</strong>
          {department ? ` · ${department}` : ''}
          <span style={{ color: '#64748b' }}> — Requests go through your supervisor, PDAS, and the Campus Administrator before work begins.</span>
        </div>
      </div>
    </>
  );
};

/* ---------------------------------------------------------------------------
   RequestIntake — the modal host. Mount once per screen.
   --------------------------------------------------------------------------- */
export const RequestIntake = ({ intake, allowActionTaken = false }) => (
  <>
    <JobRequestFormOverlay
      isOpen={intake.isStandardOpen}
      onClose={intake.closeAll}
      initialReq={intake.initialDraft}
      allowActionTaken={allowActionTaken}
      allowFinalAction={false}
      autoOpenScanner={intake.autoOpenScanner}
      title="Job Request Form (QF-PDAS-DC-01)"
      onSave={(edited) => intake.submitStandard(edited, false)}
      onSaveAndPrint={(edited) => intake.submitStandard(edited, true)}
    />

    {intake.isScanQrOpen && (
      <Suspense fallback={null}>
        <QrCodeScannerModal
          isOpen={intake.isScanQrOpen}
          onClose={intake.closeScanQr}
          onScanSuccess={intake.handleScanSuccess}
        />
      </Suspense>
    )}

    <Modal
      isOpen={intake.isPrintOpen}
      onClose={intake.closeAll}
      className="jr-form-modal"
      title="Official PDAS Job Request Form (QF-PDAS-DC-01)"
      maxWidth="760px"
      footer={
        <div className="jr-print-modal-footer">
          <span style={{ fontSize: '12px', color: '#64748b' }}>
            Control number: {intake.filed?.controlNo || 'PENDING'}
          </span>
          <div className="jr-print-modal-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={intake.closeAll}>
              Close
            </button>
            <PrintActionControls
              title={`QF-PDAS-DC-01 — ${intake.filed?.controlNo || intake.filed?.id || 'Job Request'}`}
              filename={`QF-PDAS-DC-01_${intake.filed?.controlNo || intake.filed?.id || 'JobRequest'}.pdf`}
            />
          </div>
        </div>
      }
    >
      <div className="jr-mobile-preview-hint" style={{ marginBottom: '10px' }}>
        Swipe sideways to inspect the full QF-PDAS-DC-01 form
      </div>
      <div className="jr-preview-sheet-wrap">
        <div style={{ minWidth: '600px', maxWidth: '780px', margin: '0 auto', background: '#ffffff' }}>
          {intake.filed && <JobRequestPrintSheet req={intake.filed} />}
        </div>
      </div>
    </Modal>

    {intake.filed && (
      <PrintPortal active={intake.isPrintOpen}>
        <JobRequestPrintSheet req={intake.filed} />
      </PrintPortal>
    )}
  </>
);
