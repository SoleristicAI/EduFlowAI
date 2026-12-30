# Flutter & Plugins
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.util.** { *; }
-keep class io.flutter.view.** { *; }
-keep class io.flutter.** { *; }
-keep class io.flutter.plugins.** { *; }

# mobile_scanner + CameraX (Fixes Release NullPointerException)
-keep class dev.steenbakker.mobile_scanner.** { *; }
-keep class androidx.camera.** { *; }
-keep interface androidx.camera.** { *; }
-keep class * implements androidx.camera.core.CameraXConfig$Provider { *; }
-keep class androidx.camera.camera2.Camera2Config$DefaultProvider { *; }
-keepclassmembers class * extends androidx.camera.core.impl.UseCaseConfig { *; }

# Google MLKit Barcode Scanner
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_barcode.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_common.** { *; }
-keep class com.google.android.gms.vision.** { *; }
-keep class com.google.barhopper.** { *; }

-dontwarn com.google.mlkit.**
-dontwarn androidx.camera.**
-dontwarn com.google.android.gms.**