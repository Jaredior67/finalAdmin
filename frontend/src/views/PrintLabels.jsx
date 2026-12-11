import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Printer, Building2, MapPin, Tag,
  Plus, Edit2, Trash2, Layers, LayoutGrid, Table as TableIcon,
  CheckSquare, Square, Copy, Check, ChevronDown,
  ZoomIn, ZoomOut, RotateCcw, Briefcase, X, ArrowRight
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { Modal } from '../components/common/Modal';
import { PageHeader } from '../components/common/PageHeader';
import { ListSearchField } from '../components/common/ListSearchField';
import { PrintPortal } from '../components/common/PrintPortal';
import { PrintActionControls } from '../components/common/PrintActionControls';
import { QrLabelPrintSheet } from '../components/common/QrLabelPrintSheet';
import { RealQrCode } from '../components/common/RealQrCode';
import { Pagination } from '../components/ui/Pagination';
import { getSystemQrUrl } from '../utils/qrLocationResolver';
import { printDocument } from '../utils/print';
import { capitalizeWords } from '../utils/inputValidation';

const FLOOR_OPTIONS = [
  'Ground Floor',
  '1st Floor',
  '2nd Floor',
  '3rd Floor',
  '4th Floor',
  'Basement',
  'Roof Deck / Penthouse',
  'Outdoor Facility'
];

const FLOOR_CODE_MAP = [
  [/basement/i, 'B'],
  [/roof|penthouse/i, 'R'],
  [/outdoor/i, 'O'],
  [/ground/i, 'G'],
  [/1st|first/i, '1'],
  [/2nd|second/i, '2'],
  [/3rd|third/i, '3'],
  [/4th|fourth/i, '4']
];

const BUILDING_PREFIX_MAP = [
  [/admin/i, 'ADM'],
  [/tech/i, 'TECH'],
  [/eng/i, 'ENG'],
  [/sci/i, 'SCI'],
  [/lib/i, 'LIB'],
  [/acad/i, 'ACAD'],
  [/research/i, 'RES'],
  [/canteen/i, 'CANT'],
  [/guard/i, 'GRD'],
  [/hrt/i, 'HRT'],
  [/mph/i, 'MPH']
];

function deriveBuildingCode(building) {
  const raw = String(building || '').trim();
  if (!raw) return 'BLDG';
  const mapped = BUILDING_PREFIX_MAP.find(([re]) => re.test(raw));
  if (mapped) return mapped[1];
  const firstWord = raw.split(/\s+/)[0] || raw;
  return firstWord.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'BLDG';
}

function buildSuggestedQrTag(
  building,
  floor,
  room,
  existingLocations = [],
  extraTakenTags = new Set()
) {
  const cleanShort = deriveBuildingCode(building);
  const roomText = String(room || '');
  const roomDigits = (roomText.match(/\d+/g) || []).join('');
  const cleanRoom =
    (roomDigits || roomText.replace(/[^A-Z0-9]/gi, '')).slice(0, 6).toUpperCase() ||
    String(Math.floor(100 + Math.random() * 900));
  const floorDigit = (FLOOR_CODE_MAP.find(([re]) => re.test(String(floor || ''))) || [null, 'G'])[1];
  const base = `ISATU-${cleanShort}-${floorDigit}-${cleanRoom}`;

  const taken = new Set([
    ...existingLocations.map((l) => String(l.qrCodeRef || '').toUpperCase()),
    ...Array.from(extraTakenTags).map((t) => String(t).toUpperCase())
  ]);
  let tag = base;
  let n = 2;
  while (taken.has(tag)) {
    tag = `${base}-${n}`;
    n += 1;
  }
  return tag;
}

export const PrintLabels = ({ onBack, backLabel }) => {
  const {
    campusLocations,
    orgUnits = [],
    addCampusLocation,
    updateCampusLocation,
    deleteCampusLocation,
    requisitions,
    ticketSearch: globalSearch = '',
    setPendingScannedLocation
  } = useData();

  const [localSearch, setLocalSearch] = useState('');
  const searchTerm = localSearch || globalSearch || '';
  const [selectedBldg, setSelectedBldg] = useState('all');
  const [labelFormat, setLabelFormat] = useState('cards'); // 'cards' | 'sheet' | 'table'
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // Building Filter Dropdown State
  const [bldgDropdownOpen, setBldgDropdownOpen] = useState(false);
  const bldgDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (bldgDropdownRef.current && !bldgDropdownRef.current.contains(event.target)) {
        setBldgDropdownOpen(false);
      }
    };
    if (bldgDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [bldgDropdownOpen]);

  // Selection for batch printing
  const [selectedTags, setSelectedTags] = useState(new Set());
  const [copiedTag, setCopiedTag] = useState(null);

  // Modal State for Building/Room Registration & Editing
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState(null);
  const [formData, setFormData] = useState({
    building: '',
    floor: 'Ground Floor',
    officeSelection: '',
    customOffice: '',
    roomInput: '',
    roomChips: []
  });
  const [formError, setFormError] = useState('');

  // Instant "QR Code Ready" pop-up modal after clicking Generate QR
  const [generatedLocs, setGeneratedLocs] = useState([]);

  // Delete Confirmation Modal State
  const [deletingLoc, setDeletingLoc] = useState(null);

  // Active Offices & Departments from Manage Offices
  const activeOffices = useMemo(() => {
    return (orgUnits || [])
      .filter((u) => u && !u.isArchived && u.name)
      .map((u) => String(u.name).trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }, [orgUnits]);

  // Combine campusLocations with any custom rooms found in requisitions if not present
  const allLocations = useMemo(() => {
    const list = campusLocations || [];
    const map = new Map();
    const keyOf = (loc) => loc.qrCodeRef || loc.id || `${loc.building}|${loc.floor}|${loc.room}`;
    list.forEach(loc => map.set(keyOf(loc), loc));

    requisitions.forEach(req => {
      if (req.qrCodeRef && !map.has(req.qrCodeRef)) {
        map.set(req.qrCodeRef, {
          id: `req-loc-${req.qrCodeRef}`,
          building: req.building || req.location || 'ISAT U Campus',
          bldgShort: 'General',
          floor: req.floor || 'Ground Floor',
          room: req.room || req.location || 'Assigned Room',
          description: '',
          qrCodeRef: req.qrCodeRef
        });
      }
    });
    return Array.from(map.values());
  }, [campusLocations, requisitions]);

  // Deduplicated sorted list of registered building names
  const uniqueBuildings = useMemo(() => {
    const seen = new Map();
    allLocations.forEach((loc) => {
      const name = String(loc.building || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, name);
      }
    });
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [allLocations]);

  // Filtered locations based on search and building selection
  const filteredLocations = useMemo(() => {
    return allLocations.filter(loc => {
      const matchesBldg = selectedBldg === 'all' ||
        String(loc.building || '').trim().toLowerCase() === String(selectedBldg).trim().toLowerCase();

      const term = searchTerm.toLowerCase();
      const matchesSearch = !searchTerm ||
        (loc.room && loc.room.toLowerCase().includes(term)) ||
        (loc.building && loc.building.toLowerCase().includes(term)) ||
        (loc.description && loc.description.toLowerCase().includes(term)) ||
        (loc.qrCodeRef && loc.qrCodeRef.toLowerCase().includes(term)) ||
        (loc.floor && loc.floor.toLowerCase().includes(term));

      return matchesBldg && matchesSearch;
    });
  }, [allLocations, selectedBldg, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredLocations.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedLocations = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return filteredLocations.slice(startIdx, startIdx + pageSize);
  }, [filteredLocations, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [selectedBldg, searchTerm]);

  // Dynamic Building Tabs / Options (deduplicated by building name)
  const bldgTabs = useMemo(() => {
    const tabs = [{
      id: 'all',
      label: 'All Campus Buildings',
      count: allLocations.length,
      desc: 'Master directory of all registered facilities, laboratories, and rooms across campus'
    }];
    uniqueBuildings.forEach(bName => {
      const count = allLocations.filter(
        l => String(l.building || '').trim().toLowerCase() === bName.toLowerCase()
      ).length;
      tabs.push({
        id: bName,
        label: bName,
        count,
        desc: `${count} registered room${count === 1 ? '' : 's'} & facility tags in this building`
      });
    });
    return tabs;
  }, [allLocations, uniqueBuildings]);

  // Helper to resolve queued room names in the register modal
  const queuedRooms = useMemo(() => {
    const fromInput = String(formData.roomInput || '')
      .split(',')
      .map((s) => capitalizeWords(s.trim()))
      .filter(Boolean);
    const merged = [...formData.roomChips, ...fromInput];
    const unique = [];
    const seen = new Set();
    merged.forEach((r) => {
      const k = r.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        unique.push(r);
      }
    });
    return unique;
  }, [formData.roomChips, formData.roomInput]);

  const resolvedOfficeValue = useMemo(() => {
    if (formData.officeSelection === '__custom__') {
      return capitalizeWords(String(formData.customOffice || '').trim());
    }
    return String(formData.officeSelection || '').trim();
  }, [formData.officeSelection, formData.customOffice]);

  // Open Modal for New Registration
  const handleOpenRegister = (presetBuilding, presetFloor) => {
    const fallbackBldg =
      (typeof presetBuilding === 'string' && presetBuilding.trim()) ||
      (selectedBldg !== 'all' ? selectedBldg : uniqueBuildings[0] || '');
    const fallbackFloor =
      (typeof presetFloor === 'string' && presetFloor.trim()) || 'Ground Floor';

    setEditingLoc(null);
    setFormData({
      building: fallbackBldg,
      floor: fallbackFloor,
      officeSelection: '',
      customOffice: '',
      roomInput: '',
      roomChips: []
    });
    setFormError('');
    setIsModalOpen(true);
  };

  // Open Modal for Editing Existing Location
  const handleOpenEdit = (loc) => {
    const existingDesc = String(loc.description || '').trim();
    const matchesKnownOffice = existingDesc && activeOffices.includes(existingDesc);
    setEditingLoc(loc);
    setFormData({
      building: loc.building || '',
      floor: loc.floor || 'Ground Floor',
      officeSelection: !existingDesc ? '' : matchesKnownOffice ? existingDesc : '__custom__',
      customOffice: !existingDesc || matchesKnownOffice ? '' : existingDesc,
      roomInput: loc.room || '',
      roomChips: []
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleAddRoomChips = (rawValue) => {
    const parts = String(rawValue || '')
      .split(',')
      .map((s) => capitalizeWords(s.trim()))
      .filter(Boolean);
    if (parts.length === 0) return;
    setFormData((prev) => {
      const seen = new Set(prev.roomChips.map((c) => c.toLowerCase()));
      const next = [...prev.roomChips];
      parts.forEach((p) => {
        if (!seen.has(p.toLowerCase())) {
          seen.add(p.toLowerCase());
          next.push(p);
        }
      });
      return { ...prev, roomChips: next, roomInput: '' };
    });
  };

  const handleRemoveRoomChip = (chipToRemove) => {
    setFormData((prev) => ({
      ...prev,
      roomChips: prev.roomChips.filter((c) => c !== chipToRemove)
    }));
  };

  // Submit Register / Edit
  const handleSubmitLocation = (e) => {
    e.preventDefault();
    const buildingName = capitalizeWords(String(formData.building || '').trim());
    if (!buildingName) {
      setFormError('Building name is required.');
      return;
    }

    const officeLabel = resolvedOfficeValue;

    if (editingLoc) {
      const roomName = capitalizeWords(String(formData.roomInput || '').trim());
      if (!roomName) {
        setFormError('Room or Facility Name is required.');
        return;
      }
      const nextQr =
        editingLoc.qrCodeRef ||
        buildSuggestedQrTag(buildingName, formData.floor, roomName, allLocations);

      updateCampusLocation(editingLoc.id || editingLoc.qrCodeRef, {
        building: buildingName,
        bldgShort: deriveBuildingCode(buildingName),
        floor: formData.floor,
        room: roomName,
        description: officeLabel,
        qrCodeRef: nextQr
      });
      setIsModalOpen(false);
      return;
    }

    // Register mode: support 1 or multiple rooms; if rooms is blank but an
    // Office was picked, register the Office itself as the location.
    const roomsToCreate = queuedRooms.length > 0
      ? queuedRooms
      : officeLabel
        ? [officeLabel]
        : [];

    if (roomsToCreate.length === 0) {
      setFormError('Enter at least one Room (or select an Office) to generate QR code(s).');
      return;
    }

    const takenInBatch = new Set();
    const created = roomsToCreate.map((roomName) => {
      const qrCodeRef = buildSuggestedQrTag(
        buildingName,
        formData.floor,
        roomName,
        allLocations,
        takenInBatch
      );
      takenInBatch.add(qrCodeRef);
      return addCampusLocation({
        building: buildingName,
        bldgShort: deriveBuildingCode(buildingName),
        floor: formData.floor,
        room: roomName,
        description: officeLabel,
        qrCodeRef
      });
    });

    setIsModalOpen(false);
    setGeneratedLocs(created);
  };

  // Confirm Delete
  const handleConfirmDelete = () => {
    if (deletingLoc) {
      deleteCampusLocation(deletingLoc.id || deletingLoc.qrCodeRef);
      setDeletingLoc(null);
    }
  };

  // Batch Selection
  const toggleSelectTag = (qrRef) => {
    setSelectedTags(prev => {
      const next = new Set(prev);
      if (next.has(qrRef)) next.delete(qrRef);
      else next.add(qrRef);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    if (selectedTags.size === filteredLocations.length) {
      setSelectedTags(new Set());
    } else {
      setSelectedTags(new Set(filteredLocations.map(l => l.qrCodeRef)));
    }
  };

  const handleCopyTag = (tag) => {
    navigator.clipboard.writeText(tag);
    setCopiedTag(tag);
    setTimeout(() => setCopiedTag(null), 1800);
  };

  // Zoom & Print Preview Modal State
  const [zoomedLoc, setZoomedLoc] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [singlePrintLoc, setSinglePrintLoc] = useState(null);
  const [batchPrintLocs, setBatchPrintLocs] = useState([]);

  // Clear the print job after the browser finishes printing, so reopening the
  // dialog (or Ctrl+P) never prints a stale tag.
  useEffect(() => {
    const clear = () => {
      setSinglePrintLoc(null);
      setBatchPrintLocs([]);
    };
    window.addEventListener('afterprint', clear);
    return () => window.removeEventListener('afterprint', clear);
  }, []);

  const handleOpenZoom = (loc) => {
    setZoomLevel(1);
    setZoomedLoc(loc);
  };

  const handlePrintSingle = (loc) => {
    if (!loc) return;
    setZoomedLoc(null);
    setBatchPrintLocs([]);
    setSinglePrintLoc(loc);
    const tag = loc.qrCodeRef || loc.room || 'Sticker';
    printDocument({
      title: `QR Door Label — ${loc.room || tag}`,
      filename: `QR-Label_${tag}.pdf`,
    });
  };

  const handlePrintBatch = async (opts = {}) => {
    const jobs = selectedTags.size > 0
      ? allLocations.filter((loc) => selectedTags.has(loc.qrCodeRef))
      : filteredLocations;
    if (jobs.length === 0) return;
    setSinglePrintLoc(null);
    setBatchPrintLocs(jobs);
    await printDocument({
      ...opts,
      title: `ISAT U PDAS — QR Door Labels (${jobs.length})`,
      filename: `ISATU-PDAS-QR-Labels_${jobs.length}.pdf`,
    });
  };

  return (
    <div>
      <PageHeader
        breadcrumbs={['Administration', 'Buildings & Room QR']}
        title="Buildings & Room QR"
        description={`Admin master control for campus buildings, floors, rooms, and verifiable QR tags (${allLocations.length} registered)`}
        onBack={onBack}
        backLabel={backLabel}
        action={
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleOpenRegister()}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={16} /> Register Building & Room
            </button>

            <PrintActionControls
              onPrint={handlePrintBatch}
              buttonClassName="btn btn-secondary"
              showPaperSelect={false}
              label={`Print ${selectedTags.size > 0 ? `Selected (${selectedTags.size})` : `All (${filteredLocations.length})`}`}
              disabled={filteredLocations.length === 0}
            />
          </div>
        }
      />

      {/* Building Filter Dropdown Selector */}
      {(() => {
        const currentTab = bldgTabs.find(t => t.id === selectedBldg) || bldgTabs[0];

        return (
          <div ref={bldgDropdownRef} style={{ position: 'relative', marginBottom: '20px' }}>
            <div
              onClick={() => setBldgDropdownOpen(prev => !prev)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--bg-card, #ffffff)',
                border: `1px solid ${bldgDropdownOpen ? 'var(--primary, #001f9c)' : 'var(--border-color, #c4cbdb)'}`,
                borderRadius: '12px',
                padding: '12px 18px',
                boxShadow: bldgDropdownOpen ? '0 0 0 3px rgba(0, 31, 156, 0.1)' : '0 1px 3px rgba(0,0,0,0.04)',
                cursor: 'pointer',
                userSelect: 'none',
                transition: 'all 0.15s ease'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1, minWidth: 0 }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  background: 'var(--primary-light, #eff6ff)',
                  color: 'var(--primary, #001f9c)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <Building2 size={20} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', color: 'var(--text-light, #64748b)', letterSpacing: '0.05em' }}>
                      Campus Building Filter
                    </span>
                    <span style={{
                      fontSize: '10px',
                      fontWeight: '800',
                      textTransform: 'uppercase',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      background: '#eff6ff',
                      color: '#001f9c',
                      border: '1px solid #bfdbfe'
                    }}>
                      {currentTab.count} {currentTab.count === 1 ? 'Location' : 'Locations'}
                    </span>
                  </div>
                  <div style={{ fontSize: '16px', fontWeight: '800', color: 'var(--text-primary, #0f172a)', letterSpacing: '-0.01em', marginTop: '1px' }}>
                    {currentTab.label}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted, #525d76)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentTab.desc}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, marginLeft: '12px' }}>
                <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--primary, #001f9c)' }}>
                  Select Building
                </span>
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: bldgDropdownOpen ? 'var(--primary, #001f9c)' : 'var(--bg-sunken, #f1f5f9)',
                  color: bldgDropdownOpen ? '#ffffff' : 'var(--text-primary, #1e293b)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s ease'
                }}>
                  <ChevronDown
                    size={18}
                    style={{
                      transform: bldgDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 0.2s ease'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Floating Dropdown Menu */}
            {bldgDropdownOpen && (
              <div style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                left: 0,
                right: 0,
                background: 'var(--bg-card, #ffffff)',
                border: '1px solid var(--border-color, #c4cbdb)',
                borderRadius: '12px',
                boxShadow: '0 14px 30px rgba(0, 0, 0, 0.12), 0 6px 12px rgba(0, 0, 0, 0.06)',
                zIndex: 100,
                padding: '8px',
                maxHeight: '380px',
                overflowY: 'auto'
              }}>
                {bldgTabs.map(tab => {
                  const isActive = selectedBldg === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setSelectedBldg(tab.id);
                        setPage(1);
                        setBldgDropdownOpen(false);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        padding: '10px 12px',
                        border: 'none',
                        borderRadius: '8px',
                        background: isActive ? 'var(--primary-light, #eff6ff)' : 'transparent',
                        color: isActive ? 'var(--primary, #001f9c)' : 'var(--text-primary, #1e293b)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'background 0.15s ease'
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive) e.currentTarget.style.background = 'var(--bg-hover)';
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                        <div style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '6px',
                          background: isActive ? 'var(--primary, #001f9c)' : 'var(--bg-sunken, #f1f5f9)',
                          color: isActive ? '#ffffff' : 'var(--text-muted, #64748b)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <Building2 size={16} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '13.5px', fontWeight: isActive ? '800' : '600' }}>
                              {tab.label}
                            </span>
                            <span style={{ fontSize: '12px', color: 'var(--text-muted, #64748b)', fontWeight: '600' }}>
                              ({tab.count})
                            </span>
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #64748b)', marginTop: '1px' }}>
                            {tab.desc}
                          </div>
                        </div>
                      </div>
                      {isActive && (
                        <div style={{ color: 'var(--primary, #001f9c)', marginLeft: '8px' }}>
                          <Check size={16} />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Layout Controls Bar */}
      <div className="filter-bar" style={{ marginBottom: '20px', flexWrap: 'wrap', gap: '12px', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {/* Multi-Select Select All Button */}
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={handleSelectAllFiltered}
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            {selectedTags.size === filteredLocations.length && filteredLocations.length > 0 ? (
              <CheckSquare size={15} color="currentColor" />
            ) : (
              <Square size={15} />
            )}
            <span>{selectedTags.size > 0 ? `Selected (${selectedTags.size}/${filteredLocations.length})` : 'Select All'}</span>
          </button>

          {/* Layout Switcher */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: '600', color: '#475569' }}>
            <span>View:</span>
            <button
              type="button"
              className={`btn btn-sm ${labelFormat === 'cards' ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => setLabelFormat('cards')}
              title="Standard QR Cards"
            >
              <LayoutGrid size={14} style={{ marginRight: '4px' }} /> Cards
            </button>
            <button
              type="button"
              className={`btn btn-sm ${labelFormat === 'sheet' ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => setLabelFormat('sheet')}
              title="Compact Printable Sticker Sheet"
            >
              <Layers size={14} style={{ marginRight: '4px' }} /> Sticker Sheet
            </button>
            <button
              type="button"
              className={`btn btn-sm ${labelFormat === 'table' ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => setLabelFormat('table')}
              title="Room List"
            >
              <TableIcon size={14} style={{ marginRight: '4px' }} /> Database Table
            </button>
          </div>
        </div>

        <ListSearchField
          value={localSearch}
          onChange={setLocalSearch}
          placeholder="Search building, floor, room, QR tag…"
          ariaLabel="Search campus locations"
          style={{ flex: '1 1 240px', maxWidth: '320px' }}
        />
      </div>

      {/* Main Content Area */}
      {filteredLocations.length === 0 ? (
        <div className="content-card" style={{ padding: '48px 20px', textAlign: 'center', color: '#64748b' }}>
          <Building2 size={42} color="#94a3b8" style={{ margin: '0 auto 12px auto' }} />
          <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#1e293b', marginBottom: '6px' }}>
            No Matching Campus Locations Found
          </h3>
          <p style={{ fontSize: '13px', maxWidth: '420px', margin: '0 auto 16px auto' }}>
            No registered rooms match your search query or selected building tab.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => handleOpenRegister()}>
            <Plus size={15} /> Register New Room / Building
          </button>
        </div>
      ) : labelFormat === 'table' ? (
        /* Table View */
        <div className="content-card" style={{ padding: '0', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: 'var(--bg-sunken)', borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#475569', fontWeight: '700' }}>
                  <th style={{ padding: '12px 14px', width: '40px' }}>
                    <input
                      type="checkbox"
                      checked={selectedTags.size === filteredLocations.length && filteredLocations.length > 0}
                      onChange={handleSelectAllFiltered}
                    />
                  </th>
                  <th style={{ padding: '12px 14px' }}>QR Code Preview</th>
                  <th style={{ padding: '12px 14px' }}>Room / Facility Name</th>
                  <th style={{ padding: '12px 14px' }}>Building</th>
                  <th style={{ padding: '12px 14px' }}>Floor Level</th>
                  <th style={{ padding: '12px 14px' }}>QR Reference Tag</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Admin Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedLocations.map((loc, idx) => (
                  <tr
                    key={loc.id || loc.qrCodeRef || idx}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      background: selectedTags.has(loc.qrCodeRef) ? '#f0f9ff' : idx % 2 === 0 ? '#ffffff' : '#fafafa'
                    }}
                  >
                    <td style={{ padding: '12px 14px' }}>
                      <input
                        type="checkbox"
                        checked={selectedTags.has(loc.qrCodeRef)}
                        onChange={() => toggleSelectTag(loc.qrCodeRef)}
                      />
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div
                        onClick={() => handleOpenZoom(loc)}
                        title="Click to view, zoom and print this QR code"
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
                      >
                        <div style={{ background: '#ffffff', padding: '4px', borderRadius: '6px', border: '1px solid #dbeafe', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          {loc.qrCodeRef ? (
                            <RealQrCode
                              value={getSystemQrUrl(loc.qrCodeRef)}
                              size={34}
                              margin={1}
                              level="M"
                              title={`QR tag for ${loc.room}`}
                            />
                          ) : (
                            <span style={{ fontSize: '9px', fontWeight: '700', color: '#64748b', padding: '4px' }}>NO TAG</span>
                          )}
                          <ZoomIn size={12} color="#001f9c" />
                        </div>
                        <span style={{ fontSize: '11px', fontWeight: '800', color: '#001f9c' }}>
                          {loc.qrCodeRef}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: '700', color: '#0f172a' }}>
                      <div>{loc.room}</div>
                      {loc.description && (
                        <div style={{ fontSize: '11.5px', fontWeight: '500', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                          <Briefcase size={11} color="#001f9c" />
                          <span>{loc.description}</span>
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px', color: '#334155' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Building2 size={13} color="#f59e0b" />
                        <span>{loc.building}</span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px', color: '#64748b' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <MapPin size={13} color="#3b82f6" />
                        <span>{loc.floor}</span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <code style={{ background: 'var(--bg-muted)', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px', color: '#0f172a' }}>
                        {loc.qrCodeRef}
                      </code>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          title="Print this QR sticker"
                          onClick={() => handlePrintSingle(loc)}
                        >
                          <Printer size={13} /> Print
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          title="Copy QR Tag"
                          onClick={() => handleCopyTag(loc.qrCodeRef)}
                        >
                          {copiedTag === loc.qrCodeRef ? <Check size={13} color="currentColor" /> : <Copy size={13} />}
                          {copiedTag === loc.qrCodeRef ? 'Copied' : 'Copy'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          title="Edit Building/Room"
                          onClick={() => handleOpenEdit(loc)}
                        >
                          <Edit2 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          title="Delete Location"
                          onClick={() => setDeletingLoc(loc)}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Cards or Sticker Sheet Grid View */
        <div style={{
          display: 'grid',
          gridTemplateColumns: labelFormat === 'sheet'
            ? 'repeat(auto-fill, minmax(min(270px, 100%), 1fr))'
            : 'repeat(auto-fill, minmax(min(330px, 100%), 1fr))',
          gap: labelFormat === 'sheet' ? '12px' : '18px'
        }}>
          {pagedLocations.map(loc => {
            const isSelected = selectedTags.has(loc.qrCodeRef);
            return (
              <div
                key={loc.id || loc.qrCodeRef}
                className="content-card"
                style={{
                  padding: labelFormat === 'sheet' ? '16px' : '20px',
                  border: isSelected ? '2px solid #001f9c' : '1.5px solid #cbd5e1',
                  borderRadius: '12px',
                  background: isSelected ? '#f8faff' : '#ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 2px 5px rgba(0,0,0,0.04)',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'all 0.15s ease'
                }}
              >
                {/* Card Selection Strip */}
                <div style={{
                  borderBottom: '1px solid #e2e8f0',
                  margin: labelFormat === 'sheet' ? '-16px -16px 12px -16px' : '-20px -20px 14px -20px',
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '11.5px',
                  fontWeight: '700',
                  color: '#475569',
                  background: 'var(--bg-sunken)'
                }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '7px', cursor: 'pointer', margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectTag(loc.qrCodeRef)}
                      style={{ cursor: 'pointer' }}
                      title="Select for print"
                    />
                    <span>{loc.building}</span>
                  </label>
                  <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '600' }}>
                    {loc.floor}
                  </span>
                </div>

                {/* Main Content with QR simulation */}
                <div style={{ display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '12px' }}>
                  <div style={{
                    background: 'var(--bg-sunken)',
                    border: '1.5px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <div
                      onClick={() => handleOpenZoom(loc)}
                      title="Click to view & zoom QR code"
                      style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                    >
                      {loc.qrCodeRef ? (
                        <RealQrCode
                          value={getSystemQrUrl(loc.qrCodeRef)}
                          size={labelFormat === 'sheet' ? 52 : 64}
                          margin={1}
                          level="M"
                          title={`QR tag for ${loc.room}`}
                        />
                      ) : (
                        <span style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', padding: '12px 6px' }}>
                          NO TAG
                        </span>
                      )}
                      <span style={{ fontSize: '8.5px', fontWeight: '800', color: '#001f9c', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '2px' }}>
                        <ZoomIn size={9} /> VIEW
                      </span>
                    </div>
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: labelFormat === 'sheet' ? '13.5px' : '15px',
                      fontWeight: '800',
                      color: '#0f172a',
                      lineHeight: 1.3,
                      marginBottom: '4px'
                    }}>
                      {loc.room}
                    </div>
                    <div style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Building2 size={13} color="#f59e0b" style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {loc.building}
                      </span>
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={12} color="#3b82f6" style={{ flexShrink: 0 }} />
                      <span>{loc.floor}</span>
                    </div>
                    {loc.description && (
                      <div style={{ fontSize: '11px', color: '#001f9c', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: '600' }}>
                        <Briefcase size={11} color="#001f9c" style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{loc.description}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer Asset Tag & Admin Actions */}
                <div style={{
                  borderTop: '1px dashed #cbd5e1',
                  paddingTop: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '11px',
                  color: '#64748b'
                }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <Tag size={12} color="#001f9c" /> Tag: <strong style={{ color: '#001f9c' }}>{loc.qrCodeRef}</strong>
                  </span>

                  {/* Admin Quick Buttons */}
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <button
                      type="button"
                      title="View & Zoom QR Code"
                      onClick={() => handleOpenZoom(loc)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '3px', color: '#001f9c' }}
                    >
                      <ZoomIn size={13} />
                    </button>
                    <button
                      type="button"
                      title="Print this QR sticker"
                      onClick={() => handlePrintSingle(loc)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '3px', color: '#0369a1' }}
                    >
                      <Printer size={13} />
                    </button>
                    <button
                      type="button"
                      title="Copy QR Tag"
                      onClick={() => handleCopyTag(loc.qrCodeRef)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '3px', color: '#64748b' }}
                    >
                      {copiedTag === loc.qrCodeRef ? <Check size={13} color="currentColor" /> : <Copy size={13} />}
                    </button>
                    <button
                      type="button"
                      title="Edit Room / Building"
                      onClick={() => handleOpenEdit(loc)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '3px', color: '#1d4ed8' }}
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      type="button"
                      title="Delete Location"
                      onClick={() => setDeletingLoc(loc)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '3px', color: '#dc2626' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filteredLocations.length > 0 && (
        <div style={{ marginTop: '18px' }}>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            total={filteredLocations.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            itemLabel="locations"
          />
        </div>
      )}

      {/* MODAL: Register / Edit Campus Building & Room */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingLoc ? "Edit Registered Building & Room" : "Register Building & Generate QR"}
        maxWidth="540px"
      >
        <form onSubmit={handleSubmitLocation}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {formError && (
              <div style={{ padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#b91c1c', fontSize: '13px' }}>
                {formError}
              </div>
            )}

            {/* 1. Building */}
            <div>
              <label className="form-label" style={{ fontWeight: '700', fontSize: '12.5px', marginBottom: '4px', display: 'block' }}>
                Building *
              </label>
              <input
                type="text"
                list="campus-buildings-datalist"
                className="form-input"
                placeholder="Pick existing or type a new building (e.g. Technology Building)"
                value={formData.building}
                onChange={(e) => setFormData(prev => ({ ...prev, building: capitalizeWords(e.target.value) }))}
                required
              />
              <datalist id="campus-buildings-datalist">
                {uniqueBuildings.map((bName) => (
                  <option key={bName} value={bName} />
                ))}
              </datalist>
            </div>

            {/* 2. Floor Level */}
            <div>
              <label className="form-label" style={{ fontWeight: '700', fontSize: '12.5px', marginBottom: '4px', display: 'block' }}>
                Floor Level *
              </label>
              <select
                className="form-select"
                value={formData.floor}
                onChange={(e) => setFormData(prev => ({ ...prev, floor: e.target.value }))}
              >
                {FLOOR_OPTIONS.map((flr) => (
                  <option key={flr} value={flr}>{flr}</option>
                ))}
              </select>
            </div>

            {/* 3. Office / Department (Optional) */}
            <div>
              <label className="form-label" style={{ fontWeight: '700', fontSize: '12.5px', marginBottom: '4px', display: 'block' }}>
                Office / Department <span style={{ fontWeight: '500', color: 'var(--text-muted)' }}>(Optional)</span>
              </label>
              <select
                className="form-select"
                value={formData.officeSelection}
                onChange={(e) => setFormData(prev => ({ ...prev, officeSelection: e.target.value }))}
              >
                <option value="">None / General Campus Room</option>
                {activeOffices.map((officeName) => (
                  <option key={officeName} value={officeName}>{officeName}</option>
                ))}
                <option value="__custom__">+ Type Custom Office Name...</option>
              </select>
              {formData.officeSelection === '__custom__' && (
                <input
                  type="text"
                  className="form-input"
                  style={{ marginTop: '8px' }}
                  placeholder="e.g. Registrar Office, Dean's Office"
                  value={formData.customOffice}
                  onChange={(e) => setFormData(prev => ({ ...prev, customOffice: capitalizeWords(e.target.value) }))}
                />
              )}
            </div>

            {/* 4. Rooms (single or multiple comma-separated / Enter chips) */}
            <div>
              <label className="form-label" style={{ fontWeight: '700', fontSize: '12.5px', marginBottom: '4px', display: 'block' }}>
                {editingLoc ? 'Room / Facility Name *' : 'Rooms'}
              </label>

              {!editingLoc && formData.roomChips.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                  {formData.roomChips.map((chip) => (
                    <span
                      key={chip}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 10px',
                        borderRadius: '99px',
                        background: '#eff6ff',
                        color: '#001f9c',
                        border: '1px solid #bfdbfe',
                        fontSize: '12px',
                        fontWeight: '700'
                      }}
                    >
                      <span>{chip}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRoomChip(chip)}
                        aria-label={`Remove ${chip}`}
                        style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', color: '#1d4ed8', display: 'flex' }}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <input
                type="text"
                className="form-input"
                placeholder={editingLoc ? 'e.g. Room 302 Electronics Lab' : 'e.g. Room 101, Room 102 (press Enter or comma to add multiple)'}
                value={formData.roomInput}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!editingLoc && val.includes(',')) {
                    const parts = val.split(',');
                    const completed = parts.slice(0, -1).join(',');
                    const trailing = parts[parts.length - 1];
                    handleAddRoomChips(completed);
                    setFormData(prev => ({ ...prev, roomInput: trailing }));
                  } else {
                    setFormData(prev => ({ ...prev, roomInput: val }));
                  }
                }}
                onKeyDown={(e) => {
                  if (!editingLoc && e.key === 'Enter' && formData.roomInput.trim()) {
                    e.preventDefault();
                    handleAddRoomChips(formData.roomInput);
                  }
                }}
                required={Boolean(editingLoc)}
              />
              {!editingLoc && (
                <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '5px', marginBottom: 0 }}>
                  QR tags are generated automatically when you click <strong>Generate QR</strong>. Leave Rooms blank if registering the Office itself.
                </p>
              )}
            </div>

            {/* Modal Actions */}
            <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
              >
                {editingLoc
                  ? 'Save Changes'
                  : queuedRooms.length > 1
                    ? `Generate ${queuedRooms.length} QR Codes`
                    : 'Generate QR'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* MODAL: Instant "QR Code Ready" Pop-Up */}
      <Modal
        isOpen={generatedLocs.length > 0}
        onClose={() => setGeneratedLocs([])}
        title={generatedLocs.length > 1 ? `${generatedLocs.length} QR Codes Generated` : 'QR Code Ready'}
        maxWidth={generatedLocs.length > 1 ? '680px' : '460px'}
      >
        {generatedLocs.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: generatedLocs.length > 1 ? 'repeat(auto-fit, minmax(240px, 1fr))' : '1fr',
              gap: '14px',
              maxHeight: '55vh',
              overflowY: 'auto',
              padding: '2px'
            }}>
              {generatedLocs.map((loc) => (
                <div
                  key={loc.qrCodeRef || loc.id}
                  style={{
                    border: '2px solid #001f9c',
                    borderRadius: '14px',
                    padding: '16px',
                    background: 'var(--bg-card)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '10px',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ background: '#ffffff', padding: '8px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                    <RealQrCode
                      value={getSystemQrUrl(loc.qrCodeRef)}
                      size={generatedLocs.length > 1 ? 132 : 176}
                      margin={2}
                      level="H"
                      title={`QR Code - ${loc.room}`}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-primary)' }}>{loc.room}</div>
                    {loc.description && (
                      <div style={{ fontSize: '12px', color: '#001f9c', fontWeight: '700', marginTop: '2px' }}>
                        {loc.description}
                      </div>
                    )}
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {loc.building} · {loc.floor}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <code style={{
                      fontSize: '11.5px',
                      fontWeight: '800',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: '#eff6ff',
                      color: '#001f9c',
                      border: '1px solid #bfdbfe'
                    }}>
                      {loc.qrCodeRef}
                    </code>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => handleCopyTag(loc.qrCodeRef)}
                      title="Copy QR Tag"
                      style={{ padding: '4px 7px' }}
                    >
                      {copiedTag === loc.qrCodeRef ? <Check size={13} color="currentColor" /> : <Copy size={13} />}
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', width: '100%' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => handlePrintSingle(loc)}
                      style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                    >
                      <Printer size={13} /> Print
                    </button>
                  </div>
                  {setPendingScannedLocation && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => {
                        setGeneratedLocs([]);
                        setPendingScannedLocation(loc);
                      }}
                      style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                    >
                      <span>Create Request with This QR</span>
                      <ArrowRight size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const last = generatedLocs[0];
                  setGeneratedLocs([]);
                  handleOpenRegister(last?.building, last?.floor);
                }}
              >
                <Plus size={14} style={{ marginRight: '5px' }} /> Register Another
              </button>

              <div style={{ display: 'flex', gap: '8px' }}>
                {generatedLocs.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setSinglePrintLoc(null);
                      setBatchPrintLocs(generatedLocs);
                      printDocument({
                        title: `ISAT U PDAS — QR Door Labels (${generatedLocs.length})`,
                        filename: `ISATU-PDAS-QR-Labels_${generatedLocs.length}.pdf`,
                      });
                    }}
                  >
                    <Printer size={14} style={{ marginRight: '5px' }} /> Print All ({generatedLocs.length})
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setGeneratedLocs([])}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: QR Zoom / View & Print Preview */}
      <Modal
        isOpen={!!zoomedLoc}
        onClose={() => setZoomedLoc(null)}
        title="QR Code Preview"
        maxWidth="480px"
      >
        {zoomedLoc && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '18px' }}>
            {/* Location Info */}
            <div style={{ width: '100%', background: 'var(--bg-sunken)', borderRadius: '10px', padding: '12px 16px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '15px', fontWeight: '800', color: '#0f172a', marginBottom: '4px' }}>{zoomedLoc.room}</div>
              <div style={{ fontSize: '12.5px', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Building2 size={13} color="#f59e0b" />
                {zoomedLoc.building}
              </div>
              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MapPin size={12} color="#3b82f6" />
                {zoomedLoc.floor}
              </div>
              <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Tag size={12} color="#001f9c" />
                <code style={{ fontSize: '12px', background: '#eff6ff', color: '#001f9c', padding: '2px 8px', borderRadius: '5px', fontWeight: '700' }}>
                  {zoomedLoc.qrCodeRef}
                </code>
              </div>
            </div>

            {/* QR Code Display */}
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <div
                style={{
                  border: '3px solid #001f9c',
                  borderRadius: '16px',
                  padding: '16px',
                  background: '#ffffff',
                  boxShadow: '0 8px 32px rgba(0,31,156,0.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  transform: `scale(${zoomLevel})`,
                  transformOrigin: 'top center',
                  transition: 'transform 0.18s ease'
                }}
              >
                {zoomedLoc.qrCodeRef ? (
                  <RealQrCode
                    value={getSystemQrUrl(zoomedLoc.qrCodeRef)}
                    size={220}
                    margin={2}
                    level="H"
                    title={`QR Code - ${zoomedLoc.room}`}
                  />
                ) : (
                  <div style={{ width: 220, height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-sunken)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                    No QR tag configured
                  </div>
                )}
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '10px', fontWeight: '800', color: '#64748b', letterSpacing: '0.08em' }}>ISAT U DUMANGAS CAMPUS</div>
                  <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#0f172a', marginTop: '2px' }}>{zoomedLoc.room}</div>
                  <div style={{ fontSize: '9.5px', color: '#64748b' }}>{zoomedLoc.building} · {zoomedLoc.floor}</div>
                  <div style={{ fontSize: '9px', fontWeight: '800', color: '#001f9c', marginTop: '3px', letterSpacing: '0.1em' }}>{zoomedLoc.qrCodeRef}</div>
                </div>
              </div>
            </div>

            {/* Zoom Controls */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', background: 'var(--bg-sunken)', padding: '8px 14px', borderRadius: '99px', border: '1px solid #e2e8f0' }}>
              <button
                type="button"
                onClick={() => setZoomLevel(z => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                disabled={zoomLevel <= 0.5}
                style={{ border: 'none', background: 'transparent', cursor: zoomLevel <= 0.5 ? 'not-allowed' : 'pointer', padding: '4px', opacity: zoomLevel <= 0.5 ? 0.4 : 1 }}
                title="Zoom Out"
              >
                <ZoomOut size={18} color="#334155" />
              </button>
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a', minWidth: '44px', textAlign: 'center' }}>
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoomLevel(z => Math.min(2, +(z + 0.25).toFixed(2)))}
                disabled={zoomLevel >= 2}
                style={{ border: 'none', background: 'transparent', cursor: zoomLevel >= 2 ? 'not-allowed' : 'pointer', padding: '4px', opacity: zoomLevel >= 2 ? 0.4 : 1 }}
                title="Zoom In"
              >
                <ZoomIn size={18} color="#334155" />
              </button>
              <div style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 4px' }} />
              <button
                type="button"
                onClick={() => setZoomLevel(1)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px', color: '#64748b' }}
                title="Reset Zoom"
              >
                <RotateCcw size={15} />
              </button>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '10px', width: '100%', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handlePrintSingle(zoomedLoc)}
                style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}
              >
                <Printer size={15} /> Print
              </button>
            </div>

            {setPendingScannedLocation && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = zoomedLoc;
                  setZoomedLoc(null);
                  setPendingScannedLocation(target);
                }}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}
              >
                <span>Create Request with This QR</span>
                <ArrowRight size={15} />
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setZoomedLoc(null)}
              style={{ width: '100%' }}
            >
              Close
            </button>
          </div>
        )}
      </Modal>

      {/* MODAL: Delete Confirmation */}
      <Modal
        isOpen={!!deletingLoc}
        onClose={() => setDeletingLoc(null)}
        title="Remove Room / Building?"
        maxWidth="460px"
      >
        <div>
          <p style={{ fontSize: '13px', color: '#475569', marginBottom: '14px' }}>
            Are you sure you want to remove <strong>{deletingLoc?.room}</strong> ({deletingLoc?.building}) from the campus QR database?
          </p>
          <div style={{ background: '#fef2f2', border: '1px solid #fee2e2', borderRadius: '8px', padding: '10px 14px', fontSize: '12px', color: '#b91c1c', marginBottom: '16px' }}>
            QR Code tag <code>{deletingLoc?.qrCodeRef}</code> will no longer appear in automated location presets.
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeletingLoc(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleConfirmDelete}
            >
              Delete Location
            </button>
          </div>
        </div>
      </Modal>

      {/* Print jobs (single tag or the whole selected/filtered batch) are
          rendered into a body-level portal so the app chrome never prints. */}
      <PrintPortal active={Boolean(singlePrintLoc) || batchPrintLocs.length > 0}>
        <QrLabelPrintSheet
          locations={singlePrintLoc ? [singlePrintLoc] : batchPrintLocs}
        />
      </PrintPortal>
    </div >
  );
};
