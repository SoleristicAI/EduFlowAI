import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckSquare, Users, FilePlus, CalendarDays, Bot, Megaphone, MessageCircle,
  Calendar, Layers, Video, BarChart3, Clock, CheckCircle2, XCircle,
  AlertCircle, FileText, ArrowRight, Bell, Sparkles
} from 'lucide-react';
import API from '../api';

const TeacherHome = ({ user, searchQuery }) => {
  const navigate = useNavigate();

  const [homeStats, setHomeStats] = useState({
    loaded: false,
    assignedClass: user?.assignedClass || null,
    date: '',
    isHoliday: false,
    holidayTitle: null,
    totalStudents: 0,
    isMarked: false,
    markedAt: null,
    presentCount: 0,
    lateCount: 0,
    absentCount: 0,
    onLeaveCount: 0,
    attendancePercentage: 0,
    pendingLeavesCount: 0,
    absentStudents: [],
    lateStudents: []
  });

  const [supportCount, setSupportCount] = useState(0);
  const [unreadNotices, setUnreadNotices] = useState(0);
  const [latestNotice, setLatestNotice] = useState(null);

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const [summaryRes, supportRes, noticeRes, leaveRes] = await Promise.all([
          API.get('/attendance/teacher/home-summary').catch(() => ({ data: null })),
          API.get('/support/pending-count').catch(() => ({ data: { count: 0 } })),
          API.get('/notices/my-notices').catch(() => ({ data: null })),
          API.get('/leaves/pending-count').catch(() => ({ data: { count: 0 } }))
        ]);

        const sum = summaryRes?.data;
        if (sum) {
          setHomeStats({
            loaded: true,
            ...sum,
            pendingLeavesCount: sum.pendingLeavesCount ?? (leaveRes?.data?.count || 0)
          });
        } else {
          setHomeStats((prev) => ({
            ...prev,
            loaded: true,
            pendingLeavesCount: leaveRes?.data?.count || 0
          }));
        }

        setSupportCount(Number(supportRes?.data?.count) || 0);

        if (noticeRes?.data) {
          setUnreadNotices(Number(noticeRes.data.unreadCount) || 0);
          const list = noticeRes.data.notices || noticeRes.data.data || [];
          if (Array.isArray(list) && list.length > 0) {
            setLatestNotice(list[0]);
          }
        }
      } catch (err) {
        console.error('Teacher Home Load Error:', err);
      }
    };

    fetchDashboard();
    const onFocus = () => fetchDashboard();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const teacherModules = [
    {
      title: 'Attendance',
      subtitle: 'Mark Present, Late & Absent',
      icon: <CheckSquare size={22} />,
      path: '/teacher/attendance',
      iconBox: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white'
    },
    {
      title: 'Leave Requests',
      subtitle: 'Approve or decline leaves',
      icon: <FileText size={22} />,
      path: '/teacher/leave-requests',
      badge: homeStats.pendingLeavesCount,
      iconBox: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white'
    },
    {
      title: 'Schedule',
      subtitle: 'Daily classes & periods',
      icon: <CalendarDays size={22} />,
      path: '/timetable',
      iconBox: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-500 group-hover:text-white'
    },
    {
      title: 'Class List',
      subtitle: 'Student directory & profiles',
      icon: <Users size={22} />,
      path: '/teacher/students',
      iconBox: 'bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white'
    },
    {
      title: 'Assignments',
      subtitle: 'Homework & submissions',
      icon: <FilePlus size={22} />,
      path: '/teacher/assignments',
      iconBox: 'bg-violet-50 text-violet-600 group-hover:bg-violet-500 group-hover:text-white'
    },
    {
      title: 'Syllabus',
      subtitle: 'Upload & track chapters',
      icon: <Layers size={22} />,
      path: '/teacher/upload-syllabus',
      iconBox: 'bg-cyan-50 text-cyan-600 group-hover:bg-cyan-500 group-hover:text-white'
    },
    {
      title: 'Live Class',
      subtitle: 'Host online sessions',
      icon: <Video size={22} />,
      path: '/teacher/live-class',
      iconBox: 'bg-rose-50 text-rose-600 group-hover:bg-rose-500 group-hover:text-white'
    },
    {
      title: 'Broadcast',
      subtitle: 'Send class announcements',
      icon: <Bot size={22} />,
      path: '/teacher/notices',
      iconBox: 'bg-blue-50 text-[#42A5F5] group-hover:bg-[#42A5F5] group-hover:text-white'
    },
    {
      title: 'Support Center',
      subtitle: 'Student help & doubts',
      icon: <MessageCircle size={22} />,
      path: '/teacher/support',
      badge: supportCount,
      iconBox: 'bg-pink-50 text-pink-600 group-hover:bg-pink-500 group-hover:text-white'
    },
    {
      title: 'Notice Feed',
      subtitle: 'School-wide updates',
      icon: <Megaphone size={22} />,
      path: '/notice-feed',
      badge: unreadNotices,
      iconBox: 'bg-orange-50 text-orange-600 group-hover:bg-orange-500 group-hover:text-white'
    },
    {
      title: 'Exam Datesheet',
      subtitle: 'Schedules & exam rooms',
      icon: <Calendar size={22} />,
      path: '/teacher/datesheet',
      iconBox: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white'
    },
    {
      title: 'Exam Results',
      subtitle: 'Upload marks & report cards',
      icon: <BarChart3 size={22} />,
      path: '/teacher/results',
      iconBox: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-500 group-hover:text-white'
    },
    {
      title: 'Academic Calendar',
      subtitle: 'Holidays & school events',
      icon: <Calendar size={22} />,
      path: '/teacher/calendar',
      iconBox: 'bg-blue-50 text-blue-600 group-hover:bg-blue-500 group-hover:text-white'
    }
  ];

  const filteredModules = teacherModules.filter((m) =>
    `${m.title} ${m.subtitle}`.toLowerCase().includes((searchQuery || '').toLowerCase())
  );

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const markedTimeLabel = homeStats.markedAt
    ? new Date(homeStats.markedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 sm:px-6 lg:px-8 -mt-6 pt-8 pb-28 font-sans text-slate-800 relative z-10">
      <div className="max-w-6xl mx-auto space-y-6">

        {/* =============================================================== */}
        {/* 1. LIVE CLASS ATTENDANCE HERO CARD (DIRECT STATUS + 1-TAP CTA)  */}
        {/* =============================================================== */}
        <div className="bg-white rounded-[2.2rem] border border-[#DDE3EA] shadow-md p-5 sm:p-7">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            {/* Left Info */}
            <div className="space-y-3 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                {homeStats.assignedClass ? (
                  <span className="px-3.5 py-1 rounded-full bg-blue-50 text-[#1E6FD9] border border-blue-100 text-xs font-black uppercase tracking-wider">
                    Class Teacher • {homeStats.assignedClass}
                  </span>
                ) : (
                  <span className="px-3.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-black uppercase tracking-wider">
                    Faculty Workspace
                  </span>
                )}

                <span className="text-xs font-bold text-slate-400">{todayFormatted}</span>

                {homeStats.assignedClass && (
                  homeStats.isHoliday && !homeStats.isMarked ? (
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-black ${
                      homeStats.offDayType === 'PTM'
                        ? 'bg-purple-50 text-purple-700 border-purple-200'
                        : 'bg-sky-50 text-sky-700 border-sky-200'
                    }`}>
                      <Sparkles size={13} /> {homeStats.holidayTitle || 'Holiday'} • Attendance Off
                    </span>
                  ) : homeStats.isMarked ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black">
                      <CheckCircle2 size={13} /> Attendance Marked{markedTimeLabel ? ` • ${markedTimeLabel}` : ''}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-600 border border-rose-200 text-xs font-black animate-pulse">
                      <AlertCircle size={13} /> Attendance Not Marked Yet
                    </span>
                  )
                )}
              </div>

              {homeStats.assignedClass ? (
                <>
                  {/* 4 Live Counters */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase text-emerald-700">Present</span>
                        <CheckCircle2 size={15} className="text-emerald-600" />
                      </div>
                      <p className="text-2xl font-black text-emerald-700 mt-1">
                        {homeStats.isMarked ? homeStats.presentCount : '—'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase text-amber-700">Late</span>
                        <Clock size={15} className="text-amber-600" />
                      </div>
                      <p className="text-2xl font-black text-amber-700 mt-1">
                        {homeStats.isMarked ? homeStats.lateCount : '—'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200/80">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase text-rose-700">Absent</span>
                        <XCircle size={15} className="text-rose-600" />
                      </div>
                      <p className="text-2xl font-black text-rose-700 mt-1">
                        {homeStats.isMarked ? homeStats.absentCount : '—'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase text-slate-500">On Leave</span>
                        <FileText size={15} className="text-slate-500" />
                      </div>
                      <p className="text-2xl font-black text-slate-700 mt-1">
                        {homeStats.onLeaveCount}
                      </p>
                    </div>
                  </div>

                  {/* Attendance Progress Bar */}
                  <div className="flex items-center gap-3 pt-1">
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          homeStats.isMarked ? 'bg-emerald-500' : 'bg-slate-200'
                        }`}
                        style={{ width: `${homeStats.isMarked ? homeStats.attendancePercentage : 0}%` }}
                      />
                    </div>
                    <span className="text-xs font-black text-slate-600 shrink-0">
                      {homeStats.isMarked
                        ? `${homeStats.attendancePercentage}% Attended (${homeStats.presentCount + homeStats.lateCount}/${homeStats.totalStudents})`
                        : `${homeStats.totalStudents} Students in Class`}
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-sm font-semibold text-slate-500">
                  Manage your schedule, assignments, syllabus, exam marks, and student queries from one place.
                </p>
              )}
            </div>

            {/* Right Quick Action Stack */}
            <div className="lg:w-72 flex flex-col gap-2.5 shrink-0">
              {homeStats.assignedClass && (
                <button
                  onClick={() => navigate('/teacher/attendance')}
                  className={`w-full py-4 px-5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 active:scale-[0.98] transition-all ${
                    homeStats.isHoliday && !homeStats.isMarked
                      ? homeStats.offDayType === 'PTM'
                        ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-purple-500/20'
                        : 'bg-slate-700 hover:bg-slate-800 text-white shadow-slate-300/30'
                      : homeStats.isMarked
                        ? 'bg-[#42A5F5] hover:bg-blue-500 text-white shadow-blue-500/20'
                        : 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-500/20'
                  }`}
                >
                  <CheckSquare size={17} />
                  {homeStats.isHoliday && !homeStats.isMarked
                    ? `Attendance Paused (${homeStats.offDayType || 'Off'})`
                    : homeStats.isMarked
                      ? "Update Today's Attendance"
                      : "Take Today's Attendance"}
                  <ArrowRight size={15} />
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => navigate('/teacher/leave-requests')}
                  className="p-3 rounded-2xl bg-amber-50 hover:bg-amber-100/80 border border-amber-200 text-left transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <FileText size={15} className="text-amber-600" />
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      homeStats.pendingLeavesCount > 0 ? 'bg-rose-500 text-white' : 'bg-white text-slate-500'
                    }`}>
                      {homeStats.pendingLeavesCount}
                    </span>
                  </div>
                  <p className="text-xs font-black text-slate-800 mt-1.5">Leaves</p>
                </button>

                <button
                  onClick={() => navigate('/teacher/support')}
                  className="p-3 rounded-2xl bg-blue-50 hover:bg-blue-100/80 border border-blue-200 text-left transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <MessageCircle size={15} className="text-[#42A5F5]" />
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      supportCount > 0 ? 'bg-rose-500 text-white' : 'bg-white text-slate-500'
                    }`}>
                      {supportCount}
                    </span>
                  </div>
                  <p className="text-xs font-black text-slate-800 mt-1.5">Support</p>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* =============================================================== */}
        {/* 2. TODAY'S ABSENTEES / LATE + LATEST NOTICE STRIP               */}
        {/* =============================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Absent & Late Quick Peek */}
          {homeStats.assignedClass && homeStats.isMarked && (homeStats.absentStudents.length > 0 || homeStats.lateStudents.length > 0) && (
            <div className="lg:col-span-7 bg-white rounded-[2rem] border border-[#DDE3EA] shadow-sm p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-800 uppercase italic flex items-center gap-2">
                  <AlertCircle size={16} className="text-rose-500" />
                  Today&apos;s Absent &amp; Late Students
                </h3>
                <button
                  onClick={() => navigate('/teacher/attendance')}
                  className="text-xs font-black text-[#42A5F5] hover:underline"
                >
                  Edit Sheet →
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {homeStats.absentStudents.map((s, idx) => (
                  <span
                    key={`abs-${idx}`}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold"
                  >
                    {s.name} <span className="opacity-65">• Absent</span>
                  </span>
                ))}
                {homeStats.lateStudents.map((s, idx) => (
                  <span
                    key={`late-${idx}`}
                    className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold"
                  >
                    {s.name} <span className="opacity-70">• Late</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Latest Notice Quick Banner */}
          <div className={`${
            homeStats.assignedClass && homeStats.isMarked && (homeStats.absentStudents.length > 0 || homeStats.lateStudents.length > 0)
              ? 'lg:col-span-5'
              : 'lg:col-span-12'
          } bg-white rounded-[2rem] border border-[#DDE3EA] shadow-sm p-5 flex items-center justify-between gap-4`}>
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="p-3 rounded-2xl bg-orange-50 text-orange-500 shrink-0 relative">
                <Bell size={20} />
                {unreadNotices > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                    {unreadNotices}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Latest School Notice
                </p>
                <p className="text-sm font-black text-slate-800 truncate mt-0.5">
                  {latestNotice?.title || 'View all announcements & circulars'}
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/notice-feed')}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-[#42A5F5] hover:text-white text-slate-700 text-xs font-black shrink-0 transition-colors"
            >
              Open
            </button>
          </div>
        </div>

        {/* =============================================================== */}
        {/* 3. RESPONSIVE TEACHING MODULES WORKSPACE                        */}
        {/* =============================================================== */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-black uppercase tracking-widest text-slate-400 italic">
              Teaching Workspace
            </h2>
            <span className="text-xs font-bold text-slate-400">
              {filteredModules.length} Modules
            </span>
          </div>

          {filteredModules.length === 0 ? (
            <div className="bg-white rounded-[2rem] border border-[#DDE3EA] p-12 text-center">
              <Bot size={40} className="mx-auto text-slate-300 mb-3" />
              <p className="text-sm font-black text-slate-400 uppercase italic">
                No matching module found
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredModules.map((m, i) => (
                <Link
                  to={m.path}
                  key={i}
                  className="relative bg-white rounded-[1.8rem] p-5 border border-[#DDE3EA] hover:border-[#42A5F5] shadow-sm hover:shadow-md active:scale-[0.98] transition-all group flex flex-col justify-between gap-4"
                >
                  {m.badge > 0 && (
                    <span className="absolute top-3.5 right-3.5 min-w-[22px] h-[22px] px-1.5 bg-rose-500 text-white text-[10px] font-black rounded-full flex items-center justify-center shadow">
                      {m.badge}
                    </span>
                  )}

                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${m.iconBox}`}>
                    {m.icon}
                  </div>

                  <div>
                    <h3 className="text-base font-black text-slate-800 group-hover:text-[#42A5F5] transition-colors leading-tight">
                      {m.title}
                    </h3>
                    <p className="text-xs font-semibold text-slate-400 mt-1 line-clamp-1">
                      {m.subtitle}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
};

export default TeacherHome;