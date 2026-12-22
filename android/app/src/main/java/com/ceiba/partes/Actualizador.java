package com.ceiba.partes;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Actualiza la app desde el servidor del hotel, sin tener que descargar e instalar la APK a mano.
 *
 * Cada cierto tiempo pregunta al servidor qué versión tiene (/api/app, que la lee de la APK de
 * /descargar). Si es más nueva, la descarga del propio servidor y la instala:
 *  - Android 12 o posterior: se instala sola, sin preguntar (la app se actualiza a sí misma).
 *    Para no cerrar la app mientras se usa, espera a que el técnico salga de ella.
 *  - Android 8 a 11: Android pide confirmación; sale la pantalla de instalar o un aviso que hay que tocar.
 * La primera vez hace falta el permiso «Permitir de esta fuente» (la web de técnicos lo pide).
 */
final class Actualizador {
    private static final String TAG = "PartesActualizar";
    static final long CADA_HORA = 60 * 60 * 1000L;                    // con la app cerrada: como mucho, una vez por hora
    static final long AL_ABRIR = 60 * 1000L;                          // al abrir la app: como mucho, una vez por minuto
    private static final long REINTENTO_MS = 12 * 60 * 60 * 1000L;    // si una versión falla, no repetirla hasta pasadas 12 h
    private static volatile boolean enCurso = false;
    /** Se ha visto una versión nueva que no se ha podido instalar aún (app en pantalla o falta el permiso). */
    private static volatile boolean pendiente = false;

    private Actualizador() {}

    /** Al salir de la app: si había una versión nueva esperando, este es el momento de instalarla. */
    static void alSalir(Context c) {
        if (pendiente) comprobar(c, 0);
    }

    /** Mira si hay versión nueva, si han pasado al menos esperaMs desde la última vez (o si quedó una pendiente). */
    static void comprobar(Context contexto, long esperaMs) {
        final Context c = contexto.getApplicationContext();
        if (enCurso) return;
        long ya = System.currentTimeMillis();
        if (!pendiente && Math.abs(ya - Prefs.ultimaComprobacion(c)) < esperaMs) return;
        if (Prefs.servidor(c).length() == 0) return;
        enCurso = true;
        Prefs.setUltimaComprobacion(c, ya);
        Red.vigilar(c);  // salir por el WiFi del hotel
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    revisar(c);
                } catch (Exception e) {
                    Log.w(TAG, "No se pudo comprobar o instalar la actualización: " + e);
                } finally {
                    enCurso = false;
                }
            }
        }, "actualizador").start();
    }

    private static void revisar(Context c) throws Exception {
        String base = "http://" + Prefs.servidor(c);
        JSONObject v = new JSONObject(leer(base + "/api/app"));
        long nueva = v.optLong("versionCode", 0);
        pendiente = false;
        if (nueva <= versionActual(c)) {
            Notifs.nm(c).cancel(Notifs.ID_ACTUALIZAR);
            return;
        }
        if (!c.getPackageManager().canRequestPackageInstalls()) {
            pendiente = true;
            avisarPermiso(c);
            return;
        }
        long ya = System.currentTimeMillis();
        if (nueva == Prefs.versionIntentada(c) && ya - Prefs.cuandoIntentada(c) < REINTENTO_MS) return;
        // En Android 12+ se instala sin preguntar y la app se cierra un momento: mejor cuando no se está usando
        if (Build.VERSION.SDK_INT >= 31 && MainActivity.visible) {
            pendiente = true;
            return;
        }
        Prefs.setIntento(c, nueva, ya);
        instalar(c, base + v.optString("apk", "/descargar/PartesCeiba.apk"), nueva);
    }

    static long versionActual(Context c) {
        try {
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= 28) return pi.getLongVersionCode();
            //noinspection deprecation
            return pi.versionCode;
        } catch (Exception e) {
            return Long.MAX_VALUE;  // si no se sabe, no actualizar
        }
    }

    static String nombreVersion(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "";
        }
    }

    /** Descarga la APK del servidor directamente al instalador de Android. */
    private static void instalar(Context c, String url, long version) throws Exception {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo s : pi.getMySessions()) {  // restos de un intento anterior
            try { pi.abandonSession(s.getSessionId()); } catch (Exception ignored) {}
        }
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(p);
        PackageInstaller.Session sesion = pi.openSession(id);
        try {
            HttpURLConnection con = abrir(url, 120000);
            try {
                long tam = con.getContentLengthLong();
                InputStream in = con.getInputStream();
                OutputStream out = sesion.openWrite("PartesCeiba.apk", 0, tam > 0 ? tam : -1);
                try {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    sesion.fsync(out);
                } finally {
                    out.close();
                    in.close();
                }
            } finally {
                con.disconnect();
            }
            Intent i = new Intent(c, ResultadoInstalacion.class).putExtra("version", version);
            // El sistema rellena el resultado en este Intent: tiene que ser modificable
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            sesion.commit(PendingIntent.getBroadcast(c, 7, i, flags).getIntentSender());
            Log.i(TAG, "Instalando la versión " + version);
        } catch (Exception e) {
            sesion.abandon();
            throw e;
        } finally {
            sesion.close();
        }
    }

    /** Falta el permiso para instalar: aviso que lleva a la pantalla de Ajustes donde se activa. */
    private static void avisarPermiso(Context c) {
        Notifs.actualizacion(c, Textos.t(c, "Permite que la app se actualice sola"),
                Textos.t(c, "Toca y activa «Permitir de esta fuente». Así no tendrás que instalar la app otra vez."),
                PendingIntent.getActivity(c, 9, intentPermiso(c), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }

    static Intent intentPermiso(Context c) {
        return new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName()))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    static boolean puedeInstalar(Context c) {
        return c.getPackageManager().canRequestPackageInstalls();
    }

    /** Android pide confirmación (Android 11 o anterior): aviso que abre la pantalla de instalar. */
    static void avisarConfirmar(Context c, Intent confirmar) {
        Notifs.actualizacion(c, Textos.t(c, "Hay una versión nueva de la app"),
                Textos.t(c, "Toca para instalarla. Tarda unos segundos."),
                PendingIntent.getActivity(c, 8, confirmar, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }

    private static HttpURLConnection abrir(String url, int msLectura) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(10000);
        con.setReadTimeout(msLectura);
        con.setUseCaches(false);
        if (con.getResponseCode() != 200) {
            con.disconnect();
            throw new Exception("HTTP " + con.getResponseCode() + " en " + url);
        }
        return con;
    }

    private static String leer(String url) throws Exception {
        HttpURLConnection con = abrir(url, 10000);
        try {
            InputStream in = con.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
            return out.toString("UTF-8");
        } finally {
            con.disconnect();
        }
    }
}
