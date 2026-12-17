// Notifications de l'app.
//
// Le site décide quand demander l'autorisation (bouton « Activer les notifications ») et garde le jeton
// de l'appareil côté serveur ; l'app ne fait que relayer :
//   site → app : window.webkit.messageHandlers.valyo.postMessage({ action: "push-etat" | "push-activer" })
//   app → site : événement « valyo:push », détail { etat: "on" | "off" | "denied" | "indisponible", jeton, essai }
// Le jeton est celui qu'Apple attribue à cette app sur cet appareil ; `essai` signale une version installée
// depuis Xcode, que le serveur doit joindre par le service d'essai d'Apple.

import UIKit
import UserNotifications
import WebKit

/// Reçoit les messages du site. Référence faible vers le navigateur : la vue web garde ce relais en vie, pas l'inverse.
final class PushBridge: NSObject, WKScriptMessageHandler {
    weak var browser: Browser?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // Seules les pages de Valyo, dans le cadre principal, peuvent parler à l'app.
        guard message.frameInfo.isMainFrame,
              Browser.hosts.contains(message.frameInfo.securityOrigin.host.lowercased()),
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }
        switch action {
        case "push-etat": Push.shared.report(askIfNeeded: false)
        case "push-activer": Push.shared.report(askIfNeeded: true)
        default: break
        }
    }
}

final class Push {
    static let shared = Push()
    private var token: String?
    /// L'enregistrement auprès d'Apple a échoué (version d'essai sans droit de notification, pas de réseau).
    private var unavailable = false

    #if DEBUG
    private let trial = true
    #else
    private let trial = false
    #endif

    /// Dit au site où en est l'autorisation ; `askIfNeeded` la demande à l'utilisateur s'il ne s'est pas encore prononcé.
    func report(askIfNeeded: Bool) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            switch settings.authorizationStatus {
            case .denied:
                self.send("denied")
            case .notDetermined:
                guard askIfNeeded else { return self.send("off") }
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                    if granted { self.register() } else { self.send("denied") }
                }
            default:
                // Déjà autorisé : le jeton est redemandé à chaque fois, il peut avoir changé.
                self.register()
            }
        }
    }

    private func register() {
        DispatchQueue.main.async {
            if let token = self.token { self.send("on", token: token) }
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    func registered(_ deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        let changed = hex != token
        token = hex
        unavailable = false
        if changed { send("on", token: hex) }
    }

    func failed() {
        unavailable = true
        send("indisponible")
    }

    private func send(_ state: String, token: String? = nil) {
        var detail: [String: Any] = ["etat": state, "essai": trial]
        if let token { detail["jeton"] = token }
        guard let data = try? JSONSerialization.data(withJSONObject: detail), let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async {
            Browser.shared.webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('valyo:push', { detail: \(json) }))")
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Push.shared.registered(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Push.shared.failed()
    }

    /// App ouverte : la notification s'affiche quand même en bandeau.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }

    /// Toucher une notification ouvre la page qu'elle désigne (un chemin de valyo.si, jamais une autre adresse).
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        if let path = response.notification.request.content.userInfo["url"] as? String,
           path.hasPrefix("/"), !path.hasPrefix("//"),
           let url = URL(string: path, relativeTo: Browser.home)?.absoluteURL {
            DispatchQueue.main.async { Browser.shared.open(url) }
        }
        completionHandler()
    }
}
