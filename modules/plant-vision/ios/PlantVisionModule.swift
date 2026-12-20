import ExpoModulesCore
import Vision

public class PlantVisionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlantVision")

    AsyncFunction("analyzeImage") { (imageUri: String) throws -> [String: Any] in
      guard let url = URL(string: imageUri), url.isFileURL else {
        throw NSError(
          domain: "PlantVision",
          code: 1,
          userInfo: [NSLocalizedDescriptionKey: "La imagen debe ser un archivo local del iPhone."]
        )
      }

      let textRequest = VNRecognizeTextRequest()
      textRequest.recognitionLevel = .accurate
      textRequest.usesLanguageCorrection = true
      textRequest.recognitionLanguages = ["es-ES", "en-US"]

      let classificationRequest = VNClassifyImageRequest()
      let handler = VNImageRequestHandler(url: url, options: [:])
      try handler.perform([textRequest, classificationRequest])

      let textLines = (textRequest.results ?? []).compactMap {
        $0.topCandidates(1).first?.string
      }
      let labels: [[String: Any]] = (classificationRequest.results ?? [])
        .prefix(12)
        .map { result in
          [
            "label": result.identifier,
            "confidence": Double(result.confidence)
          ]
        }

      return [
        "textLines": textLines,
        "labels": labels,
        "processedOnDevice": true
      ]
    }
  }
}
