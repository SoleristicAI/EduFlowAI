const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    registeredEmail: { type: String, trim: true, lowercase: true, default: '' },
    password: { type: String, required: true },
    
    // 🔥 NAYA FIELD: Custom Login ID (For Transport Incharge)
    customId: { type: String, unique: true, sparse: true }, 

    role: { 
        type: String, 
        enum: ['student', 'teacher', 'coordinator', 'admin', 'superadmin', 'finance', 'transport_incharge', 'driver', 'librarian'], 
        default: 'student' 
    },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School' }, 
    
    fatherName: String,
    motherName: String,
    dob: Date,
    gender: { type: String, enum: ['Male', 'Female', 'Other'] },
    religion: String,
    admissionNo: String, 
    
    phone: String,
    address: {
        pincode: String,
        district: String,
        state: String,
        country: { type: String, default: 'India' },
        fullAddress: String
    },
    
    avatar: { 
        type: String, 
        default: 'https://cdn-icons-png.flaticon.com/512/149/149071.png' 
    },
    
    enrollmentNo: String, 
    employeeId: String,   
    
    grade: String, 
    assignedClass: { type: String, default: null }, 
    subjects: [String],
    designation: { type: String, default: '' },
    allowedClasses: { type: [String], default: [] }, // [] ya ['ALL'] = saari classes (Coordinator / Proxy ke liye)
    permissions: {
        proxyAttendance: { type: Boolean, default: false },
        manageTimetable: { type: Boolean, default: false },
        manageDatesheet: { type: Boolean, default: false },
        manageStaffAttendance: { type: Boolean, default: false },
        viewTeachingLogs: { type: Boolean, default: false },
        manageTeachingPlans: { type: Boolean, default: false },
        manageArrangements: { type: Boolean, default: false },
        manageFeedback: { type: Boolean, default: false },
        manageNotices: { type: Boolean, default: false },
        manageAdmitCards: { type: Boolean, default: false },
        manageCalendar: { type: Boolean, default: false },
        manageSessionUpgrade: { type: Boolean, default: false }
    },
    // Payroll ready fields (Batch 2 ke liye)
    baseSalary: { type: Number, default: 0 },
    paidLeaveAllowance: { type: Number, default: null }, // null = school default use hoga
    bankDetails: {
        accountHolder: { type: String, default: '' },
        bankName: { type: String, default: '' },
        accountNumber: { type: String, default: '' },
        ifscCode: { type: String, default: '' },
        upiId: { type: String, default: '' }
    },
    status: { 
        type: String, 
        enum: ['Active', 'Alumni', 'Left'], 
        default: 'Active' 
    },

    transportRoute: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Route', 
        default: null 
    },
    transportStop: {
        stopName: { type: String, default: null },
        price: { type: Number, default: 0 }
    },
    transportStartDate: { 
        type: Date, 
        default: null 
    },

    staffTransportFeeOverride: {
        mode: { type: String, enum: ['INHERIT', 'FREE', 'CUSTOM'], default: 'INHERIT' },
        customFee: { type: Number, default: 0 }
    },
    
    academicHistory: [{
        session: String,       
        gradePassed: String,   
        promotedTo: String,    
        isRepeater: Boolean    
    }],
    resetOTP: String,
    otpExpires: Date,
    fcmTokens: [{
        token: { type: String, required: true },
        platform: { type: String, enum: ['android', 'ios', 'web'], default: 'android' },
        deviceName: { type: String, default: '' },
        updatedAt: { type: Date, default: Date.now }
    }],
}, { timestamps: true });

// 🔥 BUG FIX: Modern Mongoose Async Hook 🔥
userSchema.pre('save', async function() {
    if (!this.isModified('password')) {
        return; 
    }
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

module.exports = mongoose.model('User', userSchema);