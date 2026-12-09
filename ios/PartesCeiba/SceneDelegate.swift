import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var pantalla: PantallaWeb?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let escena = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: escena)
        let p = PantallaWeb()
        w.rootViewController = p
        w.makeKeyAndVisible()
        window = w
        pantalla = p
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        pantalla?.alVolver()
    }
}
