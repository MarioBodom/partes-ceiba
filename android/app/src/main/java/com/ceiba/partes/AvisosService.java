package com.ceiba.partes;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLEncoder;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Servicio en primer plano que mantiene una conexión permanente (WebSocket) con el
 * servidor del hotel mientras el técnico tiene la sesión iniciada. Cuando el servidor
 * avisa de un trabajo nuevo, muestra una notificación con sonido aunque el móvil esté bloqueado.
 */
public class AvisosService extends Service {
    private static final String TAG = "PartesAvisos";
    static final String ACCION_COMPROBAR = "com.ceiba.partes.COMPROBAR";
    private static final long VIGILANCIA_MS = 15 * 60 * 1000L;

    private final Handler h = new Handler(Looper.getMainLooper());
    private OkHttpClient cliente;
    private WebSocket ws;
    private int generacion = 0;     // para ignorar eventos de conexiones antiguas
    private int intentos = 0;
    private boolean conectado = false;
    private boolean parando = false;
    private WifiManager.WifiLock wifiLock;
    /** Al aparecer (o cambiar) el WiFi, reconectar enseguida por él. */
    private final Red.Oyente oyenteRed = new Red.Oyente() {
        @Override public void wifiDisponible() {
            h.post(new Runnable() {
                @Override public void run() {
                    if (parando) return;
                    intentos = 0;
                    h.removeCallbacks(reconectar);
                    conectar();
                }
            });
        }
    };
    private String ultimoTexto = "";   // en español: se traduce al mostrarlo

    // ------------------------------------------------------------------ Arranque/parada
    static void iniciar(Context c) {
        Intent i = new Intent(c, AvisosService.class).setAction(ACCION_COMPROBAR);
        try {
            c.startForegroundService(i);
        } catch (Exception e) {
            Log.w(TAG, "No se pudo iniciar el servicio: " + e);
        }
    }

    static void parar(Context c) {
        c.stopService(new Intent(c, AvisosService.class));
        cancelarVigilancia(c);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        Notifs.crearCanales(this);
        cliente = new OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.SECONDS)
                .writeTimeout(10, TimeUnit.SECONDS)
                .pingInterval(30, TimeUnit.SECONDS)
                .build();
        ponerEnPrimerPlano("Conectando con el servidor…");

        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            //noinspection deprecation
            wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "partes:wifi");
            wifiLock.setReferenceCounted(false);
            wifiLock.acquire();
        } catch (Exception e) {
            Log.w(TAG, "WifiLock: " + e);
        }

        // Toda la app sale por el WiFi (aunque el portal de clientes no esté autorizado)
        Red.vigilar(this);
        Red.anadirOyente(oyenteRed);
        programarVigilancia(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ponerEnPrimerPlano(ultimoTexto.length() > 0 ? ultimoTexto : "Conectando con el servidor…");
        if (!Prefs.haySesion(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!conectado) {
            h.removeCallbacks(reconectar);
            conectar();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        parando = true;
        h.removeCallbacksAndMessages(null);
        generacion++;
        if (ws != null) ws.close(1000, "fin");
        ws = null;
        try { if (wifiLock != null && wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) {}
        Red.quitarOyente(oyenteRed);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    // También se llama al cambiar de idioma (AvisosService.iniciar), para repintar la notificación fija
    private void ponerEnPrimerPlano(String texto) {
        ultimoTexto = texto;
        Notification n = Notifs.estado(this, tituloEstado(), Textos.t(this, texto));
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(Notifs.ID_ESTADO, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(Notifs.ID_ESTADO, n);
        }
    }

    private String tituloEstado() {
        return Textos.t(this, "Avisos de trabajos · {n}", "n", Prefs.nombre(this));
    }

    private void estado(String texto) {
        if (texto.equals(ultimoTexto) || parando) return;
        ultimoTexto = texto;
        Notifs.nm(this).notify(Notifs.ID_ESTADO, Notifs.estado(this, tituloEstado(), Textos.t(this, texto)));
    }

    // ------------------------------------------------------------------ Conexión
    private final Runnable reconectar = new Runnable() {
        @Override public void run() { conectar(); }
    };

    private void conectar() {
        if (parando) return;
        if (!Prefs.haySesion(this)) { stopSelf(); return; }
        generacion++;
        final int miGeneracion = generacion;
        if (ws != null) { try { ws.cancel(); } catch (Exception ignored) {} }
        String url;
        try {
            url = "ws://" + Prefs.servidor(this) + "/ws?cliente=servicio&token=" + URLEncoder.encode(Prefs.token(this), "UTF-8");
        } catch (Exception e) {
            return;
        }
        Request req = new Request.Builder().url(url).build();
        ws = cliente.newWebSocket(req, new WebSocketListener() {
            @Override
            public void onOpen(WebSocket webSocket, Response response) {
                h.post(new Runnable() {
                    @Override public void run() {
                        if (miGeneracion != generacion) return;
                        conectado = true;
                        intentos = 0;
                        estado("Conectado. Recibirás los trabajos nuevos.");
                    }
                });
            }

            @Override
            public void onMessage(WebSocket webSocket, final String text) {
                h.post(new Runnable() {
                    @Override public void run() {
                        if (miGeneracion != generacion) return;
                        procesar(text);
                    }
                });
            }

            @Override
            public void onClosing(WebSocket webSocket, int code, String reason) {
                webSocket.close(1000, null);
                alCaer(miGeneracion, code);
            }

            @Override
            public void onClosed(WebSocket webSocket, int code, String reason) {
                alCaer(miGeneracion, code);
            }

            @Override
            public void onFailure(WebSocket webSocket, Throwable t, Response response) {
                Log.w(TAG, "Fallo de conexión: " + t);
                alCaer(miGeneracion, 0);
            }
        });
    }

    private void alCaer(final int miGeneracion, final int codigo) {
        h.post(new Runnable() {
            @Override public void run() {
                if (miGeneracion != generacion || parando) return;
                conectado = false;
                if (codigo == 4001) { // sesión cerrada o caducada en el servidor
                    cerrarSesion();
                    return;
                }
                intentos++;
                long espera = Math.min(60000L, 2000L * (1L << Math.min(intentos - 1, 5)));
                if (intentos >= 2) estado("Sin conexión con el servidor. ¿Estás en el WiFi del hotel? Reintentando…");
                h.removeCallbacks(reconectar);
                h.postDelayed(reconectar, espera);
            }
        });
    }

    private void cerrarSesion() {
        Prefs.borrarSesion(this);
        Notifs.nm(this).cancelAll();
        cancelarVigilancia(this);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    // ------------------------------------------------------------------ Mensajes del servidor
    private void procesar(String texto) {
        try {
            JSONObject msg = new JSONObject(texto);
            String tipo = msg.optString("tipo");
            Set<String> avisados = Prefs.avisados(this);

            if ("hola".equals(tipo)) {
                // Al (re)conectar: avisar de los pendientes que aún no se habían avisado
                JSONArray pend = msg.optJSONArray("pendientes");
                Set<String> pendientes = new HashSet<String>();
                if (pend != null) {
                    for (int i = 0; i < pend.length(); i++) {
                        JSONObject t = pend.getJSONObject(i);
                        String id = String.valueOf(t.optLong("id"));
                        pendientes.add(id);
                        if (!avisados.contains(id)) Notifs.trabajo(this, t, false);
                    }
                }
                for (String id : avisados) {
                    if (!pendientes.contains(id)) Notifs.quitarTrabajo(this, Long.parseLong(id));
                }
                Prefs.setAvisados(this, pendientes);
            } else if ("nuevo".equals(tipo) || "recordatorio".equals(tipo)) {
                JSONObject t = msg.getJSONObject("trabajo");
                Notifs.trabajo(this, t, "recordatorio".equals(tipo));
                avisados.add(String.valueOf(t.optLong("id")));
                Prefs.setAvisados(this, avisados);
                despertarPantalla();
            } else if ("actualizado".equals(tipo)) {
                JSONObject t = msg.getJSONObject("trabajo");
                if (!"Pendiente".equals(t.optString("estado"))) {
                    long id = t.optLong("id");
                    Notifs.quitarTrabajo(this, id); // ya lo ha cogido alguien
                    avisados.remove(String.valueOf(id));
                    Prefs.setAvisados(this, avisados);
                }
            } else if ("eliminado".equals(tipo)) {
                long id = msg.optLong("id");
                Notifs.quitarTrabajo(this, id);
                avisados.remove(String.valueOf(id));
                Prefs.setAvisados(this, avisados);
            } else if ("sesion_invalida".equals(tipo) || "sesion_cerrada".equals(tipo)) {
                cerrarSesion();
            }
        } catch (Exception e) {
            Log.w(TAG, "Mensaje no válido: " + e);
        }
    }

    /** Enciende la pantalla un momento para que el aviso se vea en la pantalla de bloqueo. */
    @SuppressWarnings("deprecation")
    private void despertarPantalla() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm.isInteractive()) return;
            PowerManager.WakeLock wl = pm.newWakeLock(
                    PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP, "partes:aviso");
            wl.acquire(5000);
        } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ Vigilancia periódica
    /** Cada ~15 min comprueba que el servicio sigue vivo (por si el sistema lo ha cerrado). */
    static void programarVigilancia(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        am.setInexactRepeating(AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + VIGILANCIA_MS, VIGILANCIA_MS, intentVigilancia(c));
    }

    static void cancelarVigilancia(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        am.cancel(intentVigilancia(c));
    }

    private static PendingIntent intentVigilancia(Context c) {
        Intent i = new Intent(c, Arranque.class).setAction(Arranque.ACCION_VIGILAR);
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
