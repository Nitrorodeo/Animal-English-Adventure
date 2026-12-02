"""Enregistrer des voix sans bloquer l'ordinateur (2026-12-01, Westimmo : « tu met tout le pc en beug »)."""
from __future__ import annotations

import ctypes
import os
import sys


def cores_for(total: int) -> int:
    """Au plus quatre cœurs, et jamais plus d'un quart de la machine (en priorité la plus basse : l'utilisateur passe avant)."""
    return max(1, min(4, total // 4))


def be_gentle() -> int:
    """Priorité la plus basse et quelques cœurs seulement ; à appeler avant de charger le modèle. Rend le nombre de cœurs."""
    n = cores_for(os.cpu_count() or 4)
    if sys.platform == "win32":
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.GetCurrentProcess.restype = ctypes.c_void_p
        me = ctypes.c_void_p(k.GetCurrentProcess())
        k.SetPriorityClass(me, 0x40)  # IDLE_PRIORITY_CLASS
        k.SetProcessAffinityMask(me, ctypes.c_size_t((1 << n) - 1))
    elif hasattr(os, "nice"):
        os.nice(19)
    return n
