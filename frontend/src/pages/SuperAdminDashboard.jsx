import React, { useState, useEffect } from 'react';
import { 
    Globe, Plus, IndianRupee, Trash2, Edit3, X, Save, School, 
    Hash, MapPin, ArrowRight, Phone, ShieldCheck, ShieldAlert, 
    Target, Mail, Briefcase, Users, MessageSquare 
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../api';
import { Loader2 } from 'lucide-react'; 

const SuperAdminDashboard = () => {
    const navigate = useNavigate();
    const [stats, setStats] = useState(null);
    const [leads, setLeads] = useState([]); // 🔥 NAYA STATE LEADS KE LIYE
    const [loading, setLoading] = useState(true);

    const [transportSearch, setTransportSearch] = useState('');

   const toggleTransportFeature = async (schoolId, currentStatus) => {
        // 🔥 OPTIMISTIC UPDATE: Button dabte hi UI ko instantly update kar do
        setStats(prevStats => ({
            ...prevStats,
            schools: prevStats.schools.map(school => 
                school._id === schoolId 
                    ? { ...school, hasTransportFeature: !currentStatus } 
                    : school
            )
        }));

        try {
            // Backend ko background mein update hone do (bina wait kiye)
            await API.put(`/superadmin/toggle-transport/${schoolId}`);
            // fetchStats() hata diya taaki dashboard hang na ho
        } catch (err) {
            console.error("Toggle Error", err);
            // Agar internet band ho ya API fail ho, toh wapas purani state par le aao
            setStats(prevStats => ({
                ...prevStats,
                schools: prevStats.schools.map(school => 
                    school._id === schoolId 
                        ? { ...school, hasTransportFeature: currentStatus } 
                        : school
                )
            }));
            alert("Failed to toggle feature. Please check your connection.");
        }
    };

    const toggleLibraryFeature = async (schoolId, currentStatus) => {
        setStats(prevStats => ({
            ...prevStats,
            schools: prevStats.schools.map(school => 
                school._id === schoolId ? { ...school, hasLibraryFeature: !currentStatus } : school
            )
        }));
        try {
            await API.put(`/superadmin/toggle-library/${schoolId}`);
        } catch (err) {
            console.error("Toggle Error", err);
            setStats(prevStats => ({
                ...prevStats,
                schools: prevStats.schools.map(school => 
                    school._id === schoolId ? { ...school, hasLibraryFeature: currentStatus } : school
                )
            }));
            alert("Failed to toggle Library feature. Please check your connection.");
        }
    };

    const toggleStandardFeatures = async (schoolId, currentStatus) => {
        setStats(prevStats => ({
            ...prevStats,
            schools: prevStats.schools.map(school => 
                school._id === schoolId ? { ...school, hasStandardFeatures: !currentStatus } : school
            )
        }));
        try {
            await API.put(`/superadmin/toggle-standard/${schoolId}`);
        } catch (err) {
            console.error("Toggle Error", err);
            setStats(prevStats => ({
                ...prevStats,
                schools: prevStats.schools.map(school => 
                    school._id === schoolId ? { ...school, hasStandardFeatures: currentStatus } : school
                )
            }));
            alert("Failed to toggle Core ERP. Please check your connection.");
        }
    };
    
    const [editingSchool, setEditingSchool] = useState(null);
    const [editData, setEditData] = useState({});
    
    const [selectedLead, setSelectedLead] = useState(null); // 🔥 NAYA STATE LEAD DETAILS MODAL KE LIYE

  useEffect(() => {
        const currentUser = JSON.parse(localStorage.getItem('user'));
        const backupUser = JSON.parse(localStorage.getItem('superadmin_backup'));

        if (currentUser?.role !== 'superadmin' && backupUser) {
            localStorage.setItem('user', JSON.stringify(backupUser));
            window.location.reload();
        } else {
            loadDashboardData(); // 🔥 Ek Single Master Function Call
        }
    }, []);

   const loadDashboardData = async () => {
        try {
            setLoading(true);
            
            // Promise.all dono API ko ek hi time pe fire karta hai (Loading Time halved!)
            const [statsRes, leadsRes] = await Promise.all([
                API.get('/superadmin/stats'),
                API.get('/leads/all').catch(err => {
                    // Agar leads API fail ho (e.g route add na kiya ho), toh dashboard nahi rukega
                    console.error("Leads Fetch Error (Skipping):", err);
                    return { data: [] }; 
                })
            ]);

            setStats(statsRes.data);
            setLeads(leadsRes.data);

        } catch (err) {
            console.error("Critical Dashboard Load Error:", err);
            alert("Dashboard failed to load completely. Check server connection.");
        } finally {
            setLoading(false);
        }
    };

    // 🔥 YEH SIRF DELETE/UPDATE KE BAAD STATS REFRESH KARNE KE LIYE HAI 🔥
    const fetchStats = async () => {
        try {
            const { data } = await API.get('/superadmin/stats');
            setStats(data);
        } catch (err) {
            console.error("Stats Fetch Error:", err);
        }
    };

    // 🔥 FETCH LEADS FUNCTION 🔥
    const fetchLeads = async () => {
        try {
            // Check your exact endpoint, adjusting here to '/leads/all' based on our setup
            const { data } = await API.get('/leads/all'); 
            setLeads(data);
        } catch (err) {
            console.error("Leads Fetch Error:", err);
        }
    };

    const handleUpdate = async () => {
        const cleanReg = (editData.adminDetails?.registeredEmail || '').trim().toLowerCase();
        if (cleanReg && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(cleanReg)) {
            return alert('Admin Registered Email must be a valid @gmail.com address! ⚠️');
        }
        try {
            await API.put(`/superadmin/update-school/${editingSchool._id}`, {
                ...editData,
                adminDetails: {
                    ...editData.adminDetails,
                    registeredEmail: cleanReg
                }
            });
            setEditingSchool(null);
            fetchStats();
        } catch (err) {
            alert(err.response?.data?.message || "Update failed");
        }
    };

    const handleGhostLogin = async (schoolId) => {
        try {
            if (!schoolId) return alert("Invalid school reference");
            const currentUser = JSON.parse(localStorage.getItem('user'));
            localStorage.setItem('superadmin_backup', JSON.stringify(currentUser));
            const { data } = await API.get(`/superadmin/login-as-school/${schoolId}`);
            if (data.token) {
                localStorage.setItem('user', JSON.stringify(data));
                window.location.href = '/dashboard';
            }
        } catch (err) {
            alert(err.response?.data?.message || "Access failed!");
        }
    };

    const handleDelete = async (id) => {
        if (window.confirm("Caution: Deactivate this institution? Revenue data will be preserved.")) {
            try {
                await API.delete(`/superadmin/delete-school/${id}`);
                fetchStats();
            } catch (err) {
                alert("Deletion failed");
            }
        }
    };

    // 🔥 SCROLL LOCK FOR BOTH MODALS 🔥
    useEffect(() => {
        if (editingSchool || selectedLead) {
            document.body.style.overflow = 'hidden'; 
        } else {
            document.body.style.overflow = 'unset'; 
        }
        return () => { document.body.style.overflow = 'unset'; }; 
    }, [editingSchool, selectedLead]);

    const getImageUrl = (path) => {
        if (!path) return 'https://via.placeholder.com/60';
        if (path.startsWith('http')) return path;
        const backendUrl = API.defaults.baseURL ? API.defaults.baseURL.replace(/\/api\/?$/, '') : 'http://localhost:5000';
        return `${backendUrl}${path}`;
    };

    if (loading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#F8FAFC]">
                <Loader2 className="w-12 h-12 animate-spin text-[#42A5F5]" />
                <p className="text-slate-500 font-bold italic">Loading...</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#F1F5F9] p-8 font-sans">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-4">
                <div>
                    <h1 className="text-4xl font-extrabold text-slate-800 tracking-tight">Executive Hub</h1>
                    <p className="text-lg font-medium text-slate-500 italic mt-1">Global system monitoring & asset management</p>
                </div>
                <button
                    onClick={() => navigate('/superadmin/onboard')}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-4 rounded-2xl font-bold flex items-center gap-3 shadow-lg shadow-indigo-200 transition-all active:scale-95 text-lg"
                >
                    <Plus size={24} /> Onboard New School
                </button>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
                {[
                    { label: 'Active institutions', value: stats?.activeSchools || 0, icon: <Globe />, color: 'text-indigo-600', bg: 'bg-indigo-50' },
                    { label: 'Total network revenue', value: `₹${stats?.totalRevenue?.toLocaleString() || 0}`, icon: <IndianRupee />, color: 'text-violet-600', bg: 'bg-violet-50' },
                    { label: 'Technical Issues', value: stats?.issueCount || 0, icon: <ShieldAlert />, color: 'text-rose-600', bg: 'bg-rose-50' }
                ].map((s, i) => (
                    <div key={i} className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100 flex items-center gap-6 hover:shadow-md transition-shadow">
                        <div className={`${s.bg} ${s.color} p-5 rounded-3xl shadow-inner`}>{s.icon}</div>
                        <div>
                            <p className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-1">{s.label}</p>
                            <h3 className="text-3xl font-black text-slate-800 tracking-tight">{s.value}</h3>
                        </div>
                    </div>
                ))}
            </div>

            {/* Technical Support Terminal Card */}
            <div
                onClick={() => navigate('/superadmin/technical')}
                className="mb-10 p-8 bg-white border border-slate-100 rounded-[3rem] shadow-sm flex flex-col md:flex-row items-center justify-between cursor-pointer hover:shadow-md transition-all group border-l-8 border-l-rose-500"
            >
                <div className="flex items-center gap-6">
                    <div className="p-5 bg-rose-50 rounded-3xl text-rose-500 group-hover:scale-110 transition-transform shadow-inner">
                        <ShieldAlert size={32} />
                    </div>
                    <div>
                        <h3 className="text-2xl font-extrabold text-slate-800 tracking-tight">Technical support terminal</h3>
                        <p className="text-lg font-medium text-slate-500 italic">
                            {stats?.pendingIssues > 0
                                ? `Detecting ${stats.pendingIssues} unresolved anomalies in the network`
                                : `No critical issues reported across ${stats?.activeSchools || 0} nodes`}
                        </p>
                    </div>
                </div>

                <div className="mt-6 md:mt-0 flex items-center gap-4">
                    {stats?.pendingIssues > 0 && (
                        <span className="bg-rose-500 text-white px-4 py-1.5 rounded-full text-xs font-black animate-pulse shadow-lg shadow-rose-200 uppercase">
                            {stats.pendingIssues} Action required
                        </span>
                    )}
                    <div className="bg-slate-800 text-white px-8 py-3 rounded-2xl font-bold text-sm uppercase tracking-widest flex items-center gap-2 group-hover:bg-rose-600 transition-colors">
                        View Logs <ArrowRight size={18} />
                    </div>
                </div>
            </div>

            {/* ========================================================= */}
            {/* 🔥 NEW MODULE: INBOUND SALES LEADS 🔥 */}
            {/* ========================================================= */}
            <div className="bg-white rounded-[3rem] p-10 shadow-sm border border-slate-100 mb-12">
                <div className="flex items-center gap-3 mb-8">
                    <div className="p-2 bg-emerald-100 rounded-lg text-emerald-600">
                        <Target size={24} />
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-slate-800">Inbound Sales Leads</h2>
                        <p className="text-sm font-bold text-slate-400 italic">Clients requesting demos & plans</p>
                    </div>
                </div>

                {leads.length === 0 ? (
                    <div className="text-center py-10 bg-slate-50 rounded-3xl border border-dashed border-slate-200">
                        <p className="text-slate-500 font-bold italic">No inbound leads found yet.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {leads.map((lead, i) => (
                            <div 
                                key={i} 
                                onClick={() => setSelectedLead(lead)} 
                                className="bg-white border border-slate-200 rounded-[2rem] p-6 flex items-center justify-between hover:shadow-lg hover:border-emerald-300 cursor-pointer transition-all duration-300 group"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="p-4 bg-slate-50 text-slate-500 rounded-2xl group-hover:bg-emerald-50 group-hover:text-emerald-500 transition-colors shadow-inner">
                                        <Briefcase size={24} />
                                    </div>
                                    <div>
                                        <h4 className="text-lg font-extrabold text-slate-800 leading-tight">{lead.fullName}</h4>
                                        <p className="text-sm text-slate-500 font-bold max-w-[150px] truncate">{lead.institutionName}</p>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="bg-emerald-50 text-emerald-600 border border-emerald-100 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest shadow-sm">
                                        {lead.planType}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* ========================================================= */}
            {/* 🔥 PREMIUM FEATURE ACCESS: TRANSPORT ENGINE 🔥 */}
            {/* ========================================================= */}
            <div className="bg-slate-900 rounded-[3rem] p-10 shadow-2xl mb-12 relative overflow-hidden">
                {/* Background Glow */}
                <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/20 blur-[80px] rounded-full pointer-events-none"></div>

                <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">
                    <div className="flex items-center gap-4">
                        <div className="p-3 bg-amber-500/20 rounded-2xl text-amber-400 border border-amber-500/30">
                            <Briefcase size={28} /> {/* Ya koi aur icon jaise Bus */}
                        </div>
                        <div>
                            <h2 className="text-2xl font-black text-white">Premium Features Control</h2>
                            <p className="text-sm font-medium text-slate-400 italic">Enable/Disable Transport Module for schools</p>
                        </div>
                    </div>
                    
                    {/* Search Bar */}
                    <input 
                        type="text" 
                        placeholder="Search school name..." 
                        value={transportSearch}
                        onChange={(e) => setTransportSearch(e.target.value)}
                        className="bg-slate-800/50 border border-slate-700 text-white px-6 py-3 rounded-2xl outline-none focus:border-amber-400 focus:bg-slate-800 transition-all w-full md:w-72"
                    />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 relative z-10">
                    {stats?.schools
                        .filter(school => school.schoolName.toLowerCase().includes(transportSearch.toLowerCase()))
                        .map((school, i) => (
                        <div key={i} className="bg-slate-800/80 border border-slate-700 rounded-[2rem] p-6 flex items-center justify-between hover:border-amber-500/50 transition-all">
                            <div>
                                <h4 className="text-white font-bold text-lg leading-tight">{school.schoolName}</h4>
                                <p className="text-xs text-slate-400 font-medium">Ref: {school.affiliationNo}</p>
                            </div>
                            
                           {/* 🔥 DUAL PREMIUM TOGGLES 🔥 */}
                            <div className="flex flex-col gap-3">
                                <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Transport</span>
                                    <button 
                                        onClick={() => toggleTransportFeature(school._id, school.hasTransportFeature)}
                                        className={`relative w-12 h-6 rounded-full transition-colors duration-300 ${school.hasTransportFeature ? 'bg-amber-500' : 'bg-slate-600'}`}
                                    >
                                        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-300 shadow-md ${school.hasTransportFeature ? 'left-7' : 'left-1'}`}></span>
                                    </button>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Library</span>
                                    <button 
                                        onClick={() => toggleLibraryFeature(school._id, school.hasLibraryFeature)}
                                        className={`relative w-12 h-6 rounded-full transition-colors duration-300 ${school.hasLibraryFeature ? 'bg-indigo-500' : 'bg-slate-600'}`}
                                    >
                                        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-300 shadow-md ${school.hasLibraryFeature ? 'left-7' : 'left-1'}`}></span>
                                    </button>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Core ERP</span>
                                    <button 
                                        onClick={() => toggleStandardFeatures(school._id, school.hasStandardFeatures)}
                                        className={`relative w-12 h-6 rounded-full transition-colors duration-300 ${school.hasStandardFeatures ? 'bg-emerald-500' : 'bg-slate-600'}`}
                                    >
                                        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-300 shadow-md ${school.hasStandardFeatures ? 'left-7' : 'left-1'}`}></span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Main Inventory Table */}
            <div className="bg-white rounded-[3rem] p-10 shadow-sm border border-slate-100">
                <div className="flex items-center gap-3 mb-10">
                    <div className="p-2 bg-indigo-100 rounded-lg text-indigo-600">
                        <ShieldCheck size={24} />
                    </div>
                    <h2 className="text-2xl font-bold text-slate-800">Institution Node Inventory</h2>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left border-separate border-spacing-y-4">
                        <thead>
                            <tr className="text-sm font-bold text-slate-400 uppercase tracking-widest">
                                <th className="px-6 pb-4">Sector details</th>
                                <th className="px-6 pb-4">Admin node</th>
                                <th className="px-6 pb-4">Active strength</th>
                                <th className="px-6 pb-4">Revenue log</th>
                                <th className="px-6 pb-4">Protocol status</th>
                                <th className="px-6 pb-4 text-center">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {stats?.schools.map((school, i) => (
                                <tr key={i} className="group hover:bg-slate-50 transition-all rounded-3xl shadow-sm cursor-pointer">
                                    <td className="py-6 px-6 bg-white border-y border-l border-slate-100 first:rounded-l-[2rem]" onClick={() => handleGhostLogin(school._id)}>
                                        <div className="flex items-center gap-5">
                                            <img
                                                src={getImageUrl(school.logo)}
                                                className="w-14 h-14 rounded-2xl object-cover border border-slate-100 shadow-sm bg-white"
                                                alt="logo"
                                            />
                                            <div>
                                                <p className="font-extrabold text-slate-700 text-lg group-hover:text-indigo-600 transition-colors">{school.schoolName}</p>
                                                <p className="text-xs font-bold text-slate-400 tracking-wider">Ref: {school.affiliationNo}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="py-6 px-6 bg-white border-y border-slate-100" onClick={() => handleGhostLogin(school._id)}>
                                        <p className="text-sm font-bold text-slate-600">{school.adminDetails?.fullName}</p>
                                        <p className="text-xs text-slate-400">{school.adminDetails?.email}</p>
                                        {!(school.adminDetails?.registeredEmail || school.adminRegisteredEmail) ? (
                                            <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-500 text-[10px] font-black uppercase">
                                                Admin Gmail Pending
                                            </span>
                                        ) : (
                                            <p className="text-[11px] font-bold text-indigo-500 mt-0.5">
                                                {school.adminDetails?.registeredEmail || school.adminRegisteredEmail}
                                            </p>
                                        )}
                                    </td>
                                    <td className="py-6 px-6 bg-white border-y border-slate-100" onClick={() => handleGhostLogin(school._id)}>
                                        <div className="flex flex-col">
                                            <span className="text-sm font-bold text-indigo-500">{school.studentCount || 0} Students</span>
                                            <span className="text-xs text-slate-400">{school.teacherCount || 0} Faculty</span>
                                        </div>
                                    </td>
                                    <td className="py-6 px-6 bg-white border-y border-slate-100 font-extrabold text-lg text-slate-700">
                                        ₹{school.subscription?.totalPaid?.toLocaleString()}
                                    </td>
                                    <td className="py-6 px-6 bg-white border-y border-slate-100">
                                        <span className={`text-xs font-black px-5 py-2 rounded-full tracking-wide ${school.subscription?.status === 'Active' ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-rose-50 text-rose-600 border border-rose-100'}`}>
                                            {school.subscription?.status}
                                        </span>
                                    </td>
                                    <td className="py-6 px-6 bg-white border-y border-r border-slate-100 last:rounded-r-[2rem]">
                                        <div className="flex gap-3 justify-center">
                                           <button
                                                onClick={(e) => { 
                                                    e.stopPropagation(); 
                                                    setEditingSchool(school); 
                                                    setEditData({
                                                        ...school,
                                                        address: school.address || school.adminAddress?.fullAddress || '',
                                                        pincode: school.pincode || school.adminAddress?.pincode || '',
                                                        district: school.district || school.adminAddress?.district || '',
                                                        state: school.state || school.adminAddress?.state || '',
                                                        board: school.board || 'CBSE',
                                                        udiseCode: school.udiseCode || '',
                                                        schoolContact: school.schoolContact || school.adminDetails?.mobile || '',
                                                        establishedYear: school.establishedYear || '',
                                                        website: school.website || '',
                                                        adminDetails: {
                                                            ...school.adminDetails,
                                                            designation: school.adminDetails?.designation || 'Principal',
                                                            registeredEmail: school.adminDetails?.registeredEmail || school.adminRegisteredEmail || ''
                                                        }
                                                    });
                                                }}
                                                className="p-3 bg-slate-50 text-slate-400 rounded-xl hover:text-indigo-600 hover:bg-indigo-50 transition-all"
                                            >
                                                <Edit3 size={20} />
                                            </button>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleDelete(school._id); }}
                                                className="p-3 bg-slate-50 text-slate-400 rounded-xl hover:text-rose-600 hover:bg-rose-50 transition-all"
                                            >
                                                <Trash2 size={20} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* ========================================================= */}
            {/* 🔥 LEAD DETAILS MODAL (CLICK TO CALL / EMAIL) 🔥 */}
            {/* ========================================================= */}
            {selectedLead && (
                <div className="fixed inset-0 z-[999] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm cursor-pointer" onClick={() => setSelectedLead(null)} />
                    <div className="relative bg-white w-full max-w-3xl rounded-[3rem] p-8 shadow-2xl animate-in zoom-in-95 duration-200">
                        
                        <div className="flex justify-between items-start mb-6 border-b border-slate-100 pb-6">
                            <div>
                                <h3 className="text-3xl font-extrabold text-slate-800 tracking-tight">{selectedLead.fullName}</h3>
                                <p className="text-slate-500 font-bold text-lg">{selectedLead.institutionName}</p>
                                <span className="inline-block mt-3 bg-emerald-50 text-emerald-600 border border-emerald-100 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest shadow-sm">
                                    {selectedLead.planType} Plan Interest
                                </span>
                            </div>
                            <button onClick={() => setSelectedLead(null)} className="p-3 bg-slate-50 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-all">
                                <X size={24} />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Role / Job Title</p>
                                <p className="font-extrabold text-slate-700">{selectedLead.role || selectedLead.jobTitle || 'N/A'}</p>
                            </div>
                            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Student Strength</p>
                                <p className="font-extrabold text-slate-700">{selectedLead.studentCount || 'N/A'}</p>
                            </div>
                            
                            {(selectedLead.biggestChallenge || selectedLead.requirements) && (
                                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 md:col-span-2">
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Requirements / Challenge</p>
                                    <p className="font-extrabold text-slate-700 italic">{selectedLead.biggestChallenge || selectedLead.requirements}</p>
                                </div>
                            )}
                        </div>

                        {/* Direct Action Buttons */}
                        <div className="flex flex-col md:flex-row gap-4 pt-4 border-t border-slate-100">
                            <a 
                                href={`tel:${selectedLead.phone}`} 
                                className="flex-1 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white py-5 rounded-[2rem] font-black text-lg flex items-center justify-center gap-3 shadow-lg shadow-emerald-200 transition-all active:scale-[0.98]"
                            >
                                <Phone size={24} /> Call Prospect
                            </a>
                            <a 
                                href={`mailto:${selectedLead.workEmail}`} 
                                className="flex-1 bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 text-white py-5 rounded-[2rem] font-black text-lg flex items-center justify-center gap-3 shadow-lg shadow-blue-200 transition-all active:scale-[0.98]"
                            >
                                <Mail size={24} /> Send Email
                            </a>
                        </div>

                        {/* Alternate Contact Fallback */}
                        {(selectedLead.alternatePhone || selectedLead.alternateEmail) && (
                            <div className="mt-4 text-center">
                                <p className="text-xs font-bold text-slate-400">
                                    Alternate Contact: {selectedLead.alternatePhone || 'N/A'} | {selectedLead.alternateEmail || 'N/A'}
                                </p>
                            </div>
                        )}

                    </div>
                </div>
            )}

            {/* Edit Modal (Existing code) */}
            {editingSchool && (
                <div className="fixed inset-0 z-[999] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-md" />
                    <div className="relative bg-white w-full max-w-2xl rounded-[3.5rem] p-10 shadow-2xl animate-in zoom-in-95 duration-200 italic max-h-[90vh] overflow-y-auto custom-scrollbar">

                        <div className="flex justify-between items-center mb-8 border-b border-slate-100 pb-6">
                            <div>
                                <h3 className="text-3xl font-extrabold text-slate-800 tracking-tight">Re-configure node</h3>
                                <p className="text-slate-500 font-medium">Update institutional protocols & settings</p>
                            </div>
                            <button
                                onClick={() => setEditingSchool(null)}
                                className="p-3 bg-slate-100 rounded-full text-slate-400 hover:text-rose-500 transition-colors shadow-sm"
                            >
                                <X size={24} />
                            </button>
                        </div>

                        <div className="space-y-8">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">School name</label>
                                    <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-4 focus-within:border-indigo-400 transition-colors">
                                        <School size={20} className="text-slate-300 mr-3" />
                                        <input className="bg-transparent font-bold text-slate-700 outline-none w-full uppercase" value={editData.schoolName} onChange={(e) => setEditData({ ...editData, schoolName: e.target.value })} />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Affiliation number</label>
                                    <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-4 focus-within:border-indigo-400 transition-colors">
                                        <Hash size={20} className="text-slate-300 mr-3" />
                                        <input className="bg-transparent font-bold text-slate-700 outline-none w-full uppercase" value={editData.affiliationNo} onChange={(e) => setEditData({ ...editData, affiliationNo: e.target.value })} />
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Board</label>
                                    <select
                                        className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400"
                                        value={editData.board || 'CBSE'}
                                        onChange={(e) => setEditData({ ...editData, board: e.target.value })}
                                    >
                                        <option value="CBSE">CBSE</option>
                                        <option value="ICSE">ICSE / ISC</option>
                                        <option value="State Board">State Board</option>
                                        <option value="IB">IB</option>
                                        <option value="IGCSE">IGCSE</option>
                                        <option value="Other">Other</option>
                                    </select>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">UDISE / School Code</label>
                                    <input
                                        className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400 uppercase"
                                        value={editData.udiseCode || ''}
                                        onChange={(e) => setEditData({ ...editData, udiseCode: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">School Office Phone</label>
                                    <input
                                        type="text"
                                        maxLength="12"
                                        className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400"
                                        value={editData.schoolContact || ''}
                                        onChange={(e) => setEditData({ ...editData, schoolContact: e.target.value.replace(/\D/g, '') })}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Established Year</label>
                                    <input
                                        type="text"
                                        maxLength="4"
                                        className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400"
                                        value={editData.establishedYear || ''}
                                        onChange={(e) => setEditData({ ...editData, establishedYear: e.target.value.replace(/\D/g, '') })}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Website</label>
                                    <input
                                        type="text"
                                        className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400"
                                        value={editData.website || ''}
                                        onChange={(e) => setEditData({ ...editData, website: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Deployment address</label>
                                    <div className="flex items-start bg-slate-50 border border-slate-200 rounded-2xl p-4 focus-within:border-indigo-400 transition-colors">
                                        <MapPin size={20} className="text-slate-300 mr-3 mt-1" />
                                        <textarea className="bg-transparent font-bold text-slate-700 outline-none w-full uppercase resize-none h-20" value={editData.address || ''} onChange={(e) => setEditData({ ...editData, address: e.target.value })} />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-2">
                                        <label className="text-sm font-bold text-slate-500 ml-2">Pincode</label>
                                        <input type="text" maxLength="6" className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400 uppercase" value={editData.pincode || ''} onChange={(e) => setEditData({ ...editData, pincode: e.target.value.replace(/\D/g, "") })} />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-sm font-bold text-slate-500 ml-2">District</label>
                                        <input type="text" className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400 uppercase" value={editData.district || ''} onChange={(e) => setEditData({ ...editData, district: e.target.value })} />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-sm font-bold text-slate-500 ml-2">State</label>
                                        <input type="text" className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400 uppercase" value={editData.state || ''} onChange={(e) => setEditData({ ...editData, state: e.target.value })} />
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Admin full name</label>
                                    <input className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400 uppercase" value={editData.adminDetails?.fullName} onChange={(e) => setEditData({ ...editData, adminDetails: { ...editData.adminDetails, fullName: e.target.value } })} />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Contact number</label>
                                    <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl p-4 focus-within:border-indigo-400 transition-colors">
                                        <Phone size={18} className="text-slate-300 mr-3" />
                                        <input className="bg-transparent font-bold text-slate-700 outline-none w-full" value={editData.adminDetails?.mobile} onChange={(e) => setEditData({ ...editData, adminDetails: { ...editData.adminDetails, mobile: e.target.value } })} />
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Admin Designation</label>
                                    <select
                                        className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400"
                                        value={editData.adminDetails?.designation || 'Principal'}
                                        onChange={(e) => setEditData({ ...editData, adminDetails: { ...editData.adminDetails, designation: e.target.value } })}
                                    >
                                        <option value="Principal">Principal</option>
                                        <option value="Director">Director</option>
                                        <option value="Chairman">Chairman</option>
                                        <option value="Manager">Manager</option>
                                        <option value="Administrator">Administrator</option>
                                    </select>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Admin Login ID</label>
                                    <input
                                        type="email"
                                        className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none focus:border-indigo-400"
                                        value={editData.adminDetails?.email || ''}
                                        onChange={(e) => setEditData({ ...editData, adminDetails: { ...editData.adminDetails, email: e.target.value.replace(/\s/g, '').toLowerCase() } })}
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-black text-indigo-600 ml-2">Admin Registered Email ID (Gmail Only — For OTP Reset)</label>
                                <div className={`flex items-center bg-slate-50 border rounded-2xl p-4 transition-colors ${
                                    editData.adminDetails?.registeredEmail && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(editData.adminDetails.registeredEmail)
                                        ? 'border-rose-400 focus-within:border-rose-500'
                                        : 'border-slate-200 focus-within:border-indigo-400'
                                }`}>
                                    <Mail size={18} className="text-indigo-400 mr-3 shrink-0" />
                                    <input
                                        type="email"
                                        placeholder="e.g. principal.school@gmail.com"
                                        className="bg-transparent font-bold text-slate-700 outline-none w-full"
                                        value={editData.adminDetails?.registeredEmail || ''}
                                        onChange={(e) => setEditData({
                                            ...editData,
                                            adminDetails: {
                                                ...editData.adminDetails,
                                                registeredEmail: e.target.value.replace(/\s/g, '').toLowerCase()
                                            }
                                        })}
                                    />
                                </div>
                                {editData.adminDetails?.registeredEmail && !/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(editData.adminDetails.registeredEmail) && (
                                    <p className="text-xs font-black text-rose-500 ml-2">Must be a valid @gmail.com address! ⚠️</p>
                                )}
                            </div>

                            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Total paid</label>
                                    <input type="number" className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none" value={editData.subscription?.totalPaid} onChange={(e) => setEditData({ ...editData, subscription: { ...editData.subscription, totalPaid: Number(e.target.value) } })} />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Monthly fee</label>
                                    <input type="number" className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none" value={editData.subscription?.monthlyFee} onChange={(e) => setEditData({ ...editData, subscription: { ...editData.subscription, monthlyFee: Number(e.target.value) } })} />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-500 ml-2">Status</label>
                                    <select className="w-full p-4 bg-slate-50 rounded-2xl border border-slate-200 font-bold text-slate-700 outline-none" value={editData.subscription?.status} onChange={(e) => setEditData({ ...editData, subscription: { ...editData.subscription, status: e.target.value } })}>
                                        <option value="Active">Active</option>
                                        <option value="Terminated">Terminated</option>
                                    </select>
                                </div>
                            </div>

                            <button
                                onClick={handleUpdate}
                                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-5 rounded-[2rem] font-bold text-lg shadow-xl shadow-indigo-100 flex items-center justify-center gap-3 mt-6 transition-all active:scale-[0.98]"
                            >
                                <Save size={24} /> Save changes
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default SuperAdminDashboard;