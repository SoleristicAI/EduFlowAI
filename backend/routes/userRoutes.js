const express = require('express');
const router = express.Router();
const { protect, adminOnly, requirePermission } = require('../middleware/authMiddleware');
const canManageSession = requirePermission('manageSessionUpgrade');
const User = require('../models/User');
const Fee = require('../models/Fee');
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('cloudinary').v2;

// 🔥 CLOUDINARY SETUP FOR ADMIN ROUTES 🔥
cloudinary.config({
    cloud_name: 'raupi6es',
    api_key: '178392556982554',
    api_secret: 'Gj9McbEYgGUJ3lTEH26QXVv7II8'
});

const cloudStorage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'eduflow_avatars',
        allowedFormats: ['jpeg', 'png', 'jpg', 'webp'],
    },
});

const uploadCloudinary = multer({
    storage: cloudStorage,
    limits: { fileSize: 5000000 }
});

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

router.post('/add-teacher', protect, adminOnly, async (req, res) => {
    const {
        name, email, registeredEmail, password, subjects,
        fatherName, motherName, dob, gender, religion,
        phone, address
    } = req.body;

    try {
        const userExists = await User.findOne({ email });
        if (userExists) return res.status(400).json({ message: 'User already exists' });

        const cleanRegEmail = (registeredEmail || '').trim().toLowerCase();
        if (!cleanRegEmail || !GMAIL_REGEX.test(cleanRegEmail)) {
            return res.status(400).json({ message: 'Valid @gmail.com Registered Email ID is required! ⚠️' });
        }

        // Step 1: Find the latest teacher in THIS school
        const lastTeacher = await User.findOne({
            schoolId: req.user.schoolId,
            role: 'teacher'
        }).sort({ createdAt: -1 });

        let nextEmpId;
        if (lastTeacher && lastTeacher.employeeId && lastTeacher.employeeId.startsWith('EMP')) {
            const lastNo = parseInt(lastTeacher.employeeId.replace('EMP', ''));
            const nextNo = lastNo + 1;
            nextEmpId = `EMP${nextNo.toString().padStart(3, '0')}`;
        } else {
            nextEmpId = 'EMP001';
        }

        const teacher = await User.create({
            schoolId: req.user.schoolId,
            name,
            email,
            registeredEmail: cleanRegEmail,
            password,
            role: 'teacher',
            employeeId: nextEmpId,
            subjects,
            fatherName,
            motherName,
            dob,
            gender,
            religion,
            phone,
            address // day 78 address object (pincode, district, state, etc)
        });
        res.status(201).json({ message: `Teacher assigned with ID: ${nextEmpId}`, teacher });
    } catch (error) {
        res.status(500).json({ message: 'Server Error' });
    }
});

// Admin adds a student (STRICT AUTO ENROLLMENT NO. + DOB LOGS)
router.post('/add-student', protect, adminOnly, async (req, res) => {
    const {
        name, email, registeredEmail, password, grade,
        fatherName, motherName, dob, gender, religion, admissionNo,
        phone, address
    } = req.body;

    try {
        console.log("📥 INCOMING NEW STUDENT DATA:", { name, grade, dob, admissionNo });

        const userExists = await User.findOne({ email });
        if (userExists) return res.status(400).json({ message: 'User already exists' });

        const cleanRegEmail = (registeredEmail || '').trim().toLowerCase();
        if (!cleanRegEmail || !GMAIL_REGEX.test(cleanRegEmail)) {
            return res.status(400).json({ message: 'Valid @gmail.com Registered Email ID is required! ⚠️' });
        }

        // 🔥 EXPECTED FORMAT CALCULATION (e.g., STU10A) 🔥
        const classCode = grade ? grade.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() : "GEN";
        const expectedPrefix = `STU${classCode}`;

        // 1. Class ke saare bacchon ke enrollment number nikaalo
        const activeStudents = await User.find({
            schoolId: req.user.schoolId,
            role: 'student',
            grade: grade,
            status: { $nin: ['Alumni', 'Left'] }
        }).select('enrollmentNo');

        console.log("🔍 EXISTING ENROLLMENT NUMBERS IN DB:", activeStudents.map(s => s.enrollmentNo));

        // 2. Strict Extraction: Sirf unko padho jo current class ke pattern (STU10A) se shuru hote hain!
        const usedNumbers = activeStudents
            .map(s => {
                if (s.enrollmentNo && s.enrollmentNo.startsWith(expectedPrefix)) {
                    const numStr = s.enrollmentNo.replace(expectedPrefix, ''); // Prefix hatao
                    return numStr ? parseInt(numStr, 10) : null; // Number nikaalo
                }
                return null;
            })
            .filter(n => n !== null && !isNaN(n)) // Kachra aur null hatao
            .sort((a, b) => a - b); // Ascending order mein sort karo

        console.log("📊 CLEANED & SORTED NUMBERS:", usedNumbers);

        // 3. Exact Gap Filler Logic
        let nextNo = 1;
        for (let num of usedNumbers) {
            if (num === nextNo) {
                nextNo++;
            }
        }

        // 4. Generate Solid Enrollment No
        const nextEnrollNo = `${expectedPrefix}${nextNo.toString().padStart(3, '0')}`;
        console.log("✅ FINALLY GENERATED ID:", nextEnrollNo);

        const student = await User.create({
            schoolId: req.user.schoolId,
            name,
            email,
            registeredEmail: cleanRegEmail,
            password,
            role: 'student',
            enrollmentNo: nextEnrollNo,
            grade,
            fatherName,
            motherName,
            dob, // 🔥 DOB SAVED HERE 🔥
            gender,
            religion,
            admissionNo,
            phone,
            address
        });

        res.status(201).json({ message: `Student enrolled in ${grade} with ID: ${nextEnrollNo}`, student });
    } catch (error) {
        console.error("❌ ADD_STUDENT_CRITICAL_ERROR:", error);
        res.status(500).json({ message: 'Server Error during student creation' });
    }
});

// 🔥 FIXED: Robust Student Fetching with Transport Details
router.get('/students/:grade', protect, async (req, res) => {
    try {
        // Param aana zaruri hai
        const gradeParam = req.params.grade;
        if (!gradeParam) return res.status(400).json({ message: "Grade parameter is missing" });

        const students = await User.find({
            role: 'student',
            grade: gradeParam,
            schoolId: req.user.schoolId,
            status: { $nin: ['Alumni', 'Left'] }
        })
            .select('role name email registeredEmail enrollmentNo grade fatherName motherName dob gender religion admissionNo phone address avatar transportRoute transportStop')
            .populate({
                path: 'transportRoute',
                select: 'routeName _id' // Safely sirf jaruri cheezein hi laayega
            });

        res.json(students);
    } catch (error) {
        console.error("Student Fetch Error:", error); // Terminal mein error dekhne ke liye
        res.status(500).json({ message: 'Server Error fetching students' });
    }
});

// Admin fetching all teachers
router.get('/teachers', protect, adminOnly, async (req, res) => {
    try {
        const teachers = await User.find({
            role: { $in: ['teacher', 'finance'] },
            schoolId: req.user.schoolId
        }).select('-password');
        res.json(teachers);
    } catch (error) {
        res.status(500).json({ message: 'Server Error' });
    }
});

// Helper: Auto Emp ID for Librarian (LIB001) & Transport Incharge (TRN001) — Teachers (EMP) & Students (STU) untouched
const generateRoleEmpId = async (schoolId, role, prefix) => {
    const existing = await User.find({
        schoolId,
        role,
        employeeId: new RegExp(`^${prefix}\\d+$`)
    }).select('employeeId');

    const usedNums = existing
        .map(u => parseInt(u.employeeId.replace(prefix, ''), 10))
        .filter(n => !isNaN(n))
        .sort((a, b) => a - b);

    let nextNo = 1;
    for (const n of usedNums) {
        if (n === nextNo) nextNo++;
    }
    return `${prefix}${String(nextNo).padStart(3, '0')}`;
};

const ROLE_ID_PREFIX = {
    coordinator: 'CRD',
    finance: 'FIN',
    librarian: 'LIB',
    transport_incharge: 'TRN',
    driver: 'DRV'
};

// Purane ya naye Finance / Librarian / Transport / Driver ko missing employeeId safely assign karega
const ensureStaffEmpId = async (userDoc) => {
    if (!userDoc || userDoc.employeeId) return userDoc;
    const prefix = ROLE_ID_PREFIX[userDoc.role];
    if (!prefix) return userDoc;
    const newEmpId = await generateRoleEmpId(userDoc.schoolId, userDoc.role, prefix);
    await User.updateOne({ _id: userDoc._id }, { $set: { employeeId: newEmpId } });
    userDoc.employeeId = newEmpId;
    return userDoc;
};

router.post('/add-transport-incharge', protect, adminOnly, uploadCloudinary.single('avatar'), async (req, res) => {
    try {
        const {
            name, email, customId, password, phone, dob, gender,
            fatherName, motherName, religion,
            fullAddress, district, state, pincode
        } = req.body;

        const cleanEmail = (email || '').trim().toLowerCase();
        const cleanCustomId = (customId || '').trim().toLowerCase();
        if (!cleanEmail || !GMAIL_REGEX.test(cleanEmail)) {
            return res.status(400).json({ message: 'Valid @gmail.com Email ID is required! ⚠️' });
        }

        const existingUser = await User.findOne({ $or: [{ email: cleanEmail }, { customId: cleanCustomId }] });
        if (existingUser) return res.status(400).json({ message: 'Email or Custom ID already taken!' });

        const avatarPath = req.file ? req.file.path : 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
        const nextEmpId = await generateRoleEmpId(req.user.schoolId, 'transport_incharge', 'TRN');

        const user = await User.create({
            schoolId: req.user.schoolId,
            name, email: cleanEmail, customId: cleanCustomId, password, phone, dob, gender,
            fatherName: fatherName || '',
            motherName: motherName || '',
            religion: religion || '',
            employeeId: nextEmpId,
            role: 'transport_incharge',
            avatar: avatarPath,
            address: {
                fullAddress: fullAddress || '',
                district: district || '',
                state: state || '',
                pincode: pincode || ''
            }
        });

        res.status(201).json(user);
    } catch (error) {
        res.status(500).json({ message: 'Failed to create operator: ' + error.message });
    }
});

// Admin Update User (Supports JSON + FormData Photo Upload + School Isolation)
router.put('/update/:id', protect, adminOnly, uploadCloudinary.single('avatar'), async (req, res) => {
    try {
        const user = await User.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!user) return res.status(404).json({ message: 'User not found' });

        // Immutable / sensitive fields guard
        delete req.body._id;
        delete req.body.schoolId;
        delete req.body.createdAt;
        delete req.body.updatedAt;
        delete req.body.password;
        delete req.body.role;

        // Teacher / Coordinator Class Assignment Conflict Check
        if (['teacher', 'coordinator'].includes(user.role) && req.body.assignedClass !== undefined) {
            const assignedClassStr = String(req.body.assignedClass || '').trim().toUpperCase();
            if (assignedClassStr) {
                const classTaken = await User.findOne({
                    role: { $in: ['teacher', 'coordinator'] },
                    assignedClass: assignedClassStr,
                    schoolId: req.user.schoolId,
                    _id: { $ne: req.params.id }
                });
                if (classTaken) {
                    return res.status(400).json({ message: `CONFLICT: Class ${assignedClassStr} is already assigned to ${classTaken.name}!` });
                }
                req.body.assignedClass = assignedClassStr;
            } else {
                req.body.assignedClass = null;
            }
        }

        // Safely parse subjects when coming via FormData string
        if (typeof req.body.subjects === 'string') {
            req.body.subjects = req.body.subjects
                .split(',')
                .map(s => s.trim())
                .filter(Boolean);
        }

        // If a new photo is uploaded, save its Cloudinary URL
        if (req.file) {
            user.avatar = req.file.path;
        }

        // Address nested object update fix (works for both FormData & JSON)
        if (req.body.fullAddress !== undefined || req.body.district !== undefined || req.body.state !== undefined || req.body.pincode !== undefined) {
            user.address = {
                fullAddress: req.body.fullAddress ?? user.address?.fullAddress ?? '',
                district: req.body.district ?? user.address?.district ?? '',
                state: req.body.state ?? user.address?.state ?? '',
                pincode: req.body.pincode ?? user.address?.pincode ?? ''
            };
            delete req.body.fullAddress;
            delete req.body.district;
            delete req.body.state;
            delete req.body.pincode;
        }

        if (req.body.transportRoute && String(req.body.transportRoute) !== String(user.transportRoute)) {
            user.transportStartDate = new Date();
        }

        // Purane Librarian / Transport Incharge ko bhi missing employeeId assign kar do
        if (!user.employeeId && ROLE_ID_PREFIX[user.role]) {
            user.employeeId = await generateRoleEmpId(req.user.schoolId, user.role, ROLE_ID_PREFIX[user.role]);
        }

        if (req.body.registeredEmail !== undefined) {
            const cleanRegEmail = String(req.body.registeredEmail || '').trim().toLowerCase();
            if (cleanRegEmail && !GMAIL_REGEX.test(cleanRegEmail)) {
                return res.status(400).json({ message: 'Registered Email must be a valid @gmail.com address! ⚠️' });
            }
            req.body.registeredEmail = cleanRegEmail;
        }

        Object.assign(user, req.body);
        await user.save();

        const safeUser = user.toObject();
        delete safeUser.password;

        res.json({ message: 'Profile updated successfully! ✅', user: safeUser });
    } catch (error) {
        res.status(500).json({ message: 'Update failed: ' + error.message });
    }
});

// Admin Delete User (School-Scoped Security)
router.delete('/delete/:id', protect, adminOnly, async (req, res) => {
    try {
        const deleted = await User.findOneAndDelete({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!deleted) return res.status(404).json({ message: 'User not found' });
        res.json({ message: 'User identity purged successfully 🗑️' });
    } catch (error) {
        res.status(500).json({ message: 'Delete failed' });
    }
});

router.get('/grades/all', protect, async (req, res) => {
    try {
        const grades = await User.find({
            schoolId: req.user.schoolId,
            role: 'student'
        }).distinct('grade');
        res.json(grades.sort());
    } catch (error) {
        res.status(500).json({ message: 'Error fetching grades' });
    }
});

// --- DAY 112/118: ENHANCED FINANCE STATS (FIXED - NO INSTALLMENTS) ---
router.get('/finance/stats', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;

        const School = require('../models/School');
        const schoolDetails = await School.findById(schoolId).select('schoolName address');

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

        // 1. Fetch Today's Payments
        const todayFees = await Fee.find({
            schoolId,
            date: { $gte: today },
            status: 'Verified'
        });
        const collectedToday = todayFees.reduce((sum, f) => sum + f.amountPaid, 0);

        // 2. Fetch Monthly Payments
        const monthFees = await Fee.find({
            schoolId,
            date: { $gte: startOfMonth },
            status: 'Verified'
        });
        const collectedMonth = monthFees.reduce((sum, f) => sum + f.amountPaid, 0);

        // 3. Separate Online Payments Today
        const onlineToday = todayFees
            .filter(f => ['Online', 'PhonePe', 'Google Pay', 'Paytm', 'UPI'].includes(f.paymentMode))
            .reduce((sum, f) => sum + f.amountPaid, 0);

        // 4. Recent Payments
        const recentPayments = await Fee.find({
            schoolId,
            status: 'Verified'
        })
            .sort({ date: -1 })
            .limit(10)
            .populate('student', 'name grade enrollmentNo');

        // --- ADDED FOR NOTIFICATION BADGE START ---
        const pendingOnlineCount = await Fee.countDocuments({
            schoolId,
            status: 'Pending',
            paymentMode: 'Online'
        });

        res.json({
            schoolName: schoolDetails?.schoolName || "EduFlowAI School",
            schoolAddress: schoolDetails?.address || "Main Campus, India",
            collectedToday,
            collectedMonth,
            onlineToday,
            pendingCount: pendingOnlineCount,
            totalPending: 0, // Dashboard crash na ho isliye temporary 0 bhej rahe hain
            pendingStudentsCount: 0,
            recentPayments: recentPayments.map(p => ({
                _id: p._id,
                studentName: p.student?.name || 'Unknown',
                enrollmentNo: p.student?.enrollmentNo || 'N/A',
                grade: p.student?.grade || 'N/A',
                amount: p.amountPaid,
                paymentMode: p.paymentMode,
                date: p.date.toLocaleDateString(),
                time: p.date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }))
        });
    } catch (error) {
        console.error("Finance Stats Error:", error);
        res.status(500).json({ message: 'Stats Sync Error: ' + error.message });
    }
});

// --- DAY 90: FETCH ALL STUDENTS WITH BASIC FEE INFO ---
router.get('/finance/students-ledger/:grade', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const students = await User.find({
            role: 'student',
            grade: req.params.grade,
            schoolId: schoolId
        }).select('name enrollmentNo grade phone avatar');

        // Note: Future mein yahan total_paid calculation bhi merge karenge
        res.json(students);
    } catch (error) {
        res.status(500).json({ message: 'Ledger Fetch Error' });
    }
});

// --- DAY 119 & 279: ADD PAYMENT BY ENROLLMENT NO (WITH STRICT SESSION TAGGING) ---
router.post('/finance/add-payment', protect, async (req, res) => {
    // 🔥 NAYA: feeType destructure kar liya frontend se
    const { enrollmentNo, amountPaid, month, year, paymentMode, remarks, feeCategory, feeType } = req.body;

    try {
        const student = await User.findOne({
            enrollmentNo: enrollmentNo,
            schoolId: req.user.schoolId,
            role: 'student'
        }).populate('transportRoute'); // 🔥 NAYA: Route nikalne ke liye populate kiya

        if (!student) {
            return res.status(404).json({ message: "Student Identity Not Found! Check Enrollment No. ❌" });
        }

        const School = require('../models/School');
        const schoolData = await School.findById(req.user.schoolId).select('activeSession');

        // 🔥 TRANSPORT VS ACADEMIC LOGIC 🔥
        const isTransport = feeType === 'Transport';
        const finalFeeCategory = isTransport ? 'Transport Fees' : (feeCategory || 'General');

        const routeName = student.transportRoute ? student.transportRoute.routeName : 'N/A';
        const stopName = student.transportStop?.stopName || 'N/A';

        const finalRemarks = isTransport
            ? `TRANSPORT FEE - ROUTE: ${routeName} | STOP: ${stopName}`
            : (remarks || `PURPOSE: ${finalFeeCategory}`);

        // 🔥 NAYI PAYMENT BANA RAHE HAIN 🔥
        const feeRecord = await Fee.create({
            schoolId: req.user.schoolId,
            student: student._id,
            amountPaid: Number(amountPaid),

            session: schoolData.activeSession || '2027-2028',
            recordedGrade: student.grade,
            recordedEnrollmentNo: student.enrollmentNo,

            // 👇🔥 THE MASTER FIX: DATABASE KO CLEARLY BATA DIYA KYA HAI 🔥👇
            feeType: feeType || 'Academic',
            recordedRoute: isTransport ? routeName : null,
            recordedStop: isTransport ? stopName : null,
            // 👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆

            month,
            year: Number(year),
            paymentMode,
            remarks: finalRemarks,
            feeCategory: finalFeeCategory,
            date: new Date(),
            status: 'Verified' // School counter ki fees sidha verify hoti hai
        });

        res.status(201).json({
            message: `Payment Linked to ${student.name} Successfully! ✅`,
            feeRecord
        });
    } catch (error) {
        console.error("Payment Process Error:", error);
        res.status(500).json({ message: 'Neural Payment Protocol Failed' });
    }
});

router.get('/finance/receipt/:feeId', protect, async (req, res) => {
    try {
        const fee = await Fee.findById(req.params.feeId)
            .populate('student', 'name enrollmentNo grade phone fatherName')
            .populate({
                path: 'schoolId',
                select: 'schoolName name address phone schoolContact logo'
            });

        if (!fee) return res.status(404).json({ message: 'Receipt not found' });

        // --- DYNAMIC PURPOSE EXTRACTION (Flexible) ---
        const rawRemarks = fee.remarks || "";
        let cleanPurpose = "MONTHLY FEES";

        if (rawRemarks.toUpperCase().includes("PURPOSE:")) {
            // Case-insensitive split aur cleanup
            cleanPurpose = rawRemarks.split(/purpose:/i)[1].trim().toUpperCase();
        } else if (fee.feeCategory && fee.feeCategory !== 'General') {
            cleanPurpose = fee.feeCategory.toUpperCase();
        }

        // Date Format Fix
        const d = new Date(fee.date);
        const formattedDate = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

        const enhancedFee = fee.toObject();
        enhancedFee.displayPurpose = cleanPurpose;
        enhancedFee.formattedIssuedDate = formattedDate;
        enhancedFee.displaySchoolName = fee.schoolId?.schoolName || fee.schoolId?.name || "EDUFLOWAI INSTITUTION";

        // Contact Priority Logic: schoolContact -> phone -> fallback
        enhancedFee.displayContact = fee.schoolId?.schoolContact || fee.schoolId?.phone || "9874637875"; // Defaulting to your backend phone for now

        res.json(enhancedFee);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching receipt' });
    }
});

// --- userRoutes.js ---
// Check if finance teacher already exists in THIS school
router.get('/check-finance-exists', protect, adminOnly, async (req, res) => {
    try {
        const financeTeacher = await User.findOne({
            schoolId: req.user.schoolId,
            role: 'finance'
        });

        // Agar mil gaya toh true, warna false
        res.json({ exists: !!financeTeacher });
    } catch (error) {
        res.status(500).json({ message: 'Error checking finance record' });
    }
});

// ==========================================================
// 🔥 TRANSPORT INCHARGE CHECK ENGINE 🔥
// ==========================================================
router.get('/check-transport-incharge', protect, adminOnly, async (req, res) => {
    try {
        const incharge = await User.findOne({
            schoolId: req.user.schoolId,
            role: 'transport_incharge'
        }).select('-password'); // Pura data bhej rahe hain (name, photo, phone) UI me dikhane ke liye

        res.json({ exists: !!incharge, incharge });
    } catch (error) {
        res.status(500).json({ message: 'Error checking transport record' });
    }
});

// ==========================================================
// 🔥 LIBRARIAN CHECK ENGINE 🔥
// ==========================================================
router.get('/check-librarian', protect, adminOnly, async (req, res) => {
    try {
        const librarian = await User.findOne({
            schoolId: req.user.schoolId,
            role: 'librarian'
        }).select('-password');

        res.json({ exists: !!librarian, librarian });
    } catch (error) {
        res.status(500).json({ message: 'Error checking librarian record' });
    }
});

// ==========================================================
// 🔥 LIBRARIAN CREATION ENGINE 🔥
// ==========================================================
router.post('/add-librarian', protect, adminOnly, uploadCloudinary.single('avatar'), async (req, res) => {
    try {
        const {
            name, email, customId, password, phone, dob, gender,
            fatherName, motherName, religion,
            fullAddress, district, state, pincode
        } = req.body;

        const cleanEmail = (email || '').trim().toLowerCase();
        const cleanCustomId = (customId || '').trim().toLowerCase();
        if (!cleanEmail || !GMAIL_REGEX.test(cleanEmail)) {
            return res.status(400).json({ message: 'Valid @gmail.com Email ID is required! ⚠️' });
        }

        const existingUser = await User.findOne({ $or: [{ email: cleanEmail }, { customId: cleanCustomId }] });
        if (existingUser) return res.status(400).json({ message: 'Email or Custom ID already taken!' });

        const avatarPath = req.file ? req.file.path : 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
        const nextEmpId = await generateRoleEmpId(req.user.schoolId, 'librarian', 'LIB');

        const user = await User.create({
            schoolId: req.user.schoolId,
            name, email: cleanEmail, customId: cleanCustomId, password, phone, dob, gender,
            fatherName: fatherName || '',
            motherName: motherName || '',
            religion: religion || '',
            employeeId: nextEmpId,
            role: 'librarian',
            avatar: avatarPath,
            address: {
                fullAddress: fullAddress || '',
                district: district || '',
                state: state || '',
                pincode: pincode || ''
            }
        });

        res.status(201).json(user);
    } catch (error) {
        res.status(500).json({ message: 'Failed to create librarian: ' + error.message });
    }
});

router.get('/available-classes', protect, adminOnly, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;

        // 1. School mein jitni total classes (grades) hain wo nikalo
        const totalClasses = await User.distinct('grade', {
            schoolId,
            role: 'student'
        });

        // 2. Un classes ko nikalo jo already kisi teacher ko mil chuki hain
        const assignedClasses = await User.distinct('assignedClass', {
            schoolId,
            role: { $in: ['teacher', 'coordinator'] },
            assignedClass: { $ne: null }
        });

        // 3. Filter: Sirf wo classes jo assigned nahi hain
        const availableClasses = totalClasses.filter(c => !assignedClasses.includes(c));

        res.json(availableClasses.sort());
    } catch (error) {
        res.status(500).json({ message: 'Error fetching available classes' });
    }
});

// --- GET LIVE ADMIN DASHBOARD STATS (STUDENTS, TEACHERS, & TOTAL STAFF) ---
router.get('/admin/live-stats', protect, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const User = require('../models/User');

        // 1. Total Students counting (Left aur Alumni ko chhod kar)
        const totalStudents = await User.countDocuments({
            schoolId,
            role: 'student',
            status: { $nin: ['Alumni', 'Left'] }
        });

        // 2. 🔥 SIRF TEACHERS 🔥 (Strictly 'teacher' role)
        const totalTeachers = await User.countDocuments({
            schoolId,
            role: 'teacher'
        });

        // 3. 🔥 TOTAL STAFF 🔥 (Sare employees mila kar)
        const totalStaff = await User.countDocuments({
            schoolId,
            role: { $in: ['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'driver', 'staff'] }
        });

        res.json({
            totalStudents,
            totalTeachers,
            totalStaff // Ab totalStaff bhej rahe hain UI par
        });
    } catch (error) {
        console.error("Live Stats Error:", error);
        res.status(500).json({ message: 'Error fetching live stats' });
    }
});

// routes/userRoutes.js mein ye naya route add karo

router.get('/my-mentor', protect, async (req, res) => {
    try {
        const studentGrade = req.user.grade;
        const schoolId = req.user.schoolId;

        if (!studentGrade) {
            return res.status(400).json({ message: "No class assigned to you yet!" });
        }

        // Student ki class se match hone wala teacher dhoondo
        const mentor = await User.findOne({
            schoolId: schoolId,
            role: { $in: ['teacher', 'coordinator'] },
            assignedClass: studentGrade.toUpperCase()
        }).select('name phone avatar subjects');

        if (!mentor) {
            return res.status(200).json({ noMentor: true, message: "Class Teacher not assigned to this grade yet." });
        }

        res.json(mentor);
    } catch (error) {
        res.status(500).json({ message: "Neural Link Error: Mentor data lost." });
    }
});

// 🔥 NAYI API: Har role (Student/Teacher/Admin) ko unki aukaat aur history ke hisaab se session dikhane ke liye 🔥
router.get('/general/session-info', protect, async (req, res) => {
    try {
        const school = await require('../models/School').findById(req.user.schoolId).select('activeSession sessionStartDate');
        const active = school?.activeSession || '2026-2027';

        let historySessions = [];

        // 1. Agar student hai, toh sirf uski khud ki pass hui classes ki history nikalo
        if (req.user.role === 'student') {
            const user = await require('../models/User').findById(req.user._id).select('academicHistory');
            if (user && user.academicHistory) {
                historySessions = user.academicHistory.map(h => h.session);
            }
        }
        // 2. Admin, Finance aur Teacher ke liye poore school ki history uthao
        else {
            historySessions = await require('../models/User').distinct('academicHistory.session', { schoolId: req.user.schoolId });
        }

        // Pehle saare sessions ko mila kar ek list bana lo
        let allAvailableSessions = [...new Set([...historySessions, active])].sort().reverse();

        // 🔥 THE MASTER FIX: TEACHER TIMELINE FILTER 🔥
        // Agar role teacher hai, toh uske aane se pehle ke saare sessions array se uda do!
        if (req.user.role === 'teacher') {
            const teacherData = await require('../models/User').findById(req.user._id).select('createdAt');
            const joinDate = new Date(teacherData.createdAt);

            // Session kis mahine shuru hota hai (Default April = Month Index 3)
            const sessionStartMonth = school?.sessionStartDate ? new Date(school.sessionStartDate).getMonth() : 3;

            let joinSessionStartYear = joinDate.getFullYear();
            // Agar teacher session start hone se pehle (e.g. Jan-March) join hua tha, toh wo pichle session ka hissa hai
            if (joinDate.getMonth() < sessionStartMonth) {
                joinSessionStartYear -= 1;
            }

            // Filter kardo: Wahi session dikhao jiska Starting Year teacher ke Joining Year ke barabar ya usse bada ho
            allAvailableSessions = allAvailableSessions.filter(session => {
                if (!session || !session.includes('-')) return true;
                const sessionStartYear = parseInt(session.split('-')[0], 10);
                return sessionStartYear >= joinSessionStartYear;
            });
        }

        res.json({ activeSession: active, allAvailableSessions });
    } catch (error) {
        console.error("Session Info Error:", error);
        res.status(500).json({ message: "Failed to fetch session info" });
    }
});

// ==========================================================
// --- DAY 264: SESSION CONFIGURATION & LOCKING SYSTEM ---
// ==========================================================
router.get('/admin/session-config', protect, canManageSession, async (req, res) => {
    try {
        const grades = await User.find({ schoolId: req.user.schoolId, role: 'student' }).distinct('grade');
        const school = await require('../models/School').findById(req.user.schoolId).select('activeSession upgradedClasses');

        // Active students count per grade (Stepper UI ke liye)
        const activeCountsAgg = await User.aggregate([
            {
                $match: {
                    schoolId: req.user.schoolId,
                    role: 'student',
                    status: { $nin: ['Alumni', 'Left'] }
                }
            },
            { $group: { _id: '$grade', count: { $sum: 1 } } }
        ]);

        const gradeCounts = {};
        activeCountsAgg.forEach(item => {
            if (item._id) gradeCounts[item._id] = item.count;
        });

        const active = school?.activeSession || '2026-2027';
        const historySessions = await User.distinct('academicHistory.session', { schoolId: req.user.schoolId });
        const allAvailableSessions = [...new Set([...historySessions, active])].sort().reverse();

        res.json({
            grades: grades.filter(Boolean).sort(),
            gradeCounts,
            activeSession: active,
            upgradedClasses: school?.upgradedClasses || [],
            allAvailableSessions
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch session config." });
    }
});

// ==========================================================
// --- SESSION CONFIGURATION & MASTER WIPEOUT SYSTEM ---
// ==========================================================
router.post('/admin/finalize-session', protect, canManageSession, async (req, res) => {
    try {
        const { nextSession } = req.body;
        const school = await require('../models/School').findById(req.user.schoolId);

        // 🔥 BACKUP FREEZE: Agar promote ke time archive nahi bana tha, toh session badalne se pehle freeze kar lo 🔥
        const FeeSessionArchive = require('../models/FeeSessionArchive');
        const alreadyArchived = await FeeSessionArchive.findOne({
            schoolId: req.user.schoolId,
            session: school.activeSession
        });
        if (!alreadyArchived) {
            const { freezeSessionFinancials } = require('../utils/feeExecutiveEngine');
            await freezeSessionFinancials(req.user.schoolId);
        }

        school.activeSession = nextSession; // Naya saal shuru!
        school.upgradedClasses = []; // Purane locks clear kardo naye saal ke liye
        school.sessionStartDate = new Date(); // Jis din lock hoga, us din se pichli dates block!

        await school.save();

        // 🔥 THE GLOBAL WIPEOUT PROTOCOL (Clean Slate for New Year) 🔥
        try {
            const Notice = require('../models/Notice');
            const FeeNotice = require('../models/FeeNotice');
            const Assignment = require('../models/Assignment');
            const Submission = require('../models/Submission');
            const FeedbackSession = require('../models/FeedbackSession');
            const FeedbackResponse = require('../models/FeedbackResponse');
            const Syllabus = require('../models/Syllabus'); // 🔥 NAYA: Syllabus Model

            // 1. Wipeout All Notices
            await Notice.deleteMany({ schoolId: req.user.schoolId });
            await FeeNotice.deleteMany({ schoolId: req.user.schoolId });

            // 2. Wipeout All Assignments & Submissions
            await Assignment.deleteMany({ schoolId: req.user.schoolId });
            await Submission.deleteMany({ schoolId: req.user.schoolId });

            // 3. Wipeout All Feedbacks
            await FeedbackSession.deleteMany({ schoolId: req.user.schoolId });
            await FeedbackResponse.deleteMany({ schoolId: req.user.schoolId });

            // 4. Wipeout All Syllabus Records
            await Syllabus.deleteMany({ schoolId: req.user.schoolId });
            const Timetable = require('../models/Timetable');
            await Timetable.deleteMany({ schoolId: req.user.schoolId });

            console.log(`[MASTER RESET] Notices, Assignments, Submissions, Feedbacks, Syllabus & TIMETABLES CLEARED for school: ${req.user.schoolId} as session upgraded to ${nextSession}`);
        } catch (wipeErr) {
            console.log("Master Reset failed, but session upgraded.", wipeErr);
        }

        res.json({ message: `Session Locked! 🔒 Switched to ${nextSession}. All old tasks, notices, feedbacks & syllabus wiped! ✅` });
    } catch (error) {
        res.status(500).json({ message: "Failed to finalize session." });
    }
});

// ==========================================================
// --- DAY 264: THE MASS PROMOTION ENGINE (WITH SMART ENROLLMENT ID & CLASS LOCK) ---
// ==========================================================
router.post('/admin/promote-students', protect, canManageSession, async (req, res) => {
    try {
        const { currentSession, currentGrade, studentUpdates } = req.body;

        if (!currentGrade) {
            return res.status(400).json({ message: "Class grade is required." });
        }

        const updatesList = Array.isArray(studentUpdates) ? studentUpdates : [];

        // 🔥 MASTER FREEZE: Pehli class promote hone se THEEK PEHLE purana session lock kar lo 🔥
        const FeeSessionArchive = require('../models/FeeSessionArchive');
        const alreadyArchived = await FeeSessionArchive.findOne({
            schoolId: req.user.schoolId,
            session: currentSession
        });
        if (!alreadyArchived) {
            const { freezeSessionFinancials } = require('../utils/feeExecutiveEngine');
            await freezeSessionFinancials(req.user.schoolId);
        }

        // 🔥 ALUMNI CLOSING DUES CAPTURE (Graduation se pehle exact dues snapshot) 🔥
        const AlumniClearance = require('../models/AlumniClearance');
        const hasAlumniUpdates = updatesList.some(u => u.action === 'ALUMNI');
        const alumniDefaulterMap = {};

        if (hasAlumniUpdates) {
            const { compileExecutiveOverview } = require('../utils/feeExecutiveEngine');
            const liveSnap = await compileExecutiveOverview(req.user.schoolId, null);
            (liveSnap?.defaulters || []).forEach(d => {
                if (d._id) alumniDefaulterMap[d._id.toString()] = d;
            });
        }

        for (let update of updatesList) {
            const student = await User.findById(update.studentId);
            if (!student) continue;

            if (!student.academicHistory) student.academicHistory = [];

            const oldGrade = student.grade;

            // 1. Archive Current Data
            student.academicHistory.push({
                session: currentSession,
                gradePassed: oldGrade,
                promotedTo: update.action === 'PROMOTE' ? update.newGrade : oldGrade,
                isRepeater: update.action === 'REPEAT'
            });

            // 2. Process Status & Smart ID Generation (Fixed Prefix Stripping)
            if (update.action === 'ALUMNI') {
                student.status = 'Alumni';

                const def = alumniDefaulterMap[student._id.toString()] || null;
                const closingAcademic = Number(def?.academicPending) || 0;
                const closingExtra = Number(def?.extraChargesPending) || 0;
                const closingTransport = Number(def?.transportPending) || 0;
                const totalClosing = Number(def?.totalPending) || (closingAcademic + closingExtra + closingTransport);

                await AlumniClearance.findOneAndUpdate(
                    { schoolId: req.user.schoolId, student: student._id },
                    {
                        schoolId: req.user.schoolId,
                        student: student._id,
                        studentName: student.name || '',
                        lastGrade: oldGrade || '',
                        lastEnrollmentNo: student.enrollmentNo || '',
                        phone: student.phone || '',
                        graduatedSession: currentSession,
                        graduatedAt: new Date(),
                        closingAcademicDue: closingAcademic,
                        closingExtraDue: closingExtra,
                        closingTransportDue: closingTransport,
                        totalClosingDue: totalClosing,
                        totalRecovered: 0,
                        totalWaived: 0,
                        waiveReason: '',
                        remainingDue: totalClosing,
                        clearanceStatus: totalClosing > 0 ? 'PENDING' : 'CLEARED',
                        clearedAt: totalClosing > 0 ? null : new Date(),
                        recoveryPayments: []
                    },
                    { upsert: true, new: true }
                );
            } else if (update.action === 'PROMOTE' && update.newGrade) {
                student.grade = update.newGrade;

                const cleanGrade = update.newGrade.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                const expectedPrefix = `STU${cleanGrade}`;

                const activeStudentsInNewClass = await User.find({
                    schoolId: student.schoolId,
                    role: 'student',
                    grade: update.newGrade,
                    status: { $nin: ['Alumni', 'Left'] },
                    _id: { $ne: student._id }
                }).select('enrollmentNo');

                const usedNumbers = activeStudentsInNewClass
                    .map(s => {
                        if (s.enrollmentNo && s.enrollmentNo.startsWith(expectedPrefix)) {
                            const numStr = s.enrollmentNo.replace(expectedPrefix, '');
                            const parsed = parseInt(numStr, 10);
                            return !isNaN(parsed) ? parsed : null;
                        }
                        return null;
                    })
                    .filter(n => n !== null)
                    .sort((a, b) => a - b);

                let nextNo = 1;
                for (let num of usedNumbers) {
                    if (num === nextNo) nextNo++;
                }

                student.enrollmentNo = `${expectedPrefix}${nextNo.toString().padStart(3, '0')}`;
            }

            await student.save();
        }

        // 🔥 LOCK THE CLASS AFTER PROMOTION (Works even if class had 0 active students) 🔥
        const school = await require('../models/School').findById(req.user.schoolId);
        if (!school.upgradedClasses.includes(currentGrade)) {
            school.upgradedClasses.push(currentGrade);
            await school.save();
        }

        res.json({
            message: updatesList.length > 0
                ? `Class ${currentGrade} locked! ${updatesList.length} student(s) processed safely. 🔒`
                : `Class ${currentGrade} locked (0 active students). 🔒`
        });
    } catch (error) {
        console.error("Promotion Engine Error:", error);
        res.status(500).json({ message: "Critical Server Error: " + error.message });
    }
});

// 🔥 NAYA ROUTE: FETCH GRADES WITH STUDENT COUNTS 🔥
router.get('/grades/with-counts', protect, async (req, res) => {
    try {
        const User = require('../models/User');
        const gradesData = await User.aggregate([
            {
                $match: {
                    schoolId: req.user.schoolId,
                    role: 'student',
                    grade: { $ne: null },
                    status: { $nin: ['Alumni', 'Left'] } // Sirf active bacche count honge
                }
            },
            {
                $group: {
                    _id: '$grade',
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } } // Class ke naam se alphabetically sort
        ]);

        // Clean formatting for frontend
        const formattedGrades = gradesData.map(g => ({
            grade: g._id,
            count: g.count
        }));

        res.json(formattedGrades);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching grades data' });
    }
});

// ==========================================================
// 🔥 PREMIUM BIRTHDAY ENGINE (TIMEZONE LOCKED) 🔥
// ==========================================================
router.get('/student/birthday-wish', protect, async (req, res) => {
    try {
        // Hamesha fresh data DB se nikalenge
        const User = require('../models/User');
        const user = await User.findById(req.user._id);

        if (!user || !user.dob) return res.json({ isBirthday: false });

        // 🔥 TIMEZONE HACK: UTC Time ko strict Indian Standard Time (+05:30) mein convert karna
        const today = new Date();
        today.setHours(today.getHours() + 5);
        today.setMinutes(today.getMinutes() + 30);
        const currentMonth = today.getUTCMonth();
        const currentDay = today.getUTCDate();

        // DOB ko bhi IST mein convert karenge taaki koi date peeche shift na ho
        const dobDate = new Date(user.dob);
        dobDate.setHours(dobDate.getHours() + 5);
        dobDate.setMinutes(dobDate.getMinutes() + 30);
        const dobMonth = dobDate.getUTCMonth();
        const dobDay = dobDate.getUTCDate();

        // EXACT MATCH
        if (currentMonth === dobMonth && currentDay === dobDay) {

            const wishes = [
                "May your special day be filled with limitless joy and massive success!",
                "Wishing you a day as brilliant and unique as your potential!",
                "Another year older, another year of becoming absolutely unstoppable!",
                "Keep shining, keep growing! Have an extraordinary birthday today!",
                "May this year bring you closer to all your biggest dreams!",
                "Happy Birthday! The world is yours to conquer today and always.",
                "Here is to a brilliant mind and a beautiful soul. Have a blast!",
                "Celebrate yourself today! You are destined for greatness.",
                "May your day be painted with colors of joy, success, and fun!",
                "Wishing you a blockbuster year ahead full of high scores and happiness!",
                "Happy Birthday! Keep crushing your goals and making everyone proud.",
                "Dream big, work hard, and enjoy your special day to the fullest!",
                "A very Happy Birthday! May your journey ahead be incredibly epic.",
                "Shine bright today! You have got the magic to change the world.",
                "Sending you the biggest virtual hug on your special day!",
                "May your birthday be just the start of a year filled with good luck!",
                "Happy Birthday! Keep learning, keep thriving, keep being amazing.",
                "Wishing you an adventure-filled year ahead. Enjoy your day!",
                "Your potential is endless. Have a fantastic and joyful birthday!",
                "Cheers to you! May today bring everything you have wished for."
            ];

            // Har saal sirf 1 nayi wish lock hogi
            const currentYear = today.getUTCFullYear();
            const seed = (user._id.toString().charCodeAt(0) + currentYear) % wishes.length;
            const selectedWish = wishes[seed];

            res.json({ isBirthday: true, wish: selectedWish, name: user.name.split(' ')[0] });
        } else {
            res.json({ isBirthday: false });
        }
    } catch (error) {
        console.error("Birthday engine error:", error);
        res.status(500).json({ message: "Birthday engine error." });
    }
});

// ==========================================================
// 🔥 GLOBAL SEARCH ENGINE (Admin Dashboard) 🔥
// ==========================================================
router.get('/search', protect, adminOnly, async (req, res) => {
    try {
        const searchQuery = req.query.query;

        if (!searchQuery) {
            return res.status(400).json([]);
        }

        // Case-insensitive regex banaya taaki 'a' likhne par 'Arjun' bhi aaye
        const regex = new RegExp(searchQuery, 'i');

        // Database mein Name, Enrollment No, Admission No, ya Custom ID search karo
        const results = await User.find({
            schoolId: req.user.schoolId, // Sirf apne school ke bache/staff dikhega
            status: { $nin: ['Alumni', 'Left'] }, // Chhod ke gaye hue na aaye
            $or: [
                { name: regex },
                { enrollmentNo: regex },
                { admissionNo: regex },
                { employeeId: regex },
                { customId: regex }
            ]
        })
            .select('name role grade enrollmentNo admissionNo employeeId customId assignedClass avatar') // Sirf zaroori data
            .limit(15); // Maximum 15 results taaki dropdown fast load ho

        // Frontend mein humne usko role ke hisaab se filter kiya hai (student, faculty, finance)
        res.json(results);
    } catch (error) {
        console.error("Global Search Error:", error);
        res.status(500).json({ message: 'Search Engine Offline' });
    }
});

// --- GET ALL CAMPUS STAFF FOR ADMIN DASHBOARD & MANAGE USERS ---
router.get('/admin/all-staff', protect, adminOnly, async (req, res) => {
    try {
        const staffMembers = await User.find({
            schoolId: req.user.schoolId,
            role: { $in: ['teacher', 'coordinator', 'finance', 'librarian', 'transport_incharge', 'driver', 'staff'] }
        })
            .select('-password')
            .sort({ role: 1, name: 1 });

        // Sequential check so existing/new drivers, librarians & transport incharges never get duplicate IDs
        for (const member of staffMembers) {
            if (!member.employeeId && ROLE_ID_PREFIX[member.role]) {
                await ensureStaffEmpId(member);
            }
        }

        res.json(staffMembers);
    } catch (error) {
        console.error("Fetch All Staff Error:", error);
        res.status(500).json({ message: 'Failed to load staff directory' });
    }
});

// ==========================================================
// 🔥 ADD COORDINATOR (With Wing Scope & Default Permissions) 🔥
// ==========================================================
router.post('/add-coordinator', protect, adminOnly, uploadCloudinary.single('avatar'), async (req, res) => {
    try {
        const {
            name, email, registeredEmail, password, phone, dob, gender,
            fatherName, motherName, religion, designation, subjects, assignedClass,
            fullAddress, district, state, pincode
        } = req.body;

        const cleanEmail = (email || '').trim().toLowerCase();
        const cleanRegEmail = (registeredEmail || cleanEmail).trim().toLowerCase();
        if (!cleanRegEmail || !GMAIL_REGEX.test(cleanRegEmail)) {
            return res.status(400).json({ message: 'Valid @gmail.com Registered Email ID is required! ⚠️' });
        }

        const existingUser = await User.findOne({ email: cleanEmail });
        if (existingUser) return res.status(400).json({ message: 'Email already taken!' });

        let allowedClasses = [];
        if (Array.isArray(req.body.allowedClasses)) {
            allowedClasses = req.body.allowedClasses;
        } else if (typeof req.body.allowedClasses === 'string' && req.body.allowedClasses.trim()) {
            try {
                const parsed = JSON.parse(req.body.allowedClasses);
                allowedClasses = Array.isArray(parsed) ? parsed : req.body.allowedClasses.split(',').map(s => s.trim()).filter(Boolean);
            } catch {
                allowedClasses = req.body.allowedClasses.split(',').map(s => s.trim()).filter(Boolean);
            }
        }

        let permissions = {
            proxyAttendance: true,
            manageStaffAttendance: true,
            viewTeachingLogs: true,
            manageTeachingPlans: false,
            manageArrangements: true,
            manageTimetable: false,
            manageDatesheet: false,
            manageFeedback: false,
            manageNotices: false,
            manageAdmitCards: false,
            manageCalendar: false,
            manageSessionUpgrade: false
        };
        if (req.body.permissions) {
            try {
                const p = typeof req.body.permissions === 'string' ? JSON.parse(req.body.permissions) : req.body.permissions;
                permissions = { ...permissions, ...p };
            } catch {}
        }

        // Subjects parse (array ya comma-separated string dono chalega)
        let parsedSubjects = [];
        if (Array.isArray(subjects)) {
            parsedSubjects = subjects.map(s => String(s).trim()).filter(Boolean);
        } else if (typeof subjects === 'string' && subjects.trim()) {
            parsedSubjects = subjects.split(',').map(s => s.trim()).filter(Boolean);
        }

        // Optional Class Teacher assignment + conflict check
        let cleanAssignedClass = assignedClass ? String(assignedClass).trim().toUpperCase() : null;
        if (cleanAssignedClass) {
            const classTaken = await User.findOne({
                role: { $in: ['teacher', 'coordinator'] },
                assignedClass: cleanAssignedClass,
                schoolId: req.user.schoolId
            });
            if (classTaken) {
                return res.status(400).json({ message: `CONFLICT: Class ${cleanAssignedClass} is already assigned to ${classTaken.name}!` });
            }
        }

        const nextEmpId = await generateRoleEmpId(req.user.schoolId, 'coordinator', 'CRD');
        const avatarPath = req.file ? req.file.path : 'https://cdn-icons-png.flaticon.com/512/149/149071.png';

        const coordinator = await User.create({
            schoolId: req.user.schoolId,
            name,
            email: cleanEmail,
            registeredEmail: cleanRegEmail,
            password,
            role: 'coordinator',
            employeeId: nextEmpId,
            designation: designation || 'Academic Coordinator',
            subjects: parsedSubjects,
            assignedClass: cleanAssignedClass,
            allowedClasses,
            permissions,
            phone: phone || '',
            dob,
            gender,
            fatherName: fatherName || '',
            motherName: motherName || '',
            religion: religion || '',
            avatar: avatarPath,
            address: {
                fullAddress: fullAddress || '',
                district: district || '',
                state: state || '',
                pincode: pincode || ''
            }
        });

        const safe = coordinator.toObject();
        delete safe.password;
        res.status(201).json({ message: `Coordinator created with ID: ${nextEmpId} ✅`, user: safe });
    } catch (error) {
        res.status(500).json({ message: 'Failed to create coordinator: ' + error.message });
    }
});

// ==========================================================
// 🔥 ADMIN PERMISSION DELEGATION SWITCH (Any Teacher / Coordinator) 🔥
// ==========================================================
router.put('/permissions/:id', protect, adminOnly, async (req, res) => {
    try {
        const target = await User.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!target) return res.status(404).json({ message: 'Staff member not found' });

        if (!['teacher', 'coordinator'].includes(target.role)) {
            return res.status(400).json({ message: 'Delegated permissions can only be assigned to Teachers or Coordinators.' });
        }

        const { permissions, allowedClasses, designation } = req.body;
        if (permissions && typeof permissions === 'object') {
            target.permissions = {
                proxyAttendance: Boolean(permissions.proxyAttendance),
                manageTimetable: Boolean(permissions.manageTimetable),
                manageDatesheet: Boolean(permissions.manageDatesheet),
                manageStaffAttendance: Boolean(permissions.manageStaffAttendance),
                viewTeachingLogs: Boolean(permissions.viewTeachingLogs),
                manageTeachingPlans: Boolean(permissions.manageTeachingPlans),
                manageArrangements: Boolean(permissions.manageArrangements),
                manageFeedback: Boolean(permissions.manageFeedback),
                manageNotices: Boolean(permissions.manageNotices),
                manageAdmitCards: Boolean(permissions.manageAdmitCards),
                manageCalendar: Boolean(permissions.manageCalendar),
                manageSessionUpgrade: Boolean(permissions.manageSessionUpgrade)
            };
        }
        if (Array.isArray(allowedClasses)) {
            target.allowedClasses = allowedClasses;
        }
        if (designation !== undefined) {
            target.designation = String(designation || '').trim();
        }

        await target.save();
        const safe = target.toObject();
        delete safe.password;

        res.json({ message: `Permissions updated for ${target.name}! ✅`, user: safe });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update permissions: ' + error.message });
    }
});

// ==========================================================
// 🔥 FETCH SINGLE USER PROFILE (For Search & ManageUsers) 🔥
// ==========================================================
router.get('/:id', protect, async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('-password');

        if (!user) return res.status(404).json({ message: 'User not found' });

        // Security Check: Dusre school ka admin access na kar paaye
        if (user.schoolId.toString() !== req.user.schoolId.toString()) {
            return res.status(403).json({ message: 'Unauthorized access to this profile' });
        }

        // Auto-assign DRV/LIB/TRN ID if missing
        await ensureStaffEmpId(user);

        res.json(user);
    } catch (error) {
        console.error("Profile Fetch Error:", error);
        res.status(500).json({ message: 'Error fetching profile' });
    }
});

module.exports = router;