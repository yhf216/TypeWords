"""Package the existing TypeWords logo as a multi-resolution Windows icon.

Requires Pillow. This preserves the original artwork in public/favicon.ico,
which is actually a PNG file despite its extension.
"""

from pathlib import Path

from PIL import Image


root = Path(__file__).resolve().parent.parent
with Image.open(root / "public" / "favicon.ico") as image:
    image.convert("RGBA").save(
        root / "public" / "typewords-desktop.ico",
        format="ICO",
        bitmap_format="bmp",  # DIB frames also render correctly in .NET Framework Icon.ToBitmap.
        sizes=[(size, size) for size in (16, 24, 32, 48, 64, 128, 256)],
    )
print("Created public/typewords-desktop.ico from the existing TypeWords logo")
