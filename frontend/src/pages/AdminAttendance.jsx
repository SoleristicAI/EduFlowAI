import React, { useState, useEffect, useMemo } from 'react';
import {
    ArrowLeft, Search, GraduationCap, ChevronRight, Users,
    LayoutGrid, Phone, FileBarChart2, Sparkles, UserCheck
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import { motion, AnimatePresence } from 'framer-motion';

const BASE_URL = import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace('/api', '')
    : 'https://eduflowai-3a47.onrender.com';

const AdminAttendance = () => {
    const navigate = useNavigate();
    const [grades, setGrades] = useState([]);
    const [selectedGrade, setSelectedGrade] = useState('');
    const [students, setStudents] = useState([]);
    const [gradesLoading, setGradesLoading] = useState(true);
    const [studentsLoading, setStudentsLoading] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        const fetchGradesWithCounts = async () => {
            try {
                setGradesLoading(true);
                const { data } = await API.get('/users/grades/with-counts');
                const list = Array.isArray(data) ? data : [];
                setGrades(list);
                // Auto-select first class for immediate visibility
                if (list.length > 0) {
                    setSelectedGrade(list[0].grade);
                    fetchStudents(list[0].grade);
                }
            } catch (err) {
                console.error('Grade fetch error', err);
            } finally {
                setGradesLoading(false);
            }
        };
        fetchGradesWithCounts();
    }, []);

    const fetchStudents = async (grade) => {
        if (!grade) return;
        try {
            setStudentsLoading(true);
            setSearchTerm('');
            const { data } = await API.get(`/users/students/${encodeURIComponent(grade)}`);
            setStudents(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Student fetch error', err);
            setStudents([]);
        } finally {
            setStudentsLoading(false);
        }
    };

    const totalEnrolled = useMemo(
        () => grades.reduce((sum, g) => sum + (Number(g.count) || 0), 0),
        [grades]
    );

    const filteredStudents = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return students;
        return students.filter(s =>
            (s.name || '').toLowerCase().includes(q) ||
            (s.enrollmentNo || '').toLowerCase().includes(q) ||
            (s.fatherName || '').toLowerCase().includes(q) ||
            (s.phone || '').includes(q)
        );
    }, [students, searchTerm]);

    return (
        <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#0B1120] pb-20 font-sans text-slate-800 dark:text-slate-100 -mt-px">
            {/* ==================== EXECUTIVE HEADER ==================== */}
            <div className="bg-gradient-to-br from-[#42A5F5] via-[#2B8CEE] to-[#1E6FD9] text-white px-5 md:px-10 pt-8 pb-24 rounded-b-[3rem] shadow-xl relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl pointer-events-none" />
                <div className="max-w-6xl mx-auto relative z-10">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                        <div className="flex items-center gap-4">
                            <button
                                onClick={() => navigate(-1)}
                                className="bg-white/20 hover:bg-white/30 p-3 rounded-2xl border border-white/25 text-white transition-all active:scale-95 shrink-0"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <div>
                                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[10px] font-black uppercase tracking-widest mb-1.5">
                                    <Sparkles size={11} /> 360° PTM Dossier Directory
                                </div>
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                    Student Records &amp; Reports
                                </h1>
                                <p className="text-xs md:text-sm font-semibold text-blue-100 mt-0.5">
                                    Select a class to inspect individual attendance, class rank &amp; PTM insights
                                </p>
                            </div>
                        </div>

                        {/* Quick Campus Strength Pills */}
                        <div className="flex items-center gap-3">
                            <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl px-4 py-2.5 text-center min-w-[100px]">
                                <p className="text-[10px] font-black uppercase tracking-widest text-blue-100">Classes</p>
                                <p className="text-xl font-black leading-tight mt-0.5">{grades.length}</p>
                            </div>
                            <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl px-4 py-2.5 text-center min-w-[110px]">
                                <p className="text-[10px] font-black uppercase tracking-widest text-blue-100">Students</p>
                                <p className="text-xl font-black leading-tight mt-0.5">{totalEnrolled}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ==================== CLASS SELECTOR STRIP ==================== */}
            <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-14 relative z-20 space-y-6">
                <div className="bg-white dark:bg-[#131C31] rounded-[2rem] p-4 md:p-5 shadow-lg border border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center justify-between mb-3 px-1">
                        <span className="text-[11px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                            <GraduationCap size={14} className="text-[#42A5F5]" /> Choose Class Registry
                        </span>
                        {selectedGrade && (
                            <span className="text-[11px] font-black text-[#42A5F5] bg-blue-50 dark:bg-blue-500/15 px-3 py-1 rounded-full">
                                Active: Class {selectedGrade}
                            </span>
                        )}
                    </div>

                    {gradesLoading ? (
                        <div className="flex gap-3 overflow-x-auto pb-1">
                            {[...Array(6)].map((_, i) => (
                                <div key={i} className="min-w-[125px] h-20 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                            ))}
                        </div>
                    ) : grades.length > 0 ? (
                        <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
                            {grades.map((g) => {
                                const isActive = selectedGrade === g.grade;
                                return (
                                    <button
                                        key={g.grade}
                                        type="button"
                                        onClick={() => {
                                            setSelectedGrade(g.grade);
                                            fetchStudents(g.grade);
                                        }}
                                        className={`min-w-[128px] px-4 py-3.5 rounded-2xl border text-left transition-all active:scale-95 shrink-0 ${
                                            isActive
                                                ? 'bg-gradient-to-br from-[#42A5F5] to-blue-600 text-white border-transparent shadow-lg shadow-blue-500/25'
                                                : 'bg-slate-50 dark:bg-[#0B1120] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-[#42A5F5]'
                                        }`}
                                    >
                                        <p className={`text-[10px] font-black uppercase tracking-wider ${isActive ? 'text-blue-100' : 'text-slate-400'}`}>
                                            Class
                                        </p>
                                        <div className="flex items-end justify-between gap-2 mt-0.5">
                                            <span className="text-lg font-black uppercase tracking-tight leading-none">
                                                {g.grade}
                                            </span>
                                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg flex items-center gap-1 ${
                                                isActive ? 'bg-white/20 text-white' : 'bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5]'
                                            }`}>
                                                <Users size={10} /> {g.count}
                                            </span>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <p className="text-center py-6 text-sm font-bold text-slate-400">No classes found in this school.</p>
                    )}
                </div>

                {/* ==================== SEARCH + STUDENT REGISTRY GRID ==================== */}
                {selectedGrade ? (
                    <div className="space-y-5">
                        {/* Search Bar */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="relative flex-1 max-w-lg">
                                <Search className="text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" size={18} />
                                <input
                                    type="text"
                                    placeholder={`Search Class ${selectedGrade} by name, roll no, parent or phone...`}
                                    className="w-full bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-2xl pl-11 pr-4 py-3.5 text-sm font-bold text-slate-700 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-[#42A5F5] shadow-sm transition-all"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                            <div className="flex items-center gap-2 text-xs font-black text-slate-500 dark:text-slate-400 px-2">
                                <UserCheck size={15} className="text-emerald-500" />
                                Showing {filteredStudents.length} of {students.length} students
                            </div>
                        </div>

                        {/* Students Grid */}
                        {studentsLoading ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {[...Array(6)].map((_, i) => (
                                    <div key={i} className="h-28 rounded-3xl bg-white dark:bg-[#131C31] border border-slate-200/70 dark:border-slate-800 animate-pulse" />
                                ))}
                            </div>
                        ) : filteredStudents.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                <AnimatePresence mode="popLayout">
                                    {filteredStudents.map((stu, index) => (
                                        <motion.div
                                            layout
                                            initial={{ opacity: 0, y: 12 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, scale: 0.96 }}
                                            transition={{ delay: Math.min(index * 0.025, 0.25) }}
                                            key={stu._id}
                                            onClick={() => navigate(`/admin/student-report/${stu._id}`)}
                                            className="bg-white dark:bg-[#131C31] p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 hover:border-[#42A5F5] dark:hover:border-[#42A5F5] shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all cursor-pointer group flex items-center justify-between gap-3"
                                        >
                                            <div className="flex items-center gap-3.5 min-w-0">
                                                {stu.avatar ? (
                                                    <img
                                                        src={stu.avatar.startsWith('http') ? stu.avatar : `${BASE_URL}${stu.avatar}`}
                                                        alt={stu.name}
                                                        className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                                    />
                                                ) : (
                                                    <div className="w-14 h-14 bg-blue-50 dark:bg-blue-500/15 text-[#42A5F5] border border-blue-100 dark:border-blue-500/25 rounded-2xl flex items-center justify-center font-black text-base uppercase shrink-0 group-hover:bg-[#42A5F5] group-hover:text-white transition-colors">
                                                        {(stu.name || 'S').split(' ').map(n => n[0]).join('').substring(0, 2)}
                                                    </div>
                                                )}

                                                <div className="min-w-0">
                                                    <h4 className="font-black text-slate-800 dark:text-white text-[15px] capitalize truncate group-hover:text-[#42A5F5] transition-colors">
                                                        {stu.name}
                                                    </h4>
                                                    <div className="flex items-center gap-1.5 mt-1">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                                                        <p className="text-[11px] font-black text-slate-400 uppercase tracking-wider truncate">
                                                            {stu.enrollmentNo || 'No Roll No'}
                                                        </p>
                                                    </div>
                                                    {stu.phone && (
                                                        <p className="text-[11px] font-semibold text-slate-400 mt-0.5 flex items-center gap-1 truncate">
                                                            <Phone size={10} /> {stu.phone}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 text-slate-400 group-hover:bg-[#42A5F5] group-hover:text-white transition-all">
                                                    <ChevronRight size={18} />
                                                </div>
                                                <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 group-hover:text-[#42A5F5] flex items-center gap-0.5">
                                                    <FileBarChart2 size={10} /> 360°
                                                </span>
                                            </div>
                                        </motion.div>
                                    ))}
                                </AnimatePresence>
                            </div>
                        ) : (
                            <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-16 text-center">
                                <Search className="mx-auto text-slate-300 dark:text-slate-600 mb-3" size={40} />
                                <p className="text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                                    No students matched "{searchTerm}"
                                </p>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="bg-white dark:bg-[#131C31] rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-800 py-20 text-center">
                        <LayoutGrid className="mx-auto text-slate-300 dark:text-slate-600 mb-4" size={48} />
                        <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                            Select a class above to view student dossiers
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminAttendance;