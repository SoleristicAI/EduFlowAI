import { io } from 'socket.io-client';

const SOCKET_URL =
    import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:5000';

class SocketService {
    socket = null;

    connect() {
        if (!this.socket) {
            this.socket = io(SOCKET_URL, {
                transports: ['websocket', 'polling'],
                reconnection: true,
                reconnectionAttempts: 10,
                reconnectionDelay: 1500,
                autoConnect: true
            });
        } else if (!this.socket.connected) {
            this.socket.connect();
        }
        return this.socket;
    }

    joinBusRoom(vehicleId) {
        if (!vehicleId) return;
        this.connect();
        this.socket?.emit('join_bus_room', String(vehicleId));
    }

    joinFleetRoom(schoolId) {
        if (!schoolId) return;
        this.connect();
        this.socket?.emit('join_fleet_room', String(schoolId));
    }

    joinUserRoom(userId) {
        if (!userId) return;
        this.connect();
        this.socket?.emit('join_user_room', String(userId));
    }

    sendLocation({ vehicleId, latitude, longitude, speed = 0, heading = 0, speedUnit = 'mps' }) {
        if (!vehicleId) return;
        this.connect();
        this.socket?.emit('send_location', {
            vehicleId: String(vehicleId),
            latitude,
            longitude,
            speed,
            heading,
            speedUnit
        });
    }

    onReceiveLocation(callback) {
        this.connect();
        this.socket?.off('receive_location');
        this.socket?.on('receive_location', callback);
    }

    offReceiveLocation() {
        this.socket?.off('receive_location');
    }

    onFleetLocationUpdate(callback) {
        this.connect();
        this.socket?.off('fleet_location_update');
        this.socket?.on('fleet_location_update', callback);
    }

    offFleetLocationUpdate() {
        this.socket?.off('fleet_location_update');
    }

    onTransportAlert(callback) {
        this.connect();
        this.socket?.off('transport_alert');
        this.socket?.on('transport_alert', callback);
    }

    offTransportAlert() {
        this.socket?.off('transport_alert');
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
    }
}

export default new SocketService();