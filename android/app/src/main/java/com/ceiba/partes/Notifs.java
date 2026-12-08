package com.ceiba.partes;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

import org.json.JSONObject;

/** Canales y notificaciones de la app. */
final class Notifs {
    static final String CANAL_TRABAJOS = "trabajos_nuevos";
    static final String CANAL_ESTADO = "estado_conexion";
    static final int ID_ESTADO = 1;
    private static final int BASE_TRABAJO = 1000;

    private Notifs() {}

    static NotificationManager nm(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    static void crearCanales(Context c) {
        NotificationManager nm = nm(c);
        NotificationChannel trabajos = new NotificationChannel(CANAL_TRABAJOS, "Trabajos nuevos", NotificationManager.IMPORTANCE_HIGH);
        trabajos.setDescription("Aviso cuando el responsable crea un trabajo nuevo");
        trabajos.enableVibration(true);
        trabajos.setVibrationPattern(new long[] {0, 500, 250, 500, 250, 800});
        trabajos.enableLights(true);
        trabajos.setLightColor(Color.BLUE);
        trabajos.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        AudioAttributes aa = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        trabajos.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), aa);
        nm.createNotificationChannel(trabajos);

        NotificationChannel estado = new NotificationChannel(CANAL_ESTADO, "Estado de la conexión", NotificationManager.IMPORTANCE_LOW);
        estado.setDescription("Indica si la app está conectada al servidor del hotel");
        estado.setShowBadge(false);
        nm.createNotificationChannel(estado);
    }

    static PendingIntent abrirApp(Context c, long trabajoId) {
        Intent i = new Intent(c, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (trabajoId > 0) i.putExtra(MainActivity.EXTRA_TRABAJO, trabajoId);
        return PendingIntent.getActivity(c, (int) (trabajoId % 100000), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static Notification estado(Context c, String titulo, String texto) {
        return new Notification.Builder(c, CANAL_ESTADO)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(titulo)
                .setContentText(texto)
                .setOngoing(true)
                .setShowWhen(false)
                .setColor(0xFF1F4E79)
                .setContentIntent(abrirApp(c, 0))
                .build();
    }

    static void trabajo(Context c, JSONObject t, boolean recordatorio) {
        long id = t.optLong("id");
        String ubic = t.optString("ubicacion", "");
        String desc = t.optString("descripcion", "");
        String tipo = t.optString("tipologia", "");
        if ("null".equals(tipo)) tipo = "";
        String titulo = (recordatorio ? "Sigue pendiente: " : "Nuevo trabajo: ") + ubic;
        String texto = desc + (tipo.length() > 0 ? "  (" + tipo + ")" : "");
        Notification n = new Notification.Builder(c, CANAL_TRABAJOS)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(titulo)
                .setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto + "\n\nPulsa para verlo y aceptarlo."))
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setColor(0xFF1F4E79)
                .setAutoCancel(true)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setContentIntent(abrirApp(c, id))
                .build();
        nm(c).notify(BASE_TRABAJO + (int) id, n);
    }

    static void quitarTrabajo(Context c, long id) {
        nm(c).cancel(BASE_TRABAJO + (int) id);
    }

    static boolean permitidas(Context c) {
        return nm(c).areNotificationsEnabled();
    }

    static boolean necesitaPermiso() {
        return Build.VERSION.SDK_INT >= 33;
    }
}
