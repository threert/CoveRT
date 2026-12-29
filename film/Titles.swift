// Locale-independent typography over the native renderer's RGB scene frames.
// Input and output are both sRGB. All frame times refer to the 60 Hz timeline.
import AppKit
import CoreGraphics
import Foundation
import ImageIO

struct Readback: Decodable {
    let index: Int
    let dst, t: Double
    let file: String
    let rock, hull, shore, main: Int
}
struct Dataset: Decodable {
    let draft: Bool
    let fps, original, hero, instances, peak, peakCoast: Int
    let frames: [Readback]
}
let argv = Array(CommandLine.arguments.dropFirst())
guard let filename = argv.first else { fatalError("Pass the validated frame manifest") }
let data = try JSONDecoder().decode(Dataset.self,from: Data(contentsOf:URL(fileURLWithPath:filename)))
let ids = argv.dropFirst().map { Int($0)! }
let review = !ids.isEmpty
precondition(review || !data.draft)
precondition(data.frames.count == 1620 && data.fps == 60)
let frames = review ? ids : Array(0..<1620)
let W = 1920, H = 1080
let w = CGFloat(W), h = CGFloat(H), pad:CGFloat = 96
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let raw = UnsafeMutableRawPointer.allocate(byteCount: W*H*4, alignment:64)
let c = CGContext(data:raw, width:W, height:H, bitsPerComponent:8, bytesPerRow:4*W, space:space,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
c.setAllowsFontSmoothing(false)
c.setShouldSmoothFonts(false)
c.setAllowsFontSubpixelPositioning(true)
c.setShouldSubpixelPositionFonts(true)
c.setShouldSubpixelQuantizeFonts(false)
let ns = NSGraphicsContext(cgContext:c,flipped:false)
NSGraphicsContext.current = ns
let full = CGRect(x:0,y:0,width:w,height:h)
let base = URL(fileURLWithPath: FileManager.default.currentDirectoryPath,isDirectory:true)
let bold = "HelveticaNeue-Bold", medium = "HelveticaNeue-Medium"
let white = 0xfffcf7, amber = 0xffb153, gray = 0xeef1f5, void = 0x080a0e
func color(_ code:Int, _ opacity:CGFloat=1) -> NSColor {
    NSColor(srgbRed:CGFloat((code>>16)&255)/255,green:CGFloat((code>>8)&255)/255,blue:CGFloat(code&255)/255,alpha:opacity)
}
func ease(_ t:CGFloat, _ a:CGFloat, _ b:CGFloat) -> CGFloat {
    let u = min(1,max(0,(t-a)/(b-a)))
    return u*u*(3-2*u)
}
func fade(_ t:CGFloat,_ a:CGFloat,_ b:CGFloat, _ ramp:CGFloat=0.21) -> CGFloat {
    (a==0 ? 1 : ease(t,a,a+ramp))*(1-ease(t,b-ramp,b))
}
let formatter = NumberFormatter()
formatter.locale = Locale(identifier:"en_US_POSIX")
formatter.numberStyle = .decimal
formatter.usesGroupingSeparator = true
formatter.groupingSize = 3
func number(_ i:Int) -> String { formatter.string(from:NSNumber(value:i))! }
func text(_ s:String, _ px:CGFloat, _ face:String=bold, _ code:Int=white, _ kern:CGFloat=0) -> NSAttributedString {
    let font = face == "digits" ? NSFont.monospacedDigitSystemFont(ofSize:px,weight:.bold) : NSFont(name:face,size:px)!
    return NSAttributedString(string:s,attributes:[.font:font,.foregroundColor:color(code),.kern:kern])
}
func join(_ lines:NSAttributedString...) -> NSAttributedString {
    let line = NSMutableAttributedString(string:"")
    lines.forEach { line.append($0) }
    return line
}
func draw(_ row:NSAttributedString,_ top:CGFloat,_ alpha:CGFloat,_ x:CGFloat=pad,_ lift:CGFloat=0) {
    guard alpha > 0.00001 else {return}
    let size = row.size()
    precondition(x+size.width<w-pad+1,"Title is too wide: "+row.string)
    c.saveGState()
    c.setAlpha(alpha)
    c.setShadow(offset:CGSize(width:0,height:-2.5),blur:9,color:color(0x000912,0.48).cgColor)
    row.draw(at: CGPoint(x:x,y:h-top-size.height-lift))
    c.restoreGState()
}
func shadeBottom(_ v:CGFloat, _ height:CGFloat=445) {
    guard v>0 else{return}
    let stops:[CGFloat]=[0,0.18,0.38,0.63,0.84,1]
    let alpha:[CGFloat]=[0.80,0.72,0.51,0.23,0.048,0]
    let colors = alpha.map {color(0x030c15,$0*v).cgColor}
    let g=CGGradient(colorsSpace:space,colors:colors as CFArray,locations:stops)!
    c.drawLinearGradient(g,start:.zero,end:CGPoint(x:0,y:height),options:[])
}
func shadeTop(_ v:CGFloat) {
    guard v>0 else{return}
    c.saveGState()
    c.translateBy(x:100,y:h-65)
    c.scaleBy(x:1,y:0.505)
    let colors = [0.78,0.705,0.49,0.13,0].map {color(0x020813,CGFloat($0)*v).cgColor}
    let g=CGGradient(colorsSpace:space,colors:colors as CFArray,locations:[0,0.29,0.54,0.79,1])!
    c.drawRadialGradient(g,startCenter:.zero,startRadius:0,endCenter:.zero,endRadius:755,options:[])
    c.restoreGState()
}
func wipe(_ t:CGFloat) {
    guard t>7.33 && t<8.42 else{return}
    let x = w * (1.26 * ease(t,7.33,8.42) - 0.13)
    let line = CGMutablePath()
    line.move(to: CGPoint(x:x-w*0.12,y:0))
    line.addLine(to: CGPoint(x:x+w*0.12,y:h))
    c.saveGState()
    c.addPath(line)
    c.setLineWidth(3.6)
    c.setStrokeColor(color(0xffe2ae,0.98).cgColor)
    c.setShadow(offset:.zero,blur:13,color:color(0xffad3f,0.85).cgColor)
    c.strokePath()
    c.restoreGState()
}
func counter(_ r:Readback,_ hero:Bool, _ alpha:CGFloat) {
    guard alpha>0 else{return}
    let y:CGFloat=70 + 10*(1-alpha)
    let label = join(text(hero ? "ONE ROCK" : "COAST",28,bold,amber,1.7),text("   /   ",28,medium,white,0),text("TRIANGLES DRAWN",28,bold,white,1.5))
    shadeTop(alpha)
    draw(label,y,alpha,pad)
    let digits = text(number(hero ? r.rock : r.shore),71,"digits",white,-1.75)
    draw(digits,y+29,alpha,pad-3)
    if hero {
        draw(text("of "+number(data.hero),37,medium,gray,-0.65),y+61,alpha,pad+digits.size().width+12)
        let bar = CGRect(x:pad,y:h-y-132,width:label.size().width-2,height:4)
        c.setFillColor(color(0xdfeafa,alpha*0.26).cgColor)
        c.fill(bar)
        c.setFillColor(color(amber,alpha).cgColor)
        c.fill(CGRect(x:bar.minX,y:bar.minY,width:bar.width*min(1,CGFloat(r.rock)/CGFloat(data.hero)),height:4))
    }
}
let openHeader = join(text("CoveRT",37,bold,white,-0.8),text("   /   ",34,medium,amber,0),text("Virtual geometry in Three.js",35,medium,gray,-0.35))
let opening = join(text(String(format:"%.2f",Double(data.original)/1e9)+" billion ",100,bold,amber,-3.35),text("triangles",100,bold,white,-3.35))
let instances = join(text("Four rock scans",36,medium,gray,-0.40),text("   /   ",35,medium,amber,0),text(number(data.instances)+" instances",36,medium,gray,-0.40))
let question = text("How many triangles per frame?",81,bold,white,-2.2)
let colorBlocks = text("Each color marks a cluster",79,bold,white,-2.0)
let cluster = join(text("Up to ",43,medium,gray,-0.55),text("64 triangles",43,bold,amber,-0.55),text(" per cluster",43,medium,gray,-0.55))
let close = text("More detail as you move closer",77,bold,white,-2.12)
let far = text("Fewer triangles in the distance",77,bold,white,-2.1)
let hidden = text("ThreeRT skips hidden clusters",42,medium,gray,-0.45)
let credit = join(text("Boat scan",32,bold,white,-0.35),text("   © Moshe Caine",32,medium,gray,-0.25),text("   ·   ",32,medium,amber),text("CC BY 4.0",32,medium,gray,-0.25),text("   ·   ",32,medium,amber),text("Adapted",32,medium,gray,-0.25))
let lastHeader = text("Peak per frame in the main view",36,medium,gray,-0.4)
let result = join(text(number(data.peak)+" ",86,bold,amber,-2.6),text("triangles",86,bold,white,-2.6))
func render(_ r:Readback) {
    let id=r.index, time:CGFloat=CGFloat(id)/60
    let url=base.appendingPathComponent(r.file)
    let src=CGImageSourceCreateWithURL(url as CFURL,nil)!
    let image=CGImageSourceCreateImageAtIndex(src,0,nil)!
    precondition(image.width==W && image.height==H)
    c.saveGState()
    c.setBlendMode(.copy)
    c.interpolationQuality = .none
    c.draw(image,in:full)
    c.restoreGState()
    wipe(r.t)
    switch id {
    case 0..<180:
        let a=fade(time,0,2.97,0.20)
        shadeBottom(a,490)
        draw(openHeader,812,a)
        draw(opening,858,a,pad-4)
    case 180..<360:
        let a=fade(time,3.01,5.77)
        shadeBottom(a,451)
        draw(instances,822,a,pad,11*(1-a))
        draw(question,872,a,pad-3,14*(1-a))
    case 360..<630:
        counter(r,false,fade(time,6.28,10.46))
        let a=fade(time,6.39,10.40),b=fade(time,6.58,10.34)
        shadeBottom(a,462)
        draw(colorBlocks,810,a,pad-3,12*(1-a))
        draw(cluster,914,b,pad,9*(1-b))
    case 630..<1080:
        counter(r,true,fade(time,10.51,15.91))
        let a=fade(time,11.89,15.24,0.24)
        shadeBottom(a*0.93,355)
        draw(close,879,a,pad-3,14*(1-a))
    case 1080..<1260:
        let a=fade(time,18.0,20.94,0.18),b=fade(time,18.16,20.91,0.18)
        shadeBottom(a,475)
        draw(far,810,a,pad-3,11*(1-a))
        draw(hidden,914,b,pad,9*(1-b))
    case 1260..<1440:
        let a=fade(time,21,23.99,0.16)
        shadeBottom(a*0.68,231)
        draw(credit,950,a,pad,4*(1-a))
    default:
        let a=fade(time,24.0,26.88,0.205)
        shadeBottom(a,475)
        draw(lastHeader,825,a,pad,11*(1-a))
        draw(result,873,a,pad-4,14*(1-a))
        if id>1600 {
            c.setFillColor(color(void,ease(time,26.7,26.9833333)).cgColor)
            c.fill(full)
        }
    }
    if review {
        let url=base.appendingPathComponent("qa/stills/"+String(id)+".png")
        let out=CGImageDestinationCreateWithURL(url as CFURL,"public.png" as CFString,1,nil)!
        CGImageDestinationAddImage(out,c.makeImage()!,nil)
        precondition(CGImageDestinationFinalize(out))
    } else {
        FileHandle.standardOutput.write(Data(bytesNoCopy:raw,count:W*H*4,deallocator:.none))
        if id%180==0 { FileHandle.standardError.write(Data(("Composited frame "+String(id)+"\n").utf8)) }
    }
}
for index in frames {
    autoreleasepool {
        let f=data.frames[index]
        precondition(f.index==index)
        render(f)
    }
}
raw.deallocate()
