import UIKit
import Capacitor
import WebKit
import AVFoundation
import MultipeerConnectivity
import Speech

/* PLAYING WITH THE PHONE BESIDE YOU, no router and no internet.

   A post box between the page and Apple's session (Bluetooth and direct Wi-Fi).
   It knows nothing of the game: one phone hosts and runs the room itself
   (src/net/rooms.js openNear), the others join it, and what goes between them is
   the page's own messages, letter for letter.

     page -> here   webkit.messageHandlers.near.postMessage({do: ..})
        host {name}  find {name}  join {id, name}  send {to, s, loose}  drop {to}  stop
        hear {on, lang}      write down the voice that follows (src/net/networds.js)
        voice {b}            40 ms of it, as it goes over the line (src/net/netvoice.js)
     here -> page   CBZNear([{on: ..}, ..])
        ready  found {id, name}  lost {id}  open {id}  msg {id, s}  close {id}  fail {why}
        heard {s, done}      the words so far
        volume {v}           how loud the phone is turned, 0 to 1                      */
final class GameViewController: CAPBridgeViewController {
    private var nearby: Nearby?
    override func capacitorDidLoad() {
        guard let web = webView else { return }
        let n = Nearby(web)
        web.configuration.userContentController.add(n, name: "near")
        nearby = n
    }
}

final class Nearby: NSObject, WKScriptMessageHandler, MCSessionDelegate, MCNearbyServiceAdvertiserDelegate, MCNearbyServiceBrowserDelegate {
    private static let service = "ganglife-room"          // (Info.plist NSBonjourServices has the same)
    private weak var web: WKWebView?
    private var me: MCPeerID?, session: MCSession?
    private var advertiser: MCNearbyServiceAdvertiser?, browser: MCNearbyServiceBrowser?
    private var peers: [String: MCPeerID] = [:], ids: [MCPeerID: String] = [:], count = 0
    private var hosting = false, wanted: MCPeerID?
    private var post: [[String: Any]] = [], posting = false
    private let words = Words()
    private var volume: NSKeyValueObservation?

    init(_ web: WKWebView) {
        self.web = web
        super.init()
        words.say = { [weak self] s, done in self?.tell(["on": "heard", "s": s, "done": done]) }
        volume = AVAudioSession.sharedInstance().observe(\.outputVolume, options: [.new]) { [weak self] s, _ in
            self?.tell(["on": "volume", "v": s.outputVolume])
        }
    }

    // ---- the page speaks (always on the main thread) ----
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let m = message.body as? [String: Any], let what = m["do"] as? String else { return }
        switch what {
        case "host": host(m["name"] as? String ?? "")
        case "find": find(m["name"] as? String ?? "")
        case "join": join(m["id"] as? String ?? "")
        case "send":
            guard let s = m["s"] as? String, let to = m["to"] as? String, let p = peers[to], let on = session,
                  on.connectedPeers.contains(p), let d = s.data(using: .utf8) else { return }
            try? on.send(d, toPeers: [p], with: (m["loose"] as? NSNumber)?.boolValue == true ? .unreliable : .reliable)
        case "drop": if let to = m["to"] as? String, let p = peers[to] { session?.cancelConnectPeer(p) }
        case "stop": stop()
        case "hear":
            if (m["on"] as? NSNumber)?.boolValue == true { words.start(m["lang"] as? String ?? "en-US") } else { words.stop() }
        case "voice": if let b = m["b"] as? String, let d = Data(base64Encoded: b) { words.voice(d) }
        case "volume": tell(["on": "volume", "v": AVAudioSession.sharedInstance().outputVolume])
        default: break
        }
    }

    // ---- and is told, all that came since the last time in one go ----
    private func tell(_ e: [String: Any]) {
        DispatchQueue.main.async {
            self.post.append(e)
            if self.posting { return }
            self.posting = true
            DispatchQueue.main.async {
                self.posting = false
                let list = self.post; self.post = []
                guard let d = try? JSONSerialization.data(withJSONObject: list), let s = String(data: d, encoding: .utf8) else { return }
                self.web?.evaluateJavaScript("window.CBZNear&&CBZNear(\(s))", completionHandler: nil)
            }
        }
    }

    // ---- the session ----
    private func open(_ name: String) {
        stop()
        var n = name.isEmpty ? "Player" : name
        while n.utf8.count > 60 { n.removeLast() }
        let p = MCPeerID(displayName: n)
        me = p
        let s = MCSession(peer: p, securityIdentity: nil, encryptionPreference: .required)
        s.delegate = self
        session = s
    }
    private func id(_ p: MCPeerID) -> String {
        if let i = ids[p] { return i }
        count += 1
        let i = "p\(count)"
        ids[p] = i; peers[i] = p
        return i
    }
    private func host(_ name: String) {
        open(name)
        hosting = true
        guard let me = me else { return }
        let a = MCNearbyServiceAdvertiser(peer: me, discoveryInfo: nil, serviceType: Nearby.service)
        a.delegate = self
        a.startAdvertisingPeer()
        advertiser = a
        tell(["on": "ready"])
    }
    private func find(_ name: String) {
        open(name)
        guard let me = me else { return }
        let b = MCNearbyServiceBrowser(peer: me, serviceType: Nearby.service)
        b.delegate = self
        b.startBrowsingForPeers()
        browser = b
    }
    private func join(_ i: String) {
        guard let p = peers[i], let b = browser, let s = session else { tell(["on": "fail", "why": "They are gone."]); return }
        wanted = p
        b.invitePeer(p, to: s, withContext: nil, timeout: 20)
    }
    private func stop() {
        advertiser?.stopAdvertisingPeer(); advertiser?.delegate = nil; advertiser = nil
        browser?.stopBrowsingForPeers(); browser?.delegate = nil; browser = nil
        session?.delegate = nil; session?.disconnect(); session = nil
        peers = [:]; ids = [:]; hosting = false; wanted = nil
    }

    func session(_ s: MCSession, peer p: MCPeerID, didChange state: MCSessionState) {
        DispatchQueue.main.async {
            guard s === self.session, self.hosting || p == self.wanted else { return }      // (a guest hears of the other guests too; they talk through the host)
            if state == .connected { self.browser?.stopBrowsingForPeers(); self.tell(["on": "open", "id": self.id(p)]) }
            if state == .notConnected { self.tell(["on": "close", "id": self.id(p)]) }
        }
    }
    func session(_ s: MCSession, didReceive data: Data, fromPeer p: MCPeerID) {
        DispatchQueue.main.async {
            guard s === self.session, self.hosting || p == self.wanted, let t = String(data: data, encoding: .utf8) else { return }
            self.tell(["on": "msg", "id": self.id(p), "s": t])
        }
    }
    func session(_ s: MCSession, didReceive stream: InputStream, withName n: String, fromPeer p: MCPeerID) {}
    func session(_ s: MCSession, didStartReceivingResourceWithName n: String, fromPeer p: MCPeerID, with progress: Progress) {}
    func session(_ s: MCSession, didFinishReceivingResourceWithName n: String, fromPeer p: MCPeerID, at url: URL?, withError e: Error?) {}

    // whoever hosts has asked to be joined: everybody is let in while there is a place (Apple's limit is eight phones)
    func advertiser(_ a: MCNearbyServiceAdvertiser, didReceiveInvitationFromPeer p: MCPeerID, withContext c: Data?, invitationHandler answer: @escaping (Bool, MCSession?) -> Void) {
        DispatchQueue.main.async { answer((self.session?.connectedPeers.count ?? 8) < 7, self.session) }
    }
    func advertiser(_ a: MCNearbyServiceAdvertiser, didNotStartAdvertisingPeer e: Error) { tell(["on": "fail", "why": "Let this app find devices near you, in the phone's settings."]) }
    func browser(_ b: MCNearbyServiceBrowser, foundPeer p: MCPeerID, withDiscoveryInfo i: [String: String]?) {
        DispatchQueue.main.async { self.tell(["on": "found", "id": self.id(p), "name": p.displayName]) }
    }
    func browser(_ b: MCNearbyServiceBrowser, lostPeer p: MCPeerID) {
        DispatchQueue.main.async { self.tell(["on": "lost", "id": self.id(p)]) }
    }
    func browser(_ b: MCNearbyServiceBrowser, didNotStartBrowsingForPeers e: Error) { tell(["on": "fail", "why": "Let this app find devices near you, in the phone's settings."]) }
}

/* HIS OWN VOICE INTO WORDS, on this phone and nowhere else (requiresOnDeviceRecognition): a
   language the phone cannot do by itself is not done. The sound is the page's, the same
   frames the others hear, so there is no second microphone. */
final class Words {
    var say: ((String, Bool) -> Void)?
    private var recognizer: SFSpeechRecognizer?, request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?
    private var on = false, rest: Timer?, pred = 0, index = 0
    private let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16000, channels: 1, interleaved: false)

    func start(_ lang: String) {
        on = true
        SFSpeechRecognizer.requestAuthorization { s in
            DispatchQueue.main.async {
                guard self.on, s == .authorized, let r = SFSpeechRecognizer(locale: Locale(identifier: lang)), r.supportsOnDeviceRecognition else { return }
                self.recognizer = r
            }
        }
    }
    func stop() { on = false; end(); recognizer = nil }

    private func begin() {
        guard request == nil, let r = recognizer, r.isAvailable else { return }
        let q = SFSpeechAudioBufferRecognitionRequest()
        q.requiresOnDeviceRecognition = true
        q.shouldReportPartialResults = true
        request = q
        task = r.recognitionTask(with: q) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self = self, self.on else { return }
                if let t = result { self.say?(t.bestTranscription.formattedString, t.isFinal) }
                if self.request === q, error != nil || result?.isFinal == true { self.request = nil; self.task = nil }
            }
        }
    }
    private func end() { rest?.invalidate(); rest = nil; request?.endAudio(); request = nil; task = nil }

    // one frame of src/net/netvoice.js: 640 samples, 4 bits each
    func voice(_ d: Data) {
        guard on, recognizer != nil, d.count == 324, let f = format, let b = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: 640), let out = b.floatChannelData?[0] else { return }
        begin()
        let x = [UInt8](d)
        pred = Int(Int16(bitPattern: UInt16(x[0]) | UInt16(x[1]) << 8)); index = min(88, Int(x[2]))
        for j in 0..<640 {
            let n = Int(j & 1 == 1 ? x[4 + j / 2] >> 4 : x[4 + j / 2] & 15), s = Words.steps[index]
            var e = s >> 3
            if n & 4 != 0 { e += s }
            if n & 2 != 0 { e += s >> 1 }
            if n & 1 != 0 { e += s >> 2 }
            pred = max(-32768, min(32767, pred + (n & 8 != 0 ? -e : e)))
            index = max(0, min(88, index + [-1, -1, -1, -1, 2, 4, 6, 8][n & 7]))
            out[j] = Float(pred) / 32768
        }
        b.frameLength = 640
        request?.append(b)
        rest?.invalidate()                                 // (no speech for a second: the sentence is over)
        rest = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: false) { [weak self] _ in self?.end() }
    }
    private static let steps = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767]
}
