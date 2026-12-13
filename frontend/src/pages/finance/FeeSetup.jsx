import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, Save, Layers, CheckCircle2, Edit3, Trash2, Lock, ChevronDown,
    RefreshCw, ShieldCheck, Plus, Copy, FileSpreadsheet, Upload, Download,
    X, Search, Sparkles, Clock, Zap, AlertTriangle, Loader2, Check
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../../api';
import { motion, AnimatePresence } from 'framer-motion';

const ALL_CLASSES = [
    'Nursery', 'LKG', 'UKG',
    'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5',
    'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10',
    'Class 11', 'Class 12'
];

const STANDARD_CATEGORIES = [
    { key: 'tuitionFees', label: 'Tuition Fees', desc: 'Main academic fee (monthly)', defaultCycle: 'monthly' },
    { key: 'admissionFees', label: 'Admission Fees', desc: 'One-time fee at joining', defaultCycle: 'one-time' },
    { key: 'registrationFees', label: 'Registration Fees', desc: 'Paid while applying admission', defaultCycle: 'one-time' },
    { key: 'annualCharges', label: 'Annual Charges', desc: 'Yearly maintenance & campus fee', defaultCycle: 'one-time' },
    { key: 'examinationFees', label: 'Examination Fees', desc: 'Charged during exams', defaultCycle: 'one-time' },
    { key: 'smartClassFees', label: 'Smart Class Fees', desc: 'Digital / smart board learning', defaultCycle: 'monthly' },
    { key: 'laboratoryFees', label: 'Laboratory Fees', desc: 'Science / Computer labs', defaultCycle: 'monthly' },
    { key: 'libraryFees', label: 'Library Fees', desc: 'Library & reading resources', defaultCycle: 'monthly' },
    { key: 'activityFees', label: 'Activity Fees', desc: 'Sports, clubs & co-curricular', defaultCycle: 'monthly' },
    { key: 'developmentFees', label: 'Development Fees', desc: 'Infrastructure development', defaultCycle: 'one-time' },
    { key: 'securityFees', label: 'Security Fees', desc: 'Refundable deposit', defaultCycle: 'one-time' },
    { key: 'uniformFees', label: 'Uniform Fees', desc: 'School uniform set', defaultCycle: 'one-time' },
    { key: 'booksStationeryFees', label: 'Books & Stationery', desc: 'Books & study material', defaultCycle: 'one-time' },
    { key: 'idCardFees', label: 'ID Card Fees', desc: 'Student identification card', defaultCycle: 'one-time' },
    { key: 'lateFees', label: 'Late Fees / Fine', desc: 'Delayed payment charge', defaultCycle: 'one-time' },
    { key: 'readmissionFees', label: 'Re-Admission Fees', desc: 'Rejoining student charge', defaultCycle: 'one-time' },
    { key: 'miscellaneousCharges', label: 'Miscellaneous Charges', desc: 'Extra trips, events, etc.', defaultCycle: 'one-time' }
];

const STANDARD_KEY_SET = new Set(STANDARD_CATEGORIES.map((c) => c.key));

const buildInitialFees = () =>
    STANDARD_CATEGORIES.reduce((acc, cat) => {
        acc[cat.key] = {
            amount: 0,
            isNone: false,
            billingCycle: cat.defaultCycle,
            label: cat.label,
            desc: cat.desc,
            isCustom: false
        };
        return acc;
    }, {});

const toCamelKey = (label) => {
    const words = String(label || '')
        .replace(/[^a-zA-Z0-9\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (words.length === 0) return `customFee${Date.now()}`;
    return words
        .map((w, idx) =>
            idx === 0
                ? w.toLowerCase()
                : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
        )
        .join('');
};

const humanizeKey = (key) =>
    String(key || '')
        .replace(/([A-Z])/g, ' $1')
        .replace(/^./, (c) => c.toUpperCase())
        .trim();

const normalizeFeesObject = (incoming = {}) => {
    const base = buildInitialFees();
    Object.entries(incoming || {}).forEach(([key, val]) => {
        if (!val || typeof val !== 'object') return;
        const std = STANDARD_CATEGORIES.find((c) => c.key === key);
        const amount = Number(val.amount) || 0;
        const isNone = Boolean(val.isNone);
        const billingCycle = val.billingCycle === 'monthly' ? 'monthly' : 'one-time';

        base[key] = {
            amount: isNone ? 0 : amount,
            isNone,
            billingCycle,
            label: val.label || std?.label || humanizeKey(key),
            desc: val.desc || std?.desc || 'Custom school fee component',
            isCustom: std ? false : true
        };
    });
    return base;
};

const normalizeClassName = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    const lower = s.toLowerCase().replace(/\s+/g, '');
    if (lower === 'nursery' || lower === 'nur') return 'Nursery';
    if (lower === 'lkg') return 'LKG';
    if (lower === 'ukg') return 'UKG';
    const numMatch = s.match(/\d+/);
    if (numMatch) {
        const n = parseInt(numMatch[0], 10);
        if (n >= 1 && n <= 12) return `Class ${n}`;
    }
    const exact = ALL_CLASSES.find((c) => c.toLowerCase() === s.toLowerCase());
    return exact || '';
};

const parseCsvRows = (text) => {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        const next = clean[i + 1];
        if (inQuotes) {
            if (ch === '"' && next === '"') {
                cell += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                cell += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                row.push(cell.trim());
                cell = '';
            } else if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && next === '\n') i++;
                row.push(cell.trim());
                if (row.some((c) => c !== '')) rows.push(row);
                row = [];
                cell = '';
            } else {
                cell += ch;
            }
        }
    }
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
};

const formatMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

const FeeSetup = () => {
    const navigate = useNavigate();
    const fileInputRef = useRef(null);
    const copyRef = useRef(null);

    const currentUser = JSON.parse(localStorage.getItem('user')) || {};
    const isAdmin = ['admin', 'superadmin'].includes(currentUser.role);
    const isInAdminLayout = currentUser.role === 'admin';

    const [configuredList, setConfiguredList] = useState([]);
    const [selectedClass, setSelectedClass] = useState('Class 1');
    const [feeData, setFeeData] = useState(buildInitialFees());
    const [isEditMode, setIsEditMode] = useState(true);

    const [loadingList, setLoadingList] = useState(true);
    const [loadingStructure, setLoadingStructure] = useState(false);
    const [saving, setSaving] = useState(false);
    const [exportingCsv, setExportingCsv] = useState(false);

    // Search & filter inside fee editor
    const [fieldSearch, setFieldSearch] = useState('');
    const [fieldFilter, setFieldFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'MONTHLY' | 'ONETIME' | 'CUSTOM'

    // Dropdowns & Modals
    const [isMobileClassOpen, setIsMobileClassOpen] = useState(false);
    const [isCopyMenuOpen, setIsCopyMenuOpen] = useState(false);

    // Add Custom Field Modal
    const [showCustomModal, setShowCustomModal] = useState(false);
    const [customFieldName, setCustomFieldName] = useState('');
    const [customFieldDesc, setCustomFieldDesc] = useState('');
    const [customFieldAmount, setCustomFieldAmount] = useState('');
    const [customFieldCycle, setCustomFieldCycle] = useState('monthly');

    // Apply to Multiple Classes Modal
    const [showBulkModal, setShowBulkModal] = useState(false);
    const [bulkTargets, setBulkTargets] = useState([]);
    const [bulkSaving, setBulkSaving] = useState(false);

    // CSV Import Preview Modal
    const [csvPreviewRows, setCsvPreviewRows] = useState(null);
    const [csvImporting, setCsvImporting] = useState(false);

    // Toast
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const triggerToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3500);
    };

    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    useEffect(() => {
        const handleOutside = (e) => {
            if (copyRef.current && !copyRef.current.contains(e.target)) {
                setIsCopyMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const configuredSet = useMemo(
        () => new Set((configuredList || []).map((item) => item.className)),
        [configuredList]
    );

    const fetchConfiguredList = async () => {
        try {
            setLoadingList(true);
            const { data } = await API.get('/fees/structure/list/all');
            setConfiguredList(data || []);
        } catch (err) {
            console.error('List fetch error', err);
        } finally {
            setLoadingList(false);
        }
    };

    const loadClassStructure = async (cls, forceEdit = null) => {
        if (!cls) return;
        setSelectedClass(cls);
        setIsMobileClassOpen(false);
        setLoadingStructure(true);
        try {
            const { data } = await API.get(`/fees/structure/${encodeURIComponent(cls)}`);
            if (data && !data.notFound && data.fees) {
                setFeeData(normalizeFeesObject(data.fees));
                setIsEditMode(forceEdit !== null ? forceEdit : false);
            } else {
                setFeeData(buildInitialFees());
                setIsEditMode(true);
            }
        } catch (err) {
            console.error('Fetch structure error', err);
            setFeeData(buildInitialFees());
            setIsEditMode(true);
        } finally {
            setLoadingStructure(false);
        }
    };

    useEffect(() => {
        const init = async () => {
            await fetchConfiguredList();
            await loadClassStructure('Class 1');
        };
        init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Live Totals for Selected Class
    const { monthlyTotal, oneTimeTotal, activeCount, customCount, orderedEntries } = useMemo(() => {
        let mTotal = 0;
        let oTotal = 0;
        let actCount = 0;
        let custCount = 0;

        const stdEntries = STANDARD_CATEGORIES.map((cat) => [
            cat.key,
            feeData[cat.key] || {
                amount: 0,
                isNone: false,
                billingCycle: cat.defaultCycle,
                label: cat.label,
                desc: cat.desc,
                isCustom: false
            }
        ]);

        const customEntries = Object.entries(feeData)
            .filter(([k]) => !STANDARD_KEY_SET.has(k))
            .map(([k, v]) => [k, { ...v, isCustom: true }]);

        const allEntries = [...customEntries, ...stdEntries];

        allEntries.forEach(([, item]) => {
            if (item.isCustom) custCount++;
            if (!item.isNone && Number(item.amount) > 0) {
                actCount++;
                if (item.billingCycle === 'monthly') mTotal += Number(item.amount) || 0;
                else oTotal += Number(item.amount) || 0;
            }
        });

        return {
            monthlyTotal: mTotal,
            oneTimeTotal: oTotal,
            activeCount: actCount,
            customCount: custCount,
            orderedEntries: allEntries
        };
    }, [feeData]);

    const filteredEntries = useMemo(() => {
        const q = fieldSearch.trim().toLowerCase();
        return orderedEntries.filter(([key, item]) => {
            if (fieldFilter === 'ACTIVE' && (item.isNone || (Number(item.amount) || 0) <= 0)) return false;
            if (fieldFilter === 'MONTHLY' && item.billingCycle !== 'monthly') return false;
            if (fieldFilter === 'ONETIME' && item.billingCycle !== 'one-time') return false;
            if (fieldFilter === 'CUSTOM' && !item.isCustom) return false;
            if (q) {
                const match =
                    String(item.label || '').toLowerCase().includes(q) ||
                    String(item.desc || '').toLowerCase().includes(q) ||
                    key.toLowerCase().includes(q);
                if (!match) return false;
            }
            return true;
        });
    }, [orderedEntries, fieldSearch, fieldFilter]);

    // Update a single field inside feeData
    const updateField = (key, patch) => {
        setFeeData((prev) => ({
            ...prev,
            [key]: { ...prev[key], ...patch }
        }));
    };

    // Add Custom Fee Component
    const handleAddCustomField = (e) => {
        e.preventDefault();
        const cleanLabel = customFieldName.trim();
        if (!cleanLabel) return triggerToast('Enter a fee name first!', 'error');

        let key = toCamelKey(cleanLabel);
        if (feeData[key]) {
            key = `${key}${Math.floor(10 + Math.random() * 89)}`;
        }

        const amt = Math.max(0, Number(customFieldAmount) || 0);
        setFeeData((prev) => ({
            ...prev,
            [key]: {
                amount: amt,
                isNone: false,
                billingCycle: customFieldCycle,
                label: cleanLabel,
                desc: customFieldDesc.trim() || 'Custom school fee component',
                isCustom: true
            }
        }));

        setIsEditMode(true);
        setShowCustomModal(false);
        setCustomFieldName('');
        setCustomFieldDesc('');
        setCustomFieldAmount('');
        setCustomFieldCycle('monthly');
        triggerToast(`Added "${cleanLabel}" — click Save to lock it!`);
    };

    const handleDeleteCustomField = (key, label) => {
        setFeeData((prev) => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
        });
        triggerToast(`Removed "${label}" (Click Save to update)`);
    };

    // Copy structure from another already-configured class into current class
    const handleCopyFromClass = async (sourceClass) => {
        setIsCopyMenuOpen(false);
        try {
            setLoadingStructure(true);
            const { data } = await API.get(`/fees/structure/${encodeURIComponent(sourceClass)}`);
            if (data && !data.notFound && data.fees) {
                setFeeData(normalizeFeesObject(data.fees));
                setIsEditMode(true);
                triggerToast(`Copied fee structure from ${sourceClass}! Edit or Save now.`);
            }
        } catch {
            triggerToast(`Could not copy from ${sourceClass}`, 'error');
        } finally {
            setLoadingStructure(false);
        }
    };

    // Save Single Class
    const handleSave = async () => {
        if (!selectedClass) return triggerToast('Select a class first!', 'error');
        setSaving(true);
        try {
            await API.post('/fees/structure/update', {
                className: selectedClass,
                fees: feeData
            });
            setIsEditMode(false);
            await fetchConfiguredList();
            triggerToast(`${selectedClass} fee structure saved & locked! ✅`);
        } catch (err) {
            triggerToast(err.response?.data?.message || 'Failed to save fee structure ❌', 'error');
        } finally {
            setSaving(false);
        }
    };

    // Bulk Apply Current Structure to Multiple Classes
    const openBulkApplyModal = () => {
        setBulkTargets([selectedClass]);
        setShowBulkModal(true);
    };

    const toggleBulkTarget = (cls) => {
        setBulkTargets((prev) =>
            prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
        );
    };

    const handleBulkApplySave = async () => {
        if (bulkTargets.length === 0) return triggerToast('Select at least one class!', 'error');
        setBulkSaving(true);
        try {
            for (const cls of bulkTargets) {
                await API.post('/fees/structure/update', {
                    className: cls,
                    fees: feeData
                });
            }
            setShowBulkModal(false);
            setIsEditMode(false);
            await fetchConfiguredList();
            triggerToast(`Applied same structure to ${bulkTargets.length} class(es)! ✅`);
        } catch {
            triggerToast('Some classes failed to save. Please retry.', 'error');
        } finally {
            setBulkSaving(false);
        }
    };

    // Download CSV Template (or Export All Configured Classes)
    const handleExportOrTemplateCsv = async (isTemplateOnly = false) => {
        setExportingCsv(true);
        try {
            const classMap = {};
            const extraCustomMeta = {};

            if (!isTemplateOnly && configuredList.length > 0) {
                const fetched = await Promise.all(
                    configuredList.map((item) =>
                        API.get(`/fees/structure/${encodeURIComponent(item.className)}`)
                            .then((res) => ({ className: item.className, fees: res.data?.fees || {} }))
                            .catch(() => null)
                    )
                );
                fetched.filter(Boolean).forEach((entry) => {
                    const norm = normalizeFeesObject(entry.fees);
                    classMap[entry.className] = norm;
                    Object.entries(norm).forEach(([k, v]) => {
                        if (!STANDARD_KEY_SET.has(k) && !extraCustomMeta[k]) {
                            extraCustomMeta[k] = { key: k, label: v.label || humanizeKey(k), defaultCycle: v.billingCycle };
                        }
                    });
                });
            } else {
                // Include any custom fields currently on screen in the template too
                Object.entries(feeData).forEach(([k, v]) => {
                    if (!STANDARD_KEY_SET.has(k)) {
                        extraCustomMeta[k] = { key: k, label: v.label || humanizeKey(k), defaultCycle: v.billingCycle };
                    }
                });
            }

            const columns = [...STANDARD_CATEGORIES, ...Object.values(extraCustomMeta)];
            const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

            const headerRow = [
                'Class',
                ...columns.map((c) => `${c.label} (${c.defaultCycle === 'monthly' ? 'Monthly' : 'One-Time'})`)
            ];

            const rows = [headerRow.map(escapeCell).join(',')];

            ALL_CLASSES.forEach((cls) => {
                const existing = classMap[cls];
                const vals = [
                    cls,
                    ...columns.map((c) => {
                        if (!existing) return 0;
                        const item = existing[c.key];
                        if (!item || item.isNone) return 0;
                        return Number(item.amount) || 0;
                    })
                ];
                rows.push(vals.map(escapeCell).join(','));
            });

            const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = isTemplateOnly ? 'EduFlowAI_FeeStructure_Template.csv' : 'EduFlowAI_All_Classes_FeeStructure.csv';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            triggerToast(isTemplateOnly ? 'CSV template downloaded!' : 'All classes fee chart exported!');
        } catch {
            triggerToast('Failed to export CSV.', 'error');
        } finally {
            setExportingCsv(false);
        }
    };

    // Handle CSV File Selection & Build Live Preview
    const handleCsvFileChange = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const rows = parseCsvRows(ev.target?.result || '');
                if (rows.length < 2) {
                    return triggerToast('CSV is empty or missing data rows.', 'error');
                }

                const headers = rows[0];
                const classColIdx = headers.findIndex((h) => h.toLowerCase().includes('class') || h.toLowerCase().includes('grade'));
                if (classColIdx === -1) {
                    return triggerToast('CSV must have a "Class" column (e.g. Class, Tuition Fees (Monthly), ...)', 'error');
                }

                // Map each header column to a standard or custom fee key
                const colDefs = headers.map((rawHeader, idx) => {
                    if (idx === classColIdx) return null;
                    const cycleMatch = rawHeader.match(/\((monthly|per\s*month|one[\s-]*time|yearly|annual)\)/i);
                    const detectedCycle = cycleMatch && /month/i.test(cycleMatch[1]) ? 'monthly' : null;
                    const cleanTitle = rawHeader.replace(/\([^)]*\)/g, '').trim();
                    if (!cleanTitle) return null;

                    const normTitle = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
                    const stdMatch = STANDARD_CATEGORIES.find((c) => {
                        const a = c.label.toLowerCase().replace(/[^a-z0-9]/g, '');
                        const b = c.key.toLowerCase();
                        return a === normTitle || b === normTitle || a.includes(normTitle) || normTitle.includes(a);
                    });

                    if (stdMatch) {
                        return {
                            idx,
                            key: stdMatch.key,
                            label: stdMatch.label,
                            desc: stdMatch.desc,
                            billingCycle: detectedCycle || stdMatch.defaultCycle,
                            isCustom: false
                        };
                    }

                    return {
                        idx,
                        key: toCamelKey(cleanTitle),
                        label: cleanTitle,
                        desc: 'Imported custom fee component',
                        billingCycle: detectedCycle || 'one-time',
                        isCustom: true
                    };
                }).filter(Boolean);

                const parsedClasses = [];
                for (let r = 1; r < rows.length; r++) {
                    const row = rows[r];
                    const clsName = normalizeClassName(row[classColIdx]);
                    if (!clsName) continue;

                    const feesObj = buildInitialFees();
                    let mSum = 0;
                    let oSum = 0;
                    let activeFields = 0;

                    colDefs.forEach((col) => {
                        const rawVal = String(row[col.idx] ?? '').replace(/[₹,\s]/g, '');
                        const num = Math.max(0, Number(rawVal) || 0);
                        const isNone = num <= 0;

                        feesObj[col.key] = {
                            amount: num,
                            isNone,
                            billingCycle: col.billingCycle,
                            label: col.label,
                            desc: col.desc,
                            isCustom: col.isCustom
                        };

                        if (!isNone) {
                            activeFields++;
                            if (col.billingCycle === 'monthly') mSum += num;
                            else oSum += num;
                        }
                    });

                    if (activeFields > 0) {
                        parsedClasses.push({
                            className: clsName,
                            fees: feesObj,
                            monthlyTotal: mSum,
                            oneTimeTotal: oSum,
                            activeFields
                        });
                    }
                }

                if (parsedClasses.length === 0) {
                    return triggerToast('No valid class rows with amounts > ₹0 found in CSV.', 'error');
                }

                setCsvPreviewRows(parsedClasses);
            } catch (err) {
                console.error(err);
                triggerToast('Could not read CSV file. Use the provided template.', 'error');
            }
        };
        reader.readAsText(file);
    };

    const confirmCsvImport = async () => {
        if (!csvPreviewRows?.length) return;
        setCsvImporting(true);
        try {
            for (const row of csvPreviewRows) {
                await API.post('/fees/structure/update', {
                    className: row.className,
                    fees: row.fees
                });
            }
            const count = csvPreviewRows.length;
            const firstImported = csvPreviewRows[0].className;
            setCsvPreviewRows(null);
            await fetchConfiguredList();
            await loadClassStructure(firstImported, false);
            triggerToast(`Imported fee structure for ${count} class(es) from CSV! ✅`);
        } catch {
            triggerToast('CSV import interrupted. Please try again.', 'error');
        } finally {
            setCsvImporting(false);
        }
    };

    return (
        <div
            className={`min-h-screen bg-[#F1F5F9] text-slate-800 pb-28 font-sans italic overflow-x-hidden ${!isInAdminLayout ? 'fixed inset-0 overflow-y-auto z-30' : ''}`}
        >
            {/* Hidden CSV File Input */}
            <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileChange}
                className="hidden"
            />

            {/* TOAST */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 24, opacity: 1 }}
                        exit={{ y: -80, opacity: 0 }}
                        className={`fixed top-0 left-1/2 -translate-x-1/2 z-[9999] px-7 py-4 rounded-full shadow-2xl font-black text-xs uppercase tracking-wider flex items-center gap-3 not-italic ${
                            toast.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                        }`}
                    >
                        {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                        {toast.message}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ================= FULL-WIDTH CURVED BLUE HEADER ================= */}
            <div className="bg-[#42A5F5] text-white px-6 md:px-10 pt-10 pb-24 rounded-b-[4rem] shadow-lg relative overflow-visible">
                <div className="absolute inset-0 bg-gradient-to-t from-blue-400 to-transparent pointer-events-none opacity-50 rounded-b-[4rem]" />

                <div className="w-full flex flex-wrap justify-between items-center gap-4 relative z-40">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white/20 rounded-2xl border border-white/30 text-white active:scale-90 transition-all hover:bg-white/30"
                    >
                        <ArrowLeft size={24} />
                    </button>

                    <div className="text-center flex-1 min-w-[220px]">
                        <h1 className="text-3xl md:text-5xl font-black italic tracking-tight capitalize">
                            Fee Structure Setup
                        </h1>
                        <p className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-100 mt-1.5 not-italic flex items-center justify-center gap-1.5">
                            <ShieldCheck size={13} />
                            {isAdmin ? 'Admin Blueprint Studio' : 'Finance Blueprint Studio'} • Custom Fields, Bulk Clone &amp; CSV Import
                        </p>
                    </div>

                    {/* Quick CSV Tools in Header */}
                    <div className="flex flex-wrap items-center gap-2 not-italic">
                        <button
                            type="button"
                            onClick={() => handleExportOrTemplateCsv(true)}
                            disabled={exportingCsv}
                            title="Download Blank CSV Template for Excel"
                            className="px-3.5 py-2.5 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                        >
                            <Download size={15} />
                            <span className="hidden sm:inline">Template</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            title="Import Multiple Classes from CSV"
                            className="px-3.5 py-2.5 bg-white text-[#1E6FD9] hover:bg-blue-50 rounded-2xl text-[11px] font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 transition-all active:scale-95"
                        >
                            <Upload size={15} />
                            <span>Import CSV</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => handleExportOrTemplateCsv(false)}
                            disabled={exportingCsv || configuredList.length === 0}
                            title="Export All Configured Classes to Excel CSV"
                            className="px-3.5 py-2.5 bg-white/20 hover:bg-white/30 disabled:opacity-40 border border-white/30 rounded-2xl text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                        >
                            <FileSpreadsheet size={15} />
                            <span className="hidden sm:inline">Export</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                fetchConfiguredList();
                                loadClassStructure(selectedClass);
                            }}
                            title="Refresh"
                            className="p-2.5 bg-white/20 hover:bg-white/30 border border-white/30 rounded-2xl text-white transition-all active:scale-90"
                        >
                            <RefreshCw size={18} className={loadingList || loadingStructure ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>
            </div>

            {/* ================= MAIN FULL-WIDTH CONTENT ================= */}
            <div className="w-full px-4 md:px-10 -mt-12 relative z-20 space-y-6 not-italic">

                {/* 4-CARD EXECUTIVE KPI STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Classes Configured</p>
                            <p className="text-2xl font-black text-slate-800 mt-1">
                                {configuredList.length} <span className="text-sm text-slate-400">/ {ALL_CLASSES.length}</span>
                            </p>
                            <p className="text-[11px] font-bold text-emerald-600 mt-0.5">Active School Blueprints</p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5]">
                            <Layers size={22} />
                        </div>
                    </div>

                    <div className="bg-white p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                {selectedClass} • Monthly
                            </p>
                            <p className="text-2xl font-black text-[#1E6FD9] mt-1">
                                {formatMoney(monthlyTotal)}<span className="text-xs font-bold text-slate-400">/mo</span>
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">Recurring every month</p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-blue-50 text-[#42A5F5]">
                            <Clock size={22} />
                        </div>
                    </div>

                    <div className="bg-white p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                {selectedClass} • One-Time
                            </p>
                            <p className="text-2xl font-black text-amber-600 mt-1">
                                {formatMoney(oneTimeTotal)}<span className="text-xs font-bold text-slate-400">/yr</span>
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">Annual / joining charges</p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-amber-50 text-amber-500">
                            <Zap size={22} />
                        </div>
                    </div>

                    <div className="bg-white p-5 rounded-[2rem] border border-slate-200/80 shadow-sm flex items-center justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                {selectedClass} • Yearly Estimate
                            </p>
                            <p className="text-2xl font-black text-emerald-600 mt-1">
                                {formatMoney(monthlyTotal * 12 + oneTimeTotal)}
                            </p>
                            <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                                {activeCount} active fee head{activeCount === 1 ? '' : 's'}
                            </p>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-600">
                            <Sparkles size={22} />
                        </div>
                    </div>
                </div>

                {/* MAIN 12-COLUMN WORKSPACE */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* LEFT SIDEBAR (3 COLS): 1-CLICK CLASS DIRECTORY */}
                    <div className="lg:col-span-3 lg:sticky lg:top-6">
                        {/* Mobile Class Dropdown */}
                        <div className="lg:hidden bg-white p-5 rounded-[2rem] border border-slate-200/80 shadow-sm">
                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1 mb-2 block">
                                Select Class to Configure
                            </label>
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setIsMobileClassOpen(!isMobileClassOpen)}
                                    className="w-full px-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-black text-slate-800 flex items-center justify-between"
                                >
                                    <span className="flex items-center gap-2">
                                        <span className={`w-2.5 h-2.5 rounded-full ${configuredSet.has(selectedClass) ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                                        {selectedClass}
                                    </span>
                                    <ChevronDown size={18} className={`text-[#42A5F5] transition-transform ${isMobileClassOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {isMobileClassOpen && (
                                    <div className="absolute left-0 right-0 mt-2 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-64 overflow-y-auto p-1.5 z-50">
                                        {ALL_CLASSES.map((cls) => {
                                            const isSet = configuredSet.has(cls);
                                            return (
                                                <button
                                                    key={cls}
                                                    type="button"
                                                    onClick={() => loadClassStructure(cls)}
                                                    className={`w-full px-4 py-3 rounded-xl text-left text-sm font-bold flex items-center justify-between ${
                                                        selectedClass === cls ? 'bg-blue-50 text-[#1E6FD9]' : 'text-slate-700 hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <span>{cls}</span>
                                                    <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${isSet ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400'}`}>
                                                        {isSet ? 'Set' : 'New'}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Desktop Sidebar Class List */}
                        <div className="hidden lg:block bg-white p-5 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-3">
                            <div className="flex items-center justify-between px-2 pb-2.5 border-b border-slate-100">
                                <h2 className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                                    <Layers size={14} className="text-[#42A5F5]" /> All Classes
                                </h2>
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-black">
                                    {configuredList.length} Set
                                </span>
                            </div>

                            <div className="space-y-1.5 max-h-[64vh] overflow-y-auto pr-1">
                                {ALL_CLASSES.map((cls) => {
                                    const active = selectedClass === cls;
                                    const isSet = configuredSet.has(cls);
                                    return (
                                        <button
                                            key={cls}
                                            type="button"
                                            onClick={() => loadClassStructure(cls)}
                                            className={`w-full px-3.5 py-3 rounded-2xl text-left text-sm font-black flex items-center justify-between transition-all active:scale-[0.98] ${
                                                active
                                                    ? 'bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white shadow-md shadow-blue-500/20'
                                                    : 'bg-slate-50 text-slate-700 hover:bg-blue-50/70 hover:text-[#1E6FD9]'
                                            }`}
                                        >
                                            <span className="flex items-center gap-2.5">
                                                <span className={`w-2 h-2 rounded-full ${
                                                    active
                                                        ? (isSet ? 'bg-emerald-300' : 'bg-white/50')
                                                        : (isSet ? 'bg-emerald-500' : 'bg-slate-300')
                                                }`} />
                                                {cls}
                                            </span>
                                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-lg ${
                                                active
                                                    ? 'bg-white/20 text-white'
                                                    : (isSet ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-200/70 text-slate-400')
                                            }`}>
                                                {isSet ? 'Saved' : 'Empty'}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* RIGHT WORKSPACE (9 COLS): POWER TOOLBAR + FEE EDITOR GRID */}
                    <div className="lg:col-span-9 space-y-5">

                        {/* CLASS HEADER & POWER ACTIONS BAR */}
                        <div className="bg-white p-5 md:p-6 rounded-[2.25rem] border border-slate-200/80 shadow-sm space-y-4">
                            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                                <div className="flex items-center gap-3.5">
                                    <div className={`p-3.5 rounded-2xl ${isEditMode ? 'bg-[#42A5F5] text-white' : 'bg-slate-900 text-white'}`}>
                                        {isEditMode ? <Edit3 size={22} /> : <Lock size={22} />}
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2.5 flex-wrap">
                                            <h2 className="text-2xl font-black text-slate-800 italic">
                                                {selectedClass}
                                            </h2>
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                                isEditMode
                                                    ? 'bg-blue-50 text-[#1E6FD9] border border-blue-200'
                                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            }`}>
                                                {isEditMode ? 'Editing Mode' : 'Saved & Locked'}
                                            </span>
                                        </div>
                                        <p className="text-xs font-semibold text-slate-400 mt-0.5">
                                            {isEditMode
                                                ? 'Modify amounts, switch Monthly/One-Time, or add your own custom fee fields'
                                                : 'Click Edit to modify, or Apply to Multiple Classes to clone this blueprint'}
                                        </p>
                                    </div>
                                </div>

                                {/* ACTION BUTTONS */}
                                <div className="flex flex-wrap items-center gap-2">
                                    {!isEditMode ? (
                                        <button
                                            type="button"
                                            onClick={() => setIsEditMode(true)}
                                            className="px-4 py-2.5 rounded-xl bg-[#42A5F5] hover:bg-blue-600 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                                        >
                                            <Edit3 size={14} /> Edit Class
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setShowCustomModal(true)}
                                            className="px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-600 hover:text-white border border-indigo-200 hover:border-indigo-600 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                        >
                                            <Plus size={15} /> Add Custom Field
                                        </button>
                                    )}

                                    {/* Copy From Another Configured Class */}
                                    {configuredList.length > 0 && (
                                        <div className="relative" ref={copyRef}>
                                            <button
                                                type="button"
                                                onClick={() => setIsCopyMenuOpen(!isCopyMenuOpen)}
                                                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                                            >
                                                <Copy size={14} /> Copy From <ChevronDown size={14} />
                                            </button>
                                            <AnimatePresence>
                                                {isCopyMenuOpen && (
                                                    <motion.div
                                                        initial={{ opacity: 0, y: -6 }}
                                                        animate={{ opacity: 1, y: 0 }}
                                                        exit={{ opacity: 0, y: -6 }}
                                                        className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-2xl border border-slate-200 p-1.5 max-h-60 overflow-y-auto z-50"
                                                    >
                                                        {configuredList
                                                            .filter((c) => c.className !== selectedClass)
                                                            .map((c) => (
                                                                <button
                                                                    key={c.className}
                                                                    type="button"
                                                                    onClick={() => handleCopyFromClass(c.className)}
                                                                    className="w-full px-3.5 py-2.5 text-left text-xs font-black text-slate-700 hover:bg-blue-50 hover:text-[#1E6FD9] rounded-xl transition-colors"
                                                                >
                                                                    {c.className}
                                                                </button>
                                                            ))}
                                                        {configuredList.filter((c) => c.className !== selectedClass).length === 0 && (
                                                            <p className="text-[11px] font-bold text-slate-400 text-center py-3">
                                                                No other class saved
                                                            </p>
                                                        )}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    )}

                                    {/* Apply Same Structure to Multiple Classes */}
                                    <button
                                        type="button"
                                        onClick={openBulkApplyModal}
                                        className="px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-500 text-emerald-700 hover:text-white border border-emerald-200 hover:border-emerald-500 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                                    >
                                        <Layers size={14} /> Apply to Multiple
                                    </button>
                                </div>
                            </div>

                            {/* SEARCH & FILTER PILLS */}
                            <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
                                <div className="relative flex-1">
                                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={fieldSearch}
                                        onChange={(e) => setFieldSearch(e.target.value)}
                                        placeholder="Filter fee heads (e.g. Tuition, Lab, Annual, Custom)..."
                                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div className="flex flex-wrap gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200/80">
                                    {[
                                        { id: 'ALL', label: `All (${orderedEntries.length})` },
                                        { id: 'ACTIVE', label: `Active (${activeCount})` },
                                        { id: 'MONTHLY', label: 'Monthly' },
                                        { id: 'ONETIME', label: 'One-Time' },
                                        ...(customCount > 0 ? [{ id: 'CUSTOM', label: `Custom (${customCount})` }] : [])
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setFieldFilter(tab.id)}
                                            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                                                fieldFilter === tab.id
                                                    ? 'bg-[#42A5F5] text-white shadow-sm'
                                                    : 'text-slate-500 hover:bg-white'
                                            }`}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* FEE HEADS 2-COLUMN COMPACT EDITOR GRID */}
                        {loadingStructure ? (
                            <div className="bg-white rounded-[2.25rem] py-20 border border-slate-200/80 flex flex-col items-center gap-3">
                                <Loader2 size={32} className="text-[#42A5F5] animate-spin" />
                                <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                                    Loading {selectedClass} Blueprint...
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {filteredEntries.map(([key, item]) => {
                                    const disabled = !isEditMode || item.isNone;
                                    const hasAmt = !item.isNone && (Number(item.amount) || 0) > 0;
                                    return (
                                        <div
                                            key={key}
                                            className={`p-5 rounded-[1.75rem] border transition-all space-y-4 ${
                                                item.isNone
                                                    ? 'bg-slate-50/70 border-slate-200/70 opacity-60'
                                                    : hasAmt
                                                        ? 'bg-white border-blue-200 shadow-sm hover:border-[#42A5F5]'
                                                        : 'bg-white border-slate-200/80 hover:border-blue-200'
                                            }`}
                                        >
                                            {/* Card Top Row */}
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <h4 className={`text-sm font-black truncate ${item.isNone ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
                                                            {item.label || humanizeKey(key)}
                                                        </h4>
                                                        {item.isCustom && (
                                                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-600 text-[9px] font-black uppercase">
                                                                Custom
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] font-semibold text-slate-400 truncate mt-0.5">
                                                        {item.desc || 'Fee component'}
                                                    </p>
                                                </div>

                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {item.isCustom && isEditMode && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteCustomField(key, item.label)}
                                                            title="Delete Custom Field"
                                                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-500 text-rose-500 hover:text-white transition-all"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    )}

                                                    {/* Active / N/A Toggle */}
                                                    <button
                                                        type="button"
                                                        disabled={!isEditMode}
                                                        onClick={() =>
                                                            updateField(key, {
                                                                isNone: !item.isNone,
                                                                amount: !item.isNone ? 0 : item.amount
                                                            })
                                                        }
                                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition-all disabled:cursor-not-allowed ${
                                                            item.isNone
                                                                ? 'bg-slate-200 text-slate-500 border-slate-300'
                                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        }`}
                                                    >
                                                        {item.isNone ? 'N/A' : 'Active'}
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Amount + Cycle Toggle Row */}
                                            <div className="flex items-center gap-2.5">
                                                <div className="relative flex-1">
                                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#42A5F5] font-black text-lg">
                                                        ₹
                                                    </span>
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        disabled={disabled}
                                                        value={item.amount === 0 ? '' : item.amount}
                                                        onChange={(e) => {
                                                            const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                                                            updateField(key, { amount: val });
                                                        }}
                                                        placeholder="0"
                                                        className="w-full pl-9 pr-3 py-3 rounded-xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#42A5F5] text-lg font-black text-slate-800 outline-none disabled:opacity-50 transition-all"
                                                    />
                                                </div>

                                                {/* 1-Tap Monthly vs One-Time Switch */}
                                                <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/80 shrink-0">
                                                    <button
                                                        type="button"
                                                        disabled={disabled}
                                                        onClick={() => updateField(key, { billingCycle: 'monthly' })}
                                                        className={`px-2.5 py-2 rounded-lg text-[10px] font-black uppercase transition-all ${
                                                            item.billingCycle === 'monthly'
                                                                ? 'bg-[#42A5F5] text-white shadow-sm'
                                                                : 'text-slate-500'
                                                        }`}
                                                    >
                                                        Monthly
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={disabled}
                                                        onClick={() => updateField(key, { billingCycle: 'one-time' })}
                                                        className={`px-2.5 py-2 rounded-lg text-[10px] font-black uppercase transition-all ${
                                                            item.billingCycle === 'one-time'
                                                                ? 'bg-amber-500 text-white shadow-sm'
                                                                : 'text-slate-500'
                                                        }`}
                                                    >
                                                        One-Time
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* STICKY BOTTOM SAVE BAR (ONLY IN EDIT MODE) */}
                        {isEditMode && !loadingStructure && (
                            <div className="sticky bottom-4 z-30 bg-slate-900 text-white p-4 sm:p-5 rounded-[2rem] shadow-2xl border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex flex-wrap items-center gap-4 text-xs">
                                    <div>
                                        <span className="text-[10px] font-black uppercase text-slate-400 block">Saving For</span>
                                        <span className="text-base font-black text-white">{selectedClass}</span>
                                    </div>
                                    <div className="h-8 w-[1px] bg-slate-700 hidden sm:block" />
                                    <div>
                                        <span className="text-[10px] font-black uppercase text-blue-300 block">Monthly</span>
                                        <span className="text-base font-black text-blue-300">{formatMoney(monthlyTotal)}/mo</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] font-black uppercase text-amber-300 block">One-Time</span>
                                        <span className="text-base font-black text-amber-300">{formatMoney(oneTimeTotal)}</span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2.5">
                                    <button
                                        type="button"
                                        onClick={openBulkApplyModal}
                                        disabled={saving}
                                        className="px-4 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white text-xs font-black uppercase tracking-wider transition-all"
                                    >
                                        Save to Multiple
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSave}
                                        disabled={saving}
                                        className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-widest shadow-lg flex items-center gap-2 active:scale-95 transition-all disabled:opacity-60"
                                    >
                                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                        {saving ? 'Saving...' : `Save ${selectedClass}`}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* ================= MODAL 1: ADD CUSTOM FEE FIELD ================= */}
            <AnimatePresence>
                {showCustomModal && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 not-italic">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowCustomModal(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.form
                            onSubmit={handleAddCustomField}
                            initial={{ scale: 0.94, opacity: 0, y: 16 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.94, opacity: 0, y: 16 }}
                            className="relative z-10 w-full max-w-md bg-white rounded-[2.25rem] p-7 shadow-2xl border border-slate-200 space-y-5"
                        >
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600">
                                        <Plus size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800">Add Custom Fee Field</h3>
                                        <p className="text-[11px] font-semibold text-slate-400">
                                            Auto-syncs to Student App &amp; Ledger totals
                                        </p>
                                    </div>
                                </div>
                                <button type="button" onClick={() => setShowCustomModal(false)} className="p-2 rounded-xl bg-slate-100 text-slate-500">
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="space-y-3.5">
                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">
                                        Fee Head Name *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        autoFocus
                                        placeholder="e.g. Robotics Lab, Computer Fee, Hostel"
                                        value={customFieldName}
                                        onChange={(e) => setCustomFieldName(e.target.value)}
                                        className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">
                                        Short Description (Optional)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Monthly practical lab maintenance"
                                        value={customFieldDesc}
                                        onChange={(e) => setCustomFieldDesc(e.target.value)}
                                        className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">
                                            Amount (₹)
                                        </label>
                                        <input
                                            type="number"
                                            min={0}
                                            placeholder="e.g. 500"
                                            value={customFieldAmount}
                                            onChange={(e) => setCustomFieldAmount(e.target.value)}
                                            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-black text-slate-800 outline-none focus:bg-white focus:border-[#42A5F5]"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-slate-400 ml-1 mb-1 block">
                                            Billing Cycle
                                        </label>
                                        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl">
                                            <button
                                                type="button"
                                                onClick={() => setCustomFieldCycle('monthly')}
                                                className={`py-2 rounded-xl text-[10px] font-black uppercase ${customFieldCycle === 'monthly' ? 'bg-[#42A5F5] text-white' : 'text-slate-500'}`}
                                            >
                                                Monthly
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setCustomFieldCycle('one-time')}
                                                className={`py-2 rounded-xl text-[10px] font-black uppercase ${customFieldCycle === 'one-time' ? 'bg-amber-500 text-white' : 'text-slate-500'}`}
                                            >
                                                One-Time
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="flex gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setShowCustomModal(false)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-600 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-[2] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white font-black uppercase text-xs tracking-wider shadow-lg"
                                >
                                    Add Field to {selectedClass}
                                </button>
                            </div>
                        </motion.form>
                    </div>
                )}
            </AnimatePresence>

            {/* ================= MODAL 2: APPLY SAME STRUCTURE TO MULTIPLE CLASSES ================= */}
            <AnimatePresence>
                {showBulkModal && (
                    <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 not-italic">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => !bulkSaving && setShowBulkModal(false)}
                            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 16 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.94, opacity: 0, y: 16 }}
                            className="relative z-10 w-full max-w-lg bg-white rounded-[2.25rem] p-7 shadow-2xl border border-slate-200 space-y-5"
                        >
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-xl font-black text-slate-800">Apply to Multiple Classes</h3>
                                    <p className="text-xs font-semibold text-slate-400">
                                        Save exact same fees ({formatMoney(monthlyTotal)}/mo • {formatMoney(oneTimeTotal)} one-time) to selected classes
                                    </p>
                                </div>
                                <button type="button" onClick={() => setShowBulkModal(false)} className="p-2 rounded-xl bg-slate-100 text-slate-500">
                                    <X size={16} />
                                </button>
                            </div>

                            {/* Quick Wing Presets */}
                            <div className="flex flex-wrap gap-2">
                                {[
                                    { label: 'Pre-Primary', list: ['Nursery', 'LKG', 'UKG'] },
                                    { label: 'Primary (1–5)', list: ['Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5'] },
                                    { label: 'Middle (6–8)', list: ['Class 6', 'Class 7', 'Class 8'] },
                                    { label: 'Senior (9–12)', list: ['Class 9', 'Class 10', 'Class 11', 'Class 12'] },
                                    { label: 'Select All', list: ALL_CLASSES }
                                ].map((preset) => (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() => setBulkTargets(preset.list)}
                                        className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-[#42A5F5] text-[#1E6FD9] hover:text-white text-[10px] font-black uppercase transition-all"
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>

                            {/* Class Checkbox Grid */}
                            <div className="grid grid-cols-3 gap-2 max-h-60 overflow-y-auto p-1">
                                {ALL_CLASSES.map((cls) => {
                                    const checked = bulkTargets.includes(cls);
                                    return (
                                        <button
                                            key={cls}
                                            type="button"
                                            onClick={() => toggleBulkTarget(cls)}
                                            className={`px-3 py-2.5 rounded-xl border text-xs font-black flex items-center justify-between transition-all ${
                                                checked
                                                    ? 'bg-[#42A5F5] text-white border-[#42A5F5]'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#42A5F5]'
                                            }`}
                                        >
                                            <span>{cls}</span>
                                            {checked && <Check size={14} />}
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    disabled={bulkSaving}
                                    onClick={() => setShowBulkModal(false)}
                                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-600 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={bulkSaving || bulkTargets.length === 0}
                                    onClick={handleBulkApplySave}
                                    className="flex-[2] py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-black uppercase text-xs tracking-wider shadow-lg flex items-center justify-center gap-2"
                                >
                                    {bulkSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                                    {bulkSaving ? 'Applying...' : `Apply to ${bulkTargets.length} Class(es)`}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* ================= MODAL 3: CSV BULK IMPORT PREVIEW ================= */}
            <AnimatePresence>
                {csvPreviewRows && (
                    <div className="fixed inset-0 z-[260] flex items-center justify-center p-4 not-italic">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => !csvImporting && setCsvPreviewRows(null)}
                            className="absolute inset-0 bg-slate-950/75 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ scale: 0.94, opacity: 0, y: 16 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.94, opacity: 0, y: 16 }}
                            className="relative z-10 w-full max-w-2xl max-h-[85vh] bg-white rounded-[2.25rem] shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
                        >
                            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
                                        <FileSpreadsheet size={22} />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-black text-slate-800">
                                            CSV Import Preview ({csvPreviewRows.length} Classes)
                                        </h3>
                                        <p className="text-xs font-semibold text-slate-400">
                                            Verify calculated totals before updating school fee structures
                                        </p>
                                    </div>
                                </div>
                                <button type="button" disabled={csvImporting} onClick={() => setCsvPreviewRows(null)} className="p-2 rounded-xl bg-slate-100 text-slate-500">
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-6 overflow-y-auto space-y-2.5">
                                {csvPreviewRows.map((row) => (
                                    <div
                                        key={row.className}
                                        className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs"
                                    >
                                        <div>
                                            <p className="text-sm font-black text-slate-800">{row.className}</p>
                                            <p className="text-[11px] font-bold text-slate-400">
                                                {row.activeFields} active fee component(s)
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#1E6FD9] font-black">
                                                Monthly: {formatMoney(row.monthlyTotal)}
                                            </span>
                                            <span className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 font-black">
                                                One-Time: {formatMoney(row.oneTimeTotal)}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="p-5 bg-slate-50 border-t border-slate-100 flex gap-3">
                                <button
                                    type="button"
                                    disabled={csvImporting}
                                    onClick={() => setCsvPreviewRows(null)}
                                    className="flex-1 py-3.5 rounded-2xl bg-white border border-slate-200 text-slate-600 font-black uppercase text-xs"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={csvImporting}
                                    onClick={confirmCsvImport}
                                    className="flex-[2] py-3.5 rounded-2xl bg-gradient-to-r from-[#42A5F5] to-blue-600 text-white font-black uppercase text-xs tracking-wider shadow-lg flex items-center justify-center gap-2"
                                >
                                    {csvImporting ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                                    {csvImporting ? 'Importing Classes...' : `Confirm & Save ${csvPreviewRows.length} Classes`}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default FeeSetup;