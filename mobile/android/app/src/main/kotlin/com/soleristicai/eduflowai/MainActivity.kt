package com.soleristicai.eduflowai 

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private val UPI_CHANNEL = "com.eduflowai/upi"

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, UPI_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "getInstalledUpiApps" -> {
                        try {
                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("upi://pay"))
                            val pm = packageManager
                            val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                pm.queryIntentActivities(
                                    intent,
                                    PackageManager.ResolveInfoFlags.of(0L)
                                )
                            } else {
                                @Suppress("DEPRECATION")
                                pm.queryIntentActivities(intent, 0)
                            }

                            val seen = HashSet<String>()
                            val apps = ArrayList>()

                            for (info in resolveInfos) {
                                val pkg = info.activityInfo.packageName
                                if (!seen.contains(pkg)) {
                                    seen.add(pkg)
                                    val label = info.loadLabel(pm).toString()
                                    apps.add(mapOf("name" to label, "packageName" to pkg))
                                }
                            }
                            result.success(apps)
                        } catch (e: Exception) {
                            result.success(emptyList>())
                        }
                    }

                    "launchUpiApp" -> {
                        val url = call.argument<String>("url")
                        val packageName = call.argument<String>("packageName")
                        if (url.isNullOrEmpty()) {
                            result.success(false)
                            return@setMethodCallHandler
                        }
                        try {
                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                            if (!packageName.isNullOrEmpty()) {
                                intent.setPackage(packageName)
                                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                startActivity(intent)
                            } else {
                                val chooser = Intent.createChooser(intent, "Pay with UPI App")
                                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                startActivity(chooser)
                            }
                            result.success(true)
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }

                    else -> result.notImplemented()
                }
            }
    }
}