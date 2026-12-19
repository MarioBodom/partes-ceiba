package com.ceiba.partes;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.util.Log;

/** Android avisa aquí de cómo ha ido la instalación de una actualización (ver Actualizador). */
public class ResultadoInstalacion extends BroadcastReceiver {
    private static final String TAG = "PartesActualizar";

    @Override
    public void onReceive(Context c, Intent intent) {
        int estado = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (estado == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            // Android quiere que el técnico confirme: con la app abierta se enseña ya; si no, con un aviso
            @SuppressWarnings("deprecation")
            Intent confirmar = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmar == null) return;
            confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (MainActivity.visible) {
                try {
                    c.startActivity(confirmar);
                    return;
                } catch (Exception e) {
                    Log.w(TAG, "No se pudo abrir la confirmación: " + e);
                }
            }
            Actualizador.avisarConfirmar(c, confirmar);
        } else if (estado == PackageInstaller.STATUS_SUCCESS) {
            Log.i(TAG, "Actualización instalada");
            Notifs.nm(c).cancel(Notifs.ID_ACTUALIZAR);
        } else {
            Log.w(TAG, "La actualización no se instaló (" + estado + "): " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        }
    }
}
