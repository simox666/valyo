// Valyo pour iPhone : une enveloppe native autour du site (https://www.valyo.si).
// Le site reste la seule base de code du produit ; l'app lui apporte ce que Safari ne donne pas :
// la radio qui continue écran verrouillé, les liens de connexion qui s'ouvrent dans l'app,
// une vraie icône, et les notifications (Notifications.swift).

import AVFoundation
import SwiftUI

@main
struct ValyoApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var browser = Browser.shared

    init() {
        // Catégorie « lecture » : le son de la radio ne suit pas le bouton silencieux et continue en arrière-plan.
        // La session n'est pas activée ici : la musique de l'utilisateur n'est coupée que lorsqu'il lance un son.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(browser)
                .onOpenURL { browser.open($0) }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    if let url = activity.webpageURL { browser.open(url) }
                }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var browser: Browser

    var body: some View {
        ZStack {
            Color("Papier").ignoresSafeArea()
            WebContainer(webView: browser.webView)
            if browser.offline { OfflineView { browser.retry() } }
        }
        .sheet(item: $browser.external) { link in
            SafariView(url: link.url).ignoresSafeArea()
        }
    }
}

/** Écran affiché quand le site ne répond pas : l'app n'a pas de contenu hors ligne. */
struct OfflineView: View {
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "wifi.slash").font(.system(size: 40)).foregroundStyle(.secondary)
            Text("Pas de connexion").font(.title3.weight(.semibold))
            Text("Valyo a besoin d’Internet pour afficher les actualités.")
                .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
            Button("Réessayer", action: retry).buttonStyle(.borderedProminent)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color("Papier").ignoresSafeArea())
    }
}
