package com.ceiba.partes;

import android.content.Context;

import java.util.HashMap;
import java.util.Map;

/**
 * Textos propios de la app Android (avisos, pantalla sin conexión, actualizaciones) en español y portugués.
 * Las pantallas de los técnicos vienen del servidor y se traducen allí (servidor/public/idioma.js);
 * la web avisa a la app del idioma elegido con AndroidApp.cambiarIdioma().
 * {x} dentro de un texto se sustituye con t(c, texto, "x", valor).
 */
final class Textos {
    private static final Map<String, String> PT = new HashMap<String, String>();

    static {
        // Canales de notificación
        PT.put("Trabajos nuevos", "Trabalhos novos");
        PT.put("Aviso cuando el responsable crea un trabajo nuevo", "Aviso quando o responsável cria um trabalho novo");
        PT.put("Estado de la conexión", "Estado da ligação");
        PT.put("Indica si la app está conectada al servidor del hotel", "Indica se a app está ligada ao servidor do hotel");
        PT.put("Actualizaciones de la app", "Atualizações da app");
        PT.put("Avisa cuando hay una versión nueva de la app", "Avisa quando há uma versão nova da app");
        // Avisos de trabajos
        PT.put("Nuevo trabajo: {u}", "Trabalho novo: {u}");
        PT.put("Sigue pendiente: {u}", "Ainda pendente: {u}");
        PT.put("Para continuar: {u}", "Para continuar: {u}");
        PT.put("Pulsa para verlo y aceptarlo.", "Carrega para o ver e aceitar.");
        PT.put("Electricidad", "Eletricidade");
        PT.put("Fontanería", "Canalização");
        PT.put("Carpintería", "Carpintaria");
        PT.put("Albañilería", "Alvenaria");
        PT.put("Varios", "Vários");
        // Estado de la conexión (notificación fija)
        PT.put("Avisos de trabajos · {n}", "Avisos de trabalhos · {n}");
        PT.put("Conectando con el servidor…", "A ligar ao servidor…");
        PT.put("Conectado. Recibirás los trabajos nuevos.", "Ligado. Vais receber os trabalhos novos.");
        PT.put("Sin conexión con el servidor. ¿Estás en el WiFi del hotel? Reintentando…",
                "Sem ligação ao servidor. Estás no Wi-Fi do hotel? A tentar de novo…");
        // Pantalla sin conexión y dirección del servidor
        PT.put("Sin conexión", "Sem ligação");
        PT.put("No se puede conectar con el servidor ({s}).", "Não é possível ligar ao servidor ({s}).");
        PT.put("Comprueba que estás conectado al WiFi del hotel.", "Verifica se estás ligado ao Wi-Fi do hotel.");
        PT.put("Si sigue sin funcionar, avisa al responsable: puede que el servidor esté apagado o que la dirección haya cambiado.",
                "Se continuar sem funcionar, avisa o responsável: o servidor pode estar desligado ou o endereço pode ter mudado.");
        PT.put("Reintentar", "Tentar de novo");
        PT.put("Cambiar dirección del servidor", "Mudar endereço do servidor");
        PT.put("Dirección del servidor", "Endereço do servidor");
        PT.put("Escribe la dirección que te ha dado el responsable (aparece en la pantalla del servidor). Tienes que estar conectado al WiFi del hotel.",
                "Escreve o endereço que o responsável te deu (aparece no ecrã do servidor). Tens de estar ligado ao Wi-Fi do hotel.");
        PT.put("Ej.: 192.168.0.50:8085", "Ex.: 192.168.0.50:8085");
        PT.put("Guardar", "Guardar");
        PT.put("Cancelar", "Cancelar");
        // Actualizaciones
        PT.put("Hay una versión nueva de la app", "Há uma versão nova da app");
        PT.put("Toca para instalarla. Tarda unos segundos.", "Toca para a instalar. Demora uns segundos.");
        PT.put("Permite que la app se actualice sola", "Permite que a app se atualize sozinha");
        PT.put("Toca y activa «Permitir de esta fuente». Así no tendrás que instalar la app otra vez.",
                "Toca e ativa «Permitir desta fonte». Assim não terás de instalar a app outra vez.");
    }

    private Textos() {}

    static String t(Context c, String es) {
        if ("pt".equals(Prefs.idioma(c))) {
            String p = PT.get(es);
            if (p != null) return p;
        }
        return es;
    }

    static String t(Context c, String es, String clave, String valor) {
        return t(c, es).replace("{" + clave + "}", valor);
    }
}
