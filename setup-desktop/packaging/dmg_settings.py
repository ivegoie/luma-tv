# dmgbuild settings: the app on the left, an arrow drawn in the background, Applications on the right.
# The background comes from tools/dmg_background.swift; label pills there sit under these icon positions.
import os
app = defines['app']
files = [app]
symlinks = {'Applications': '/Applications'}
background = defines['background']
icon = defines['icon']
window_rect = ((200, 120), (660, 400))
icon_size = 112
text_size = 13
show_status_bar = show_tab_view = show_toolbar = show_pathbar = show_sidebar = False
icon_locations = {os.path.basename(app): (180, 210), 'Applications': (480, 210)}
default_view = 'icon-view'
format = 'UDZO'
