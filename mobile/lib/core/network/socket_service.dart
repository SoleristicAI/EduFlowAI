import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as IO;
import '../constants/app_config.dart';

class SocketService {
  static final SocketService _instance = SocketService._internal();
  factory SocketService() => _instance;
  SocketService._internal();

  IO.Socket? _socket;

  IO.Socket get socket {
    if (_socket == null) {
      initSocket();
    }
    return _socket!;
  }

  void initSocket() {
    if (_socket != null) {
      if (!_socket!.connected) _socket!.connect();
      return;
    }

    final String baseUrl = AppConfig.baseUrl.replaceAll('/api', '');

    _socket = IO.io(baseUrl, <String, dynamic>{
      'transports': ['websocket', 'polling'],
      'autoConnect': false,
      'reconnection': true,
      'reconnectionAttempts': 12,
      'reconnectionDelay': 1500,
    });

    _socket!.connect();

    _socket!.onConnect((_) {
      debugPrint('⚡ Socket Connected: ${_socket?.id}');
    });

    _socket!.onDisconnect((_) {
      debugPrint('🔌 Socket Disconnected');
    });
  }

  void joinBusRoom(String vehicleId) {
    if (vehicleId.isEmpty) return;
    initSocket();
    _socket?.emit('join_bus_room', vehicleId);
  }

  void joinFleetRoom(String schoolId) {
    if (schoolId.isEmpty) return;
    initSocket();
    _socket?.emit('join_fleet_room', schoolId);
  }

  void joinUserRoom(String userId) {
    if (userId.isEmpty) return;
    initSocket();
    _socket?.emit('join_user_room', userId);
  }

  void sendLocation({
    required String vehicleId,
    required double latitude,
    required double longitude,
    required double speed,
    double heading = 0.0,
    String speedUnit = 'mps',
  }) {
    if (vehicleId.isEmpty) return;
    initSocket();
    _socket?.emit('send_location', {
      'vehicleId': vehicleId,
      'latitude': latitude,
      'longitude': longitude,
      'speed': speed,
      'heading': heading,
      'speedUnit': speedUnit,
    });
  }

  void onReceiveLocation(Function(Map<String, dynamic>) callback) {
    initSocket();
    _socket?.off('receive_location');
    _socket?.on('receive_location', (data) {
      if (data is Map) {
        callback(Map<String, dynamic>.from(data));
      }
    });
  }

  void offReceiveLocation() {
    _socket?.off('receive_location');
  }

  void onFleetLocationUpdate(Function(Map<String, dynamic>) callback) {
    initSocket();
    _socket?.off('fleet_location_update');
    _socket?.on('fleet_location_update', (data) {
      if (data is Map) {
        callback(Map<String, dynamic>.from(data));
      }
    });
  }

  void offFleetLocationUpdate() {
    _socket?.off('fleet_location_update');
  }

  void onTransportAlert(Function(Map<String, dynamic>) callback) {
    initSocket();
    _socket?.off('transport_alert');
    _socket?.on('transport_alert', (data) {
      if (data is Map) {
        callback(Map<String, dynamic>.from(data));
      }
    });
  }

  void offTransportAlert() {
    _socket?.off('transport_alert');
  }

  void disconnect() {
    _socket?.disconnect();
    _socket?.dispose();
    _socket = null;
  }
}