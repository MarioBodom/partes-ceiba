package com.ceiba.partes;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Presta a la aplicación de cámara un archivo de la caché de la app donde dejar la foto.
 * Así no hacen falta permisos de cámara ni de almacenamiento, y la foto no se queda en la galería.
 */
public class FotoProvider extends ContentProvider {
    private static final String AUTORIDAD = "com.ceiba.partes.fotos";
    private static final long UN_DIA = 24 * 60 * 60 * 1000L;

    /** Dirección para una foto nueva. De paso borra las de otros días, que ya están en el servidor. */
    static Uri nueva(Context c) {
        File dir = carpeta(c);
        File[] viejas = dir.listFiles();
        long ya = System.currentTimeMillis();
        if (viejas != null) for (File f : viejas) if (ya - f.lastModified() > UN_DIA) f.delete();
        return Uri.parse("content://" + AUTORIDAD + "/foto-" + ya + ".jpg");
    }

    private static File carpeta(Context c) {
        File dir = new File(c.getCacheDir(), "camara");
        dir.mkdirs();
        return dir;
    }

    private File archivo(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        if (n == null || !n.matches("foto-\\d+\\.jpg")) throw new FileNotFoundException(String.valueOf(u));
        return new File(carpeta(getContext()), n);
    }

    @Override
    public ParcelFileDescriptor openFile(Uri u, String modo) throws FileNotFoundException {
        return ParcelFileDescriptor.open(archivo(u), ParcelFileDescriptor.parseMode(modo));
    }

    @Override
    public Cursor query(Uri u, String[] columnas, String donde, String[] args, String orden) {
        String[] cols = columnas != null ? columnas : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        Object[] fila = new Object[cols.length];
        try {
            File f = archivo(u);
            for (int i = 0; i < cols.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) fila[i] = f.getName();
                else if (OpenableColumns.SIZE.equals(cols[i])) fila[i] = f.length();
            }
        } catch (FileNotFoundException e) {
            return null;
        }
        MatrixCursor c = new MatrixCursor(cols, 1);
        c.addRow(fila);
        return c;
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return "image/jpeg"; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String donde, String[] args) { return 0; }
    @Override public int update(Uri u, ContentValues v, String donde, String[] args) { return 0; }
}
