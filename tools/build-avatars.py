#!/usr/bin/env python3
"""Draws the profile avatars (assets/avatars/a1.svg ...): flat portraits built from one shared head so they read as a set.
Run: python3 tools/build-avatars.py   Adding a person = adding one entry to PEOPLE (and its colour in styles.css)."""
import os, re

def person(skin, shade, clothes, back='', front='', extra='', mouth='M41.5 54q6.5 5.5 13 0', brow='#3a2a22'):
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">' + back +
      '<path d="M12 97c0-17 15-27 36-27s36 10 36 27z" fill="' + clothes + '"/>'
      '<path d="M40 57h16v13c0 5-16 5-16 0z" fill="' + shade + '"/>'
      '<circle cx="28.5" cy="45" r="4.3" fill="' + skin + '"/><circle cx="67.5" cy="45" r="4.3" fill="' + skin + '"/>'
      '<ellipse cx="48" cy="42" rx="19.5" ry="22.5" fill="' + skin + '"/>'
      '<path d="M48 44.5v5.5q1.8 1.2 3.2 0" fill="none" stroke="' + shade + '" stroke-width="1.7" stroke-linecap="round"/>'
      '<ellipse cx="39.5" cy="43.5" rx="2.3" ry="2.7" fill="#221a17"/><ellipse cx="56.5" cy="43.5" rx="2.3" ry="2.7" fill="#221a17"/>'
      '<path d="M35.5 37.8q4-2.6 8 0M52.5 37.8q4-2.6 8 0" fill="none" stroke="' + brow + '" stroke-width="2" stroke-linecap="round"/>'
      '<path d="' + mouth + '" fill="none" stroke="#7a2f2a" stroke-width="2.2" stroke-linecap="round"/>' + front + extra + '</svg>\n')

def curls(colour, points, r=7):
    return ''.join('<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (x, y, r, colour) for x, y in points)

GLASSES_ROUND = '<circle cx="39.5" cy="44" r="7" fill="#ffffff" fill-opacity=".14" stroke="#1c1820" stroke-width="2"/><circle cx="56.5" cy="44" r="7" fill="#ffffff" fill-opacity=".14" stroke="#1c1820" stroke-width="2"/><path d="M46.5 44h3M32.5 43l-4-1.5M63.5 43l4-1.5" stroke="#1c1820" stroke-width="2" stroke-linecap="round"/>'
GLASSES_SQUARE = '<rect x="32.5" y="38.5" width="13" height="10.5" rx="3.5" fill="#ffffff" fill-opacity=".14" stroke="#1c1820" stroke-width="2"/><rect x="50.5" y="38.5" width="13" height="10.5" rx="3.5" fill="#ffffff" fill-opacity=".14" stroke="#1c1820" stroke-width="2"/><path d="M45.5 43h5" stroke="#1c1820" stroke-width="2"/>'

PEOPLE = [
  # 1 man, short dark hair, dark hoodie
  person('#f0c39c', '#d9a27a', '#1f2733',
    front='<path d="M27.5 41c-2.5-17 7.5-27.5 20.5-27.5S71 24 68.5 41c-2-7-5-11.5-9-13.500-7 3-17 3-23.5 0-4 2-6.5 6.5-8.5 13.500z" fill="#2a1f19"/>',
    extra='<path d="M36 72l12 9 12-9" fill="none" stroke="#39465a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'),
  # 2 woman, long auburn hair, earrings
  person('#f6d2b3', '#e2b08c', '#7a2f3a',
    back='<path d="M22 46c0-22 10-34 26-34s26 12 26 34v30c0 6-9 8-13 4H35c-4 4-13 2-13-4z" fill="#8a3f1f"/>',
    front='<path d="M27.5 44c-1-17 8-28 20.500-28s21.5 11 20.5 28c-4-10-9-15-17-16-9 0-18 5-24 16z" fill="#a04e25"/>',
    extra='<circle cx="28" cy="51" r="1.8" fill="#ffe08a"/><circle cx="68" cy="51" r="1.8" fill="#ffe08a"/>', brow='#6b2f18'),
  # 3 bearded man, brown skin, light tee
  person('#b9794e', '#9a5f39', '#e9edf5',
    front='<path d="M27.5 40c-2-16 8-26.5 20.500-26.5S70.5 24 68.5 40c-3-8-8-12-20.500-12s-17.5 4-20.500 12z" fill="#1d1512"/>'
          '<path d="M28.5 46c0 20 8 31 19.5 31s19.5-11 19.5-31c-1.5 7-4.5 11-8 12-3-4-20-4-23 0-3.5-1-6.5-5-8-12z" fill="#1d1512"/>'
          '<path d="M41 58q7 4.5 14 0-2 5-7 5t-7-5z" fill="#f4d7c5"/>', mouth='M41 58q7 4.5 14 0', brow='#1d1512'),
  # 4 woman with a bun and round glasses
  person('#f3cdb0', '#dba987', '#f4f1ea',
    back='<circle cx="48" cy="12" r="9.5" fill="#2b2430"/>',
    front='<path d="M27.5 43c-2-17 7.5-27.5 20.500-27.5S70.5 26 68.5 43c-2-9-8-15-20.500-15S29.5 34 27.5 43z" fill="#2b2430"/>' + GLASSES_ROUND, brow='#2b2430'),
  # 5 teenager with a cap, deep skin, yellow jacket
  person('#8a5636', '#6f4228', '#ffd166',
    front='<path d="M27 37c0-14 9-23.5 21-23.500S69 23 69 37z" fill="#e63946"/><path d="M27 37h40c6 0 11 2.5 14 6H27z" fill="#b5202d"/><circle cx="48" cy="13.5" r="2.3" fill="#b5202d"/>'
          '<path d="M27.5 41c0-2 .5-3 1-4h4v7c-2 0-4-1-5-3z" fill="#1a120e"/>',
    extra='<path d="M48 70v22" stroke="#e0a82e" stroke-width="2.5"/>', brow='#1a120e'),
  # 6 older man, grey hair at the sides, moustache, glasses
  person('#e9bd98', '#cf9b73', '#2c3e50',
    back='<path d="M25 46c-1-13 4-21 10-24l2 26zM71 46c1-13-4-21-10-24l-2 26z" fill="#c9ccd3"/>',
    front='<path d="M33 24c4-5 9-7.5 15-7.500S59 19 63 24c-5-2-10-3-15-3s-10 1-15 3z" fill="#c9ccd3"/>' + GLASSES_SQUARE +
          '<path d="M38.5 54.5c3-3.5 7-3.5 9.5-1 2.5-2.5 6.5-2.5 9.5 1-3 2-6.5 2-9.5 0-3 2-6.5 2-9.5 0z" fill="#c9ccd3"/>', mouth='M43 58.500q5 3 10 0', brow='#b4b7be'),
  # 7 woman with short curly hair, deep skin, hoop earrings
  person('#7b4a2d', '#62371f', '#f2efe6',
    back=curls('#1b1310', [(30,30),(27,40),(36,21),(48,17),(60,21),(66,30),(69,40),(42,16),(54,16)], 9),
    front=curls('#1b1310', [(33,26),(41,21),(49,20),(57,22),(64,27)], 6.500),
    extra='<circle cx="28" cy="53" r="3" fill="none" stroke="#f0c64f" stroke-width="1.6"/><circle cx="68" cy="53" r="3" fill="none" stroke="#f0c64f" stroke-width="1.6"/>', brow='#1b1310'),
  # 8 man with swept blond hair, red hoodie
  person('#f4d0ad', '#dcab84', '#c8473f',
    front='<path d="M27.5 41c-3-15 5-27 19-28.500 13-1 24 7 22 26-3-6-6-9-10-10.500-9 4-19 2-23-3-4 3-6.500 9-8 16z" fill="#e3b34c"/><path d="M36 25c7-7 20-8 28 0-9-3-19-3-28 0z" fill="#f1cc74"/>',
    extra='<path d="M37 72l11 8 11-8" fill="none" stroke="#9b2f29" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>', brow='#a8791f'),
  # 9 woman with a black bob and fringe
  person('#f1d0ae', '#d9ac85', '#22a3c4',
    back='<path d="M23.5 44c0-20 10-31 24.500-31S72.500 24 72.500 44v19c0 3-4 4-7 3V44H30.500v22c-3 1-7 0-7-3z" fill="#16131a"/>',
    front='<path d="M28 40c-1-15 8-24 20-24s21 9 20 24c-2-3-4-5-7-6H35c-3 1-5 3-7 6z" fill="#16131a"/>', brow='#16131a'),
  # 10 man with curly ginger hair, freckles, glasses
  person('#f6d3b8', '#e0ae8c', '#3aa675',
    back=curls('#c8612a', [(31,29),(28,38),(38,21),(48,18),(58,21),(65,29),(68,38)], 8),
    front=curls('#d9742f', [(35,25),(43,21),(52,21),(60,25)], 6) + GLASSES_SQUARE,
    extra='<g fill="#c98a63"><circle cx="35" cy="51" r=".9"/><circle cx="38" cy="53" r=".9"/><circle cx="33" cy="54" r=".9"/><circle cx="61" cy="51" r=".9"/><circle cx="58" cy="53" r=".9"/><circle cx="63" cy="54" r=".9"/></g>', brow='#b5561f'),
  # 11 girl with blond pigtails
  person('#f7d6ba', '#e3b594', '#b659c2',
    back='<ellipse cx="19" cy="50" rx="7" ry="13" fill="#e8c05a"/><ellipse cx="77" cy="50" rx="7" ry="13" fill="#e8c05a"/><circle cx="23.500" cy="38" r="3" fill="#ff6b8b"/><circle cx="72.500" cy="38" r="3" fill="#ff6b8b"/>',
    front='<path d="M27.500 42c-2-16 7.500-27 20.500-27s22.500 11 20.500 27c-3-8-7-12-12-13-3 3-14 3-17 0-5 1-9 5-12 13z" fill="#e8c05a"/><path d="M48 15v14" stroke="#cfa53f" stroke-width="1.5"/>', brow='#b58f2e'),
  # 12 bald man with a dark goatee, tan skin
  person('#d8a06f', '#bd8150', '#1b1d24',
    front='<path d="M39.500 53c2.500-2 5.500-2.500 8.500-1 3-1.500 6-1 8.500 1v6c0 6-4 9-8.500 9s-8.500-3-8.500-9z" fill="#231915"/><path d="M42.500 57q5.500 3.500 11 0-1.500 3.500-5.500 3.500t-5.500-3.500z" fill="#f0cdb8"/>',
    extra='<path d="M34 30q14-9 28 0" fill="none" stroke="#e7b888" stroke-width="2" stroke-linecap="round" stroke-opacity=".6"/>', mouth='M42.500 57q5.500 3.500 11 0', brow='#231915'),
]

here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'avatars')
os.makedirs(here, exist_ok=True)
for i, svg in enumerate(PEOPLE, 1):
    svg = re.sub(r'(\d)\.(\d)00\b', r'\1.\2', svg)   # 13.500 -> 13.5
    open(os.path.join(here, 'a%d.svg' % i), 'w', encoding='utf-8').write(svg)
print(len(PEOPLE), 'avatars written')
