import UIKit
import UserNotifications
import WebKit

/// Pantalla principal: muestra la web de técnicos del servidor del hotel (/app) y la conecta
/// con el iPhone (sesión iniciada => avisos activos). Es el equivalente a MainActivity de Android.
final class PantallaWeb: UIViewController, WKNavigationDelegate, WKScriptMessageHandler, WKUIDelegate {
    private static let azul = UIColor(red: 0x1F / 255, green: 0x4E / 255, blue: 0x79 / 255, alpha: 1)

    private var web: WKWebView!
    private let panelError = UIStackView()
    private let textoError = UILabel()
    private var errorCarga = false
    private var cargada = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    // MARK: Ciclo de vida

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.azul
        crearWeb()
        crearPanelError()
        NotificationCenter.default.addObserver(self, selector: #selector(abrirTrabajoPendiente), name: .abrirTrabajo, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(refrescarPermiso), name: .permisoAvisosCambiado, object: nil)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if cargada || errorCarga { return }
        if Ajustes.servidor.isEmpty { pedirServidor(cancelable: false) } else { cargar() }
    }

    /// Al volver a la app: reintentar si había error y refrescar avisos/datos de la web.
    func alVolver() {
        UNUserNotificationCenterBadge.limpiar()
        if errorCarga && !Ajustes.servidor.isEmpty { cargar(); return }
        refrescarPermiso()
    }

    // MARK: Web

    private func crearWeb() {
        let conf = WKWebViewConfiguration()
        let uc = WKUserContentController()
        uc.add(PuenteDebil(self), name: "partes")
        uc.addUserScript(WKUserScript(source: Self.puenteJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        conf.userContentController = uc
        conf.websiteDataStore = .default() // guarda la sesión y el código del hotel (localStorage)

        web = WKWebView(frame: .zero, configuration: conf)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = .white
        web.scrollView.bounces = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    private func cargar() {
        errorCarga = false
        verError(false)
        var texto = "http://\(Ajustes.servidor)/app/"
        if let id = Avisos.trabajoPorAbrir {
            texto += "#/trabajo/\(id)"
            Avisos.trabajoPorAbrir = nil
        }
        guard let url = URL(string: texto) else { mostrarError(); return }
        web.load(URLRequest(url: url))
    }

    @objc private func abrirTrabajoPendiente() {
        guard let id = Avisos.trabajoPorAbrir, !Ajustes.servidor.isEmpty else { return }
        if errorCarga || !cargada { cargar(); return }
        Avisos.trabajoPorAbrir = nil
        web.evaluateJavaScript("location.hash='#/trabajo/\(id)'")
    }

    @objc private func refrescarPermiso() {
        Avisos.permitidas { [weak self] ok in
            self?.web.evaluateJavaScript("if (window.PartesIOS) { PartesIOS._notif = \(ok); } window.alVolverALaApp && window.alVolverALaApp()")
        }
    }

    // Solo se navega dentro del servidor del hotel; el resto de enlaces se abren en Safari.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
        let host = (url.host ?? "") + (url.port.map { ":\($0)" } ?? "")
        if url.scheme == "about" || host == Ajustes.servidor {
            return decisionHandler(.allow)
        }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        cargada = true
        if !errorCarga { verError(false) }
        refrescarPermiso()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        mostrarError()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { mostrarError() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        cargar()
    }

    // alert() y confirm() de la web
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler() })
        presentar(a, siNoSePuede: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler(true) })
        presentar(a, siNoSePuede: { completionHandler(false) })
    }

    private func presentar(_ a: UIAlertController, siNoSePuede: @escaping () -> Void) {
        if presentedViewController == nil && view.window != nil { present(a, animated: true) } else { siNoSePuede() }
    }

    // MARK: Puente con la web (window.PartesIOS)

    /// Mismos métodos que window.AndroidApp, así app.js funciona igual en los dos sistemas.
    private static let puenteJS = """
    (function () {
      function enviar(m, extra) {
        try { window.webkit.messageHandlers.partes.postMessage(Object.assign({ m: m }, extra || {})); } catch (e) {}
      }
      window.PartesIOS = {
        _notif: true,
        sesionIniciada: function (token, nombre) { enviar('sesionIniciada', { token: String(token), nombre: String(nombre) }); },
        sesionCerrada: function () { enviar('sesionCerrada'); },
        notificacionesPermitidas: function () { return window.PartesIOS._notif; },
        bateriaOptimizada: function () { return false; },
        pedirPermisoNotificaciones: function () { enviar('pedirPermiso'); },
        pedirExcluirBateria: function () {},
        quitarAviso: function (id) { enviar('quitarAviso', { id: Number(id) }); },
        cambiarServidor: function () { enviar('cambiarServidor'); },
        version: function () { return 'ios-\(Ajustes.version)'; }
      };
    })();
    """

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let d = message.body as? [String: Any], let m = d["m"] as? String else { return }
        switch m {
        case "sesionIniciada":
            guard let token = d["token"] as? String, !token.isEmpty else { return }
            let nueva = token != Ajustes.token
            Ajustes.token = token
            Ajustes.nombre = d["nombre"] as? String ?? ""
            Avisos.activar(pedirPermiso: true)
            if nueva { Avisos.registrarEnServidor() } // si Apple ya nos había dado token
        case "sesionCerrada":
            Ajustes.borrarSesion()
            Avisos.desactivar()
        case "pedirPermiso":
            Avisos.abrirAjustesNotificaciones()
        case "quitarAviso":
            if let id = (d["id"] as? NSNumber)?.intValue { Avisos.quitar(trabajo: id) }
        case "cambiarServidor":
            pedirServidor(cancelable: true)
        default:
            break
        }
    }

    // MARK: Dirección del servidor

    private func pedirServidor(cancelable: Bool) {
        let a = UIAlertController(
            title: "Dirección del servidor",
            message: "Escribe la dirección que te ha dado el responsable. Tienes que estar conectado al WiFi del hotel.",
            preferredStyle: .alert)
        a.addTextField { campo in
            campo.placeholder = "Ej.: 192.168.0.50:8085"
            campo.text = Ajustes.servidor.isEmpty ? "192.168.0.50:8085" : Ajustes.servidor
            campo.keyboardType = .numbersAndPunctuation
            campo.autocorrectionType = .no
            campo.autocapitalizationType = .none
            campo.clearButtonMode = .whileEditing
        }
        if cancelable { a.addAction(UIAlertAction(title: "Cancelar", style: .cancel)) }
        a.addAction(UIAlertAction(title: "Guardar", style: .default) { [weak self, weak a] _ in
            guard let self = self else { return }
            let s = Ajustes.normalizar(a?.textFields?.first?.text ?? "")
            if s.isEmpty { self.pedirServidor(cancelable: cancelable); return }
            if s != Ajustes.servidor {
                // Servidor distinto: la sesión anterior ya no vale
                Avisos.desactivar()
                Ajustes.borrarSesion()
                Ajustes.servidor = s
            }
            self.cargar()
        })
        if let p = presentedViewController { p.dismiss(animated: false) }
        present(a, animated: true)
    }

    // MARK: Panel de error

    private func mostrarError() {
        errorCarga = true
        textoError.text = """
        No se puede conectar con el servidor (\(Ajustes.servidor)).

        Comprueba que estás conectado al WiFi del hotel.

        Si el iPhone te ha preguntado si la app puede acceder a la red local, pulsa «Permitir» y luego «Reintentar». \
        (Se puede cambiar en Ajustes > Partes Ceiba > Red local.)

        Si sigue sin funcionar, avisa al responsable.
        """
        verError(true)
    }

    private func crearPanelError() {
        panelError.axis = .vertical
        panelError.spacing = 12
        panelError.alignment = .fill
        panelError.isLayoutMarginsRelativeArrangement = true
        panelError.layoutMargins = UIEdgeInsets(top: 28, left: 28, bottom: 28, right: 28)
        panelError.backgroundColor = .white

        let titulo = UILabel()
        titulo.text = "Sin conexión"
        titulo.font = .boldSystemFont(ofSize: 24)
        titulo.textColor = Self.azul
        titulo.textAlignment = .center
        textoError.font = .systemFont(ofSize: 16)
        textoError.numberOfLines = 0
        textoError.textAlignment = .center
        textoError.textColor = .darkGray

        panelError.addArrangedSubview(titulo)
        panelError.addArrangedSubview(textoError)
        panelError.addArrangedSubview(boton("Reintentar", principal: true) { [weak self] in self?.cargar() })
        panelError.addArrangedSubview(boton("Cambiar dirección del servidor", principal: false) { [weak self] in
            self?.pedirServidor(cancelable: true)
        })

        let scroll = UIScrollView()
        scroll.backgroundColor = .white
        scroll.translatesAutoresizingMaskIntoConstraints = false
        panelError.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(panelError)
        view.addSubview(scroll)
        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            scroll.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            scroll.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            panelError.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 40),
            panelError.leadingAnchor.constraint(equalTo: scroll.frameLayoutGuide.leadingAnchor),
            panelError.trailingAnchor.constraint(equalTo: scroll.frameLayoutGuide.trailingAnchor),
            panelError.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
        ])
        // El panel se muestra u oculta junto con su scroll
        scroll.isHidden = true
        panelErrorContenedor = scroll
    }

    private var panelErrorContenedor: UIView?
    private func verError(_ visible: Bool) { panelErrorContenedor?.isHidden = !visible }

    private func boton(_ texto: String, principal: Bool, accion: @escaping () -> Void) -> UIButton {
        var c = principal ? UIButton.Configuration.filled() : UIButton.Configuration.gray()
        c.title = texto
        c.baseBackgroundColor = principal ? Self.azul : nil
        c.baseForegroundColor = principal ? .white : Self.azul
        c.cornerStyle = .medium
        let b = UIButton(configuration: c, primaryAction: UIAction { _ in accion() })
        b.heightAnchor.constraint(equalToConstant: 52).isActive = true
        return b
    }
}

/// Evita que WKUserContentController retenga la pantalla (ciclo de memoria).
private final class PuenteDebil: NSObject, WKScriptMessageHandler {
    weak var destino: WKScriptMessageHandler?
    init(_ destino: WKScriptMessageHandler) { self.destino = destino }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        destino?.userContentController(c, didReceive: m)
    }
}

/// Pone a cero el número rojo del icono.
enum UNUserNotificationCenterBadge {
    static func limpiar() {
        if #available(iOS 17.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(0)
        } else {
            UIApplication.shared.applicationIconBadgeNumber = 0
        }
    }
}
