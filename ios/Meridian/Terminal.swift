import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let curtain = UIView()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = Terminal()
        window.makeKeyAndVisible()
        self.window = window
    }

    func sceneWillResignActive(_ scene: UIScene) {
        guard let window else { return }
        curtain.frame = window.bounds
        curtain.backgroundColor = .black
        window.addSubview(curtain)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        curtain.removeFromSuperview()
    }
}

final class Terminal: UIViewController, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    private var web: WKWebView!
    private let index = Bundle.main.url(forResource: "index", withExtension: "html")!
    private let archive = URL.applicationSupportDirectory.appending(path: "meridian.json")
    private let sources = ["www.ecb.europa.eu", "www.federalreserve.gov", "data.ecb.europa.eu"]

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 10/255, green: 13/255, blue: 18/255, alpha: 1)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let bridge = config.userContentController
        bridge.addScriptMessageHandler(self, contentWorld: .page, name: "meridian")
        if FileManager.default.fileExists(atPath: archive.path) {
            do {
                let content = try Data(contentsOf: archive).base64EncodedString()
                bridge.addUserScript(WKUserScript(source: "window.meridianArchive = '\(content)'",
                                                  injectionTime: .atDocumentStart, forMainFrameOnly: true))
            } catch {
                let label = UILabel(frame: view.bounds)
                label.text = "Archivio non leggibile. Riapri l’app dopo lo sblocco."
                label.textAlignment = .center
                label.numberOfLines = 0
                view.addSubview(label)
                return
            }
        }
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.isOpaque = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: guide.topAnchor),
            web.bottomAnchor.constraint(equalTo: guide.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: guide.trailingAnchor)
        ])
        web.loadFileURL(index, allowingReadAccessTo: index)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if url == index && action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
            return
        }
        if let url, action.navigationType == .linkActivated,
           url.scheme == "https", sources.contains(url.host ?? "") {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.webView?.url == index,
              let args = message.body as? [String:String] else {
            replyHandler(nil, "Origine non valida")
            return
        }
        do {
            switch args["action"] {
            case "save":
                let folder = archive.deletingLastPathComponent()
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let data = Data((args["text"] ?? "").utf8)
                guard try JSONSerialization.jsonObject(with: data) is [String:Any] else {
                    replyHandler(nil, "Archivio non valido")
                    return
                }
                try data.write(to: archive, options: [.atomic, .completeFileProtection])
            case "export":
                let filename = args["name"] ?? ""
                guard ["modello.csv", "posizioni.csv", "registro-meridian.json", "diario.json"].contains(filename),
                      let text = args["text"] else {
                    replyHandler(nil, "File non valido")
                    return
                }
                let url = FileManager.default.temporaryDirectory.appending(path: filename)
                try Data(text.utf8).write(to: url, options: [.atomic, .completeFileProtection])
                let picker = UIDocumentPickerViewController(forExporting: [url])
                present(picker, animated: true)
            case "print":
                let print = UIPrintInteractionController.shared
                print.printFormatter = web.viewPrintFormatter()
                print.present(animated: true)
            case "refresh":
                Task {
                    do { replyHandler(try await PublicData.load(), nil) }
                    catch { replyHandler(nil, "Servizio non disponibile") }
                }
                return
            default:
                replyHandler(nil, "Azione non supportata")
                return
            }
            replyHandler(true, nil)
        } catch {
            replyHandler(nil, "Salvataggio non riuscito")
        }
    }
}

// No positions or user-entered URLs cross the network boundary.
enum PublicData {
    static func load() async throws -> [String] {
        let keys = [
            "EXR/D.USD.EUR.SP00.A", "FM/B.U2.EUR.4F.KR.DFR.LEV", "YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y",
            "HICP/M.U2.N.000000.4D0.ANR", "EXR/D.GBP.EUR.SP00.A", "EXR/D.CHF.EUR.SP00.A"
        ]
        let urls = keys.map { "https://data-api.ecb.europa.eu/service/data/\($0)?lastNObservations=60&format=csvdata" }
            + ["https://www.ecb.europa.eu/rss/press.html", "https://www.federalreserve.gov/feeds/press_monetary.xml"]
        return try await withThrowingTaskGroup(of: (Int,String).self) { group in
            for (i, endpoint) in urls.enumerated() {
                group.addTask {
                    let request = URLRequest(url: URL(string: endpoint)!, timeoutInterval: 20)
                    let (data,response) = try await URLSession.shared.data(for: request)
                    guard (response as? HTTPURLResponse)?.statusCode == 200, data.count < 2_000_000 else {
                        throw URLError(.badServerResponse)
                    }
                    return (i, String(decoding: data, as: UTF8.self))
                }
            }
            var result = Array(repeating: "", count: urls.count)
            for try await (i, value) in group { result[i] = value }
            return result
        }
    }
}
