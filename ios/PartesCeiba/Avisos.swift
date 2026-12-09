import UIKit
import UserNotifications

/// Permiso de notificaciones, registro del iPhone en el servidor del hotel y limpieza de avisos.
enum Avisos {
    /// Trabajo que hay que abrir porque el técnico ha pulsado su aviso.
    static var trabajoPorAbrir: Int?

    static func trabajoId(de userInfo: [AnyHashable: Any]) -> Int? {
        if let n = userInfo["trabajoId"] as? Int { return n }
        if let n = userInfo["trabajoId"] as? NSNumber { return n.intValue }
        if let s = userInfo["trabajoId"] as? String { return Int(s) }
        return nil
    }

    /// Pide permiso (si hace falta) y se registra en Apple para recibir avisos.
    static func activar(pedirPermiso: Bool) {
        let centro = UNUserNotificationCenter.current()
        centro.getNotificationSettings { ajustes in
            switch ajustes.authorizationStatus {
            case .notDetermined:
                guard pedirPermiso else { return }
                centro.requestAuthorization(options: [.alert, .sound, .badge]) { concedido, _ in
                    if concedido { registrarEnApple() }
                    NotificationCenter.default.post(name: .permisoAvisosCambiado, object: nil)
                }
            case .denied:
                break
            default:
                registrarEnApple()
            }
        }
        #if PUSH_LOCAL
        PushLocal.configurar()
        #endif
    }

    private static func registrarEnApple() {
        DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
    }

    static func desactivar() {
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        #if PUSH_LOCAL
        PushLocal.desactivar()
        #endif
    }

    static func permitidas(_ hecho: @escaping (Bool) -> Void) {
        UNUserNotificationCenter.current().getNotificationSettings { a in
            let ok = a.authorizationStatus == .authorized || a.authorizationStatus == .provisional
                || a.authorizationStatus == .ephemeral || a.authorizationStatus == .notDetermined
            DispatchQueue.main.async { hecho(ok) }
        }
    }

    /// Envía al servidor del hotel el token de avisos de este iPhone, ligado a la sesión del técnico.
    static func registrarEnServidor() {
        let servidor = Ajustes.servidor, token = Ajustes.token, apns = Ajustes.apns
        guard !servidor.isEmpty, !token.isEmpty, !apns.isEmpty,
              let url = URL(string: "http://\(servidor)/api/ios/dispositivo") else { return }
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["apns": apns])
        URLSession.shared.dataTask(with: req) { _, resp, error in
            if let error = error {
                NSLog("PartesCeiba: no se pudo registrar el iPhone en el servidor: \(error.localizedDescription)")
            } else if let h = resp as? HTTPURLResponse, h.statusCode != 200 {
                NSLog("PartesCeiba: el servidor respondió \(h.statusCode) al registrar el iPhone")
            }
        }.resume()
    }

    /// Quita de la pantalla los avisos de un trabajo (por ejemplo, al aceptarlo).
    static func quitar(trabajo id: Int) {
        let centro = UNUserNotificationCenter.current()
        centro.removeDeliveredNotifications(withIdentifiers: ["trabajo-\(id)"])
        centro.getDeliveredNotifications { lista in
            let ids = lista.filter { trabajoId(de: $0.request.content.userInfo) == id }.map { $0.request.identifier }
            if !ids.isEmpty { centro.removeDeliveredNotifications(withIdentifiers: ids) }
        }
    }

    static func abrirAjustesNotificaciones() {
        let destino: String
        if #available(iOS 16.0, *) { destino = UIApplication.openNotificationSettingsURLString } else { destino = UIApplication.openSettingsURLString }
        if let url = URL(string: destino) { UIApplication.shared.open(url) }
    }
}

extension Notification.Name {
    static let permisoAvisosCambiado = Notification.Name("PartesCeibaPermisoAvisos")
}
