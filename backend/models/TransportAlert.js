const mongoose = require('mongoose');

const transportAlertSchema = new mongoose.Schema({
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },
    vehicleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    routeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', default: null },
    dateStr: { type: String, required: true, index: true }, // YYYY-MM-DD (IST)
    type: {
        type: String,
        enum: ['BUS_STARTED', 'APPROACHING_STOP', 'PICKED_UP', 'DROPPED', 'TRIP_ENDED'],
        required: true
    },
    stopName: { type: String, default: '' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    isRead: { type: Boolean, default: false }
}, { timestamps: true });

transportAlertSchema.index({ userId: 1, dateStr: 1, createdAt: -1 });
transportAlertSchema.index({ tripId: 1, userId: 1, type: 1, stopName: 1 });

module.exports = mongoose.model('TransportAlert', transportAlertSchema);