import UIKit
import UserNotifications

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        // Apple puede cambiar el token de avisos: lo pedimos en cada arranque si hay sesión
        if Ajustes.haySesion { Avisos.activar(pedirPermiso: false) }
        return true
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: "Default", sessionRole: connectingSceneSession.role)
        c.delegateClass = SceneDelegate.self
        return c
    }

    // MARK: Avisos de Apple (APNs)

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Ajustes.apns = deviceToken.map { String(format: "%02x", $0) }.joined()
        Avisos.registrarEnServidor()
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NSLog("PartesCeiba: no se pudo registrar para avisos: \(error.localizedDescription)")
    }

    /// Con la app abierta también se muestra el aviso.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    /// Al pulsar un aviso se abre ese trabajo.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if let id = Avisos.trabajoId(de: response.notification.request.content.userInfo) {
            Avisos.trabajoPorAbrir = id
            NotificationCenter.default.post(name: .abrirTrabajo, object: nil)
        }
        completionHandler()
    }
}

extension Notification.Name {
    static let abrirTrabajo = Notification.Name("PartesCeibaAbrirTrabajo")
}
