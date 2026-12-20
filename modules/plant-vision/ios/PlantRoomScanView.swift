import ARKit
import CoreImage
import ExpoModulesCore
import SceneKit
import UIKit

public class PlantRoomScanViewModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlantRoomScanView")

    View(PlantRoomScanNativeView.self) {
      Events("onCapture", "onTracking")

      Prop("active") { (view, active: Bool?) in
        view.setActive(active ?? false)
      }

      Prop("captureTrigger") { (view, trigger: Double?) in
        view.capture(trigger)
      }
    }
  }
}

public final class PlantRoomScanNativeView: ExpoView, ARSessionDelegate {
  let onCapture = EventDispatcher()
  let onTracking = EventDispatcher()

  private let preview = ARSCNView(frame: .zero)
  private let imageContext = CIContext()
  private var isActive = false
  private var isSessionRunning = false
  private var lastCaptureTrigger: Double?
  private var lastTrackingState: String?

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)

    backgroundColor = .black
    preview.translatesAutoresizingMaskIntoConstraints = false
    preview.automaticallyUpdatesLighting = true
    preview.session.delegate = self
    addSubview(preview)

    NSLayoutConstraint.activate([
      preview.topAnchor.constraint(equalTo: topAnchor),
      preview.bottomAnchor.constraint(equalTo: bottomAnchor),
      preview.leadingAnchor.constraint(equalTo: leadingAnchor),
      preview.trailingAnchor.constraint(equalTo: trailingAnchor),
    ])
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      stopSession()
    } else if isActive {
      startSession()
    }
  }

  func setActive(_ active: Bool) {
    isActive = active
    if active {
      startSession()
    } else {
      stopSession()
    }
  }

  private func startSession() {
    guard window != nil, !isSessionRunning else { return }
    guard ARWorldTrackingConfiguration.isSupported else {
      emitTracking(state: "error", message: "Este iPhone no admite seguimiento ARKit de posición.")
      return
    }

    let configuration = ARWorldTrackingConfiguration()
    configuration.worldAlignment = .gravity
    configuration.planeDetection = [.horizontal, .vertical]
    preview.session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    isSessionRunning = true
    emitTracking(state: "initializing", message: "Buscando referencias visuales. Mueve el iPhone despacio.")
  }

  private func stopSession() {
    guard isSessionRunning else { return }
    preview.session.pause()
    isSessionRunning = false
  }

  func capture(_ trigger: Double?) {
    guard let trigger, trigger != lastCaptureTrigger else { return }
    lastCaptureTrigger = trigger

    guard isSessionRunning, let frame = preview.session.currentFrame else {
      emitCaptureError("La cámara todavía no tiene una imagen. Espera un momento y prueba de nuevo.")
      return
    }

    guard case .normal = frame.camera.trackingState else {
      emitCaptureError("ARKit aún está estabilizando la posición. Apunta a una zona con detalles y espera.")
      return
    }

    let position = frame.camera.transform.columns.3
    let xM = Double(position.x)
    let zM = Double(position.z)
    let pixelBuffer = frame.capturedImage
    let orientation = currentImageOrientation()

    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      guard let self else { return }
      let image = CIImage(cvPixelBuffer: pixelBuffer)
      guard
        let cgImage = self.imageContext.createCGImage(image, from: image.extent),
        let jpeg = UIImage(cgImage: cgImage, scale: 1, orientation: orientation).jpegData(compressionQuality: 0.86)
      else {
        self.emitCaptureError("No se pudo guardar la foto de esta esquina.")
        return
      }

      do {
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
          .appendingPathComponent("room-scan-photos", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let photoURL = directory.appendingPathComponent("corner-\(UUID().uuidString).jpg")
        try jpeg.write(to: photoURL, options: .atomic)

        DispatchQueue.main.async {
          self.onCapture([
            "imageUri": photoURL.absoluteString,
            "xM": xM,
            "zM": zM,
          ])
        }
      } catch {
        self.emitCaptureError("No se pudo guardar la foto: \(error.localizedDescription)")
      }
    }
  }

  public func session(_ session: ARSession, didUpdate frame: ARFrame) {
    let state: String
    let message: String

    switch frame.camera.trackingState {
    case .normal:
      state = "normal"
      message = "Seguimiento estable. Captura esta esquina."
    case .notAvailable:
      state = "unavailable"
      message = "Seguimiento no disponible. Revisa la cámara e inténtalo otra vez."
    case .limited(let reason):
      state = "limited"
      switch reason {
      case .initializing:
        message = "Buscando referencias visuales. Mueve el iPhone despacio."
      case .excessiveMotion:
        message = "Mueve el iPhone más despacio."
      case .insufficientFeatures:
        message = "Apunta a una zona con textura y buena luz; una pared lisa dificulta el seguimiento."
      case .relocalizing:
        message = "Recuperando la posición. Mantén el iPhone estable."
      @unknown default:
        message = "El seguimiento está ajustándose. Mantén el iPhone estable."
      }
    }

    emitTracking(state: state, message: message)
  }

  public func session(_ session: ARSession, didFailWithError error: Error) {
    emitTracking(state: "error", message: error.localizedDescription)
  }

  private func emitTracking(state: String, message: String) {
    guard state != lastTrackingState else { return }
    lastTrackingState = state
    DispatchQueue.main.async {
      self.onTracking(["state": state, "message": message])
    }
  }

  private func emitCaptureError(_ message: String) {
    DispatchQueue.main.async {
      self.onCapture(["errorMessage": message])
    }
  }

  private func currentImageOrientation() -> UIImage.Orientation {
    switch window?.windowScene?.interfaceOrientation {
    case .portrait:
      return .right
    case .portraitUpsideDown:
      return .left
    case .landscapeLeft:
      return .up
    case .landscapeRight:
      return .down
    default:
      return .right
    }
  }
}
