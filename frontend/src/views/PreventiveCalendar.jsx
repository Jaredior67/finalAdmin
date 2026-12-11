import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  MapPin,
  User,
  Trash2,
  AlertTriangle,
  Check,
  Repeat,
  Bell,
  FileText,
  Eye,
  X
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/common/Modal';
import { PageHeader } from '../components/common/PageHeader';
import { CategoryPill } from '../components/common/StatusBadge';
import { useOptionalToast } from '../components/ui/Toast';
import { apiGetPreventiveSchedules } from '../backend/api';
import { TechnicianDropdownPicker } from '../components/common/TechnicianDropdownPicker';
import { Spinner } from '../components/ui/Spinner';
import { capitalizeFirstLetter, capitalizeWords } from '../utils/inputValidation';

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const CATEGORY_TONES = {
  Electrical: { background: '#dbeafe', border: '#93c5fd', text: '#1e40af' },
  'Safety & Compliance': { background: '#fef3c7', border: '#fcd34d', text: '#92400e' },
  'Air Conditioning': { background: '#e0e7ff', border: '#a5b4fc', text: '#3730a3' },
  Mechanical: { background: '#dcfce7', border: '#86efac', text: '#166534' },
  'Water/Sanitary': { background: '#cffafe', border: '#67e8f9', text: '#155e75' },
  'Physical Structures': { background: '#ffedd5', border: '#fdba74', text: '#9a3412' },
  'Drawing/Design': { background: '#f3e8ff', border: '#d8b4fe', text: '#6b21a8' }
};

const STATUS_TONES = {
  Scheduled: { background: '#dbeafe', color: '#1e40af', border: '#93c5fd' },
  'In Progress': { background: '#fef3c7', color: '#92400e', border: '#fcd34d' },
  Completed: { background: '#dcfce7', color: '#166534', border: '#86efac' },
  Cancelled: { background: '#e2e8f0', color: '#64748b', border: '#cbd5e1' },
  Overdue: { background: '#fee2e2', color: '#b91c1c', border: '#fca5a5' }
};

const toneFor = (category) =>
  CATEGORY_TONES[category] || { background: '#e2e8f0', border: '#cbd5e1', text: '#334155' };

const toISODate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const CATEGORY_OPTIONS = [
  'Electrical',
  'Air Conditioning',
  'Mechanical',
  'Water/Sanitary',
  'Physical Structures',
  'Drawing/Design',
  'Safety & Compliance'
];

const RECURRENCE_OPTIONS = [
  'Quarterly',
  'Monthly',
  'Semi-Annual',
  'Annual',
  'Weekly',
  'One-time'
];

const REMINDER_OPTIONS = [
  '1 day before',
  '2 days before',
  '3 days before',
  'Same day'
];

const scheduleKey = (row) =>
  [
    row.date,
    String(row.title || '').trim().toLowerCase(),
    String(row.time || '').trim(),
    String(row.location || '').trim().toLowerCase()
  ].join('|');

export const PreventiveCalendar = ({ isReadOnly = false, onBack, backLabel }) => {
  const { calendarEvents, requisitions, addCalendarEvent, updateCalendarEvent, completeCalendarEvent, removeCalendarEvent, users } = useData();
  const { currentUser, isAdmin, isSuperAdmin } = useAuth();
  const loggedInUser = currentUser;
  const isMaintenance =
    loggedInUser?.role === 'maintenance' ||
    loggedInUser?.role === 'technician' ||
    loggedInUser?.userType === 'maintenance';

  const toastCtx = useOptionalToast();
  const toast = toastCtx?.toast;

  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => toISODate(new Date()));
  const [activeKpiFilter, setActiveKpiFilter] = useState(null); // null | 'scheduled' | 'due_today' | 'overdue' | 'completed'
  const [isMobileViewport, setIsMobileViewport] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 768 : false));
  const [isMobileDaySheetOpen, setIsMobileDaySheetOpen] = useState(false);
  const [selectedTaskDetail, setSelectedTaskDetail] = useState(null);
  const [serverSchedules, setServerSchedules] = useState(null);
  const [pendingRemove, setPendingRemove] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(max-width: 768px)');
    const sync = (e) => {
      const mobile = e.matches;
      setIsMobileViewport(mobile);
      if (!mobile) setIsMobileDaySheetOpen(false);
    };
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Mark done modal state
  const [markDoneTarget, setMarkDoneTarget] = useState(null);
  const [markDoneRemarks, setMarkDoneRemarks] = useState('');
  const [markDonePhoto, setMarkDonePhoto] = useState(null);
  const [markDonePhotoName, setMarkDonePhotoName] = useState('');
  const [isMarkingDone, setIsMarkingDone] = useState(false);

  // Reschedule modal state for Admin
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleInCharge, setRescheduleInCharge] = useState('');
  const [isRescheduling, setIsRescheduling] = useState(false);

  // Maintenance filter tab: 'my' (assigned to me) vs 'all' (all campus tasks)
  const [maintenanceFilter, setMaintenanceFilter] = useState('my');

  // Photo viewer modal
  const [photoViewerUrl, setPhotoViewerUrl] = useState(null);
  const [photoViewerTitle, setPhotoViewerTitle] = useState('');

  const blankForm = useCallback(
    () => ({
      title: '',
      category: 'Electrical',
      time: '08:00 AM - 12:00 PM',
      location: '',
      inCharge: '',
      description: '',
      recurrence: 'Quarterly',
      reminderLead: '1 day before'
    }),
    []
  );
  const [form, setForm] = useState(blankForm);

  const fetchSchedules = useCallback(async () => {
    try {
      const rows = await apiGetPreventiveSchedules();
      setServerSchedules(Array.isArray(rows) ? rows : []);
    } catch {
      setServerSchedules(null);
    }
  }, []);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  const technicians = useMemo(() => {
    const maintenanceRole = (value) => {
      const role = String(value || '').toLowerCase().trim();
      return role === 'maintenance' || role === 'technician' || role.includes('tech');
    };
    return (users || []).filter(
      (u) => maintenanceRole(u.role) || maintenanceRole(u.userType)
    );
  }, [users]);

  const monthLabel = visibleMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric'
  });

  const allEvents = useMemo(() => {
    const fromServer = (serverSchedules || [])
      .map((row) => ({
        id: `PMS-${row.id}`,
        serverId: row.id,
        title: row.title,
        category: row.category,
        date: String(row.scheduled_date || '').slice(0, 10),
        time: row.time_window || '',
        location: row.location || '',
        inCharge: row.in_charge_name || row.assigned_tech_name || '',
        assignedTo: row.assigned_to,
        assignedTechName: row.assigned_tech_name,
        status: row.status || 'Scheduled',
        description: row.description || '',
        recurrence: row.recurrence || 'Quarterly',
        reminderLead: row.reminder_lead || '1 day before',
        completedAt: row.completed_at,
        completedBy: row.completed_by,
        completedByName: row.completed_by_name,
        completionNotes: row.completion_notes,
        completionPhoto: row.completion_photo,
        completionPhotoName: row.completion_photo_name
      }))
      .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));

    const loaded = serverSchedules !== null;
    const serverKeys = new Set(fromServer.map(scheduleKey));

    const fromDevice = (calendarEvents || []).map((event) => ({
      ...event,
      description: event.description || '',
      recurrence: event.recurrence || 'Quarterly',
      reminderLead: event.reminderLead || '1 day before',
      completedAt: event.completedAt,
      completedBy: event.completedBy,
      completedByName: event.completedByName,
      completionNotes: event.completionNotes,
      completionPhoto: event.completionPhoto,
      completionPhotoName: event.completionPhotoName
    })).filter((event) => {
      if (!event?.date) return false;
      if (!loaded) return true;
      if (event.serverId) return false;
      return !serverKeys.has(scheduleKey(event));
    });

    return [...fromServer, ...fromDevice];
  }, [serverSchedules, calendarEvents]);

  const isAssignedToMe = useCallback(
    (event) => {
      if (!loggedInUser) return false;
      const myId = String(loggedInUser.id || '');
      const myName = String(loggedInUser.name || `${loggedInUser.first_name || ''} ${loggedInUser.last_name || ''}`).trim().toLowerCase();
      const inCharge = String(event.inCharge || event.assignedTechName || '').trim().toLowerCase();
      const assignedId = String(event.assignedTo || '');
      return (myId && assignedId === myId) || (myName && inCharge.includes(myName));
    },
    [loggedInUser]
  );

  const scopedEvents = useMemo(
    () => (isMaintenance && maintenanceFilter === 'my' ? allEvents.filter(isAssignedToMe) : allEvents),
    [allEvents, isMaintenance, maintenanceFilter, isAssignedToMe]
  );

  const eventsByDate = useMemo(() => {
    const map = new Map();
    scopedEvents.forEach((event) => {
      if (!event?.date) return;
      if (!map.has(event.date)) map.set(event.date, []);
      map.get(event.date).push(event);
    });
    map.forEach((list) => list.sort((a, b) => String(a.time).localeCompare(String(b.time))));
    return map;
  }, [scopedEvents]);

  const monthDays = useMemo(() => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells = Math.ceil((firstDay + totalDays) / 7) * 7;
    return Array.from({ length: cells }, (_, index) => {
      const day = index - firstDay + 1;
      if (day < 1 || day > totalDays) return null;
      return toISODate(new Date(year, month, day));
    });
  }, [visibleMonth]);

  const monthPrefix = `${visibleMonth.getFullYear()}-${String(visibleMonth.getMonth() + 1).padStart(2, '0')}`;
  const monthEventCount = scopedEvents.filter((e) => String(e.date || '').startsWith(monthPrefix)).length;

  const eventsForDate = eventsByDate.get(selectedDate) || [];
  const todayISO = toISODate(new Date());
  const isSelectedDatePast = selectedDate < todayISO;
  const canManageSchedules = !isReadOnly && (Boolean(isAdmin) || Boolean(isSuperAdmin) || !loggedInUser);
  const canRemove = canManageSchedules;
  const canSchedule = canManageSchedules;
  const canMarkOverdueDone = !isReadOnly && (Boolean(isAdmin) || Boolean(isSuperAdmin));

  const shownStatus = (event) => {
    const status = event.status || 'Scheduled';
    if ((status === 'Scheduled' || status === 'In Progress') && event.date < todayISO) {
      return 'Overdue';
    }
    return status;
  };

  // Metric computations scoped consistently with active maintenance filter
  const scheduledEvents = scopedEvents.filter(
    (e) => (e.status === 'Scheduled' || e.status === 'In Progress') && e.date >= todayISO
  );
  const dueTodayEvents = scopedEvents.filter(
    (e) => e.date === todayISO && e.status !== 'Completed' && e.status !== 'Cancelled'
  );
  const overdueEvents = scopedEvents.filter(
    (e) => e.date < todayISO && e.status !== 'Completed' && e.status !== 'Cancelled'
  );
  const completedEvents = scopedEvents.filter((e) => e.status === 'Completed');

  const scheduledCount = scheduledEvents.length;
  const dueTodayCount = dueTodayEvents.length;
  const overdueCount = overdueEvents.length;
  const completedCount = completedEvents.length;

  const myOverdueCount = allEvents.filter(
    (e) => e.date < todayISO && e.status !== 'Completed' && e.status !== 'Cancelled' && isAssignedToMe(e)
  ).length;

  const kpiFilteredEvents = useMemo(() => {
    if (!activeKpiFilter) return null;
    if (activeKpiFilter === 'scheduled') {
      return [...scheduledEvents].sort((a, b) => a.date.localeCompare(b.date));
    }
    if (activeKpiFilter === 'due_today') {
      return [...dueTodayEvents].sort((a, b) => String(a.time).localeCompare(String(b.time)));
    }
    if (activeKpiFilter === 'overdue') {
      return [...overdueEvents].sort((a, b) => a.date.localeCompare(b.date));
    }
    if (activeKpiFilter === 'completed') {
      return [...completedEvents].sort((a, b) => b.date.localeCompare(a.date));
    }
    return null;
  }, [activeKpiFilter, scheduledEvents, dueTodayEvents, overdueEvents, completedEvents]);

  const kpiFilterLabel = {
    scheduled: 'Scheduled Tasks',
    due_today: 'Due Today',
    overdue: 'Overdue Tasks',
    completed: 'Completed Tasks'
  }[activeKpiFilter] || '';

  const goToMonth = (offset) => {
    const next = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + offset, 1);
    setVisibleMonth(next);
    setActiveKpiFilter(null);
    const [year, month] = selectedDate.split('-').map(Number);
    if (year !== next.getFullYear() || month !== next.getMonth() + 1) {
      setSelectedDate(toISODate(next));
    }
  };

  const goToToday = () => {
    const today = new Date();
    setVisibleMonth(today);
    setSelectedDate(toISODate(today));
    setActiveKpiFilter(null);
  };

  const selectDate = (date) => {
    setSelectedDate(date);
    setActiveKpiFilter(null);
    if (isMobileViewport) {
      setIsMobileDaySheetOpen(true);
    }
  };

  const jumpToDate = (dateStr) => {
    if (!dateStr) return;
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m) setVisibleMonth(new Date(y, m - 1, 1));
    setSelectedDate(dateStr);
    setActiveKpiFilter(null);
    if (isMobileViewport) {
      setIsMobileDaySheetOpen(true);
    }
  };

  const openSchedule = () => {
    if (selectedDate < todayISO) {
      toast?.('Cannot schedule a task on a past date. Select today or an upcoming date.', 'error');
      return;
    }
    setIsMobileDaySheetOpen(false);
    setForm(blankForm());
    setIsScheduleModalOpen(true);
  };

  const setField = (patch) => setForm((current) => ({ ...current, ...patch }));

  const parseTimeMins = (val) => {
    if (!val) return null;
    const raw = String(val).trim();
    const m12 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
    if (m12) {
      let h = Number(m12[1]);
      const m = Number(m12[2]);
      const mer = m12[3].toUpperCase();
      if (mer === 'AM' && h === 12) h = 0;
      if (mer === 'PM' && h !== 12) h += 12;
      return h * 60 + m;
    }
    const m24 = raw.match(/^(\d{1,2}):(\d{2})/);
    if (m24) return Number(m24[1]) * 60 + Number(m24[2]);
    return null;
  };

  const formatTime12 = (val) => {
    const mins = typeof val === 'number' ? val : parseTimeMins(val);
    if (mins === null) return '';
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const mer = h24 >= 12 ? 'PM' : 'AM';
    return `${h24 % 12 || 12}:${String(m).padStart(2, '0')} ${mer}`;
  };

  const parseTimeWindow = (windowStr) => {
    const parts = String(windowStr || '08:00 AM - 12:00 PM').split(/\s*[-–—]\s*/);
    const startMin = parseTimeMins(parts[0]) ?? 8 * 60;
    const endMin = parseTimeMins(parts[1]) ?? Math.min(startMin + 60, 23 * 60 + 59);
    return { startMin, endMin };
  };

  const getTechnicianWorkload = (tech) => {
    if (!tech) return { status: 'available', activeCount: 0 };
    const techIdStr = String(tech.id || '');
    const techNameLow = String(tech.name || `${tech.first_name || tech.firstName || ''} ${tech.last_name || tech.lastName || ''}`).trim().toLowerCase();
    const activeJobs = (requisitions || []).filter((r) => {
      if (r.isArchived) return false;
      const isOngoing = r.status === 'Ongoing' || r.status === 'In Progress' || r.status === 'Approved';
      if (!isOngoing) return false;
      const matchesId = (r.assignedToId && String(r.assignedToId) === techIdStr) || String(r.assignedTo || '') === techIdStr;
      const matchesName = techNameLow && String(r.assignedTo || '').trim().toLowerCase() === techNameLow;
      return matchesId || matchesName;
    });
    const baseStatus = String(tech.availabilityStatus || tech.availability_status || 'available').toLowerCase();
    return {
      status: baseStatus === 'off_duty' ? 'off_duty' : 'available',
      activeCount: activeJobs.length
    };
  };

  const getTechnicianConflict = (tech, dateStr, timeWindowStr, excludeEventId = null) => {
    if (!tech || !dateStr) return null;
    const { startMin, endMin } = parseTimeWindow(timeWindowStr);
    if (endMin <= startMin) return null;

    const techIdStr = String(tech.id || '');
    const techNameLow = String(tech.name || `${tech.first_name || tech.firstName || ''} ${tech.last_name || tech.lastName || ''}`).trim().toLowerCase();

    // 1. Check active Job Requests
    for (const r of (requisitions || [])) {
      if (r.isArchived) continue;
      if (!['Approved', 'Ongoing', 'In Progress'].includes(r.status)) continue;
      const rDate = String(r.scheduledDate || '').slice(0, 10);
      if (rDate !== dateStr) continue;
      const matchesTech =
        (r.assignedToId && String(r.assignedToId) === techIdStr) ||
        String(r.assignedTo || '') === techIdStr ||
        (techNameLow && String(r.assignedTo || '').trim().toLowerCase() === techNameLow);
      if (!matchesTech) continue;
      const rStart = parseTimeMins(r.scheduledStartTime);
      if (rStart === null) continue;
      const rEnd = parseTimeMins(r.scheduledEndTime) ?? Math.min(rStart + 60, 23 * 60 + 59);
      if (startMin < rEnd && rStart < endMin) {
        return {
          ref: r.controlNo || r.ticket_no || `#${r.id}`,
          timeLabel: `${formatTime12(rStart)}–${formatTime12(rEnd)}`
        };
      }
    }

    // 2. Check other scheduled Preventive Calendar tasks
    for (const ev of allEvents) {
      if (excludeEventId && (String(ev.id) === String(excludeEventId) || String(ev.serverId) === String(excludeEventId))) continue;
      if (ev.status !== 'Scheduled') continue;
      const evDate = String(ev.date || '').slice(0, 10);
      if (evDate !== dateStr) continue;
      const matchesTech =
        (ev.assignedTo && String(ev.assignedTo) === techIdStr) ||
        (techNameLow && String(ev.inCharge || ev.assignedTechName || '').trim().toLowerCase() === techNameLow);
      if (!matchesTech) continue;
      const { startMin: evStart, endMin: evEnd } = parseTimeWindow(ev.time);
      if (startMin < evEnd && evStart < endMin) {
        return {
          ref: ev.title || 'Preventive Task',
          timeLabel: `${formatTime12(evStart)}–${formatTime12(evEnd)}`
        };
      }
    }

    return null;
  };

  const formatTechnicianOption = (tech, dateStr, timeWindowStr, excludeEventId = null) => {
    const name = String(tech.name || `${tech.first_name || tech.firstName || ''} ${tech.last_name || tech.lastName || ''}`).trim();
    const spec = tech.specialization || tech.title || 'General Maintenance';
    const wl = getTechnicianWorkload(tech);
    const conflict = getTechnicianConflict(tech, dateStr, timeWindowStr, excludeEventId);
    const badgeText = conflict
      ? 'Unavailable'
      : wl.status === 'off_duty'
        ? 'Off Duty'
        : wl.activeCount > 0
          ? `${wl.activeCount} active`
          : 'Available';
    const badgeColor = conflict || wl.status === 'off_duty'
      ? '#dc2626'
      : wl.activeCount >= 3
        ? '#d97706'
        : '#059669';
    const badgeBg = conflict || wl.status === 'off_duty'
      ? '#fee2e2'
      : wl.activeCount >= 3
        ? '#fef3c7'
        : wl.activeCount > 0
          ? '#ecfdf5'
          : '#d1fae5';
    return {
      name,
      spec,
      conflict,
      badgeText,
      badgeColor,
      badgeBg,
      disabled: Boolean(conflict)
    };
  };

  const handleAddEvent = async (e) => {
    e.preventDefault();
    const typed = String(form.inCharge || '').trim();
    const matched = technicians.find((t) => String(t.name || `${t.first_name || ''} ${t.last_name || ''}`).trim() === typed);
    if (matched) {
      const conflict = getTechnicianConflict(matched, selectedDate, form.time);
      if (conflict) {
        toast?.(`${typed} is unavailable for this schedule (${conflict.ref}, ${conflict.timeLabel}).`, 'error');
        return;
      }
    }
    try {
      await addCalendarEvent({
        ...form,
        inCharge: typed,
        assignedTo: matched ? matched.id : null,
        date: selectedDate
      });
      toast?.('Preventive maintenance task scheduled.', 'success');
      setIsScheduleModalOpen(false);
      setForm(blankForm());
      await fetchSchedules();
    } catch (err) {
      toast?.(err?.message || 'Failed to schedule maintenance.', 'error');
    }
  };

  const confirmRemove = async () => {
    const target = pendingRemove;
    setPendingRemove(null);
    if (!target) return;
    try {
      await removeCalendarEvent(target);
      toast?.('Schedule removed.', 'success');
      await fetchSchedules();
    } catch {
      toast?.('Could not remove the schedule.', 'error');
    }
  };

  const handleOpenReschedule = (event) => {
    setIsMobileDaySheetOpen(false);
    setRescheduleTarget(event);
    setRescheduleDate(event.date || todayISO);
    setRescheduleTime(event.time || '08:00 AM - 12:00 PM');
    setRescheduleInCharge(event.inCharge || event.assignedTechName || '');
  };

  const handleSaveReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    if (!rescheduleDate || rescheduleDate < todayISO) {
      toast?.('Cannot reschedule a maintenance task to a past date. Choose today or an upcoming date.', 'error');
      return;
    }
    const matched = technicians.find(
      (t) => String(t.name || `${t.first_name || ''} ${t.last_name || ''}`).trim() === rescheduleInCharge.trim()
    );
    if (matched) {
      const conflict = getTechnicianConflict(matched, rescheduleDate, rescheduleTime, rescheduleTarget.id);
      if (conflict) {
        toast?.(`${rescheduleInCharge.trim()} is unavailable for this schedule (${conflict.ref}, ${conflict.timeLabel}).`, 'error');
        return;
      }
    }
    setIsRescheduling(true);
    try {
      if (updateCalendarEvent) {
        await updateCalendarEvent(rescheduleTarget.id, {
          serverId: rescheduleTarget.serverId,
          scheduledDate: rescheduleDate,
          date: rescheduleDate,
          timeWindow: rescheduleTime,
          time: rescheduleTime,
          inChargeName: rescheduleInCharge.trim(),
          inCharge: rescheduleInCharge.trim(),
          assignedTo: matched ? matched.id : rescheduleTarget.assignedTo,
          status: 'Scheduled'
        });
      }
      toast?.('Preventive maintenance task rescheduled.', 'success');
      setRescheduleTarget(null);
      await fetchSchedules();
    } catch (err) {
      toast?.(err?.message || 'Could not reschedule task.', 'error');
    } finally {
      setIsRescheduling(false);
    }
  };

  const handleOpenMarkDone = (event) => {
    setIsMobileDaySheetOpen(false);
    setMarkDoneTarget(event);
    setMarkDoneRemarks('');
    setMarkDonePhoto(null);
    setMarkDonePhotoName('');
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast?.('Photo must be under 8MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (loadEvt) => {
      const img = new Image();
      img.onload = () => {
        // Optimize resolution for fast transmission & crisp mobile viewing
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = 1200;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setMarkDonePhoto(dataUrl);
        setMarkDonePhotoName(file.name);
      };
      img.src = loadEvt.target.result;
    };
    reader.readAsDataURL(file);
  };

  const isMarkDoneOverdueOverride = Boolean(
    markDoneTarget && shownStatus(markDoneTarget) === 'Overdue' && canMarkOverdueDone
  );

  const handleConfirmDone = async () => {
    if (!markDoneTarget) return;
    if (isMarkDoneOverdueOverride && !markDoneRemarks.trim()) {
      toast?.('Please enter remarks explaining the late completion of this overdue task.', 'error');
      return;
    }
    setIsMarkingDone(true);
    try {
      await completeCalendarEvent(markDoneTarget, {
        remarks: markDoneRemarks.trim(),
        photoUrl: markDonePhoto,
        photoName: markDonePhotoName
      });
      toast?.(
        isMarkDoneOverdueOverride ? 'Overdue task marked as completed.' : 'Task marked as completed.',
        'success'
      );
      setMarkDoneTarget(null);
      setMarkDoneRemarks('');
      setMarkDonePhoto(null);
      setMarkDonePhotoName('');
      await fetchSchedules();
    } catch (err) {
      console.error('Error completing task:', err);
      toast?.(err?.message || 'Could not mark task as completed. Please try again.', 'error');
    } finally {
      setIsMarkingDone(false);
    }
  };

  const selectedLabel = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'long',
    day: 'numeric'
  });

  const dayPanelSubtitle = activeKpiFilter
    ? `${(kpiFilteredEvents || []).length} matching task${(kpiFilteredEvents || []).length === 1 ? '' : 's'}`
    : `${eventsForDate.length} scheduled`;

  const renderDayPanelBody = () => {
    const displayedEvents = activeKpiFilter ? (kpiFilteredEvents || []) : eventsForDate;
    return (
      <>
        {displayedEvents.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 12px' }}>
            <CalendarIcon size={32} style={{ color: '#cbd5e1', marginBottom: '10px' }} />
            <div style={{ color: '#64748b', fontSize: '13.5px', fontWeight: '600' }}>
              {activeKpiFilter
                ? `No ${kpiFilterLabel.toLowerCase()} right now.`
                : 'Nothing scheduled for this day.'}
            </div>
          </div>
        ) : (
          <div className="pm-compact-list">
            {displayedEvents.map((event) => {
              const status = shownStatus(event);
              const isDone = status === 'Completed';
              const isLate = status === 'Overdue';

              let borderLeftColor = '#2563eb';
              if (isDone) borderLeftColor = '#16a34a';
              else if (isLate) borderLeftColor = '#dc2626';

              return (
                <button
                  key={event.id}
                  type="button"
                  className="pm-compact-row"
                  style={{ borderLeftColor }}
                  onClick={() => {
                    if (isMobileViewport) setIsMobileDaySheetOpen(false);
                    setSelectedTaskDetail(event);
                  }}
                >
                  <div className="pm-compact-row-main">
                    <div className="pm-compact-row-top">
                      <span className="pm-compact-row-title">{event.title}</span>
                      <span
                        className="pm-compact-status-pill"
                        style={{
                          background: STATUS_TONES[status]?.background || '#dbeafe',
                          borderColor: STATUS_TONES[status]?.border || '#93c5fd',
                          color: STATUS_TONES[status]?.color || '#1e40af',
                        }}
                      >
                        {isDone && <Check size={11} />}
                        {isLate && <AlertTriangle size={11} />}
                        <span>{status}</span>
                      </span>
                    </div>

                    <div className="pm-compact-row-meta">
                      {activeKpiFilter && event.date && (
                        <>
                          <span className="pm-compact-date-chip">{event.date}</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{event.time || '08:00 AM - 12:00 PM'}</span>
                      {event.location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="pm-compact-location">{event.location}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <ChevronRight size={16} className="pm-compact-chevron" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}

        {/* Schedule New Maintenance Button (Day view only, blocked on past dates) */}
        {canSchedule && !activeKpiFilter && (
          isSelectedDatePast ? (
            <div
              style={{
                marginTop: '14px',
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--bg-sunken)',
                border: '1px solid #e2e8f0',
                color: '#64748b',
                fontSize: '12px',
                fontWeight: '600',
                textAlign: 'center'
              }}
            >
              Past date — select today or an upcoming date to schedule.
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openSchedule}
              style={{ width: '100%', marginTop: '14px', justifyContent: 'center' }}
            >
              <Plus size={16} />
              {eventsForDate.length === 0 ? 'Schedule for this day' : 'Add another schedule'}
            </button>
          )
        )}
      </>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* ---- Executive Page Header (Consistent with Official Documents) ---- */}
      <PageHeader
        breadcrumbs={[
          'Operations',
          'Maintenance Schedule'
        ]}
        title="Maintenance Schedule"
        onBack={onBack}
        backLabel={backLabel}
        description={
          isMaintenance
            ? 'Mark your assigned tasks done on their scheduled day. Overdue tasks require the PDAS Director.'
            : isReadOnly
              ? 'Campus inspections, equipment checks and servicing'
              : 'Schedule, assign, and oversee campus facilities maintenance activities.'
        }
      />

      {/* ---- Maintenance Role Filter ---- */}
      {isMaintenance && (
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className={`btn btn-sm ${maintenanceFilter === 'all' ? 'btn-primary' : 'btn-outline-primary'}`}
            onClick={() => setMaintenanceFilter('all')}
            style={{ fontWeight: '600' }}
          >
            All Campus Tasks
          </button>
          <button
            type="button"
            className={`btn btn-sm ${maintenanceFilter === 'my' ? 'btn-primary' : 'btn-outline-primary'}`}
            onClick={() => setMaintenanceFilter('my')}
            style={{ fontWeight: '600' }}
          >
            Assigned to Me
          </button>
        </div>
      )}

      {/* ---- Overdue Alert Banner: ONLY VISIBLE TO MAINTENANCE FOR OVERDUE TASKS ---- */}
      {isMaintenance && myOverdueCount > 0 && (
        <div className="preventive-alert-banner">
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <span>
            You have {myOverdueCount} overdue task{myOverdueCount > 1 ? 's' : ''}. Overdue tasks are locked for maintenance — contact the PDAS Director to mark them done or reschedule.
          </span>
        </div>
      )}

      {/* ---- Summary KPI Badges (Clickable — filters the right panel to all matching tasks) ---- */}
      <div className="role-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
        {[
          {
            key: 'scheduled',
            label: 'Scheduled Tasks',
            count: scheduledCount,
            accent: '#001f9c',
            color: '#0f172a'
          },
          {
            key: 'due_today',
            label: 'Due Today',
            count: dueTodayCount,
            accent: '#0284c7',
            color: dueTodayCount > 0 ? '#0284c7' : '#0f172a'
          },
          {
            key: 'overdue',
            label: 'Overdue',
            count: overdueCount,
            accent: '#dc2626',
            color: overdueCount > 0 ? '#dc2626' : '#0f172a'
          },
          {
            key: 'completed',
            label: 'Completed',
            count: completedCount,
            accent: '#059669',
            color: completedCount > 0 ? '#059669' : '#0f172a'
          }
        ].map((tile) => {
          const isActive = activeKpiFilter === tile.key;
          return (
            <button
              key={tile.label}
              type="button"
              onClick={() => {
                setActiveKpiFilter((prev) => {
                  const next = prev === tile.key ? null : tile.key;
                  if (isMobileViewport) setIsMobileDaySheetOpen(Boolean(next));
                  return next;
                });
              }}
              aria-pressed={isActive}
              style={{
                background: 'var(--bg-card)',
                border: isActive ? `2px solid ${tile.accent}` : '1px solid var(--border-subtle, #e2e8f0)',
                borderLeft: `4px solid ${tile.accent}`,
                borderRadius: '10px',
                padding: '14px 16px',
                textAlign: 'left',
                cursor: 'pointer',
                boxShadow: isActive ? '0 4px 12px rgba(15, 23, 42, 0.08)' : 'none',
                transition: 'border-color 0.15s ease, box-shadow 0.15s ease'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {tile.label}
                </span>
                {isActive && (
                  <span style={{ fontSize: '10px', fontWeight: '700', color: tile.accent }}>Filtered</span>
                )}
              </div>
              <div style={{ fontSize: '24px', fontWeight: '800', color: tile.color, marginTop: '2px' }}>{tile.count}</div>
            </button>
          );
        })}
      </div>

      {/* ---- Main 2-Column Calendar Layout ---- */}
      <div
        className="preventive-layout"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.9fr) minmax(320px, 1.1fr)',
          gap: '24px',
          alignItems: 'start'
        }}
      >
        {/* ---- Left Column: Month Grid Card ---- */}
        <div className="content-card">
          <div className="card-header calendar-nav-header" style={{ alignItems: 'center' }}>
            <div className="calendar-nav-controls" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => goToMonth(-1)}
                aria-label="Previous month"
                title="Previous month"
              >
                <ChevronLeft size={16} />
              </button>
              <h2 className="card-title calendar-month-title" style={{ minWidth: '170px', textAlign: 'center', fontSize: '16px', fontWeight: '800' }}>
                {monthLabel}
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => goToMonth(1)}
                aria-label="Next month"
                title="Next month"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="calendar-nav-meta" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '12px', color: '#64748b', whiteSpace: 'nowrap', fontWeight: '600' }}>
                {monthEventCount} scheduled this month
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={goToToday}
                aria-label="Jump to today"
              >
                Today
              </button>
            </div>
          </div>

          <div style={{ padding: '16px' }}>
            <div
              role="grid"
              aria-label={`Maintenance schedule for ${monthLabel}`}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                borderTop: '1px solid #e2e8f0',
                borderLeft: '1px solid #e2e8f0'
              }}
            >
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  role="columnheader"
                  style={{
                    padding: '10px 4px',
                    textAlign: 'center',
                    background: 'var(--bg-sunken)',
                    borderRight: '1px solid #e2e8f0',
                    borderBottom: '1px solid #e2e8f0',
                    color: '#64748b',
                    fontSize: '11px',
                    fontWeight: '800',
                    letterSpacing: '0.5px'
                  }}
                >
                  {day}
                </div>
              ))}

              {monthDays.map((date, index) => {
                if (!date) {
                  return (
                    <div
                      key={`empty-${index}`}
                      aria-hidden="true"
                      style={{
                        minHeight: '110px',
                        background: 'var(--bg-surface)',
                        borderRight: '1px solid #e2e8f0',
                        borderBottom: '1px solid #e2e8f0'
                      }}
                    />
                  );
                }
                const dayEvents = eventsByDate.get(date) || [];
                const isSelected = date === selectedDate;
                const isToday = date === todayISO;

                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => selectDate(date)}
                    aria-pressed={isSelected}
                    aria-label={`${date}${dayEvents.length ? `, ${dayEvents.length} scheduled` : ', nothing scheduled'}`}
                    style={{
                      minHeight: '110px',
                      padding: '8px',
                      textAlign: 'left',
                      background: isSelected ? '#f0f7ff' : '#ffffff',
                      border: 0,
                      borderRight: '1px solid #e2e8f0',
                      borderBottom: '1px solid #e2e8f0',
                      boxShadow: isSelected ? 'inset 0 0 0 2px #2563eb' : 'none',
                      cursor: 'pointer',
                      font: 'inherit',
                      position: 'relative',
                      transition: 'background-color 0.1s ease'
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        width: '24px',
                        height: '24px',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '50%',
                        background: isToday ? '#001f9c' : 'transparent',
                        color: isToday ? '#ffffff' : '#334155',
                        fontSize: '12px',
                        fontWeight: '800'
                      }}
                    >
                      {Number(date.slice(-2))}
                    </span>

                    <div className="preventive-day-chips" style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px' }}>
                      {dayEvents.slice(0, 2).map((event) => {
                        const status = shownStatus(event);
                        const isDone = status === 'Completed';
                        const isLate = status === 'Overdue';

                        let chipBg = '#dbeafe';
                        let chipBorder = '#93c5fd';
                        let chipColor = '#1e40af';

                        if (isDone) {
                          chipBg = '#dcfce7';
                          chipBorder = '#86efac';
                          chipColor = '#166534';
                        } else if (isLate) {
                          chipBg = '#fee2e2';
                          chipBorder = '#fca5a5';
                          chipColor = '#991b1b';
                        } else {
                          const tone = toneFor(event.category);
                          chipBg = tone.background;
                          chipBorder = tone.border;
                          chipColor = tone.text || '#1e293b';
                        }

                        return (
                          <span
                            key={event.id}
                            role="button"
                            tabIndex={0}
                            title={`${event.title} — ${event.time} — ${status}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(date);
                              setActiveKpiFilter(null);
                              setSelectedTaskDetail(event);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedDate(date);
                                setActiveKpiFilter(null);
                                setSelectedTaskDetail(event);
                              }
                            }}
                            style={{
                              display: 'block',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              padding: '3px 6px',
                              borderRadius: '4px',
                              background: chipBg,
                              border: `1px solid ${chipBorder}`,
                              color: chipColor,
                              fontSize: '10.5px',
                              fontWeight: '700',
                              opacity: isDone ? 0.75 : 1,
                              cursor: 'pointer',
                              textDecoration: event.status === 'Cancelled' ? 'line-through' : 'none'
                            }}
                          >
                            {event.title}
                          </span>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <span style={{ color: '#64748b', fontSize: '10px', fontWeight: '700' }}>
                          +{dayEvents.length - 2} more
                        </span>
                      )}
                    </div>

                    {dayEvents.length > 0 && (
                      <div className="preventive-day-dots" aria-hidden="true">
                        {dayEvents.slice(0, 3).map((event) => {
                          const st = shownStatus(event);
                          const dotColor = st === 'Completed'
                            ? '#16a34a'
                            : st === 'Overdue'
                              ? '#dc2626'
                              : st === 'Cancelled'
                                ? '#94a3b8'
                                : '#2563eb';
                          return (
                            <span
                              key={`dot-${event.id}`}
                              className="preventive-day-dot"
                              style={{ background: dotColor }}
                            />
                          );
                        })}
                        {dayEvents.length > 3 && (
                          <span className="preventive-day-dot-more">+{dayEvents.length - 3}</span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ---- Right Column: Selected Day or Filtered KPI Task List (Desktop inline; Mobile opens in overlay) ---- */}
        <div className="content-card preventive-day-panel-desktop">
          <div className="card-header" style={{ alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <div>
              <h2 className="card-title" style={{ fontSize: '16px', fontWeight: '800' }}>
                {activeKpiFilter ? kpiFilterLabel : selectedLabel}
              </h2>
              <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                {dayPanelSubtitle}
              </span>
            </div>
            {activeKpiFilter && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setActiveKpiFilter(null)}
              >
                Back to Day
              </button>
            )}
          </div>

          <div className="preventive-day-panel-scroll">
            {renderDayPanelBody()}
          </div>
        </div>
      </div>

      {/* ---- Task Detail Overlay Modal (Desktop & Mobile) ---- */}
      {selectedTaskDetail && (() => {
        const event = selectedTaskDetail;
        const status = shownStatus(event);
        const isDone = status === 'Completed';
        const isLate = status === 'Overdue';
        const isCancelled = status === 'Cancelled';
        const isDueToday = event.date === todayISO;
        const isFuture = event.date > todayISO;
        const assignedToMe = isAssignedToMe(event);

        return (
          <Modal
            isOpen
            onClose={() => setSelectedTaskDetail(null)}
            title={event.title}
            subtitle={event.date ? `Scheduled for ${event.date}` : undefined}
            maxWidth="520px"
          >
            {/* Badges Row */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginBottom: '14px' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 9px',
                  background: STATUS_TONES[status]?.background || '#dbeafe',
                  border: `1px solid ${STATUS_TONES[status]?.border || '#93c5fd'}`,
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: '700',
                  color: STATUS_TONES[status]?.color || '#1e40af'
                }}
              >
                {isDone && <Check size={12} />}
                {isLate && <AlertTriangle size={12} />}
                {status}
              </span>
              <CategoryPill category={event.category} />
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 9px',
                  background: 'var(--bg-sunken)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: '600',
                  color: '#475569'
                }}
              >
                <Repeat size={12} />
                {event.recurrence || 'Quarterly'}
              </span>
            </div>

            {/* Structured Details */}
            <div className="pm-detail-grid">
              <div className="pm-detail-item">
                <Clock size={14} className="pm-detail-icon" />
                <div>
                  <div className="pm-detail-label">Time Window</div>
                  <div className="pm-detail-value">{event.time || '08:00 AM - 12:00 PM'}</div>
                </div>
              </div>
              <div className="pm-detail-item">
                <MapPin size={14} className="pm-detail-icon" />
                <div>
                  <div className="pm-detail-label">Location</div>
                  <div className="pm-detail-value">{event.location || 'Not specified'}</div>
                </div>
              </div>
              <div className="pm-detail-item">
                <div>
                  <div className="pm-detail-label">Assigned Personnel</div>
                  <div className="pm-detail-value" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <User size={14} /> {event.inCharge}
                  </div>
                </div>
              </div>
              <div className="pm-detail-item">
                <Bell size={14} className="pm-detail-icon" />
                <div>
                  <div className="pm-detail-label">Reminder</div>
                  <div className="pm-detail-value">{event.reminderLead || '1 day before'}</div>
                </div>
              </div>
            </div>

            {event.description && (
              <div className="pm-detail-notes">
                <div className="pm-detail-label" style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}>
                  <FileText size={13} /> Scope &amp; Notes
                </div>
                <div style={{ fontSize: '13px', color: '#334155', lineHeight: 1.5 }}>
                  {event.description}
                </div>
              </div>
            )}

            {/* Completion Info */}
            {isDone && (
              <div
                style={{
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  marginTop: '12px',
                  fontSize: '12.5px',
                  color: '#166534'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '700', marginBottom: '4px' }}>
                  <Check size={14} color="#16a34a" />
                  <span>
                    Completed {event.completedAt ? `on ${new Date(event.completedAt).toLocaleDateString()}` : ''}
                    {event.completedByName ? ` by ${event.completedByName}` : ''}
                  </span>
                </div>
                {event.completionNotes && (
                  <div style={{ color: '#334155', marginTop: '4px', fontStyle: 'italic' }}>
                    &ldquo;{event.completionNotes}&rdquo;
                  </div>
                )}
                {event.completionPhoto && (
                  <div style={{ marginTop: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setSelectedTaskDetail(null);
                        setPhotoViewerUrl(event.completionPhoto);
                        setPhotoViewerTitle(event.title);
                      }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Eye size={13} />
                      View completion photo
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Maintenance status notices */}
            {!isDone && !isCancelled && !isReadOnly && isMaintenance && isLate && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '9px 12px',
                  marginTop: '12px',
                  borderRadius: '8px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '12.5px',
                  fontWeight: '600'
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>Overdue — contact the PDAS Director to mark done or reschedule.</span>
              </div>
            )}

            {!isDone && !isCancelled && !isReadOnly && isMaintenance && isFuture && (
              <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '12px', fontWeight: '600' }}>
                Scheduled for {event.date} — Mark done unlocks on the scheduled day.
              </div>
            )}

            {!isDone && !isCancelled && !isReadOnly && isMaintenance && isDueToday && !assignedToMe && (
              <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '12px', fontWeight: '600' }}>
                Assigned to {event.inCharge || 'another technician'}.
              </div>
            )}

            {/* Action Footer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '18px', paddingTop: '14px', borderTop: '1px solid var(--border-subtle)' }}>
              <div>
                {activeKpiFilter && event.date && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSelectedTaskDetail(null);
                      jumpToDate(event.date);
                    }}
                  >
                    View on Calendar
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                {!isDone && !isCancelled && !isReadOnly && isMaintenance && isDueToday && assignedToMe && (
                  <button
                    type="button"
                    className="btn-done"
                    onClick={() => {
                      setSelectedTaskDetail(null);
                      handleOpenMarkDone(event);
                    }}
                  >
                    <Check size={15} />
                    Mark done
                  </button>
                )}

                {!isDone && !isCancelled && isLate && canMarkOverdueDone && (
                  <button
                    type="button"
                    className="btn-done"
                    onClick={() => {
                      setSelectedTaskDetail(null);
                      handleOpenMarkDone(event);
                    }}
                  >
                    <Check size={15} />
                    Mark Done (Overdue)
                  </button>
                )}

                {canSchedule && !isDone && !isCancelled && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSelectedTaskDetail(null);
                      handleOpenReschedule(event);
                    }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Clock size={14} />
                    Reschedule
                  </button>
                )}

                {canRemove && (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => {
                      setSelectedTaskDetail(null);
                      setPendingRemove(event);
                    }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Trash2 size={14} />
                    Remove
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedTaskDetail(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* ---- Mobile-Only Overlay Sheet for Selected Date / KPI Filter ---- */}
      {isMobileViewport && isMobileDaySheetOpen && (
        <Modal
          isOpen
          onClose={() => {
            setIsMobileDaySheetOpen(false);
            setActiveKpiFilter(null);
          }}
          title={activeKpiFilter ? kpiFilterLabel : selectedLabel}
          subtitle={dayPanelSubtitle}
          maxWidth="520px"
        >
          {activeKpiFilter && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setActiveKpiFilter(null)}
              >
                Back to Day
              </button>
            </div>
          )}
          {renderDayPanelBody()}
        </Modal>
      )}

      {/* ---- Modal: Mark as Done / Overdue Override ---- */}
      {markDoneTarget && (
        <Modal
          isOpen
          onClose={() => setMarkDoneTarget(null)}
          title={isMarkDoneOverdueOverride ? 'Mark Overdue Task as Done' : 'Mark as done'}
          maxWidth="480px"
        >
          <div style={{ marginBottom: '12px', fontSize: '13px', color: '#475569' }}>
            Completing: <strong style={{ color: '#0f172a' }}>{markDoneTarget.title}</strong>
          </div>

          {isMarkDoneOverdueOverride && (
            <div
              style={{
                marginBottom: '14px',
                padding: '10px 12px',
                borderRadius: '8px',
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                fontSize: '12px',
                lineHeight: 1.45
              }}
            >
              <strong>PDAS Director Override:</strong> This task was scheduled for <strong>{markDoneTarget.date}</strong> and is overdue. Please provide remarks explaining why it is being marked done late (recorded in the activity log).
            </div>
          )}

          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label className="form-label" htmlFor="done-remarks">
              {isMarkDoneOverdueOverride ? 'Reason / Remarks for Late Completion *' : 'Remarks (optional)'}
            </label>
            <textarea
              id="done-remarks"
              className="form-input"
              rows={3}
              placeholder={
                isMarkDoneOverdueOverride
                  ? 'e.g. Completed on schedule by maintenance team; technician forgot to mark done in system.'
                  : 'What was done? Any issues found?'
              }
              value={markDoneRemarks}
              onChange={(e) => setMarkDoneRemarks(e.target.value)}
              required={isMarkDoneOverdueOverride}
              style={{ resize: 'vertical' }}
            />
          </div>

          <div className="form-group" style={{ marginBottom: '20px' }}>
            <label className="form-label" htmlFor="done-photo">
              Photo (optional)
            </label>
            <input
              id="done-photo"
              type="file"
              accept="image/*"
              className="form-input"
              onChange={handlePhotoUpload}
            />

            {/* Photo preview */}
            {markDonePhoto && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  marginTop: '10px',
                  padding: '8px 12px',
                  background: 'var(--bg-surface)',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px'
                }}
              >
                <img
                  src={markDonePhoto}
                  alt="Preview"
                  style={{ width: '50px', height: '50px', objectFit: 'cover', borderRadius: '6px' }}
                />
                <span style={{ fontSize: '12px', color: '#334155', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {markDonePhotoName || 'Photo selected'}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setMarkDonePhoto(null);
                    setMarkDonePhotoName('');
                  }}
                  title="Remove photo"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>

          <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setMarkDoneTarget(null)}
              disabled={isMarkingDone}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-done"
              onClick={handleConfirmDone}
              disabled={isMarkingDone || (isMarkDoneOverdueOverride && !markDoneRemarks.trim())}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              {isMarkingDone ? <Spinner size={15} /> : <Check size={16} />}
              <span>{isMarkingDone ? 'Saving…' : 'Confirm done'}</span>
            </button>
          </div>
        </Modal>
      )}

      {/* ---- Modal: Schedule Maintenance (Admin & Tech) ---- */}
      {isScheduleModalOpen && (
        <Modal
          isOpen={isScheduleModalOpen}
          onClose={() => setIsScheduleModalOpen(false)}
          title={`Schedule Maintenance — ${new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`}
          maxWidth="560px"
        >
          <form onSubmit={handleAddEvent}>
            <div className="form-group">
              <label className="form-label" htmlFor="pm-title">
                Maintenance Title *
              </label>
              <input
                id="pm-title"
                type="text"
                className="form-input"
                placeholder="e.g. Electrical panel inspection"
                value={form.title ?? ''}
                onChange={(e) => setField({ title: capitalizeFirstLetter(e.target.value) })}
                required
              />
            </div>

            <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="pm-category">
                  Category *
                </label>
                <select
                  id="pm-category"
                  className="form-select"
                  value={form.category}
                  onChange={(e) => setField({ category: e.target.value })}
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="pm-time">
                  Time Window
                </label>
                <input
                  id="pm-time"
                  type="text"
                  className="form-input"
                  placeholder="08:00 AM - 12:00 PM"
                  value={form.time ?? ''}
                  onChange={(e) => setField({ time: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="pm-location">
                Location / Area *
              </label>
              <input
                id="pm-location"
                type="text"
                className="form-input"
                placeholder="e.g. Student Center, CEA Building"
                value={form.location ?? ''}
                onChange={(e) => setField({ location: capitalizeWords(e.target.value) })}
                required
              />
            </div>

            <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="pm-recurrence">
                  Recurrence
                </label>
                <select
                  id="pm-recurrence"
                  className="form-select"
                  value={form.recurrence}
                  onChange={(e) => setField({ recurrence: e.target.value })}
                >
                  {RECURRENCE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="pm-reminder">
                  Reminder Lead Time
                </label>
                <select
                  id="pm-reminder"
                  className="form-select"
                  value={form.reminderLead}
                  onChange={(e) => setField({ reminderLead: e.target.value })}
                >
                  {REMINDER_OPTIONS.map((rem) => (
                    <option key={rem} value={rem}>
                      {rem}
                    </option>
                  ))}
                </select>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #64748b)', marginTop: '4px' }}>
                  Follow-up reminders are automatically sent in-app and via email if uncompleted on or past the due date.
                </div>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">
                Maintenance Personnel
              </label>
              <TechnicianDropdownPicker
                id="pm-incharge"
                value={form.inCharge ?? ''}
                options={technicians.map((t) => {
                  const opt = formatTechnicianOption(t, selectedDate, form.time);
                  return { ...opt, value: opt.name };
                })}
                onChange={(val) => setField({ inCharge: val })}
                scheduleSummary={`${selectedDate}${form.time ? ` · ${form.time}` : ''}`}
                allowClear
                emptyMessage="No maintenance accounts exist yet. Add one under User Management to assign personnel."
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="pm-description">
                Checklist / Task Instructions (optional)
              </label>
              <textarea
                id="pm-description"
                className="form-input"
                rows={2}
                placeholder="e.g. Check breakers and thermographic scan."
                value={form.description ?? ''}
                onChange={(e) => setField({ description: capitalizeFirstLetter(e.target.value) })}
              />
            </div>

            <div className="form-actions-bar" style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setIsScheduleModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                <CalendarIcon size={16} />
                Add to Calendar
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ---- Modal: Remove Confirmation ---- */}
      {pendingRemove && (
        <Modal
          isOpen
          onClose={() => setPendingRemove(null)}
          title="Remove schedule"
          maxWidth="440px"
        >
          <p style={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, margin: '0 0 20px' }}>
            Remove <strong>&ldquo;{pendingRemove.title}&rdquo;</strong> from{' '}
            {new Date(`${pendingRemove.date}T00:00:00`).toLocaleDateString('en-US', {
              month: 'long',
              day: 'numeric',
              year: 'numeric'
            })}
            ?
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setPendingRemove(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={confirmRemove}>
              <Trash2 size={15} />
              Remove
            </button>
          </div>
        </Modal>
      )}

      {/* ---- Modal: Reschedule Maintenance (Admin Only) ---- */}
      {rescheduleTarget && (
        <Modal
          isOpen
          onClose={() => setRescheduleTarget(null)}
          title={`Reschedule Task — ${rescheduleTarget.title}`}
          maxWidth="480px"
        >
          <form onSubmit={handleSaveReschedule}>
            <div style={{ marginBottom: '14px', fontSize: '13px', color: '#475569' }}>
              Current Schedule: <strong>{rescheduleTarget.date}</strong> ({rescheduleTarget.time || '08:00 AM - 12:00 PM'})
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" htmlFor="reschedule-date">
                New Scheduled Date *
              </label>
              <input
                id="reschedule-date"
                type={'date'}
                min={todayISO}
                className="form-input"
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" htmlFor="reschedule-time">
                Time Window
              </label>
              <input
                id="reschedule-time"
                type="text"
                className="form-input"
                placeholder="08:00 AM - 12:00 PM"
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: '18px' }}>
              <label className="form-label">
                Maintenance Personnel
              </label>
              <TechnicianDropdownPicker
                id="reschedule-tech"
                value={rescheduleInCharge}
                options={technicians.map((t) => {
                  const opt = formatTechnicianOption(t, rescheduleDate, rescheduleTime, rescheduleTarget?.id);
                  return { ...opt, value: opt.name };
                })}
                onChange={(val) => setRescheduleInCharge(val)}
                disabled={isRescheduling}
                scheduleSummary={`${rescheduleDate}${rescheduleTime ? ` · ${rescheduleTime}` : ''}`}
                emptyMessage="No maintenance accounts exist yet."
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setRescheduleTarget(null)}
                disabled={isRescheduling}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isRescheduling}
              >
                <Clock size={15} />
                {isRescheduling ? 'Saving…' : 'Save Reschedule'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ---- Modal: Completion Photo Viewer ---- */}
      {photoViewerUrl && (
        <Modal
          isOpen
          onClose={() => setPhotoViewerUrl(null)}
          title={`Completion Photo — ${photoViewerTitle}`}
          maxWidth="640px"
        >
          <div style={{ textAlign: 'center', padding: '10px 0' }}>
            <img
              src={photoViewerUrl}
              alt="Completion Proof"
              style={{
                maxWidth: '100%',
                maxHeight: '480px',
                borderRadius: '8px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPhotoViewerUrl(null)}
            >
              Close
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
