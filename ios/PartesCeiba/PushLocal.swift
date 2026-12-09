#if PUSH_LOCAL
import Foundation
import NetworkExtension

/// Avisos por la WiFi del hotel sin pasar por Apple (Local Push Connectivity).
/// Solo se compila en la variante "con avisos por WiFi local", que necesita el permiso
/// especial de Apple (ver ios/LEEME.md). Configura en qué WiFi debe funcionar la extensión
/// AvisosWifi; iOS la arranca sola al conectarse a esa WiFi, aunque la app esté cerrada.
enum PushLocal {
    static let extensionId = "com.ceiba.partes.avisoswifi"

    /// Pide al servidor los nombres de las WiFi (config.json > "iosWifi") y activa la extensión.
    static func configurar() {
        let servidor = Ajustes.servidor
        guard !servidor.isEmpty, Ajustes.haySesion, let url = URL(string: "http://\(servidor)/api/config") else { return }
        URLSession.shared.dataTask(with: url) { datos, _, _ in
            guard let datos = datos,
                  let json = try? JSONSerialization.jsonObject(with: datos) as? [String: Any] else { return }
            let wifis = (json["iosWifi"] as? [String] ?? []).filter { !$0.isEmpty }
            guardar(wifis: wifis, activo: !wifis.isEmpty)
        }.resume()
    }

    static func desactivar() {
        guardar(wifis: nil, activo: false)
    }

    private static func guardar(wifis: [String]?, activo: Bool) {
        NEAppPushManager.loadAllFromPreferences { lista, error in
            if let error = error { NSLog("PartesCeiba PushLocal: \(error.localizedDescription)"); return }
            let m = lista?.first ?? NEAppPushManager()
            if !activo && lista?.isEmpty != false { return } // nada que desactivar
            m.localizedDescription = "Avisos de trabajos (WiFi del hotel)"
            m.providerBundleIdentifier = extensionId
            if let wifis = wifis { m.matchSSIDs = wifis }
            m.providerConfiguration = ["servidor": Ajustes.servidor, "token": Ajustes.token]
            m.isEnabled = activo
            m.saveToPreferences { e in
                if let e = e { NSLog("PartesCeiba PushLocal: no se pudo guardar: \(e.localizedDescription)") }
            }
        }
    }
}
#endif
