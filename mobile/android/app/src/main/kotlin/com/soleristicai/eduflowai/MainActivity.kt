package com.soleristicai.eduflowai

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import android.graphics.Rect
import android.os.Bundle

class MainActivity : FlutterActivity() {
    private val UPI_CHANNEL = "com.eduflowai/upi"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyLeftEdgeGestureExclusion()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyLeftEdgeGestureExclusion()
        }
    }

    private fun applyLeftEdgeGestureExclusion() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return

        val decorView = window?.decorView ?: return
        decorView.post {
            val density = resources.displayMetrics.density
            val screenHeight = decorView.height
            if (screenHeight <= 0) return@post

            val exclusionWidthPx = (48 * density).toInt()
            val maxAllowedHeightPx = (200 * density).toInt()
            val topPx = ((screenHeight - maxAllowedHeightPx) * 0.55f).toInt().coerceAtLeast(0)
            val bottomPx = (topPx + maxAllowedHeightPx).coerceAtMost(screenHeight)

            val leftEdgeRect = Rect(0, topPx, exclusionWidthPx, bottomPx)
            decorView.systemGestureExclusionRects = listOf(leftEdgeRect)
        }
    }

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

                            val apps = resolveInfos
                                .distinctBy { it.activityInfo.packageName }
                                .map { info ->
                                    val pkg = info.activityInfo.packageName
                                    val label = info.loadLabel(pm).toString()
                                    mapOf("name" to label, "packageName" to pkg)
                                }
                            result.success(apps)
                        } catch (e: Exception) {
                            val emptySample = mapOf("name" to "", "packageName" to "")
                            result.success(listOf(emptySample).drop(1))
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