#!/usr/bin/env python3
"""Capture the WeChat devtools simulator window and inject real OS mouse input.

Controlled over stdin with one JSON command per line; every command answers with one
JSON line on stdout.  Frames are written as JPEG files plus a manifest that records the
capture-relative timestamp of every frame and of every control command, so the encoder
can burn in a caption that matches what is actually on screen.

Requires: mss + Pillow (already installed on this machine), Windows.
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wintypes
import json
import os
import sys
import threading
import time

import cv2
import mss
import numpy as np
from PIL import Image

user32 = ctypes.windll.user32
try:  # physical pixels regardless of the display scaling in use
    user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
except Exception:
    pass

WINDOW_TITLE = os.environ.get("WECHATIDE_WINDOW", "butler-fab-demo")

MOUSE_MOVE = 0x0001
MOUSE_LEFTDOWN = 0x0002
MOUSE_LEFTUP = 0x0004
MOUSE_ABSOLUTE = 0x8000


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", ctypes.c_long),
        ("dy", ctypes.c_long),
        ("mouseData", ctypes.c_ulong),
        ("dwFlags", ctypes.c_ulong),
        ("time", ctypes.c_ulong),
        ("dwExtraInfo", ctypes.POINTER(ctypes.c_ulong)),
    ]


class INPUT(ctypes.Structure):
    _fields_ = [("type", ctypes.c_ulong), ("mi", MOUSEINPUT)]


_ENUM = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)


def find_window(title: str):
    """Return (hwnd, rect) of the first visible window with the given title."""
    hits = []

    def callback(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length:
            buf = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(hwnd, buf, length + 1)
            if buf.value == title:
                hits.append(hwnd)
        return True

    user32.EnumWindows(_ENUM(callback), 0)
    for hwnd in hits:
        rect = wintypes.RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(rect))
        width = rect.right - rect.left
        height = rect.bottom - rect.top
        if width > 200 and height > 400:
            return hwnd, rect
    raise SystemExit("window not found: " + title)


def screen_metrics():
    return user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)


def send_mouse(flags: int, x=None, y=None):
    sw, sh = screen_metrics()
    inp = INPUT()
    inp.type = 0
    if x is None:
        inp.mi.dwFlags = flags
    else:
        inp.mi.dx = int(round(x * 65535.0 / (sw - 1)))
        inp.mi.dy = int(round(y * 65535.0 / (sh - 1)))
        inp.mi.dwFlags = flags | MOUSE_ABSOLUTE
    user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(inp))


class Capture:
    def __init__(self):
        self.window, rect = find_window(WINDOW_TITLE)
        user32.ShowWindow(self.window, 9)
        user32.SetForegroundWindow(self.window)
        time.sleep(0.6)
        rect = wintypes.RECT()
        user32.GetWindowRect(self.window, ctypes.byref(rect))
        self.rect = rect
        self.t0 = None
        self.frames = []
        self.marks = {}
        self._dir = None
        self._fps = 15
        self._stop = threading.Event()
        self._thread = None
        self._lock = threading.Lock()
        self.crop = None

    def window_rect(self):
        return {
            "left": self.rect.left,
            "top": self.rect.top,
            "width": self.rect.right - self.rect.left,
            "height": self.rect.bottom - self.rect.top,
        }

    def now(self):
        return (time.perf_counter() - self.t0) * 1000.0

    def _grab(self, sct):
        return np.array(
            sct.grab(
                {
                    "left": self.rect.left,
                    "top": self.rect.top,
                    "width": self.rect.right - self.rect.left,
                    "height": self.rect.bottom - self.rect.top,
                }
            )
        )[:, :, :3]  # BGRA -> BGR; converted to RGB by the caller

    def snapshot(self):
        """Grab the device screen once (RGB) for measurements outside the frame loop."""
        with mss.mss() as sct:
            array = self._grab(sct)[:, :, ::-1]
        if self.crop:
            x, y, w, h = self.crop
            array = array[y : y + h, x : x + w]
        return array

    def _loop(self):
        interval = 1.0 / float(self._fps)
        index = 0
        with mss.mss() as sct:
            while not self._stop.is_set():
                started_at = time.perf_counter()
                array = self._grab(sct)[:, :, ::-1]  # mss hands back BGRA; keep RGB
                if self.crop:
                    x, y, w, h = self.crop
                    array = array[y : y + h, x : x + w]
                stamp = (started_at - self.t0) * 1000.0
                index += 1
                Image.fromarray(array).save(
                    os.path.join(self._dir, "frame-%05d.jpg" % index), quality=88
                )
                with self._lock:
                    self.frames.append({"i": index, "t": round(stamp, 1)})
                slack = interval - (time.perf_counter() - started_at)
                if slack > 0:
                    time.sleep(slack)

    def start(self, directory, fps, crop):
        self._dir = directory
        self._fps = fps
        self.crop = crop
        os.makedirs(directory, exist_ok=True)
        self.t0 = time.perf_counter()
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=5)
        manifest = {
            "window": self.window_rect(),
            "crop": list(self.crop) if self.crop else None,
            "fps": self._fps,
            "frames": list(self.frames),
            "marks": self.marks,
        }
        path = os.path.join(self._dir, "manifest.json")
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(manifest, handle, ensure_ascii=False, indent=2)
        return manifest, path


CAP = Capture()


def drag(x0, y0, x1, y1, duration_ms, steps):
    send_mouse(MOUSE_MOVE, x0, y0)
    time.sleep(0.12)
    started = time.perf_counter()
    send_mouse(MOUSE_LEFTDOWN, x0, y0)
    for step in range(1, steps + 1):
        ratio = step / float(steps)
        send_mouse(MOUSE_MOVE, int(round(x0 + (x1 - x0) * ratio)), int(round(y0 + (y1 - y0) * ratio)))
        target = started + duration_ms / 1000.0 * ratio
        slack = target - time.perf_counter()
        if slack > 0:
            time.sleep(slack)
    time.sleep(0.10)
    send_mouse(MOUSE_LEFTUP, x1, y1)


def click(x, y):
    send_mouse(MOUSE_MOVE, x, y)
    time.sleep(0.12)
    send_mouse(MOUSE_LEFTDOWN, x, y)
    time.sleep(0.07)
    send_mouse(MOUSE_LEFTUP, x, y)


def detect_fab():
    """Locate the butler entry: a white disc carrying a red unread badge at its top-right.

    The page background is a flat light grey and the content cards are white as well, so the
    disc is identified by shape (roughly square, one button wide) and by the red badge that
    only the entry has.
    """
    array = CAP.snapshot()
    height, width = array.shape[0], array.shape[1]
    bgr = array[:, :, ::-1]
    gray = array.mean(axis=2)
    top = int(height * 0.40)  # the entry always floats in the lower part of the page

    red = ((array[:, :, 0] > 200) & (array[:, :, 1] < 130) & (array[:, :, 2] < 130)).astype(np.uint8)
    red[:top, :] = 0
    white = ((gray > 251) & (bgr[:, :, 0] > 251)).astype(np.uint8)
    white[:top, :] = 0

    count, labels, stats, centroids = cv2.connectedComponentsWithStats(white, connectivity=8)
    candidates = []
    for index in range(1, count):
        x, y, w, h, area = stats[index]
        if not (45 <= w <= 95 and 45 <= h <= 95):
            continue
        if abs(w - h) > 14 or area < 0.5 * w * h:
            continue
        candidates.append((x, y, w, h, centroids[index]))
    if not candidates:
        return None

    best = None
    for x, y, w, h, centre in candidates:
        # the badge overlaps the top-right corner of the disc
        x0, y0 = max(0, x + int(w * 0.5)), max(0, y - int(h * 0.25))
        patch = red[y0 : y0 + int(h * 0.7), x0 : x0 + int(w * 0.8)]
        hits = int(patch.sum())
        score = hits * 1000 + int(w * h)
        if best is None or score > best[0]:
            best = (score, x, y, w, h, centre, hits)
    if not best or best[6] < 20:
        return None
    _, x, y, w, h, centre, hits = best
    origin_x = CAP.rect.left + (CAP.crop[0] if CAP.crop else 0)
    origin_y = CAP.rect.top + (CAP.crop[1] if CAP.crop else 0)
    return {
        "cx": round(float(centre[0]) + origin_x, 1),
        "cy": round(float(centre[1]) + origin_y, 1),
        "size": [int(w), int(h)],
        "badgePixels": hits,
        "crop": list(CAP.crop) if CAP.crop else None,
    }


def main():
    # the controller speaks UTF-8; the Windows console default (GBK) would mangle non-ASCII paths
    for stream in (sys.stdin, sys.stdout):
        try:
            stream.reconfigure(encoding="utf-8")
        except Exception:
            pass
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        command = json.loads(line)
        name = command.get("cmd")
        try:
            if name == "probe":
                reply = {"ok": True, "window": CAP.window_rect(), "screen": list(screen_metrics())}
            elif name == "start":
                CAP.start(command["dir"], float(command.get("fps", 15)), command.get("crop"))
                reply = {"ok": True, "window": CAP.window_rect()}
            elif name == "drag":
                before = CAP.now()
                drag(
                    command["x0"],
                    command["y0"],
                    command["x1"],
                    command["y1"],
                    float(command.get("ms", 2000)),
                    int(command.get("steps", 24)),
                )
                reply = {"ok": True, "t_start": round(before, 1), "t_end": round(CAP.now(), 1)}
            elif name == "click":
                before = CAP.now()
                click(command["x"], command["y"])
                reply = {"ok": True, "t": round(before, 1), "t_end": round(CAP.now(), 1)}
            elif name == "detect":
                reply = {"ok": True, "fab": detect_fab(), "window": CAP.window_rect()}
            elif name == "snapshot":
                array = CAP.snapshot()
                target = command["path"]
                Image.fromarray(array).save(target)
                reply = {"ok": True, "path": target, "size": [int(array.shape[1]), int(array.shape[0])]}
            elif name == "mark":
                stamp = round(CAP.now() if CAP.t0 else 0.0, 1)
                CAP.marks[command["name"]] = {"t": stamp, "value": command.get("value")}
                reply = {"ok": True, "t": stamp}
            elif name == "stop":
                manifest, path = CAP.stop()
                reply = {"ok": True, "frames": len(manifest["frames"]), "manifest": path}
            else:
                reply = {"ok": False, "error": "unknown command: " + str(name)}
        except Exception as error:  # keep the channel alive, report the failure
            reply = {"ok": False, "error": str(error)}
        sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
        sys.stdout.flush()
        if name == "stop":
            break


if __name__ == "__main__":
    main()
