package com.santhoshinfinityinfra.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class LocationModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "LocationModule"

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun getCurrentPosition(promise: Promise) {
    val ctx = reactApplicationContext
    val fineGranted =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
    val coarseGranted =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    if (!fineGranted && !coarseGranted) {
      promise.reject("E_PERMISSION", "Location permission is required.")
      return
    }

    val manager = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    if (manager == null) {
      promise.reject("E_NO_MANAGER", "Location service is unavailable on this device.")
      return
    }

    val gpsEnabled = runCatching { manager.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
    val netEnabled = runCatching { manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false)

    if (!gpsEnabled && !netEnabled) {
      promise.reject("E_LOCATION_DISABLED", "Please turn on device Location (GPS) and try again.")
      return
    }

    val provider = when {
      fineGranted && gpsEnabled -> LocationManager.GPS_PROVIDER
      netEnabled -> LocationManager.NETWORK_PROVIDER
      else -> LocationManager.GPS_PROVIDER
    }

    var settled = false
    fun resolveWith(loc: Location) {
      if (settled) return
      settled = true
      val map = Arguments.createMap().apply {
        putDouble("latitude", loc.latitude)
        putDouble("longitude", loc.longitude)
        putDouble("accuracy", loc.accuracy.toDouble())
      }
      promise.resolve(map)
    }

    val handler = Handler(Looper.getMainLooper())
    handler.post {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val cancelSignal = CancellationSignal()
        val timeoutRunnable = Runnable {
          if (!settled) {
            cancelSignal.cancel()
            val fallback = pickBestLastKnown(manager, fineGranted)
            if (fallback != null) {
              resolveWith(fallback)
            } else {
              settled = true
              promise.reject("E_TIMEOUT", "Timed out waiting for GPS signal. Try moving near a window or outdoors.")
            }
          }
        }
        handler.postDelayed(timeoutRunnable, 12000L)
        try {
          manager.getCurrentLocation(
              provider,
              cancelSignal,
              ctx.mainExecutor,
          ) { location ->
            handler.removeCallbacks(timeoutRunnable)
            if (location != null) {
              resolveWith(location)
            } else {
              val fallback = pickBestLastKnown(manager, fineGranted)
              if (fallback != null) {
                resolveWith(fallback)
              } else if (!settled) {
                settled = true
                promise.reject("E_UNAVAILABLE", "Unable to get current location.")
              }
            }
          }
        } catch (e: Exception) {
          handler.removeCallbacks(timeoutRunnable)
          val fallback = pickBestLastKnown(manager, fineGranted)
          if (fallback != null) {
            resolveWith(fallback)
          } else if (!settled) {
            settled = true
            promise.reject("E_LOCATION", e.message ?: "Unable to get current location.")
          }
        }
      } else {
        val listener = object : LocationListener {
          override fun onLocationChanged(location: Location) {
            runCatching { manager.removeUpdates(this) }
            resolveWith(location)
          }

          @Deprecated("Deprecated in Java")
          override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
          override fun onProviderEnabled(provider: String) {}
          override fun onProviderDisabled(provider: String) {}
        }
        handler.postDelayed({
          if (!settled) {
            runCatching { manager.removeUpdates(listener) }
            val fallback = pickBestLastKnown(manager, fineGranted)
            if (fallback != null) {
              resolveWith(fallback)
            } else {
              settled = true
              promise.reject("E_TIMEOUT", "Timed out waiting for GPS signal.")
            }
          }
        }, 12000L)
        @Suppress("DEPRECATION")
        manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
      }
    }
  }

  @SuppressLint("MissingPermission")
  private fun pickBestLastKnown(manager: LocationManager, fineGranted: Boolean): Location? {
    val candidates = mutableListOf<Location>()
    if (fineGranted) {
      runCatching { manager.getLastKnownLocation(LocationManager.GPS_PROVIDER) }.getOrNull()?.let { candidates.add(it) }
    }
    runCatching { manager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER) }.getOrNull()?.let { candidates.add(it) }
    runCatching { manager.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER) }.getOrNull()?.let { candidates.add(it) }
    return candidates.maxByOrNull { it.time }
  }
}
