const mongoose = require('mongoose');

const tripSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'School', index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'Vehicle', index: true },
    route: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'Route' },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    tripType: { type: String, enum: ['MORNING', 'EVENING'], required: true },
    trackingSource: { type: String, enum: ['DRIVER_PHONE', 'HARDWARE_GPS'], default: 'DRIVER_PHONE' },
    status: { type: String, enum: ['ACTIVE', 'COMPLETED'], default: 'ACTIVE', index: true },

    lastLocation: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        speed: { type: Number, default: 0 }, // km/h
        heading: { type: Number, default: 0 },
        updatedAt: { type: Date, default: null }
    },

    // Stop names jinke liye ~5 min approaching alert is trip mein bheja ja chuka hai
    approachingAlertedStops: { type: [String], default: [] },
    reachedStops: [{
        stopName: String,
        reachedAt: { type: Date, default: Date.now }
    }],

    startTime: { type: Date, default: Date.now },
    endTime: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('Trip', tripSchema);