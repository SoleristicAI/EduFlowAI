const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { protect, adminOnly, staffOnly } = require('../middleware/authMiddleware');
const Vehicle = require('../models/Vehicle');
const Route = require('../models/Route');
const User = require('../models/User');
const School = require('../models/School');
const Trip = require('../models/Trip');
const BusAttendance = require('../models/BusAttendance');
const TransportAlert = require('../models/TransportAlert');
const {
    getTodayIST,
    getTimeIST,
    dispatchTransportAlert,
    processBusLocation
} = require('../utils/transportLocationEngine');

const transportAuth = (req, res, next) => {
    if (req.user && ['transport_incharge', 'admin', 'superadmin'].includes(req.user.role)) {
        next();
    } else {
        res.status(403).json({ message: 'Access Denied: Transport Clearance Required!' });
    }
};

const RIDER_STAFF_ROLES = ['teacher', 'coordinator', 'finance', 'librarian', 'staff'];
const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

const normalizeStops = (stops = []) => {
    if (!Array.isArray(stops)) return [];
    return stops
        .filter((s) => s && String(s.stopName || '').trim())
        .map((s) => {
            const lat = s.location?.lat !== undefined && s.location?.lat !== '' && s.location?.lat !== null
                ? Number(s.location.lat)
                : (s.lat !== undefined && s.lat !== '' ? Number(s.lat) : undefined);
            const lng = s.location?.lng !== undefined && s.location?.lng !== '' && s.location?.lng !== null
                ? Number(s.location.lng)
                : (s.lng !== undefined && s.lng !== '' ? Number(s.lng) : undefined);

            const item = {
                stopName: String(s.stopName).trim().toUpperCase(),
                monthlyFee: Math.max(0, Number(s.monthlyFee ?? s.monthlyPrice ?? 0) || 0),
                pickupTime: String(s.pickupTime || '').trim(),
                dropTime: String(s.dropTime || '').trim()
            };
            if (!isNaN(lat) && !isNaN(lng)) {
                item.location = { lat, lng };
            }
            return item;
        });
};

const ensureTransportWebhookKey = async (schoolId) => {
    const school = await School.findById(schoolId).select('transportSettings schoolName');
    if (!school) return null;
    if (!school.transportSettings) school.transportSettings = {};
    if (!school.transportSettings.hardwareGpsWebhookKey) {
        school.transportSettings.hardwareGpsWebhookKey = `GPS_${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
        await school.save();
    }
    return school;
};

// =========================================================================
// 0. ADMIN TRANSPORT POLICY & HARDWARE GPS CONFIG
// =========================================================================
router.get('/settings/policy', protect, transportAuth, async (req, res) => {
    try {
        const school = await ensureTransportWebhookKey(req.user.schoolId);
        if (!school) return res.status(404).json({ message: 'School not found' });

        const staffRiders = await User.find({
            schoolId: req.user.schoolId,
            role: { $in: RIDER_STAFF_ROLES },
            status: { $nin: ['Alumni', 'Left'] }
        })
            .select('name role employeeId phone avatar transportRoute transportStop transportStartDate staffTransportFeeOverride')
            .populate('transportRoute', 'routeName')
            .sort({ name: 1 })
            .lean();

        res.json({
            transportSettings: {
                staffTransportMode: school.transportSettings?.staffTransportMode || 'FREE',
                approachingRadiusMeters: school.transportSettings?.approachingRadiusMeters || 1200,
                hardwareGpsWebhookKey: school.transportSettings?.hardwareGpsWebhookKey || ''
            },
            staffRiders
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to load transport policy' });
    }
});

router.put('/settings/policy', protect, adminOnly, async (req, res) => {
    try {
        const { staffTransportMode, approachingRadiusMeters, regenerateWebhookKey } = req.body;
        const school = await ensureTransportWebhookKey(req.user.schoolId);
        if (!school) return res.status(404).json({ message: 'School not found' });

        if (['FREE', 'PAID'].includes(staffTransportMode)) {
            school.transportSettings.staffTransportMode = staffTransportMode;
        }
        if (approachingRadiusMeters !== undefined) {
            school.transportSettings.approachingRadiusMeters = Math.max(300, Math.min(5000, Number(approachingRadiusMeters) || 1200));
        }
        if (regenerateWebhookKey === true) {
            school.transportSettings.hardwareGpsWebhookKey = `GPS_${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
        }

        await school.save();
        res.json({
            message: `Staff Transport Policy set to ${school.transportSettings.staffTransportMode}!`,
            transportSettings: school.transportSettings
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to save transport policy' });
    }
});

// Admin sets individual Staff member's transport deduction override (INHERIT / FREE / CUSTOM)
router.put('/staff-fee-override/:staffId', protect, adminOnly, async (req, res) => {
    try {
        const { mode = 'INHERIT', customFee = 0 } = req.body;
        if (!['INHERIT', 'FREE', 'CUSTOM'].includes(mode)) {
            return res.status(400).json({ message: 'Mode must be INHERIT, FREE, or CUSTOM' });
        }
        const staff = await User.findOneAndUpdate(
            { _id: req.params.staffId, schoolId: req.user.schoolId },
            {
                $set: {
                    staffTransportFeeOverride: {
                        mode,
                        customFee: mode === 'CUSTOM' ? Math.max(0, Number(customFee) || 0) : 0
                    }
                }
            },
            { new: true }
        ).select('name role employeeId transportStop staffTransportFeeOverride');

        if (!staff) return res.status(404).json({ message: 'Staff member not found' });
        res.json({ message: `Transport fee rule updated for ${staff.name}!`, staff });
    } catch (err) {
        res.status(500).json({ message: 'Failed to update staff fee override' });
    }
});

// =========================================================================
// 1. DRIVERS CRUD
// =========================================================================
router.post('/drivers', protect, transportAuth, async (req, res) => {
    try {
        const { name, phone, address, dob, gender, email, customId, password } = req.body;
        const cleanEmail = (email || '').trim().toLowerCase();
        const cleanCustomId = (customId || '').trim().toLowerCase();
        const cleanPhone = (phone || '').trim();

        if (!cleanEmail || !GMAIL_REGEX.test(cleanEmail)) {
            return res.status(400).json({ message: 'Valid @gmail.com Email ID is required for Driver!' });
        }
        if (!cleanCustomId) {
            return res.status(400).json({ message: 'Driver Login ID (Custom ID) is required!' });
        }
        if (!password || String(password).trim().length < 6) {
            return res.status(400).json({ message: 'Password must be at least 6 characters long!' });
        }

        const exists = await User.findOne({
            $or: [
                { email: cleanEmail },
                { customId: cleanCustomId },
                { schoolId: req.user.schoolId, phone: cleanPhone }
            ]
        });
        if (exists) {
            return res.status(400).json({ message: 'Driver with this Phone, Email, or Custom ID already exists!' });
        }

        const driver = await User.create({
            schoolId: req.user.schoolId,
            name: (name || '').trim(),
            phone: cleanPhone,
            dob,
            gender,
            address: { fullAddress: address || '' },
            role: 'driver',
            email: cleanEmail,
            customId: cleanCustomId,
            password
        });

        res.status(201).json({ message: 'Driver added successfully!', driver });
    } catch (error) {
        res.status(500).json({ message: 'Failed to add driver: ' + error.message });
    }
});

router.put('/drivers/:id', protect, transportAuth, async (req, res) => {
    try {
        const { name, phone, address, dob, gender, email } = req.body;
        const cleanEmail = (email || '').trim().toLowerCase();
        const cleanPhone = (phone || '').trim();

        if (!cleanEmail || !GMAIL_REGEX.test(cleanEmail)) {
            return res.status(400).json({ message: 'Valid @gmail.com Email ID is required!' });
        }

        const exists = await User.findOne({
            _id: { $ne: req.params.id },
            $or: [{ email: cleanEmail }, { schoolId: req.user.schoolId, phone: cleanPhone }]
        });
        if (exists) {
            return res.status(400).json({ message: 'Phone or Email already in use by another user!' });
        }

        const driver = await User.findOneAndUpdate(
            { _id: req.params.id, schoolId: req.user.schoolId, role: 'driver' },
            {
                name: (name || '').trim(),
                phone: cleanPhone,
                dob,
                gender,
                email: cleanEmail,
                'address.fullAddress': address || ''
            },
            { new: true }
        );
        if (!driver) return res.status(404).json({ message: 'Driver not found!' });
        res.json({ message: 'Driver details updated successfully!', driver });
    } catch {
        res.status(500).json({ message: 'Failed to update driver.' });
    }
});

router.get('/drivers', protect, transportAuth, async (req, res) => {
    try {
        const drivers = await User.find({ role: 'driver', schoolId: req.user.schoolId })
            .select('-password')
            .sort({ createdAt: -1 });
        res.json(drivers);
    } catch {
        res.status(500).json({ message: 'Failed to fetch drivers.' });
    }
});

router.delete('/drivers/:id', protect, transportAuth, async (req, res) => {
    try {
        const isAssigned = await Vehicle.findOne({ driver: req.params.id });
        if (isAssigned) {
            return res.status(400).json({ message: `Cannot delete! Driver is assigned to Bus: ${isAssigned.vehicleNumber}` });
        }
        await User.findOneAndDelete({ _id: req.params.id, schoolId: req.user.schoolId, role: 'driver' });
        res.json({ message: 'Driver deleted successfully!' });
    } catch {
        res.status(500).json({ message: 'Failed to delete driver.' });
    }
});

// =========================================================================
// 2. VEHICLES CRUD (With Auto-Swap, Hardware GPS Mode & Compliance Dates)
// =========================================================================
router.post('/vehicles', protect, transportAuth, async (req, res) => {
    try {
        const {
            vehicleNumber, seatingCapacity, driverId, trackingMode = 'DRIVER_PHONE',
            gpsTracker = {}, insuranceExpiry, pollutionExpiry, fitnessExpiry, status = 'Active'
        } = req.body;

        const cleanNum = String(vehicleNumber || '').toUpperCase().trim();
        const exists = await Vehicle.findOne({ schoolId: req.user.schoolId, vehicleNumber: cleanNum });
        if (exists) return res.status(400).json({ message: `Bus ${cleanNum} is already in the list!` });

        if (driverId) {
            await Vehicle.updateMany({ schoolId: req.user.schoolId, driver: driverId }, { $set: { driver: null } });
        }

        const vehicle = await Vehicle.create({
            schoolId: req.user.schoolId,
            vehicleNumber: cleanNum,
            seatingCapacity: Number(seatingCapacity) || 30,
            driver: driverId || null,
            trackingMode: ['DRIVER_PHONE', 'HARDWARE_GPS'].includes(trackingMode) ? trackingMode : 'DRIVER_PHONE',
            gpsTracker: {
                deviceId: String(gpsTracker?.deviceId || '').trim(),
                provider: String(gpsTracker?.provider || '').trim(),
                simNumber: String(gpsTracker?.simNumber || '').trim()
            },
            insuranceExpiry: insuranceExpiry || null,
            pollutionExpiry: pollutionExpiry || null,
            fitnessExpiry: fitnessExpiry || null,
            status
        });

        res.status(201).json({ message: 'Bus added successfully!', vehicle });
    } catch (error) {
        res.status(500).json({ message: 'Failed to add bus: ' + error.message });
    }
});

router.put('/vehicles/:id', protect, transportAuth, async (req, res) => {
    try {
        const {
            vehicleNumber, seatingCapacity, driverId, trackingMode,
            gpsTracker, insuranceExpiry, pollutionExpiry, fitnessExpiry, status
        } = req.body;

        const cleanNum = String(vehicleNumber || '').toUpperCase().trim();
        const exists = await Vehicle.findOne({
            schoolId: req.user.schoolId,
            vehicleNumber: cleanNum,
            _id: { $ne: req.params.id }
        });
        if (exists) return res.status(400).json({ message: `Bus ${cleanNum} is already in the list!` });

        const currentBus = await Vehicle.findOne({ _id: req.params.id, schoolId: req.user.schoolId });
        if (!currentBus) return res.status(404).json({ message: 'Bus not found' });

        const oldDriverId = currentBus.driver;
        const newDriverId = driverId || null;

        if (newDriverId && String(newDriverId) !== String(oldDriverId)) {
            const otherBus = await Vehicle.findOne({ schoolId: req.user.schoolId, driver: newDriverId });
            if (otherBus) {
                otherBus.driver = oldDriverId;
                await otherBus.save();
            }
        }

        const updateDoc = {
            vehicleNumber: cleanNum,
            seatingCapacity: Number(seatingCapacity) || currentBus.seatingCapacity,
            driver: newDriverId
        };
        if (['DRIVER_PHONE', 'HARDWARE_GPS'].includes(trackingMode)) updateDoc.trackingMode = trackingMode;
        if (gpsTracker && typeof gpsTracker === 'object') {
            updateDoc.gpsTracker = {
                deviceId: String(gpsTracker.deviceId ?? currentBus.gpsTracker?.deviceId ?? '').trim(),
                provider: String(gpsTracker.provider ?? currentBus.gpsTracker?.provider ?? '').trim(),
                simNumber: String(gpsTracker.simNumber ?? currentBus.gpsTracker?.simNumber ?? '').trim()
            };
        }
        if (insuranceExpiry !== undefined) updateDoc.insuranceExpiry = insuranceExpiry || null;
        if (pollutionExpiry !== undefined) updateDoc.pollutionExpiry = pollutionExpiry || null;
        if (fitnessExpiry !== undefined) updateDoc.fitnessExpiry = fitnessExpiry || null;
        if (status) updateDoc.status = status;

        const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, updateDoc, { new: true })
            .populate('driver', 'name phone');

        res.json({ message: 'Bus updated successfully!', vehicle });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update bus: ' + error.message });
    }
});

router.get('/vehicles', protect, transportAuth, async (req, res) => {
    try {
        const vehicles = await Vehicle.find({ schoolId: req.user.schoolId })
            .populate('driver', 'name phone')
            .sort({ createdAt: -1 });
        res.json(vehicles);
    } catch {
        res.status(500).json({ message: 'Failed to fetch buses.' });
    }
});

router.delete('/vehicles/:id', protect, transportAuth, async (req, res) => {
    try {
        const isAssigned = await Route.findOne({ vehicle: req.params.id });
        if (isAssigned) {
            return res.status(400).json({ message: `Cannot delete! This bus is assigned to route: ${isAssigned.routeName}` });
        }
        await Vehicle.findOneAndDelete({ _id: req.params.id, schoolId: req.user.schoolId });
        res.json({ message: 'Vehicle removed successfully!' });
    } catch {
        res.status(500).json({ message: 'Delete operation failed.' });
    }
});

// =========================================================================
// 3. ROUTES & STOPS CRUD (With Lat/Lng Coordinates + Seat Occupancy Count)
// =========================================================================
router.post('/routes', protect, transportAuth, async (req, res) => {
    try {
        const { routeName, vehicleId, stops } = req.body;

        if (vehicleId) {
            await Route.updateMany({ schoolId: req.user.schoolId, vehicle: vehicleId }, { $set: { vehicle: null } });
        }

        const route = await Route.create({
            schoolId: req.user.schoolId,
            routeName: String(routeName || '').toUpperCase().trim(),
            vehicle: vehicleId || null,
            stops: normalizeStops(stops)
        });

        res.status(201).json({ message: 'Transport Route Activated Successfully!', route });
    } catch (error) {
        res.status(500).json({ message: 'Route generation failed: ' + error.message });
    }
});

router.get('/routes', protect, transportAuth, async (req, res) => {
    try {
        const [routes, riderAgg] = await Promise.all([
            Route.find({ schoolId: req.user.schoolId })
                .populate({
                    path: 'vehicle',
                    select: 'vehicleNumber seatingCapacity status trackingMode lastLocation driver',
                    populate: { path: 'driver', select: 'name phone' }
                })
                .sort({ createdAt: -1 })
                .lean(),
            User.aggregate([
                {
                    $match: {
                        schoolId: req.user.schoolId,
                        transportRoute: { $ne: null },
                        status: { $nin: ['Alumni', 'Left'] }
                    }
                },
                {
                    $group: {
                        _id: { route: '$transportRoute', isStudent: { $eq: ['$role', 'student'] } },
                        count: { $sum: 1 }
                    }
                }
            ])
        ]);

        const countMap = {};
        riderAgg.forEach((row) => {
            const rid = String(row._id.route);
            if (!countMap[rid]) countMap[rid] = { students: 0, staff: 0 };
            if (row._id.isStudent) countMap[rid].students += row.count;
            else countMap[rid].staff += row.count;
        });

        const enriched = routes.map((r) => {
            const counts = countMap[String(r._id)] || { students: 0, staff: 0 };
            return {
                ...r,
                studentCount: counts.students,
                staffCount: counts.staff,
                occupiedSeats: counts.students + counts.staff
            };
        });

        res.json(enriched);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch routes.' });
    }
});

router.put('/routes/:id', protect, transportAuth, async (req, res) => {
    try {
        const { routeName, vehicleId, stops, status } = req.body;

        if (vehicleId) {
            await Route.updateMany(
                { schoolId: req.user.schoolId, vehicle: vehicleId, _id: { $ne: req.params.id } },
                { $set: { vehicle: null } }
            );
        }

        const route = await Route.findOneAndUpdate(
            { _id: req.params.id, schoolId: req.user.schoolId },
            {
                routeName: String(routeName || '').toUpperCase().trim(),
                vehicle: vehicleId || null,
                stops: normalizeStops(stops),
                ...(status ? { status } : {})
            },
            { new: true }
        ).populate('vehicle', 'vehicleNumber seatingCapacity status trackingMode');

        res.json({ message: 'Route updated!', route });
    } catch (error) {
        res.status(500).json({ message: 'Route modification failed.' });
    }
});

router.delete('/routes/:id', protect, transportAuth, async (req, res) => {
    try {
        await Route.findOneAndDelete({ _id: req.params.id, schoolId: req.user.schoolId });
        res.json({ message: 'Route removed.' });
    } catch {
        res.status(500).json({ message: 'Failed to delete route.' });
    }
});

// =========================================================================
// 4. DRIVER PORTAL & TRIPS + HARDWARE GPS TRACKER WEBHOOK
// =========================================================================
router.get('/driver/my-assignment', protect, async (req, res) => {
    try {
        if (req.user.role !== 'driver') {
            return res.status(403).json({ message: 'Access Denied: Only drivers can access this portal.' });
        }

        const vehicle = await Vehicle.findOne({ schoolId: req.user.schoolId, driver: req.user._id });
        if (!vehicle) {
            return res.status(404).json({ message: 'No bus assigned to you currently. Contact Transport Manager.' });
        }

        const [route, activeTrip] = await Promise.all([
            Route.findOne({ schoolId: req.user.schoolId, vehicle: vehicle._id }),
            Trip.findOne({ vehicle: vehicle._id, status: 'ACTIVE' })
        ]);

        res.json({
            message: 'Assignment fetched successfully',
            vehicle: {
                _id: vehicle._id,
                vehicleNumber: vehicle.vehicleNumber,
                seatingCapacity: vehicle.seatingCapacity,
                trackingMode: vehicle.trackingMode || 'DRIVER_PHONE',
                lastLocation: vehicle.lastLocation || null
            },
            route: route ? {
                _id: route._id,
                routeName: route.routeName,
                stops: route.stops
            } : null,
            activeTrip: activeTrip ? {
                _id: activeTrip._id,
                tripType: activeTrip.tripType,
                startTime: activeTrip.startTime,
                lastLocation: activeTrip.lastLocation || null
            } : null
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch assignment: ' + error.message });
    }
});

router.post('/trips/start', protect, async (req, res) => {
    try {
        if (!['driver', 'transport_incharge', 'admin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Not authorized to start trips.' });
        }

        const { vehicleId, routeId, tripType } = req.body;
        if (!vehicleId || !routeId || !tripType) {
            return res.status(400).json({ message: 'Vehicle, Route, and Trip Type are required!' });
        }

        const existing = await Trip.findOne({ vehicle: vehicleId, status: 'ACTIVE' });
        if (existing) {
            return res.status(400).json({ message: 'A trip is already active for this bus!' });
        }

        const vehicle = await Vehicle.findOne({ _id: vehicleId, schoolId: req.user.schoolId });
        if (!vehicle) return res.status(404).json({ message: 'Vehicle not found' });

        const trip = await Trip.create({
            schoolId: req.user.schoolId,
            vehicle: vehicleId,
            route: routeId,
            driver: req.user.role === 'driver' ? req.user._id : (vehicle.driver || req.user._id),
            tripType,
            trackingSource: vehicle.trackingMode || 'DRIVER_PHONE',
            status: 'ACTIVE',
            startTime: new Date()
        });

        // Notify assigned students & staff that their bus trip has started
        const io = req.app.get('io');
        const riders = await User.find({
            schoolId: req.user.schoolId,
            transportRoute: routeId,
            status: { $nin: ['Alumni', 'Left'] }
        }).select('_id').lean();

        const title = `${tripType === 'MORNING' ? 'Morning Pickup' : 'Evening Drop'} Started`;
        const message = `Bus ${vehicle.vehicleNumber} has started its ${tripType.toLowerCase()} trip at ${getTimeIST()}. Open Live Map to track.`;
        for (const r of riders) {
            await dispatchTransportAlert(io, {
                schoolId: req.user.schoolId,
                userId: r._id,
                tripId: trip._id,
                vehicleId: vehicle._id,
                routeId,
                type: 'BUS_STARTED',
                title,
                message
            });
        }

        res.status(201).json({
            message: `${tripType} Trip Started Successfully!`,
            tripId: trip._id,
            trip
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to start trip: ' + error.message });
    }
});

router.put('/trips/end/:tripId', protect, async (req, res) => {
    try {
        if (!['driver', 'transport_incharge', 'admin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Not authorized to end trips.' });
        }

        const query = { _id: req.params.tripId, schoolId: req.user.schoolId, status: 'ACTIVE' };
        if (req.user.role === 'driver') query.driver = req.user._id;

        const trip = await Trip.findOne(query);
        if (!trip) return res.status(404).json({ message: 'Active trip not found or already completed.' });

        trip.status = 'COMPLETED';
        trip.endTime = new Date();
        await trip.save();

        res.json({ message: 'Trip Ended Successfully. Safe Parking!', trip });
    } catch (error) {
        res.status(500).json({ message: 'Failed to end trip: ' + error.message });
    }
});

// Driver Phone REST GPS Fallback (works cleanly on mobile browsers if WebSocket drops)
router.post('/trips/location', protect, async (req, res) => {
    try {
        if (!['driver', 'transport_incharge', 'admin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Not authorized' });
        }
        const { vehicleId, latitude, longitude, speed = 0, heading = 0 } = req.body;
        const io = req.app.get('io');
        const payload = await processBusLocation(io, {
            vehicleId,
            latitude,
            longitude,
            speed,
            speedUnit: 'mps',
            heading,
            source: 'DRIVER_PHONE'
        });
        res.json({ ok: true, payload });
    } catch (err) {
        res.status(500).json({ message: 'Location sync failed' });
    }
});

// Dedicated Hardware GPS Tracker Webhook (Traccar / Millitrack / Teltonika / Generic HTTP GPS)
// Public endpoint authenticated via School's hardwareGpsWebhookKey + Vehicle gpsTracker.deviceId
router.post('/hardware-gps/ping', async (req, res) => {
    try {
        const apiKey = req.headers['x-gps-key'] || req.query.apiKey || req.body.apiKey;
        const deviceId = String(req.body.deviceId || req.body.imei || req.query.deviceId || '').trim();
        const lat = req.body.latitude ?? req.body.lat ?? req.query.lat;
        const lng = req.body.longitude ?? req.body.lng ?? req.body.lon ?? req.query.lng;
        const speed = req.body.speed ?? req.query.speed ?? 0;
        const heading = req.body.heading ?? req.body.course ?? 0;

        if (!apiKey || !deviceId || lat === undefined || lng === undefined) {
            return res.status(400).json({ message: 'apiKey, deviceId, lat & lng are required.' });
        }

        const school = await School.findOne({ 'transportSettings.hardwareGpsWebhookKey': apiKey }).select('_id');
        if (!school) return res.status(401).json({ message: 'Invalid GPS Webhook API Key.' });

        const vehicle = await Vehicle.findOne({
            schoolId: school._id,
            'gpsTracker.deviceId': deviceId
        });
        if (!vehicle) return res.status(404).json({ message: `No bus registered with Tracker ID: ${deviceId}` });

        const io = req.app.get('io');
        const payload = await processBusLocation(io, {
            vehicleId: vehicle._id,
            latitude: lat,
            longitude: lng,
            speed,
            speedUnit: 'kmh',
            heading,
            source: 'HARDWARE_GPS'
        });

        res.json({ ok: true, vehicleNumber: vehicle.vehicleNumber, payload });
    } catch (err) {
        console.error('HARDWARE_GPS_PING_ERR:', err);
        res.status(500).json({ message: 'GPS ping failed' });
    }
});

// Active Trips for Dashboard + Fleet Radar
router.get('/trips/active', protect, async (req, res) => {
    try {
        if (!['transport_incharge', 'transporter', 'admin', 'superadmin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Access Denied' });
        }

        const activeTrips = await Trip.find({ schoolId: req.user.schoolId, status: 'ACTIVE' })
            .populate({ path: 'vehicle', select: 'vehicleNumber seatingCapacity trackingMode lastLocation' })
            .populate({ path: 'route', select: 'routeName stops' })
            .populate({ path: 'driver', select: 'name phone' })
            .lean();

        res.json({ trips: activeTrips });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch active trips' });
    }
});

// =========================================================================
// 5. BULK & INDIVIDUAL ASSIGNMENT (STUDENTS + TEACHERS / STAFF)
// =========================================================================
router.get('/staff-list', protect, transportAuth, async (req, res) => {
    try {
        const staff = await User.find({
            schoolId: req.user.schoolId,
            role: { $in: RIDER_STAFF_ROLES },
            status: { $nin: ['Alumni', 'Left'] }
        })
            .select('name role employeeId phone avatar address transportRoute transportStop transportStartDate staffTransportFeeOverride')
            .populate('transportRoute', 'routeName _id')
            .sort({ name: 1 })
            .lean();

        res.json(staff);
    } catch {
        res.status(500).json({ message: 'Failed to load staff list' });
    }
});

// Works for both Students & Staff (single or bulk checkbox assignment)
router.put('/assign-students', protect, transportAuth, async (req, res) => {
    try {
        const { assignments, routeId } = req.body;
        if (!Array.isArray(assignments) || assignments.length === 0) {
            return res.status(400).json({ message: 'No riders selected for assignment.' });
        }

        let updated = 0;
        for (const assign of assignments) {
            const riderId = assign.studentId || assign.userId;
            const userDoc = await User.findOne({ _id: riderId, schoolId: req.user.schoolId });
            if (!userDoc) continue;

            const updatePayload = {
                transportRoute: routeId,
                transportStop: {
                    stopName: String(assign.stopName || '').trim().toUpperCase(),
                    price: Math.max(0, Number(assign.stopPrice ?? assign.price ?? 0) || 0)
                }
            };

            if (assign.startDate) {
                updatePayload.transportStartDate = new Date(assign.startDate);
            } else if (!userDoc.transportStartDate) {
                updatePayload.transportStartDate = new Date();
            }

            await User.updateOne({ _id: userDoc._id }, { $set: updatePayload });
            updated++;
        }

        res.json({ message: `${updated} member(s) assigned to route successfully!` });
    } catch (error) {
        res.status(500).json({ message: 'Failed to assign transport: ' + error.message });
    }
});

// Bulk CSV Import for Students & Staff (matches enrollmentNo / employeeId / email / phone)
router.post('/bulk-import-assignments', protect, transportAuth, async (req, res) => {
    try {
        const { rows } = req.body;
        // rows: [{ identifier, routeName, stopName, startDate? }]
        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(400).json({ message: 'No CSV rows provided.' });
        }

        const [routes, users] = await Promise.all([
            Route.find({ schoolId: req.user.schoolId }).lean(),
            User.find({
                schoolId: req.user.schoolId,
                status: { $nin: ['Alumni', 'Left'] }
            }).select('_id enrollmentNo employeeId customId email phone transportStartDate').lean()
        ]);

        const routeMap = {};
        routes.forEach((r) => { routeMap[String(r.routeName).trim().toUpperCase()] = r; });

        const userLookup = {};
        users.forEach((u) => {
            if (u.enrollmentNo) userLookup[String(u.enrollmentNo).trim().toUpperCase()] = u;
            if (u.employeeId) userLookup[String(u.employeeId).trim().toUpperCase()] = u;
            if (u.customId) userLookup[String(u.customId).trim().toUpperCase()] = u;
            if (u.email) userLookup[String(u.email).trim().toUpperCase()] = u;
            if (u.phone) userLookup[String(u.phone).trim().toUpperCase()] = u;
        });

        let successCount = 0;
        const errors = [];

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const idKey = String(row.identifier || '').trim().toUpperCase();
            const rKey = String(row.routeName || '').trim().toUpperCase();
            const sKey = String(row.stopName || '').trim().toUpperCase();

            const matchedUser = userLookup[idKey];
            if (!matchedUser) {
                errors.push(`Row ${i + 1}: User "${row.identifier}" not found`);
                continue;
            }
            const matchedRoute = routeMap[rKey];
            if (!matchedRoute) {
                errors.push(`Row ${i + 1}: Route "${row.routeName}" not found`);
                continue;
            }
            const matchedStop = (matchedRoute.stops || []).find(
                (st) => String(st.stopName).trim().toUpperCase() === sKey
            );
            if (!matchedStop) {
                errors.push(`Row ${i + 1}: Stop "${row.stopName}" not found on ${matchedRoute.routeName}`);
                continue;
            }

            await User.updateOne(
                { _id: matchedUser._id },
                {
                    $set: {
                        transportRoute: matchedRoute._id,
                        transportStop: {
                            stopName: matchedStop.stopName,
                            price: Number(matchedStop.monthlyFee) || 0
                        },
                        transportStartDate: row.startDate
                            ? new Date(row.startDate)
                            : (matchedUser.transportStartDate || new Date())
                    }
                }
            );
            successCount++;
        }

        res.json({
            message: `Bulk import complete: ${successCount} assigned${errors.length > 0 ? `, ${errors.length} skipped` : ''}!`,
            successCount,
            errorCount: errors.length,
            errors: errors.slice(0, 20)
        });
    } catch (err) {
        res.status(500).json({ message: 'Bulk import failed: ' + err.message });
    }
});

// Route Roster (Returns Students & Staff — backward compatible array)
router.get('/routes/:routeId/students', protect, transportAuth, async (req, res) => {
    try {
        const includeStaff = req.query.includeStaff === 'true';
        const roleFilter = includeStaff ? { $in: ['student', ...RIDER_STAFF_ROLES] } : 'student';

        const riders = await User.find({
            schoolId: req.user.schoolId,
            role: roleFilter,
            transportRoute: req.params.routeId,
            status: { $nin: ['Alumni', 'Left'] }
        })
            .select('name role grade enrollmentNo employeeId phone address transportStop transportStartDate staffTransportFeeOverride avatar transportRoute')
            .populate('transportRoute', 'routeName')
            .sort({ role: 1, grade: 1, name: 1 });

        res.json(riders);
    } catch {
        res.status(500).json({ message: 'Failed to fetch riders for this route.' });
    }
});

router.put('/remove-student/:studentId', protect, transportAuth, async (req, res) => {
    try {
        await User.findOneAndUpdate(
            { _id: req.params.studentId, schoolId: req.user.schoolId },
            {
                transportRoute: null,
                transportStop: { stopName: null, price: 0 },
                transportStartDate: null
            }
        );
        res.json({ message: 'Transport access revoked!' });
    } catch {
        res.status(500).json({ message: 'Failed to remove transport' });
    }
});

// =========================================================================
// 6. DRIVER BOARDING ATTENDANCE + AUTO PICKED-UP / DROPPED IN-APP ALERTS
// =========================================================================
router.get('/driver/attendance-list/:routeId', protect, async (req, res) => {
    try {
        if (!['driver', 'transport_incharge', 'admin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Access Denied' });
        }

        const route = await Route.findOne({ _id: req.params.routeId, schoolId: req.user.schoolId });
        if (!route) return res.status(404).json({ message: 'Route not found' });

        const { tripType } = req.query;
        const todayStr = getTodayIST();

        const [todaySaved, riders] = await Promise.all([
            BusAttendance.find({ routeId: req.params.routeId, tripType, dateStr: todayStr }),
            User.find({
                schoolId: req.user.schoolId,
                role: { $in: ['student', ...RIDER_STAFF_ROLES] },
                transportRoute: req.params.routeId,
                status: { $nin: ['Alumni', 'Left'] }
            }).select('name role grade enrollmentNo employeeId phone transportStop avatar')
        ]);

        const groupedData = route.stops.map((stop) => {
            const savedRecord = todaySaved.find((s) => s.stopName === stop.stopName);
            const stopRiders = riders.filter(
                (s) => s.transportStop && s.transportStop.stopName === stop.stopName
            );
            return {
                stopName: stop.stopName,
                pickupTime: stop.pickupTime,
                dropTime: stop.dropTime,
                location: stop.location || null,
                isSavedToday: Boolean(savedRecord),
                savedRecords: savedRecord ? savedRecord.records : [],
                students: stopRiders
            };
        });

        res.json({ date: todayStr, groupedData });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch boarding list' });
    }
});

router.post('/driver/save-attendance', protect, async (req, res) => {
    try {
        if (!['driver', 'transport_incharge', 'admin'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Access Denied' });
        }

        const todayStr = getTodayIST();
        const { tripId, routeId, tripType, stopName, records } = req.body;

        let attendance = await BusAttendance.findOne({
            schoolId: req.user.schoolId,
            routeId,
            tripType,
            stopName,
            dateStr: todayStr
        });

        if (attendance) {
            attendance.records = records;
            await attendance.save();
        } else {
            attendance = await BusAttendance.create({
                schoolId: req.user.schoolId,
                tripId,
                routeId,
                tripType,
                dateStr: todayStr,
                stopName,
                records
            });
        }

        // Auto-send Picked Up (Morning) / Dropped Safely (Evening) in-app alerts
        const io = req.app.get('io');
        const route = await Route.findById(routeId).populate('vehicle', 'vehicleNumber').lean();
        const busNo = route?.vehicle?.vehicleNumber || 'School Bus';
        const timeNow = getTimeIST();

        const presentIds = (records || [])
            .filter((r) => r.status === 'Present' && r.studentId)
            .map((r) => r.studentId);

        if (presentIds.length > 0) {
            const usersMap = {};
            const presentUsers = await User.find({ _id: { $in: presentIds } }).select('_id name').lean();
            presentUsers.forEach((u) => { usersMap[String(u._id)] = u.name; });

            const alertType = tripType === 'EVENING' ? 'DROPPED' : 'PICKED_UP';
            for (const uid of presentIds) {
                const uName = usersMap[String(uid)] || 'Rider';
                const title = alertType === 'PICKED_UP'
                    ? `Picked Up • ${stopName}`
                    : `Dropped Safely • ${stopName}`;
                const message = alertType === 'PICKED_UP'
                    ? `${uName} boarded ${busNo} at ${stopName} at ${timeNow}.`
                    : `${uName} was safely dropped at ${stopName} from ${busNo} at ${timeNow}.`;

                await dispatchTransportAlert(io, {
                    schoolId: req.user.schoolId,
                    userId: uid,
                    tripId: tripId || null,
                    vehicleId: route?.vehicle?._id || null,
                    routeId,
                    type: alertType,
                    stopName,
                    title,
                    message
                });
            }
        }

        res.json({ message: `Attendance saved & alerts dispatched for ${stopName}!` });
    } catch (error) {
        console.error('SAVE_BUS_ATTENDANCE_ERR:', error);
        res.status(500).json({ message: 'Failed to save attendance' });
    }
});

// =========================================================================
// 7. UNIFIED STUDENT & STAFF PORTAL (MY BUS + LIVE STOPS + ALERTS + FEE)
// =========================================================================
const handleGetMyBus = async (req, res) => {
    try {
        const [userDoc, school] = await Promise.all([
            User.findById(req.user._id).populate({
                path: 'transportRoute',
                populate: { path: 'vehicle', populate: { path: 'driver', select: 'name phone' } }
            }).lean(),
            School.findById(req.user.schoolId).select('transportSettings transportExemptMonths').lean()
        ]);

        if (!userDoc?.transportRoute) {
            return res.status(400).json({ message: 'No transport assigned to you.' });
        }

        const route = userDoc.transportRoute;
        const vehicle = route.vehicle || null;
        const todayStr = getTodayIST();

        const [activeTrip, todayAlerts] = await Promise.all([
            vehicle ? Trip.findOne({ vehicle: vehicle._id, status: 'ACTIVE' }).lean() : null,
            TransportAlert.find({ userId: req.user._id, dateStr: todayStr })
                .sort({ createdAt: -1 })
                .limit(12)
                .lean()
        ]);

        // Calculate effective monthly fee for Staff visibility
        let staffFeeSummary = null;
        if (userDoc.role !== 'student') {
            const policyMode = school?.transportSettings?.staffTransportMode || 'FREE';
            const ovMode = userDoc.staffTransportFeeOverride?.mode || 'INHERIT';
            let monthlyFee = 0;
            let label = 'Free Staff Transport';

            if (ovMode === 'FREE') {
                monthlyFee = 0;
                label = 'Free (Admin Exempted)';
            } else if (ovMode === 'CUSTOM') {
                monthlyFee = Number(userDoc.staffTransportFeeOverride?.customFee) || 0;
                label = monthlyFee > 0 ? `₹${monthlyFee}/mo (Admin Custom Rate • Auto-Deducted in Payroll)` : 'Free (Admin Custom)';
            } else if (policyMode === 'PAID') {
                monthlyFee = Number(userDoc.transportStop?.price) || 0;
                label = monthlyFee > 0 ? `₹${monthlyFee}/mo (Auto-Deducted in Monthly Payroll)` : 'Free';
            }
            staffFeeSummary = { policyMode, overrideMode: ovMode, monthlyFee, label };
        }

        res.json({
            route: route.routeName,
            routeId: route._id,
            stops: route.stops || [],
            stop: userDoc.transportStop,
            vehicle,
            driver: vehicle?.driver || null,
            activeTrip: activeTrip ? {
                _id: activeTrip._id,
                tripType: activeTrip.tripType,
                startTime: activeTrip.startTime,
                lastLocation: activeTrip.lastLocation || vehicle?.lastLocation || null,
                reachedStops: activeTrip.reachedStops || []
            } : null,
            todayAlerts,
            staffFeeSummary
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch bus details.' });
    }
};

router.get('/student/my-bus', protect, handleGetMyBus);
router.get('/my-bus', protect, handleGetMyBus);

router.get('/my-alerts', protect, async (req, res) => {
    try {
        const limit = Math.min(30, Number(req.query.limit) || 15);
        const alerts = await TransportAlert.find({ userId: req.user._id })
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();
        const unreadCount = alerts.filter((a) => !a.isRead).length;
        res.json({ unreadCount, alerts });
    } catch {
        res.status(500).json({ message: 'Failed to fetch transport alerts' });
    }
});

router.put('/my-alerts/read', protect, async (req, res) => {
    try {
        await TransportAlert.updateMany({ userId: req.user._id, isRead: false }, { $set: { isRead: true } });
        res.json({ ok: true });
    } catch {
        res.status(500).json({ message: 'Failed to mark alerts read' });
    }
});

const handleMyAttendance = async (req, res) => {
    try {
        const { month } = req.query;
        const userId = req.user._id;
        const attendanceRecords = await BusAttendance.find({
            dateStr: { $regex: `^${month}` },
            'records.studentId': userId
        });

        let presentCount = 0;
        let absentCount = 0;
        const history = [];

        attendanceRecords.forEach((record) => {
            const item = record.records.find((r) => r.studentId.toString() === userId.toString());
            if (item) {
                if (item.status === 'Present') presentCount++;
                if (item.status === 'Absent') absentCount++;
                history.push({ date: record.dateStr, tripType: record.tripType, status: item.status });
            }
        });

        res.json({ presentDays: presentCount, absentDays: absentCount, history });
    } catch {
        res.status(500).json({ message: 'Failed to fetch transport attendance.' });
    }
};

router.get('/student/my-attendance', protect, handleMyAttendance);
router.get('/my-attendance', protect, handleMyAttendance);

// =========================================================================
// 8. STATS, COMPLIANCE ALERTS & ATTENDANCE VIEWER
// =========================================================================
router.get('/stats', protect, transportAuth, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const [totalDrivers, vehicles, totalRoutes, totalStudents, totalStaffRiders, activeTripsCount] = await Promise.all([
            User.countDocuments({ schoolId, role: 'driver' }),
            Vehicle.find({ schoolId }).select('vehicleNumber seatingCapacity insuranceExpiry pollutionExpiry fitnessExpiry trackingMode').lean(),
            Route.countDocuments({ schoolId }),
            User.countDocuments({ schoolId, role: 'student', transportRoute: { $ne: null }, status: { $nin: ['Alumni', 'Left'] } }),
            User.countDocuments({ schoolId, role: { $in: RIDER_STAFF_ROLES }, transportRoute: { $ne: null }, status: { $nin: ['Alumni', 'Left'] } }),
            Trip.countDocuments({ schoolId, status: 'ACTIVE' })
        ]);

        const totalCapacity = vehicles.reduce((sum, v) => sum + (Number(v.seatingCapacity) || 0), 0);
        const now = Date.now();
        const in15Days = now + 15 * 24 * 60 * 60 * 1000;
        const complianceAlerts = [];

        vehicles.forEach((v) => {
            [['Insurance', v.insuranceExpiry], ['Pollution (PUC)', v.pollutionExpiry], ['Fitness', v.fitnessExpiry]].forEach(([docName, dt]) => {
                if (!dt) return;
                const ts = new Date(dt).getTime();
                if (ts <= in15Days) {
                    complianceAlerts.push({
                        vehicleId: v._id,
                        vehicleNumber: v.vehicleNumber,
                        docName,
                        expiryDate: dt,
                        isExpired: ts < now
                    });
                }
            });
        });

        res.json({
            totalDrivers,
            totalVehicles: vehicles.length,
            totalRoutes,
            totalStudents,
            totalStaffRiders,
            totalCapacity,
            occupiedSeats: totalStudents + totalStaffRiders,
            activeTripsCount,
            hardwareGpsCount: vehicles.filter((v) => v.trackingMode === 'HARDWARE_GPS').length,
            complianceAlerts
        });
    } catch {
        res.status(500).json({ message: 'Failed to fetch fleet stats' });
    }
});

router.get('/student-attendance/:studentId', protect, transportAuth, async (req, res) => {
    try {
        const { month } = req.query;
        const studentId = req.params.studentId;
        const attendanceRecords = await BusAttendance.find({
            dateStr: { $regex: `^${month}` },
            'records.studentId': studentId
        });

        let presentCount = 0;
        let absentCount = 0;
        const history = [];

        attendanceRecords.forEach((record) => {
            const item = record.records.find((r) => r.studentId.toString() === studentId);
            if (item) {
                if (item.status === 'Present') presentCount++;
                if (item.status === 'Absent') absentCount++;
                history.push({ date: record.dateStr, tripType: record.tripType, status: item.status });
            }
        });

        res.json({ presentDays: presentCount, absentDays: absentCount, history });
    } catch {
        res.status(500).json({ message: 'Failed to fetch student attendance.' });
    }
});

module.exports = router;