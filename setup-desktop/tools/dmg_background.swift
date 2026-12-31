// Draws the DMG window background (660×400, plus @2x) from the ChillDuck logo. Run once on a Mac when the look changes:
//   swift tools/dmg_background.swift ../assets/logo.svg assets
// Icons sit at (180, 210) and (480, 210) in dmgbuild's settings; the label pills below them stay readable whether Finder
// draws labels black (light mode) or white (dark mode).
import AppKit

let args = CommandLine.arguments
let logo = NSImage(contentsOfFile: args[1])!, out = args[2]
let W: CGFloat = 660, H: CGFloat = 400

func color(_ hex: UInt32, _ a: CGFloat = 1) -> NSColor {
  NSColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: a)
}

func draw(scale: CGFloat, to path: String) {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W * scale), pixelsHigh: Int(H * scale), bitsPerSample: 8,
                             samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  rep.size = NSSize(width: W, height: H)
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  // AppKit counts y from the bottom; everything below is written top-down as Finder places icons.
  let top = { (y: CGFloat, h: CGFloat) in H - y - h }
  color(0x111214).setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill()
  let lw: CGFloat = 232, lh = lw * 256 / 1188
  logo.draw(in: NSRect(x: (W - lw) / 2, y: top(40, lh), width: lw, height: lh))
  // Arrow from the app to Applications
  color(0xFFCB2E, 0.9).setStroke()
  let arrow = NSBezierPath(); arrow.lineWidth = 3; arrow.lineCapStyle = .round; arrow.lineJoinStyle = .round
  let ay = H - 210
  arrow.move(to: NSPoint(x: 280, y: ay)); arrow.line(to: NSPoint(x: 380, y: ay))
  arrow.move(to: NSPoint(x: 366, y: ay + 12)); arrow.line(to: NSPoint(x: 380, y: ay)); arrow.line(to: NSPoint(x: 366, y: ay - 12))
  arrow.stroke()
  // Mid-grey pills under the two Finder labels
  color(0x77787E).setFill()
  for x in [180.0, 480.0] as [CGFloat] { NSBezierPath(roundedRect: NSRect(x: x - 84, y: top(270, 24), width: 168, height: 24), xRadius: 12, yRadius: 12).fill() }
  let text = "Povuci ChillDuck Setup u Applications" as NSString
  let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 14, weight: .medium), .foregroundColor: color(0xA8A9AE)]
  let size = text.size(withAttributes: attrs)
  text.draw(at: NSPoint(x: (W - size.width) / 2, y: top(312, size.height)), withAttributes: attrs)
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

draw(scale: 1, to: out + "/dmg-background.png")
draw(scale: 2, to: out + "/dmg-background@2x.png")
