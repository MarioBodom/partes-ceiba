package com.ceiba.partes;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Pantalla principal: muestra la web de técnicos del servidor del hotel (/app) dentro de la app
 * y conecta la web con el servicio de avisos (sesión iniciada => avisos activos).
 */
public class MainActivity extends Activity {
    static final String EXTRA_TRABAJO = "trabajoId";
    private static final int AZUL = 0xFF1F4E79;

    /** true mientras la pantalla de la app se ve (para no actualizar la app en ese momento). */
    static volatile boolean visible = false;

    private WebView web;
    private LinearLayout panelError;
    private TextView tituloError;
    private TextView textoError;
    private Button botonReintentar;
    private Button botonCambiar;
    private boolean errorCarga = false;

    private static final int PEDIR_FOTOS = 40;
    /** Respuesta que espera la web mientras se elige o se hace una foto. */
    private ValueCallback<Uri[]> esperaFotos;
    private Uri fotoCamara;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(AZUL);
        Notifs.crearCanales(this);
        Red.vigilar(this);
        Red.anadirOyente(oyenteRed);

        FrameLayout raiz = new FrameLayout(this);
        web = new WebView(this);
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        panelError = crearPanelError();
        raiz.addView(panelError, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(raiz);
        configurarWeb();

        pedirPermisoNotificaciones();

        if (Prefs.servidor(this).length() == 0) {
            pedirServidor(false);
        } else {
            cargar(getIntent());
        }
        if (Prefs.haySesion(this)) AvisosService.iniciar(this);
    }

    /** Si había error de conexión y aparece el WiFi, se reintenta solo. */
    private final Red.Oyente oyenteRed = new Red.Oyente() {
        @Override public void wifiDisponible() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (errorCarga && Prefs.servidor(MainActivity.this).length() > 0) cargar(getIntent());
                }
            });
        }
    };

    @Override
    protected void onDestroy() {
        Red.quitarOyente(oyenteRed);
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        long id = intent.getLongExtra(EXTRA_TRABAJO, 0);
        if (id > 0 && Prefs.servidor(this).length() > 0) {
            if (errorCarga || web.getUrl() == null) cargar(intent);
            else web.evaluateJavascript("location.hash='#/trabajo/" + id + "'", null);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        visible = true;
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (esperaFotos != null) return;  // está en la cámara o la galería: no es salir (si no, podría actualizarse a mitad)
        visible = false;
        Actualizador.alSalir(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.alVolverALaApp && window.alVolverALaApp()", null);
        Actualizador.comprobar(this, Actualizador.AL_ABRIR);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.puedeVolver ? window.puedeVolver() : false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                if ("true".equals(v)) web.evaluateJavascript("window.volver()", null);
                else moveTaskToBack(true); // no cerramos la app: los avisos siguen funcionando
            }
        });
    }

    // ------------------------------------------------------------------ Web
    private void configurarWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setSupportZoom(false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> respuesta, FileChooserParams p) {
                return pedirFotos(respuesta, p.isCaptureEnabled(), p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            }
        });
        web.addJavascriptInterface(new Puente(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String host = u.getHost() + (u.getPort() > 0 ? ":" + u.getPort() : "");
                if (host.equals(Prefs.servidor(MainActivity.this))) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) mostrarError();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!errorCarga) panelError.setVisibility(View.GONE);
            }
        });
    }

    // ------------------------------------------------------------------ Fotos de las observaciones
    private boolean pedirFotos(ValueCallback<Uri[]> respuesta, boolean camara, boolean varias) {
        if (esperaFotos != null) esperaFotos.onReceiveValue(null);
        esperaFotos = respuesta;
        fotoCamara = null;
        Intent i;
        if (camara) {
            fotoCamara = FotoProvider.nueva(this);
            i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, fotoCamara);
            i.setClipData(ClipData.newRawUri("", fotoCamara));
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } else {
            i = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, varias);
        }
        try {
            startActivityForResult(i, PEDIR_FOTOS);
        } catch (Exception e) {  // sin aplicación de cámara o de galería
            esperaFotos = null;
            respuesta.onReceiveValue(null);
        }
        return true;
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent datos) {
        super.onActivityResult(pedido, resultado, datos);
        if (pedido != PEDIR_FOTOS || esperaFotos == null) return;
        Uri[] fotos = null;
        if (resultado == RESULT_OK) {
            if (fotoCamara != null) {
                fotos = new Uri[] { fotoCamara };
            } else if (datos != null && datos.getClipData() != null) {
                ClipData c = datos.getClipData();
                fotos = new Uri[c.getItemCount()];
                for (int n = 0; n < fotos.length; n++) fotos[n] = c.getItemAt(n).getUri();
            } else if (datos != null && datos.getData() != null) {
                fotos = new Uri[] { datos.getData() };
            }
        }
        ValueCallback<Uri[]> r = esperaFotos;
        esperaFotos = null;
        r.onReceiveValue(fotos);
    }

    private String base() {
        return "http://" + Prefs.servidor(this);
    }

    private void cargar(Intent intent) {
        errorCarga = false;
        panelError.setVisibility(View.GONE);
        String url = base() + "/app/";
        long id = intent != null ? intent.getLongExtra(EXTRA_TRABAJO, 0) : 0;
        if (id > 0) url += "#/trabajo/" + id;
        web.loadUrl(url);
    }

    private void mostrarError() {
        errorCarga = true;
        tituloError.setText(Textos.t(this, "Sin conexión"));
        textoError.setText(Textos.t(this, "No se puede conectar con el servidor ({s}).", "s", Prefs.servidor(this)) + "\n\n"
                + Textos.t(this, "Comprueba que estás conectado al WiFi del hotel.") + "\n\n"
                + Textos.t(this, "Si sigue sin funcionar, avisa al responsable: puede que el servidor esté apagado o que la dirección haya cambiado."));
        botonReintentar.setText(Textos.t(this, "Reintentar"));
        botonCambiar.setText(Textos.t(this, "Cambiar dirección del servidor"));
        panelError.setVisibility(View.VISIBLE);
    }

    private LinearLayout crearPanelError() {
        LinearLayout p = new LinearLayout(this);
        p.setOrientation(LinearLayout.VERTICAL);
        p.setGravity(Gravity.CENTER);
        p.setBackgroundColor(Color.WHITE);
        int pad = dp(28);
        p.setPadding(pad, pad, pad, pad);
        TextView titulo = new TextView(this);
        titulo.setTextSize(24);
        titulo.setTypeface(Typeface.DEFAULT_BOLD);
        titulo.setTextColor(AZUL);
        titulo.setGravity(Gravity.CENTER);
        p.addView(titulo);
        tituloError = titulo;
        textoError = new TextView(this);
        textoError.setTextSize(16);
        textoError.setGravity(Gravity.CENTER);
        textoError.setPadding(0, dp(16), 0, dp(24));
        p.addView(textoError);
        Button reintentar = boton("", true);
        botonReintentar = reintentar;
        reintentar.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { cargar(getIntent()); }
        });
        p.addView(reintentar);
        Button cambiar = boton("", false);
        botonCambiar = cambiar;
        cambiar.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { pedirServidor(true); }
        });
        p.addView(cambiar);
        p.setVisibility(View.GONE);
        return p;
    }

    private Button boton(String texto, boolean principal) {
        Button b = new Button(this);
        b.setText(texto);
        b.setAllCaps(false);
        b.setTextSize(16);
        if (principal) {
            b.setBackgroundColor(AZUL);
            b.setTextColor(Color.WHITE);
        }
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        lp.topMargin = dp(10);
        b.setLayoutParams(lp);
        return b;
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    // ------------------------------------------------------------------ Dirección del servidor
    private void pedirServidor(boolean cancelable) {
        final EditText campo = new EditText(this);
        campo.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        campo.setHint(Textos.t(this, "Ej.: 192.168.0.50:8085"));
        campo.setText(Prefs.servidor(this));
        campo.setSingleLine(true);
        LinearLayout cont = new LinearLayout(this);
        cont.setPadding(dp(22), dp(8), dp(22), 0);
        cont.addView(campo, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        AlertDialog.Builder b = new AlertDialog.Builder(this)
                .setTitle(Textos.t(this, "Dirección del servidor"))
                .setMessage(Textos.t(this, "Escribe la dirección que te ha dado el responsable (aparece en la pantalla del servidor). Tienes que estar conectado al WiFi del hotel."))
                .setView(cont)
                .setCancelable(cancelable)
                .setPositiveButton(Textos.t(this, "Guardar"), new DialogInterface.OnClickListener() {
                    @Override public void onClick(DialogInterface d, int w) {
                        String s = Prefs.normalizarServidor(campo.getText().toString());
                        if (s.length() == 0) { pedirServidor(false); return; }
                        if (!s.equals(Prefs.servidor(MainActivity.this))) {
                            // Servidor distinto: la sesión anterior ya no vale
                            AvisosService.parar(MainActivity.this);
                            Prefs.borrarSesion(MainActivity.this);
                            Prefs.setServidor(MainActivity.this, s);
                        }
                        cargar(getIntent());
                    }
                });
        if (cancelable) b.setNegativeButton(Textos.t(this, "Cancelar"), null);
        b.show();
    }

    // ------------------------------------------------------------------ Permisos
    private void pedirPermisoNotificaciones() {
        if (Notifs.necesitaPermiso() && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        web.evaluateJavascript("window.alVolverALaApp && window.alVolverALaApp()", null);
    }

    private boolean bateriaOptimizada() {
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        return !pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    private void pedirExcluirBateria() {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
        }
    }

    private void abrirAjustesNotificaciones() {
        if (Notifs.necesitaPermiso() && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                && shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
            return;
        }
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        try { startActivity(i); } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ Puente con la web
    private class Puente {
        @JavascriptInterface
        public void sesionIniciada(final String token, final String nombre) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    boolean nueva = !token.equals(Prefs.token(MainActivity.this));
                    Prefs.setSesion(MainActivity.this, token, nombre);
                    AvisosService.iniciar(MainActivity.this);
                    if (nueva && bateriaOptimizada()) pedirExcluirBateria();
                }
            });
        }

        @JavascriptInterface
        public void sesionCerrada() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    Prefs.borrarSesion(MainActivity.this);
                    AvisosService.parar(MainActivity.this);
                    Notifs.nm(MainActivity.this).cancelAll();
                }
            });
        }

        @JavascriptInterface
        public boolean notificacionesPermitidas() {
            return Notifs.permitidas(MainActivity.this);
        }

        @JavascriptInterface
        public boolean bateriaOptimizada() {
            return MainActivity.this.bateriaOptimizada();
        }

        @JavascriptInterface
        public void pedirPermisoNotificaciones() {
            runOnUiThread(new Runnable() {
                @Override public void run() { abrirAjustesNotificaciones(); }
            });
        }

        @JavascriptInterface
        public void pedirExcluirBateria() {
            runOnUiThread(new Runnable() {
                @Override public void run() { MainActivity.this.pedirExcluirBateria(); }
            });
        }

        @JavascriptInterface
        public void quitarAviso(long id) {
            Notifs.quitarTrabajo(MainActivity.this, id);
        }

        @JavascriptInterface
        public void cambiarServidor() {
            runOnUiThread(new Runnable() {
                @Override public void run() { pedirServidor(true); }
            });
        }

        /** La web lo mira para saber si esta versión de la app deja hacer y elegir fotos. */
        @JavascriptInterface
        public boolean fotos() {
            return true;
        }

        @JavascriptInterface
        public String version() {
            return Actualizador.nombreVersion(MainActivity.this);
        }

        /** La web avisa del idioma elegido ("es" o "pt") para traducir también los avisos del móvil. */
        @JavascriptInterface
        public void cambiarIdioma(final String id) {
            if (!"es".equals(id) && !"pt".equals(id)) return;
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    boolean cambia = !id.equals(Prefs.idioma(MainActivity.this));
                    Prefs.setIdioma(MainActivity.this, id);  // se guarda aunque coincida con el del móvil
                    if (!cambia) return;
                    Notifs.crearCanales(MainActivity.this);  // nombres de los canales en el idioma nuevo
                    if (Prefs.haySesion(MainActivity.this)) AvisosService.iniciar(MainActivity.this);  // repinta la notificación fija
                }
            });
        }

        /** ¿Puede la app instalar sus propias actualizaciones? (permiso «Permitir de esta fuente») */
        @JavascriptInterface
        public boolean actualizacionesPermitidas() {
            return Actualizador.puedeInstalar(MainActivity.this);
        }

        @JavascriptInterface
        public void pedirPermisoActualizar() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try { startActivity(Actualizador.intentPermiso(MainActivity.this)); } catch (Exception ignored) {}
                }
            });
        }
    }
}
