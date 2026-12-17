// Le navigateur de l'app : une seule vue web, qui ne sort jamais de valyo.si.
// Tout autre site (l'article d'origine d'une actualité, par exemple) s'ouvre dans une feuille Safari,
// par-dessus l'app, pour que l'utilisateur ne perde ni sa place ni la radio en cours.

import SafariServices
import SwiftUI
import WebKit

struct ExternalLink: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
}

final class Browser: NSObject, ObservableObject {
    /// Un seul navigateur pour toute l'app : l'écran, les liens universels et les notifications s'adressent au même.
    static let shared = Browser()
    static let home = URL(string: "https://www.valyo.si/")!
    /// Les seuls hôtes affichés dans l'app.
    static let hosts: Set<String> = ["www.valyo.si", "valyo.si"]

    @Published var offline = false
    @Published var external: ExternalLink?

    let webView: WKWebView
    private var lastRequested = Browser.home

    private override init() {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        // La radio enchaîne les articles sans nouveau toucher.
        configuration.mediaTypesRequiringUserActionForPlayback = []
        // Ajouté à l'identité du navigateur : le site peut reconnaître l'app.
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
        configuration.applicationNameForUserAgent = "ValyoApp/\(version)"
        let bridge = PushBridge()
        configuration.userContentController.add(bridge, name: "valyo")
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        bridge.browser = self

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = UIColor(named: "Papier")
        webView.scrollView.backgroundColor = UIColor(named: "Papier")

        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pulledToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        webView.load(URLRequest(url: Browser.home))
    }

    static func isInternal(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        return url.scheme == "https" && hosts.contains(host)
    }

    /// Lien universel (le lien de connexion reçu par e-mail, un article partagé) : on l'affiche dans l'app.
    func open(_ url: URL) {
        guard Browser.isInternal(url) else { return }
        lastRequested = url
        webView.load(URLRequest(url: url))
    }

    func retry() {
        offline = false
        webView.load(URLRequest(url: webView.url ?? lastRequested))
    }

    /// Tirer pour rafraîchir : on demande au site de recharger ses données sans recharger la page,
    /// pour ne pas couper la radio en cours. Si la page ne sait pas le faire, rechargement complet.
    @objc private func pulledToRefresh() {
        let script = "typeof window.valyoActualiser === 'function' ? (window.valyoActualiser(), true) : false"
        webView.evaluateJavaScript(script) { [weak self] result, _ in
            guard let self else { return }
            if result as? Bool == true {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { self.webView.scrollView.refreshControl?.endRefreshing() }
            } else {
                self.webView.reload()
            }
        }
    }

    private func presenter() -> UIViewController? {
        var top = webView.window?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
}

extension Browser: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        // Les cadres internes d'une page (aucun aujourd'hui) ne sont pas filtrés ; seule la page elle-même l'est.
        guard action.targetFrame?.isMainFrame ?? true else { return decisionHandler(.allow) }
        if Browser.isInternal(url) || url.scheme == "about" {
            lastRequested = url
            return decisionHandler(.allow)
        }
        decisionHandler(.cancel)
        if url.scheme == "http" || url.scheme == "https" {
            external = ExternalLink(url: url)
        } else if ["mailto", "tel", "sms"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        offline = false
        webView.scrollView.refreshControl?.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    /// Le processus de la page a été arrêté par le système (mémoire) : on recharge plutôt que de laisser un écran blanc.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    private func failed(_ error: Error) {
        webView.scrollView.refreshControl?.endRefreshing()
        let code = (error as NSError).code
        // -999 : navigation remplacée par une autre ; 102 : navigation que l'app a elle-même refusée.
        if code == NSURLErrorCancelled || code == 102 { return }
        offline = true
    }
}

extension Browser: WKUIDelegate {
    /// Lien « nouvel onglet » : dans l'app s'il est de Valyo, dans la feuille Safari sinon.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if Browser.isInternal(url) { webView.load(action.request) } else if url.scheme == "http" || url.scheme == "https" { external = ExternalLink(url: url) }
        }
        return nil
    }

    // Sans ces trois méthodes, les confirmations du site (« Supprimer cette publication ? ») seraient refusées en silence.
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, otherwise: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(alert.textFields?.first?.text) })
        present(alert) { completionHandler(nil) }
    }

    /// Micro (messages vocaux) : accordé aux pages de Valyo seulement ; iOS demande ensuite son accord à l'utilisateur.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(Browser.hosts.contains(origin.host.lowercased()) && type == .microphone ? .grant : .deny)
    }

    private func present(_ alert: UIAlertController, otherwise fallback: @escaping () -> Void) {
        guard let presenter = presenter() else { return fallback() }
        presenter.present(alert, animated: true)
    }
}

/// La vue web, posée telle quelle dans l'interface.
struct WebContainer: UIViewRepresentable {
    let webView: WKWebView
    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

struct SafariView: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController { SFSafariViewController(url: url) }
    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
