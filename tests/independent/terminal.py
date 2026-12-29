"""Run the isolated game fixture's installed CLI with a real terminal."""
import os
import pty
import signal
import sys

pid, fd = pty.fork()
if not pid:
    os.execv(sys.argv[1], sys.argv[1:])


def stop(*_):
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        pass


signal.signal(signal.SIGTERM, stop)
pending = b''
answers = 0
while True:
    try:
        chunk = os.read(fd, 8192)
    except OSError:
        break
    if not chunk:
        break
    os.write(1, chunk)
    pending = (pending + chunk)[-512:]
    if answers >= 7:
        stop()
        break
    if b'[y/N]' in pending:
        os.write(fd, os.environ['ANSWER'].encode() + b'\n')
    elif b'(input hidden):' in pending:
        os.write(fd, b'Fictional Quest 2026!\n')
    else:
        continue
    answers += 1
    pending = b''
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
