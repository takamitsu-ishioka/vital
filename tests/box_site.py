"""For tests only: web/ and the sealed boxes at one address, as on the real server. Usage: box_site.py <web> <boxes> <port>"""
import os
import sys
from http.server import SimpleHTTPRequestHandler
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server"))
sys.dont_write_bytecode = True
import vital_box  # noqa: E402


class Site(vital_box.Handler, SimpleHTTPRequestHandler):
    directory = sys.argv[1]

    def __init__(self, *args):
        SimpleHTTPRequestHandler.__init__(self, *args, directory=sys.argv[1])

    def do_GET(self):
        (vital_box.Handler if self.path.startswith("/box/") else SimpleHTTPRequestHandler).do_GET(self)


vital_box.serve(Site, sys.argv[2], int(sys.argv[3]))
