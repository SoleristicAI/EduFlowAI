const Vehicle = require('../models/Vehicle');
const Trip = require('../models/Trip');
const Route = require('../models/Route');
const School = require('../models/School');
const User = require('../models/User');
const TransportAlert = require('../models/TransportAlert');
const { sendPushToUsers } = require('./pushService');

const getTodayIST = () =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];

const getTimeIST = () =>
    new Date().toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    });

// Haversine distance in meters
const getDistanceMeters = (lat1, lon1, lat2, lon2) => {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// Safely create & broadcast in-app transport alert (de-duplicated per trip + user + type + stop)
const dispatchTransportAlert = async (io, {
    schoolId, userId, tripId, vehicleId, routeId, type, stopName = '', title, message
}) => {
    try {
        const dateStr = getTodayIST();
        if (tripId) {
            const exists = await TransportAlert.findOne({
                tripId,
                userId,
                type,
                stopName
            }).lean();
            if (exists) return exists;
        }

        const alert = await TransportAlert.create({
            schoolId,
            userId,
            tripId,
            vehicleId,
            routeId,
            dateStr,
            type,
            stopName,
            title,
            message
        });

        if (io) {
            io.to(`user_${userId.toString()}`).emit('transport_alert', alert);
        }

        // 🔔 Fire-and-Forget Push Notification (Bus Start, 5-Min Away, Picked Up, Dropped)
   sendPushToUsers([userId], {
       title,
       body: message,
       route: '/transport',
       type: `TRANSPORT_${type}`,
       channelId: 'eduflow_urgent',
       data: {
           tripId: tripId || '',
           vehicleId: vehicleId || '',
           routeId: routeId || '',
           stopName
       }
   });
   
        return alert;
    } catch (err) {
        console.error('TRANSPORT_ALERT_DISPATCH_ERR:', err.message);
        return null;
    }
};

// Core Live Location Processor (Driver Phone Socket/REST + Hardware GPS Webhook)
const processBusLocation = async (io, {
    vehicleId,
    latitude,
    longitude,
    speed = 0, // expected km/h or m/s (normalized below)
    speedUnit = 'mps', // 'mps' from browser/phone geolocator, 'kmh' from hardware tracker
    heading = 0,
    source = 'DRIVER_PHONE'
}) => {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!vehicleId || isNaN(lat) || isNaN(lng)) return null;

    const rawSpeed = Math.max(0, Number(speed) || 0);
    const speedKmh = speedUnit === 'kmh' ? Number(rawSpeed.toFixed(1)) : Number((rawSpeed * 3.6).toFixed(1));
    const speedMps = speedUnit === 'kmh' ? Number((rawSpeed / 3.6).toFixed(2)) : rawSpeed;
    const now = new Date();

    const vehicle = await Vehicle.findById(vehicleId).select('schoolId vehicleNumber trackingMode');
    if (!vehicle) return null;

    // Update Vehicle's last known position
    await Vehicle.updateOne(
        { _id: vehicleId },
        {
            $set: {
                lastLocation: { lat, lng, speed: speedKmh, heading: Number(heading) || 0, updatedAt: now }
            }
        }
    );

    // Update active trip if running
    const activeTrip = await Trip.findOne({ vehicle: vehicleId, status: 'ACTIVE' });
    let nextStopInfo = null;

    if (activeTrip) {
        activeTrip.lastLocation = { lat, lng, speed: speedKmh, heading: Number(heading) || 0, updatedAt: now };

        const [route, school] = await Promise.all([
            Route.findById(activeTrip.route).lean(),
            School.findById(vehicle.schoolId).select('transportSettings').lean()
        ]);

        const radiusMeters = school?.transportSettings?.approachingRadiusMeters || 1200; // ~5 mins
        const stops = route?.stops || [];

        let closestUpcoming = null;
        let tripDirty = false;

        for (const stop of stops) {
            const sLat = stop?.location?.lat;
            const sLng = stop?.location?.lng;
            if (typeof sLat !== 'number' || typeof sLng !== 'number') continue;

            const distMeters = getDistanceMeters(lat, lng, sLat, sLng);
            const effSpeedKmh = speedKmh > 8 ? speedKmh : 22; // fallback average city bus speed
            const etaMins = Math.max(1, Math.round((distMeters / 1000 / effSpeedKmh) * 60));

            if (!closestUpcoming || distMeters < closestUpcoming.distanceMeters) {
                closestUpcoming = {
                    stopName: stop.stopName,
                    distanceMeters: Math.round(distMeters),
                    etaMins
                };
            }

            // Trigger 5-minute approaching alert once per stop per trip
            const alreadyAlerted = (activeTrip.approachingAlertedStops || []).includes(stop.stopName);
            if (!alreadyAlerted && distMeters <= radiusMeters) {
                activeTrip.approachingAlertedStops.push(stop.stopName);
                tripDirty = true;

                // Notify all Students & Staff assigned to this route + stop
                const riders = await User.find({
                    schoolId: vehicle.schoolId,
                    transportRoute: route._id,
                    'transportStop.stopName': stop.stopName,
                    status: { $nin: ['Alumni', 'Left'] }
                }).select('_id name').lean();

                const title = `Bus Reaching ${stop.stopName} (~${etaMins} min)`;
                const message = activeTrip.tripType === 'MORNING'
                    ? `Bus ${vehicle.vehicleNumber} is approx. ${etaMins} min away from ${stop.stopName}. Please be ready at the stop.`
                    : `Evening Drop: Bus ${vehicle.vehicleNumber} is approx. ${etaMins} min away from ${stop.stopName}.`;

                for (const rider of riders) {
                    await dispatchTransportAlert(io, {
                        schoolId: vehicle.schoolId,
                        userId: rider._id,
                        tripId: activeTrip._id,
                        vehicleId: vehicle._id,
                        routeId: route._id,
                        type: 'APPROACHING_STOP',
                        stopName: stop.stopName,
                        title,
                        message
                    });
                }
            }

            // Mark stop reached when within 150m
            const alreadyReached = (activeTrip.reachedStops || []).some((r) => r.stopName === stop.stopName);
            if (!alreadyReached && distMeters <= 150) {
                activeTrip.reachedStops.push({ stopName: stop.stopName, reachedAt: now });
                tripDirty = true;
            }
        }

        nextStopInfo = closestUpcoming;
        if (tripDirty || true) {
            await activeTrip.save();
        }
    }

    const payload = {
        vehicleId: vehicleId.toString(),
        vehicleNumber: vehicle.vehicleNumber,
        latitude: lat,
        longitude: lng,
        speed: speedMps,      // Backward compatible with existing Flutter/Web (m/s)
        speedKmh,             // Clean km/h for upgraded UI
        heading: Number(heading) || 0,
        source,
        nextStop: nextStopInfo,
        timestamp: now
    };

    if (io) {
        io.to(vehicleId.toString()).emit('receive_location', payload);
        io.to(`fleet_${vehicle.schoolId.toString()}`).emit('fleet_location_update', payload);
    }

    return payload;
};

module.exports = {
    getTodayIST,
    getTimeIST,
    getDistanceMeters,
    dispatchTransportAlert,
    processBusLocation
};