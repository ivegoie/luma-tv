#!/usr/bin/env python3
"""Draws assets/santa.svg, the easter-egg sleigh: Santa, his sack, and nine reindeer (four pairs and Rudolph in the lead).
Everything that moves inside the picture is animated here: the gallop (two-part legs, staggered down the team), the bodies
rising and falling with it, the sleigh rocking, Santa waving, the bells and Rudolph's nose. Run: python3 tools/build-santa.py"""
import os, re

STRIDE = 0.56   # seconds for one gallop cycle

def shade(hex_colour, k):
    r, g, b = (int(hex_colour[i:i + 2], 16) for i in (1, 3, 5))
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(c * k))) for c in (r, g, b))

def deer(x, y, phase, dim=1.0, rudolph=False):
    coat, belly, dark, antler = shade('#96602f', dim), shade('#b47b45', dim), shade('#6d4320', dim), shade('#e6c796', dim)
    def leg(hx, kind, offset, colour):
        d = -(phase + offset) * STRIDE
        return ('<g class="hip %s" style="transform-origin:%spx 56px;animation-delay:%.3fs"><rect x="%s" y="55" width="6" height="17" rx="3" fill="%s"/>'
                '<g class="knee %s" style="transform-origin:%spx 71px;animation-delay:%.3fs"><rect x="%s" y="69" width="5" height="16" rx="2.5" fill="%s"/><rect x="%s" y="82" width="5.6" height="4.6" rx="1.6" fill="#231710"/></g></g>'
                % (kind, hx + 3, d, hx, colour, kind, hx + 3, d, hx + .5, colour, hx + .2))
    nose = ('<circle class="glow" cx="107" cy="24" r="8" fill="#ff3b3b"/><circle cx="107" cy="24" r="3.3" fill="#ff2a2a"/><circle cx="106" cy="23" r="1" fill="#ffc9c9"/>'
            if rudolph else '<circle cx="107" cy="24" r="2.7" fill="#231710"/>')
    return ('<g transform="translate(%s %s)"><g class="trot" style="animation-delay:%.3fs">' % (x, y, -phase * STRIDE)
        + leg(27, 'back', .08, dark) + leg(63, 'front', .08, dark)
        + '<path d="M22 42q-7-3-8 3 3 5 9 3z" fill="%s"/>' % shade('#f3e6cf', dim)
        + '<path d="M20 45C21 34 38 32 52 34c13-2 25 2 27 12 2 12-13 18-29 17-16 1-31-5-30-18z" fill="%s"/>' % coat
        + '<path d="M29 57c11 7 31 7 42-1-10 4-31 5-42 1z" fill="%s"/>' % belly
        + '<path d="M65 45c4-11 10-20 16-27l11 5c-2 11-6 24-14 31z" fill="%s"/>' % coat
        + '<path d="M69 38l15 7-2 7-15-7z" fill="#c8202f"/><g class="bell" style="transform-origin:77px 47px"><circle cx="77" cy="51" r="3.4" fill="#f2c14e"/><circle cx="77" cy="52.4" r="1" fill="#8a6412"/></g>'
        + '<path d="M85 14q-2-12-9-17M82 4l-7-2M83.5 9l-8 1M90 14q3-11 10-14M94 5l7-3M92 9l7 0" fill="none" stroke="%s" stroke-width="2.6" stroke-linecap="round"/>' % antler
        + '<path d="M80 17l-8-5 4 10z" fill="%s"/>' % dark
        + '<ellipse cx="91" cy="22" rx="11.5" ry="8.5" fill="%s" transform="rotate(-8 91 22)"/><ellipse cx="101.5" cy="25" rx="6.6" ry="5.4" fill="%s"/>' % (coat, belly)
        + nose + '<circle cx="93" cy="19.5" r="1.8" fill="#1b120c"/><circle cx="93.6" cy="18.9" r=".6" fill="#fff"/>'
        + leg(33, 'back', 0, coat) + leg(69, 'front', 0, coat) + '</g></g>')

SLEIGH = ('<g transform="translate(6 74)"><g class="rock" style="transform-origin:90px 108px">'
  '<path d="M14 62q-14-40 18-48 34-6 34 44z" fill="#7a5230"/><path d="M22 40q14-10 34-4" fill="none" stroke="#684526" stroke-width="2"/><path d="M26 16q10-10 22 0" fill="none" stroke="#5a3c22" stroke-width="3" stroke-linecap="round"/>'
  '<rect x="6" y="34" width="15" height="15" rx="2" fill="#2e9c6a" transform="rotate(-12 13 41)"/><path d="M12 33v17M5 42h17" stroke="#f2c14e" stroke-width="2" transform="rotate(-12 13 41)"/>'
  '<rect x="50" y="6" width="14" height="14" rx="2" fill="#3f7fe0" transform="rotate(14 57 13)"/><path d="M57 5v16M49 13h16" stroke="#fff" stroke-width="2" transform="rotate(14 57 13)"/>'
  '<rect x="30" y="2" width="12" height="12" rx="2" fill="#e9b23c" transform="rotate(-6 36 8)"/><path d="M36 1v14M29 8h14" stroke="#c8202f" stroke-width="2" transform="rotate(-6 36 8)"/>'
  # Santa: waving arm behind the body, then the body, the arm on the reins, head and hat
  '<g class="wave" style="transform-origin:108px 38px"><path d="M108 38q16-10 23-31" stroke="#b81c28" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M128.5 11l5.5 2" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><circle cx="133" cy="4" r="5.8" fill="#fff"/></g>'
  '<ellipse cx="98" cy="46" rx="19" ry="24" fill="#d2222f"/><rect x="80" y="50" width="36" height="7" fill="#1d1a1a"/><rect x="94" y="49" width="9" height="9" rx="1.5" fill="none" stroke="#f2c14e" stroke-width="2"/>'
  '<path d="M96 28q-3 14 3 22" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/>'
  '<path d="M104 38q20 2 38 10" stroke="#d2222f" stroke-width="10" stroke-linecap="round" fill="none"/><circle cx="144" cy="49" r="5.5" fill="#fff"/>'
  '<circle cx="103" cy="16" r="10.5" fill="#f0c39c"/><path d="M93 17q1 17 11 17t12-15q-6 5-12 4t-11-6z" fill="#fff"/><circle cx="110" cy="15" r="1.4" fill="#1b120c"/><circle cx="112.5" cy="19" r="2.2" fill="#e9967a"/>'
  '<path d="M92 12q4-13 17-11 8 2 8 10z" fill="#d2222f"/><g class="tail" style="transform-origin:94px 7px"><path d="M94 7q-12-4-20 6" stroke="#d2222f" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="72" cy="14" r="5" fill="#fff"/></g><rect x="90" y="9.5" width="29" height="6" rx="3" fill="#fff"/>'
  # sleigh body with a lighter top edge, gold trim and runner
  '<path d="M10 92q-12-46 26-46h66q10 16 40 8 8 32-22 40z" fill="#b5161f"/><path d="M14 70q0-20 22-20h64q10 14 36 8-2 8-8 12-22 2-34-8H40q-18 0-26 8z" fill="#cf2430"/>'
  '<path d="M10 92q-12-46 26-46h66q10 16 40 8" fill="none" stroke="#f2c14e" stroke-width="4" stroke-linecap="round"/>'
  '<path d="M38 74q12-12 24 0t24 0" fill="none" stroke="#f2c14e" stroke-width="3" stroke-linecap="round"/>'
  '<path d="M34 94v12M112 94v12" stroke="#f2c14e" stroke-width="4"/><path d="M8 108h132q30 0 34-30" fill="none" stroke="#f2c14e" stroke-width="6" stroke-linecap="round"/><path d="M12 106h124" stroke="#fff3c4" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>'
  '</g></g>')

STYLE = ('<style>'
  '.hip,.knee,.trot,.rock,.wave,.tail,.bell{animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.45,.05,.55,.95)}'
  '.hip,.knee,.trot{animation-duration:%ss}' % STRIDE +
  '.hip.front{animation-name:hf}.hip.back{animation-name:hb}.knee.front{animation-name:kf}.knee.back{animation-name:kb}'
  # one full stride: the leg is planted and pushes back, folds up, swings forward and reaches out
  '@keyframes hf{0%{transform:rotate(-44deg)}45%{transform:rotate(34deg)}70%{transform:rotate(6deg)}100%{transform:rotate(-44deg)}}'
  '@keyframes kf{0%{transform:rotate(8deg)}45%{transform:rotate(14deg)}70%{transform:rotate(82deg)}100%{transform:rotate(8deg)}}'
  '@keyframes hb{0%{transform:rotate(40deg)}40%{transform:rotate(-30deg)}68%{transform:rotate(-6deg)}100%{transform:rotate(40deg)}}'
  '@keyframes kb{0%{transform:rotate(-10deg)}40%{transform:rotate(-16deg)}68%{transform:rotate(-78deg)}100%{transform:rotate(-10deg)}}'
  '.trot{animation-name:t}@keyframes t{0%,100%{transform:translateY(2.6px) rotate(1.2deg)}50%{transform:translateY(-2.6px) rotate(-1.6deg)}}'
  '.rock{animation:r 1.5s infinite alternate cubic-bezier(.45,.05,.55,.95)}@keyframes r{from{transform:rotate(-2.4deg)}to{transform:rotate(1.8deg)}}'
  '.wave{animation:w .62s infinite alternate cubic-bezier(.45,.05,.55,.95)}@keyframes w{from{transform:rotate(-16deg)}to{transform:rotate(20deg)}}'
  '.tail{animation:h .8s infinite alternate cubic-bezier(.45,.05,.55,.95)}@keyframes h{from{transform:rotate(-7deg)}to{transform:rotate(9deg)}}'
  '.bell{animation:j .28s infinite alternate cubic-bezier(.45,.05,.55,.95)}@keyframes j{from{transform:rotate(-16deg)}to{transform:rotate(16deg)}}'
  '.glow{animation:g .8s infinite alternate ease-in-out}@keyframes g{from{opacity:.18}to{opacity:.6}}'
  '</style>')

parts, near_points, far_points = [], [], []
for k in range(4):                                   # four pairs, each a little higher and further ahead
    x, y, phase = 248 + k * 108, 50 - k * 9, k * .16
    parts.append((deer(x - 17, y - 11, phase + .5, dim=.74), deer(x, y, phase)))
    near_points.append((x + 77, y + 44)); far_points.append((x + 60, y + 33))
lead = (248 + 4 * 108, 50 - 4 * 9 - 4)
near_points.append((lead[0] + 77, lead[1] + 44))

def rein(points, start, colour, width):
    d = 'M%s %s' % start
    for px, py in points: d += ' Q%s %s %s %s' % (px - 60, py + 9, px, py)
    return '<path d="%s" fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round"/>' % (d, colour, width)

svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 810 200">' + STYLE
       + rein(far_points, (150, 121), '#3f2a18', 1.8) + ''.join(far for far, _ in parts)
       + rein(near_points, (150, 123), '#5a3c22', 2.3) + ''.join(near for _, near in parts)
       + deer(lead[0], lead[1], .64, rudolph=True) + SLEIGH + '</svg>\n')
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'santa.svg')
open(out, 'w', encoding='utf-8').write(svg)
print(len(svg), 'bytes, 9 reindeer')
