import hashlib
import os

ROOT = os.path.dirname(os.path.abspath(__file__))


def compute(dirs=('static/js', 'static/css', 'gameon/static/js', 'gameon/static/css')):
    h = hashlib.sha1()
    for d in dirs:
        full = os.path.join(ROOT, d)
        if not os.path.isdir(full):
            continue
        for dirpath, dirnames, files in os.walk(full):
            dirnames.sort()
            for f in sorted(files):
                p = os.path.join(dirpath, f)
                h.update(os.path.relpath(p, ROOT).encode())
                with open(p, 'rb') as fh:
                    h.update(fh.read())
    return h.hexdigest()[:10]


STATIC_V = compute()

if __name__ == '__main__':
    print(STATIC_V)
