const mongoose = require('mongoose');

const vehicleSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },

    vehicleNumber: { type: String, required: true, uppercase: true, trim: true },
    seatingCapacity: { type: Number, required: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Tracking Source: Driver Phone App/Web OR Dedicated Bus Hardware GPS Tracker
    trackingMode: {
        type: String,
        enum: ['DRIVER_PHONE', 'HARDWARE_GPS'],
        default: 'DRIVER_PHONE'
    },
    gpsTracker: {
        deviceId: { type: String, trim: true, default: '' },   // IMEI / Tracker Device ID
        provider: { type: String, trim: true, default: '' },   // e.g. Traccar / Millitrack / Teltonika
        simNumber: { type: String, trim: true, default: '' }
    },

    // Instant Map Load: Last known live coordinates
    lastLocation: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        speed: { type: Number, default: 0 }, // km/h
        heading: { type: Number, default: 0 },
        updatedAt: { type: Date, default: null }
    },

    // Compliance & Fleet Health
    insuranceExpiry: { type: Date, default: null },
    pollutionExpiry: { type: Date, default: null },
    fitnessExpiry: { type: Date, default: null },

    status: {
        type: String,
        enum: ['Active', 'Maintenance', 'Inactive'],
        default: 'Active'
    }
}, { timestamps: true });

vehicleSchema.index({ schoolId: 1, vehicleNumber: 1 }, { unique: true });
vehicleSchema.index({ 'gpsTracker.deviceId': 1 }, { sparse: true });

module.exports = mongoose.model('Vehicle', vehicleSchema);