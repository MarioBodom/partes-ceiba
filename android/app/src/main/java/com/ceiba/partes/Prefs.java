package com.ceiba.partes;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Datos guardados en el móvil: dirección del servidor, sesión del técnico, idioma y actualizaciones. */
final class Prefs {
    private static final String NOMBRE = "partes";
    /** Servidor del hotel: viene puesto de fábrica, se puede cambiar desde la app. */
    static final String SERVIDOR_POR_DEFECTO = "192.168.0.50:8085";

    private Prefs() {}

    private static SharedPreferences sp(Context c) {
        return c.getApplicationContext().getSharedPreferences(NOMBRE, Context.MODE_PRIVATE);
    }

    /** Dirección del servidor sin protocolo, p. ej. "192.168.1.50:8085" */
    static String servidor(Context c) { return sp(c).getString("servidor", SERVIDOR_POR_DEFECTO); }
    static void setServidor(Context c, String s) { sp(c).edit().putString("servidor", s).apply(); }

    static String token(Context c) { return sp(c).getString("token", ""); }
    static String nombre(Context c) { return sp(c).getString("nombre", ""); }
    static boolean haySesion(Context c) { return token(c).length() > 0 && servidor(c).length() > 0; }

    static void setSesion(Context c, String token, String nombre) {
        sp(c).edit().putString("token", token).putString("nombre", nombre).apply();
    }

    static void borrarSesion(Context c) {
        sp(c).edit().remove("token").remove("nombre").remove("avisados").apply();
    }

    /** Idioma de los textos de la app ("es" o "pt"). Lo elige el técnico en la web; si no, el del móvil. */
    static String idioma(Context c) {
        String i = sp(c).getString("idioma", "");
        if (i.length() > 0) return i;
        return "es".equals(Locale.getDefault().getLanguage()) ? "es" : "pt";
    }
    static void setIdioma(Context c, String i) { sp(c).edit().putString("idioma", i).apply(); }

    /** Cuándo se miró por última vez si hay versión nueva (milisegundos). */
    static long ultimaComprobacion(Context c) { return sp(c).getLong("actualizacion_mirada", 0); }
    static void setUltimaComprobacion(Context c, long ms) { sp(c).edit().putLong("actualizacion_mirada", ms).apply(); }
    /** Última versión que se intentó instalar y cuándo (para no repetir si falla). */
    static long versionIntentada(Context c) { return sp(c).getLong("actualizacion_version", 0); }
    static long cuandoIntentada(Context c) { return sp(c).getLong("actualizacion_cuando", 0); }
    static void setIntento(Context c, long version, long ms) {
        sp(c).edit().putLong("actualizacion_version", version).putLong("actualizacion_cuando", ms).apply();
    }

    /** Ids de trabajos de los que ya se ha mostrado aviso (para no repetir al reconectar). */
    static Set<String> avisados(Context c) {
        return new HashSet<String>(sp(c).getStringSet("avisados", new HashSet<String>()));
    }
    static void setAvisados(Context c, Set<String> ids) {
        sp(c).edit().putStringSet("avisados", new HashSet<String>(ids)).apply();
    }

    /** Normaliza lo que escribe el usuario: quita http://, rutas y espacios. */
    static String normalizarServidor(String s) {
        if (s == null) return "";
        s = s.trim();
        int i = s.indexOf("://");
        if (i >= 0) s = s.substring(i + 3);
        int barra = s.indexOf('/');
        if (barra >= 0) s = s.substring(0, barra);
        s = s.replace(" ", "");
        if (s.length() > 0 && s.indexOf(':') < 0) s = s + ":8085";
        return s;
    }
}
