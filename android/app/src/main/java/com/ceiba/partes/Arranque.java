package com.ceiba.partes;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Vuelve a arrancar los avisos al encender el móvil, al actualizar la app y cada ~15 minutos. */
public class Arranque extends BroadcastReceiver {
    static final String ACCION_VIGILAR = "com.ceiba.partes.VIGILAR";

    @Override
    public void onReceive(Context c, Intent intent) {
        if (Prefs.haySesion(c)) {
            AvisosService.iniciar(c);
        } else {
            AvisosService.cancelarVigilancia(c);
        }
    }
}
