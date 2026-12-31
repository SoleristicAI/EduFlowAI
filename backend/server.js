const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const dotenv = require('dotenv');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db.js');
const upload = require('./middleware/uploadMiddleware');

// Routes Import
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const timetableRoutes = require('./routes/timetableRoutes');
const feeRoutes = require('./routes/feeRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const noticeRoutes = require('./routes/noticeRoutes');
const supportRoutes = require('./routes/supportRoutes');
const syllabusRoutes = require('./routes/syllabusRoutes');
const libraryRoutes = require('./routes/libraryRoutes');
const liveClassRoutes = require('./routes/liveClassRoutes');
const superAdminRoutes = require('./routes/superAdminRoutes');
const schoolRoutes = require('./routes/schoolRoutes');
const technicalRoutes = require('./routes/technicalRoutes');
const homeworkRoutes = require('./routes/homeworkRoutes');
const feeNoticeRoutes = require('./routes/feeNoticeRoutes');
const leaveRoutes = require('./routes/leaveRoutes');
const studentRoutes = require('./routes/studentRoutes');
const examSyllabusRoutes = require('./routes/examSyllabusRoutes');
const datesheetRoutes = require('./routes/datesheetRoutes');
const admitCardRoutes = require('./routes/admitCardRoutes');
const resultRoutes = require('./routes/resultRoutes');
const academicCalendarRoutes = require('./routes/academicCalendarRoutes');
const feedbackRoutes = require('./routes/feedbackRoutes');
const leadRoutes = require('./routes/leadRoutes');
const transportRoutes = require('./routes/transportRoutes');

dotenv.config();

// Database Connection
connectDB();
require('./utils/pushService').initFirebase();
require('./utils/paymentCron');
require('./utils/penaltyCron');

const app = express();

const { processBusLocation } = require('./utils/transportLocationEngine');

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Routes ko socket access dene ke liye
app.set('io', io);

// 🔥 SOCKET.IO EVENT ENGINE (Bus Room + Fleet Radar + Personal Alerts) 🔥
io.on('connection', (socket) => {
    socket.on('join_bus_room', (vehicleId) => {
        if (vehicleId) socket.join(String(vehicleId));
    });

    socket.on('join_fleet_room', (schoolId) => {
        if (schoolId) socket.join(`fleet_${String(schoolId)}`);
    });

    socket.on('join_user_room', (userId) => {
        if (userId) socket.join(`user_${String(userId)}`);
    });

    socket.on('send_location', async (data) => {
        try {
            if (!data?.vehicleId) return;
            await processBusLocation(io, {
                vehicleId: data.vehicleId,
                latitude: data.latitude,
                longitude: data.longitude,
                speed: data.speed || 0,
                speedUnit: data.speedUnit || 'mps',
                heading: data.heading || 0,
                source: 'DRIVER_PHONE'
            });
        } catch (err) {
            console.error('SOCKET_LOC_ERR:', err.message);
        }
    });
});

/* =========================
   CORS CONFIGURATION
========================= */

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",

  "https://eduflowai.uk",
  "https://www.eduflowai.uk",

  "https://eduflowai-iota.vercel.app",

  "https://eazypay.icicibank.com",
  "https://eazypayuat.icicibank.com",
];

app.use(cors({
  origin: function (origin, callback) {
    // 🔥 YAHAN SE CONSOLE.LOG HATA DIYA HAI TAACI TERMINAL KACHRA NA HO 🔥
    
    if (!origin) {
      return callback(null, true);
    }

    if (
      allowedOrigins.includes(origin) ||
      origin.endsWith(".vercel.app")
    ) {
      return callback(null, true);
    }

    console.log("Blocked Origin:", origin); // Sirf tab print hoga jab koi galat jagah se hack karne ki koshish karega
    return callback(new Error(`Not allowed by CORS: ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Origin",
    "X-Requested-With",
    "Content-Type",
    "Accept",
    "Authorization",
  ],
}));

// Preflight requests handle karega
app.options('*', cors());

/* ========================= */

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Static Uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Upload Route
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "No file uploaded" });
  }

  res.send(`/${req.file.path.replace(/\\/g, "/")}`);
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/fees', require('./routes/eazypayRoutes'));
app.use('/api/fees', feeRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/syllabus', syllabusRoutes);
app.use('/api/library', libraryRoutes);
app.use('/api/liveclass', liveClassRoutes);
app.use('/api/superadmin', superAdminRoutes);
app.use('/api/school', schoolRoutes);
app.use('/api/technical', technicalRoutes);
app.use('/api/homework', homeworkRoutes);
app.use('/api/fee-notices', feeNoticeRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/exam-syllabus', examSyllabusRoutes);
app.use('/api/datesheet', datesheetRoutes);
app.use('/api/admitcard', admitCardRoutes);
app.use('/api/exam-results', resultRoutes);
app.use('/api/academic-calendar', academicCalendarRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/transport', transportRoutes);
app.use('/api/staff-ops', require('./routes/staffOpsRoutes'));
app.use('/api/teaching-logs', require('./routes/teachingLogRoutes'));
app.use('/api/teaching-plans', require('./routes/teachingPlanRoutes'));
app.use('/api/payroll', require('./routes/payrollRoutes'));
app.use('/api/public', require('./routes/publicLandingRoutes'));

app.get('/', (req, res) => {
  res.send('EduFlowAI API is running...');
});

// 404
app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

const PORT = process.env.PORT || 5000;

// 🔥 app.listen ki jagah server.listen use karna hai taki socket active rahe 🔥
server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `🚀 Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT} with WebSockets enabled! ⚡`
  );
});