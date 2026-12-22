package com.ceiba.partes;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Vuelve a arrancar los avisos al encender el móvil, al actualizar la app y cada ~15 minutos (y mira si hay actualización). */
public class Arranque extends BroadcastReceiver {
    static final String ACCION_VIGILAR = "com.ceiba.partes.VIGILAR";

    @Override
    public void onReceive(Context c, Intent intent) {
        if (Prefs.haySesion(c)) {
            AvisosService.iniciar(c);
            // De paso, mirar si hay versión nueva de la app (como mucho una vez por hora; no justo después de actualizar)
            if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) Actualizador.comprobar(c, Actualizador.CADA_HORA);
        } else {
            AvisosService.cancelarVigilancia(c);
        }
    }
}
