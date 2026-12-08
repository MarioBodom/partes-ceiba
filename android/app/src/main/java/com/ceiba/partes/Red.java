package com.ceiba.partes;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.util.Log;

import java.util.ArrayList;
import java.util.List;

/**
 * Obliga a toda la app a usar el WiFi para hablar con el servidor del hotel.
 *
 * Si el móvil no ha pasado el portal cautivo de la red de clientes (o la autorización ha
 * caducado), Android considera que ese WiFi "no tiene internet" y envía el tráfico por datos
 * móviles, desde donde el servidor local no es accesible. Atando el proceso al WiFi, la app
 * (servicio de avisos y WebView) siempre sale por el WiFi, haya pasado el portal o no.
 */
final class Red {
    private static final String TAG = "PartesRed";

    interface Oyente { void wifiDisponible(); }

    private static boolean registrado = false;
    private static Network wifiActual = null;
    private static final List<Oyente> oyentes = new ArrayList<Oyente>();

    private Red() {}

    static synchronized void vigilar(Context c) {
        if (registrado) return;
        registrado = true;
        final ConnectivityManager cm = (ConnectivityManager) c.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkRequest req = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build();
        try {
            cm.registerNetworkCallback(req, new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    synchronized (Red.class) { wifiActual = network; }
                    boolean ok = cm.bindProcessToNetwork(network);
                    Log.i(TAG, "WiFi disponible, app atada al WiFi: " + ok);
                    avisar();
                }

                @Override
                public void onLost(Network network) {
                    boolean eraEste;
                    synchronized (Red.class) {
                        eraEste = network.equals(wifiActual);
                        if (eraEste) wifiActual = null;
                    }
                    if (eraEste) {
                        cm.bindProcessToNetwork(null);
                        Log.i(TAG, "WiFi perdido, app desatada");
                    }
                }
            });
        } catch (Exception e) {
            Log.w(TAG, "No se pudo vigilar el WiFi: " + e);
        }
    }

    static synchronized void anadirOyente(Oyente o) { if (!oyentes.contains(o)) oyentes.add(o); }
    static synchronized void quitarOyente(Oyente o) { oyentes.remove(o); }

    private static void avisar() {
        List<Oyente> copia;
        synchronized (Red.class) { copia = new ArrayList<Oyente>(oyentes); }
        for (Oyente o : copia) {
            try { o.wifiDisponible(); } catch (Exception ignored) {}
        }
    }
}
