import Foundation

/// Datos guardados en el iPhone: dirección del servidor, sesión del técnico y token de avisos de Apple.
enum Ajustes {
    static let grupo = "group.com.ceiba.partes"
    static let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"

    /// Con avisos por WiFi local, los datos se comparten con la extensión (App Group).
    static var defaults: UserDefaults {
        #if PUSH_LOCAL
        return UserDefaults(suiteName: grupo) ?? .standard
        #else
        return .standard
        #endif
    }

    static var servidor: String {
        get { defaults.string(forKey: "servidor") ?? "" }
        set { defaults.set(newValue, forKey: "servidor") }
    }
    static var token: String {
        get { defaults.string(forKey: "token") ?? "" }
        set { defaults.set(newValue, forKey: "token") }
    }
    static var nombre: String {
        get { defaults.string(forKey: "nombre") ?? "" }
        set { defaults.set(newValue, forKey: "nombre") }
    }
    /// Token que Apple da a este iPhone para recibir avisos (APNs).
    static var apns: String {
        get { defaults.string(forKey: "apns") ?? "" }
        set { defaults.set(newValue, forKey: "apns") }
    }
    static var haySesion: Bool { !token.isEmpty }

    static func borrarSesion() {
        token = ""
        nombre = ""
    }

    /// "http://192.168.0.50:8085/app" -> "192.168.0.50:8085"; sin puerto se añade :8085.
    static func normalizar(_ texto: String) -> String {
        var s = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        if let r = s.range(of: "://") { s = String(s[r.upperBound...]) }
        if let barra = s.firstIndex(of: "/") { s = String(s[..<barra]) }
        s = s.replacingOccurrences(of: " ", with: "")
        if !s.isEmpty && !s.contains(":") { s += ":8085" }
        return s
    }
}
