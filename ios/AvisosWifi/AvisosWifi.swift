import Foundation
import Network
import NetworkExtension
import UserNotifications

/// Extensión "Local Push": iOS la mantiene viva mientras el iPhone está en la WiFi del hotel
/// (aunque la app esté cerrada y el móvil bloqueado). Se conecta al servidor del hotel igual que
/// el servicio de avisos de Android (ws://servidor/ws?cliente=servicio) y muestra los avisos.
final class AvisosWifi: NEAppPushProvider {
    private let cola = DispatchQueue(label: "com.ceiba.partes.avisoswifi")
    private var conexion: NWConnection?
    private var generacion = 0
    private var intentos = 0
    private var parado = false
    private let datos = UserDefaults(suiteName: "group.com.ceiba.partes") ?? .standard

    // MARK: Ciclo de vida

    override func start() {
        cola.async {
            self.parado = false
            self.intentos = 0
            self.conectar()
        }
    }

    override func stop(with reason: NEProviderStopReason, completionHandler: @escaping () -> Void) {
        cola.async {
            self.parado = true
            self.generacion += 1
            self.conexion?.cancel()
            self.conexion = nil
            completionHandler()
        }
    }

    /// iOS la llama cada ~60 s: mantenemos viva la conexión.
    override func handleTimerEvent() {
        cola.async {
            if self.conexion == nil && !self.parado { self.conectar(); return }
            self.enviarTexto("{\"tipo\":\"ping\"}")
        }
    }

    // MARK: Conexión

    private func conectar() {
        guard !parado else { return }
        let conf = providerConfiguration ?? [:]
        let servidor = conf["servidor"] as? String ?? datos.string(forKey: "servidor") ?? ""
        let token = conf["token"] as? String ?? datos.string(forKey: "token") ?? ""
        guard !servidor.isEmpty, !token.isEmpty,
              let tokenUrl = token.addingPercentEncoding(withAllowedCharacters: .alphanumerics),
              let url = URL(string: "ws://\(servidor)/ws?cliente=servicio&token=\(tokenUrl)") else { return }

        generacion += 1
        let miGeneracion = generacion
        conexion?.cancel()

        let ws = NWProtocolWebSocket.Options()
        ws.autoReplyPing = true
        let parametros = NWParameters.tcp
        parametros.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
        let c = NWConnection(to: .url(url), using: parametros)
        conexion = c
        c.stateUpdateHandler = { [weak self] estado in
            guard let self = self, miGeneracion == self.generacion else { return }
            switch estado {
            case .ready:
                self.intentos = 0
                self.recibir(c, miGeneracion)
            case .failed, .cancelled:
                self.alCaer(miGeneracion, sesionInvalida: false)
            case .waiting:
                c.cancel()
            default:
                break
            }
        }
        c.start(queue: cola)
    }

    private func recibir(_ c: NWConnection, _ miGeneracion: Int) {
        c.receiveMessage { [weak self] contenido, contexto, _, error in
            guard let self = self, miGeneracion == self.generacion else { return }
            if error != nil { self.alCaer(miGeneracion, sesionInvalida: false); return }
            if let meta = contexto?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata {
                if meta.opcode == .close {
                    if case .privateCode(4001) = meta.closeCode { self.alCaer(miGeneracion, sesionInvalida: true) }
                    else { self.alCaer(miGeneracion, sesionInvalida: false) }
                    return
                }
                if meta.opcode == .text, let contenido = contenido { self.procesar(contenido) }
            }
            self.recibir(c, miGeneracion)
        }
    }

    private func alCaer(_ miGeneracion: Int, sesionInvalida: Bool) {
        guard miGeneracion == generacion, !parado else { return }
        generacion += 1
        conexion?.cancel()
        conexion = nil
        if sesionInvalida { return } // la app volverá a configurarla al iniciar sesión
        intentos += 1
        let espera = min(60.0, 2.0 * pow(2.0, Double(min(intentos - 1, 5))))
        cola.asyncAfter(deadline: .now() + espera) { [weak self] in
            guard let self = self, !self.parado, self.conexion == nil else { return }
            self.conectar()
        }
    }

    private func enviarTexto(_ texto: String) {
        guard let c = conexion else { return }
        let meta = NWProtocolWebSocket.Metadata(opcode: .text)
        let ctx = NWConnection.ContentContext(identifier: "texto", metadata: [meta])
        c.send(content: texto.data(using: .utf8), contentContext: ctx, isComplete: true, completion: .idempotent)
    }

    // MARK: Mensajes del servidor (mismo protocolo que Android)

    private var avisados: Set<String> {
        get { Set(datos.stringArray(forKey: "avisados") ?? []) }
        set { datos.set(Array(newValue), forKey: "avisados") }
    }

    private func procesar(_ contenido: Data) {
        guard let msg = (try? JSONSerialization.jsonObject(with: contenido)) as? [String: Any],
              let tipo = msg["tipo"] as? String else { return }
        switch tipo {
        case "hola":
            // Al (re)conectar: avisar de los pendientes que aún no se habían avisado
            let pendientes = msg["pendientes"] as? [[String: Any]] ?? []
            var nuevos = Set<String>()
            let yaAvisados = avisados
            for t in pendientes {
                guard let id = numero(t["id"]) else { continue }
                nuevos.insert(String(id))
                if !yaAvisados.contains(String(id)) { avisar(t, recordatorio: false) }
            }
            for id in yaAvisados.subtracting(nuevos) { if let n = Int(id) { quitar(n) } }
            avisados = nuevos
        case "nuevo", "recordatorio":
            guard let t = msg["trabajo"] as? [String: Any], let id = numero(t["id"]) else { return }
            avisar(t, recordatorio: tipo == "recordatorio")
            avisados = avisados.union([String(id)])
        case "actualizado":
            guard let t = msg["trabajo"] as? [String: Any], let id = numero(t["id"]) else { return }
            if (t["estado"] as? String) != "Pendiente" {
                quitar(id) // ya lo ha cogido alguien
                avisados = avisados.subtracting([String(id)])
            }
        case "eliminado":
            guard let id = numero(msg["id"]) else { return }
            quitar(id)
            avisados = avisados.subtracting([String(id)])
        case "sesion_invalida", "sesion_cerrada":
            alCaer(generacion, sesionInvalida: true)
        default:
            break
        }
    }

    private func numero(_ v: Any?) -> Int? {
        if let n = v as? Int { return n }
        if let n = v as? NSNumber { return n.intValue }
        if let s = v as? String { return Int(s) }
        return nil
    }

    private func avisar(_ t: [String: Any], recordatorio: Bool) {
        guard let id = numero(t["id"]) else { return }
        let ubicacion = t["ubicacion"] as? String ?? ""
        let descripcion = t["descripcion"] as? String ?? ""
        let tipologia = t["tipologia"] as? String ?? ""
        let c = UNMutableNotificationContent()
        c.title = (recordatorio ? "Sigue pendiente: " : "Nuevo trabajo: ") + ubicacion
        c.body = descripcion + (tipologia.isEmpty ? "" : "  (\(tipologia))")
        c.sound = .default
        c.threadIdentifier = "trabajos"
        c.interruptionLevel = .timeSensitive
        c.userInfo = ["trabajoId": id]
        let r = UNNotificationRequest(identifier: "trabajo-\(id)", content: c, trigger: nil)
        UNUserNotificationCenter.current().add(r) { e in
            if let e = e { NSLog("AvisosWifi: no se pudo mostrar el aviso: \(e.localizedDescription)") }
        }
    }

    private func quitar(_ id: Int) {
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["trabajo-\(id)"])
    }
}
