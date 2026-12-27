const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const crypto = require('crypto');

const { sendOTPEmail } = require('../utils/sendEmail');

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

// Har role ke liye exact recovery email nikalega
const resolveRecoveryEmail = (user) => {
    const role = (user.role || '').toLowerCase();
    if (['student', 'teacher', 'coordinator', 'finance', 'admin'].includes(role)) {
        if (user.registeredEmail && GMAIL_REGEX.test(user.registeredEmail.trim())) {
            return user.registeredEmail.trim().toLowerCase();
        }
        // Purane accounts agar pehle se real @gmail.com par bane hon toh fallback
        if (user.email && GMAIL_REGEX.test(user.email.trim())) {
            return user.email.trim().toLowerCase();
        }
        return '';
    }
    // Admin, Superadmin, Librarian, Transport Incharge, Driver ki real email `email` mein hoti hai
    return (user.registeredEmail || user.email || '').trim().toLowerCase();
};

// Privacy mask: rahulsharma@gmail.com -> ra*******ma@gmail.com
const maskEmail = (email) => {
    if (!email || !email.includes('@')) return '';
    const [local, domain] = email.split('@');
    if (local.length <= 3) return `${local[0]}***@${domain}`;
    return `${local.slice(0, 2)}${'*'.repeat(Math.min(6, local.length - 3))}${local.slice(-2)}@${domain}`;
};

// ==========================================================
// 1. UNIVERSAL SEND OTP PROTOCOL (Sends to Registered Gmail)
// ==========================================================
const sendResetOTP = async (req, res) => {
    try {
        const { identity } = req.body;
        if (!identity || !identity.trim()) {
            return res.status(400).json({ message: 'Please enter your Login ID! ⚠️' });
        }

        const searchKey = identity.trim();

        const user = await User.findOne({
            $or: [
                { email: searchKey.toLowerCase() },
                { phone: searchKey },
                { customId: searchKey.toLowerCase() },
                { enrollmentNo: searchKey.toUpperCase() },
                { employeeId: searchKey.toUpperCase() }
            ]
        }).populate('schoolId', 'schoolName logo');

        if (!user) {
            return res.status(404).json({ message: 'Account not found! Please check your Login ID. ⚠️' });
        }

        if (user.status === 'Alumni' || user.status === 'Left') {
            return res.status(403).json({ message: 'Archived accounts cannot reset password. Contact school office.' });
        }

        const recoveryEmail = resolveRecoveryEmail(user);
        if (!recoveryEmail) {
            return res.status(400).json({
                message: 'No Registered Gmail ID linked to this account! Please ask your School Admin to add your @gmail.com ID.'
            });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        user.resetOTP = otp;
        user.otpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
        await user.save();

        const emailResult = await sendOTPEmail({
            toEmail: recoveryEmail,
            userName: user.name,
            otp,
            role: user.role,
            loginId: user.customId || user.email || '',
            accountId: user.role === 'student' ? (user.enrollmentNo || '') : (user.employeeId || ''),
            schoolName: user.schoolId?.schoolName || '',
            schoolLogo: user.schoolId?.logo || ''
        });

        const masked = maskEmail(recoveryEmail);

        res.json({
            message: emailResult.devMode
                ? `OTP generated for ${masked} (Dev Mode — check server terminal)`
                : `6-digit OTP sent to ${masked} ✅`,
            maskedEmail: masked,
            devMode: emailResult.devMode
        });
    } catch (error) {
        console.error('SEND_OTP_ERROR:', error);
        res.status(500).json({ message: error.message || 'Failed to send OTP. Please try again.' });
    }
};

// ==========================================================
// 2. UNIVERSAL RESET PASSWORD PROTOCOL
// ==========================================================
const resetPassword = async (req, res) => {
    try {
        const { identity, otp, newPassword } = req.body;
        if (!identity || !otp || !newPassword) {
            return res.status(400).json({ message: 'Identity, OTP, and New Password are required! ⚠️' });
        }
        if (String(newPassword).trim().length < 6) {
            return res.status(400).json({ message: 'Password must be at least 6 characters long! ⚠️' });
        }

        const searchKey = identity.trim();

        const user = await User.findOne({
            $or: [
                { email: searchKey.toLowerCase() },
                { phone: searchKey },
                { customId: searchKey.toLowerCase() },
                { enrollmentNo: searchKey.toUpperCase() },
                { employeeId: searchKey.toUpperCase() }
            ],
            resetOTP: String(otp).trim(),
            otpExpires: { $gt: Date.now() }
        });

        if (!user) {
            return res.status(400).json({ message: 'Invalid or Expired OTP! Please request a new one. ❌' });
        }

        user.password = newPassword;
        user.resetOTP = undefined;
        user.otpExpires = undefined;
        await user.save();

        res.json({ message: 'Password updated successfully! You can login now. 🔐' });
    } catch (error) {
        console.error('RESET_PASSWORD_ERROR:', error);
        res.status(500).json({ message: 'Password reset failed. Please try again.' });
    }
};

const registerUser = async (req, res) => {
    const {
        name, email, registeredEmail, password, role, grade, subjects, schoolId,
        fatherName, motherName, dob, gender, religion, admissionNo,
        phone, address, assignedClass, customId
    } = req.body;

    try {
        // 🔥 Custom ID / Email Collision Check 🔥
        if (customId) {
            const customIdExists = await User.findOne({ customId });
            if (customIdExists) return res.status(400).json({ message: `The ID '${customId}' is already taken by another user!` });
        }
        
        const userExists = await User.findOne({ email });
        let cleanRegEmail = (registeredEmail || '').trim().toLowerCase();
        if (['student', 'teacher', 'finance'].includes(role)) {
            if (!cleanRegEmail || !GMAIL_REGEX.test(cleanRegEmail)) {
                return res.status(400).json({ message: 'Valid @gmail.com Registered Email ID is required! ⚠️' });
            }
        } else if (cleanRegEmail && !GMAIL_REGEX.test(cleanRegEmail)) {
            return res.status(400).json({ message: 'Registered Email must be a valid @gmail.com address! ⚠️' });
        }
        if (userExists) return res.status(400).json({ message: 'User Email already exists' });

        let generatedId = "";
        const currentSchoolId = schoolId || req.user?.schoolId;

        // --- CONFLICT CHECKS ---
        if (role === 'finance') {
            const existingFinance = await User.findOne({ schoolId: currentSchoolId, role: 'finance' });
            if (existingFinance) return res.status(400).json({ message: "CRITICAL: Finance operator already exists!" });
        }

        // 🔥 TRANSPORT INCHARGE CONFLICT CHECK 🔥
        if (role === 'transport_incharge') {
            const existingTransport = await User.findOne({ schoolId: currentSchoolId, role: 'transport_incharge' });
            if (existingTransport) return res.status(400).json({ message: "CRITICAL: A Transport Incharge already exists for this school!" });
        }

        if (role === 'student') {
            // ... tera purana student id logic ...
        } else if (role === 'teacher' || role === 'finance') {
            // ... tera purana teacher id logic ...
        }

        const user = await User.create({
            name, email, registeredEmail: cleanRegEmail, password, role, grade,
            customId: role === 'transport_incharge' ? customId : undefined, // 🔥 Save Custom ID
            enrollmentNo: role === 'student' ? generatedId : undefined,
            employeeId: (role === 'teacher' || role === 'finance') ? generatedId : undefined,
            assignedClass: role === 'teacher' ? assignedClass : undefined,
            subjects, schoolId: currentSchoolId, fatherName, motherName, dob, gender, religion, admissionNo, phone, address
        });

        if (user) {
            res.status(201).json({
                ...user._doc,
                generatedId: customId || generatedId,
                token: generateToken(user._id),
            });
        } else {
            res.status(400).json({ message: 'Invalid user data' });
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server Error in Registration' });
    }
};

// ==========================================================
// 3. UNIVERSAL LOGIN PROTOCOL (For Rajat)
// ==========================================================
const authUser = async (req, res) => {
    const { email, password } = req.body; // Frontend abhi bhi email field mein bhejta hai
    const searchKey = email.trim();
    
    // 🔥 MASTER LOGIN FIX: Email, Phone, CustomID, Enrollment sab se login hoga! 🔥
    const user = await User.findOne({ 
        $or: [
            { email: searchKey.toLowerCase() },
            { phone: searchKey },
            { customId: searchKey.toLowerCase() },
            { enrollmentNo: searchKey.toUpperCase() },
            { employeeId: searchKey.toUpperCase() }
        ]
    }).populate('schoolId');

    if (user && (await require('bcryptjs').compare(password, user.password))) {
        
        if (user.role !== 'superadmin' && user.schoolId) {
            if (user.schoolId.subscription?.status === 'Terminated' || user.schoolId.isDeleted === true) {
                return res.status(403).json({ 
                    message: "Access Denied 🛑: Your institution's node is currently Terminated/Inactive." 
                });
            }
        }

        if (user.status === 'Alumni' || user.status === 'Left') {
            return res.status(403).json({ message: "Account Archived 🎓: Ex-Students cannot access." });
        }
        
        res.json({
            _id: user._id,
            name: user.name,
            email: user.email,
            registeredEmail: user.registeredEmail || '',
            customId: user.customId,
            role: user.role,
            grade: user.grade,
            assignedClass: user.assignedClass,
            schoolData: user.schoolId,
            schoolId: user.schoolId?._id,
            avatar: user.avatar,
            fatherName: user.fatherName,
            motherName: user.motherName,
            dob: user.dob,
            gender: user.gender,
            religion: user.religion,
            admissionNo: user.admissionNo,
            phone: user.phone,
            address: user.address,
            enrollmentNo: user.enrollmentNo,
            employeeId: user.employeeId,
            subjects: user.subjects,
            designation: user.designation || '',
            allowedClasses: user.allowedClasses || [],
            permissions: user.permissions || {},
            baseSalary: user.baseSalary || 0,
            token: generateToken(user._id),
        });
    } else {
        res.status(401).json({ message: 'Invalid Credentials! Check your ID or Password.' });
    }
};

const changePassword = async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id);

    if (user && (await require('bcryptjs').compare(oldPassword, user.password))) {
        user.password = newPassword;
        await user.save();
        res.json({ message: 'Password Encryption Updated! 🔐' });
    } else {
        res.status(401).json({ message: 'Your current password is incorrect ❌' });
    }
};

module.exports = { registerUser, authUser, changePassword, sendResetOTP, resetPassword };