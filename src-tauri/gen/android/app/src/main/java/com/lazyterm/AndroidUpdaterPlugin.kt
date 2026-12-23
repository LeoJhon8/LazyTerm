package com.lazyterm

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class ProxySelectionArgs {
  lateinit var id: String
  lateinit var url: String
  var download: Boolean = false
}

@InvokeArg
class InstallApkArgs {
  lateinit var path: String
}

@TauriPlugin
class AndroidUpdaterPlugin(private val activity: Activity) : Plugin(activity) {
  private val main = Handler(Looper.getMainLooper())
  private val lookups = mutableMapOf<String, ProxyLookup>()
  private val cancelled = mutableSetOf<String>()

  @Command
  fun selectProxy(invoke: Invoke) {
    val args = invoke.parseArgs(ProxySelectionArgs::class.java)
    main.post {
      if (cancelled.remove(args.id)) {
        invoke.reject("Proxy lookup cancelled")
        return@post
      }
      val lookup = ProxyLookup(activity.applicationContext, invoke, args) {
        lookups.remove(args.id)
      }
      lookups[args.id] = lookup
      lookup.start()
    }
  }

  @Command
  fun cancelProxy(invoke: Invoke) {
    val id = invoke.getArgs().getString("id")
    main.post {
      val lookup = lookups[id]
      if (lookup != null) {
        lookup.cancel()
      } else {
        // Plugin commands can arrive out of order, including after a normal reply.
        cancelled.add(id)
        main.postDelayed({ cancelled.remove(id) }, 30_000L)
      }
      invoke.resolve()
    }
  }

  @Command
  fun prepareApk(invoke: Invoke) {
    checkedApk(invoke) ?: return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        && !activity.packageManager.canRequestPackageInstalls()
      ) {
        val settingsIntent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:${activity.packageName}"),
        )
        startActivityForResult(invoke, settingsIntent, "unknownSourcesResult")
        return
      }
      invoke.resolveObject(true)
    } catch (exception: Exception) {
      invoke.reject(exception.message ?: "Failed to request APK installation")
    }
  }

  @ActivityCallback
  @Suppress("UNUSED_PARAMETER")
  fun unknownSourcesResult(invoke: Invoke, _result: ActivityResult) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
      && !activity.packageManager.canRequestPackageInstalls()
    ) {
      invoke.reject("Install permission was not granted")
      return
    }

    // Rust must recheck the file and current manifest after authorization.
    invoke.resolveObject(true)
  }

  @Command
  fun installApk(invoke: Invoke) {
    val apk = checkedApk(invoke) ?: return
    try {
      openPackageInstaller(invoke, apk)
    } catch (exception: Exception) {
      invoke.reject(exception.message ?: "Failed to open the package installer")
    }
  }

  @ActivityCallback
  fun packageInstallerResult(invoke: Invoke, result: ActivityResult) {
    if (result.resultCode == Activity.RESULT_CANCELED) {
      invoke.reject("Installation was cancelled")
    } else {
      invoke.resolveObject(true)
    }
  }

  private fun checkedApk(invoke: Invoke): File? {
    val apk = try {
      validatedApk(invoke.parseArgs(InstallApkArgs::class.java).path)
    } catch (_: Exception) {
      // PackageManager and filesystem failures do not prove a bad APK.
      invoke.reject("APP_UPDATE_RETRY")
      return null
    }
    if (apk == null) invoke.resolveObject(false)
    return apk
  }

  // Only a confirmed invalid package returns null.
  private fun validatedApk(path: String): File? {
    val updatesDirectory = File(activity.cacheDir, "updates").canonicalFile
    val apk = File(path).canonicalFile

    if (apk.parentFile != updatesDirectory || apk.extension.lowercase() != "apk") return null
    val stat = try {
      Os.stat(apk.path)
    } catch (error: ErrnoException) {
      if (error.errno == OsConstants.ENOENT || error.errno == OsConstants.ENOTDIR) return null
      throw error
    }
    if (!OsConstants.S_ISREG(stat.st_mode) || stat.st_size == 0L) return null

    val (archive, installed) = packageInfoForUpdate(apk)
    if (archive.packageName != activity.packageName) return null
    if (PackageInfoCompat.getLongVersionCode(archive) <= PackageInfoCompat.getLongVersionCode(installed)) return null

    val archiveSigners = signerCertificates(archive)
    val installedSigners = signerCertificates(installed)
    check(installedSigners.isNotEmpty())
    return apk.takeIf { archiveSigners.any(installedSigners::contains) }
  }

  private fun openPackageInstaller(invoke: Invoke, apk: File) {
    val uri = FileProvider.getUriForFile(
      activity,
      "${activity.packageName}.fileprovider",
      apk,
    )
    val installIntent = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(uri, "application/vnd.android.package-archive")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      putExtra(Intent.EXTRA_RETURN_RESULT, true)
    }
    startActivityForResult(invoke, installIntent, "packageInstallerResult")
  }

  @Suppress("DEPRECATION")
  private fun packageInfoForUpdate(apk: File): Pair<PackageInfo, PackageInfo> {
    val pm = activity.packageManager
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      PackageManager.GET_SIGNING_CERTIFICATES
    } else {
      PackageManager.GET_SIGNATURES
    }
    // An unavailable archive result must follow the retry path on every API level.
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val options = PackageManager.PackageInfoFlags.of(flags.toLong())
      checkNotNull(pm.getPackageArchiveInfo(apk.path, options)) to pm.getPackageInfo(activity.packageName, options)
    } else {
      checkNotNull(pm.getPackageArchiveInfo(apk.path, flags)) to pm.getPackageInfo(activity.packageName, flags)
    }
  }

  @Suppress("DEPRECATION")
  private fun signerCertificates(packageInfo: PackageInfo): Set<String> {
    val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val signingInfo = packageInfo.signingInfo ?: return emptySet()
      if (signingInfo.hasMultipleSigners()) {
        signingInfo.apkContentsSigners
      } else {
        signingInfo.signingCertificateHistory
      }
    } else {
      packageInfo.signatures
    }
    return signatures
      ?.map { signature -> Base64.encodeToString(signature.toByteArray(), Base64.NO_WRAP) }
      ?.toSet()
      ?: emptySet()
  }
}
