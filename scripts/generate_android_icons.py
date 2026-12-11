import os
from PIL import Image, ImageDraw

SOURCE_ICON = os.path.join("src", "assets", "images", "app_icon_logo_1796975351178.jpg")
RES_DIR = os.path.join("android", "app", "src", "main", "res")
BG_COLOR = (7, 11, 20, 255)  # #070B14

DENSITIES = {
    "mipmap-mdpi": (48, 108),
    "mipmap-hdpi": (72, 162),
    "mipmap-xhdpi": (96, 216),
    "mipmap-xxhdpi": (144, 324),
    "mipmap-xxxhdpi": (192, 432),
}


def make_rounded_icon(img: Image.Image, size: int, radius_ratio: float) -> Image.Image:
    resized = img.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    radius = max(1, int(size * radius_ratio))
    draw.rounded_rectangle([(0, 0), (size - 1, size - 1)], radius=radius, fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out


def make_round_icon(img: Image.Image, size: int) -> Image.Image:
    resized = img.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse([(0, 0), (size - 1, size - 1)], fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out


def make_adaptive_foreground(img: Image.Image, size: int) -> Image.Image:
    # Place emblem inside the 72/108 adaptive safe zone with solid #070B14 background
    canvas = Image.new("RGBA", (size, size), BG_COLOR)
    inner_size = int(size * 0.72)
    resized = img.resize((inner_size, inner_size), Image.Resampling.LANCZOS).convert("RGBA")
    offset = (size - inner_size) // 2
    canvas.paste(resized, (offset, offset), resized)
    return canvas


def main() -> None:
    if not os.path.exists(SOURCE_ICON):
        raise FileNotFoundError(f"Missing source icon: {SOURCE_ICON}")
    if not os.path.isdir(RES_DIR):
        raise FileNotFoundError(f"Missing Android res dir: {RES_DIR}")

    source = Image.open(SOURCE_ICON).convert("RGBA")

    for folder, (launcher_px, fg_px) in DENSITIES.items():
        target_dir = os.path.join(RES_DIR, folder)
        os.makedirs(target_dir, exist_ok=True)

        make_rounded_icon(source, launcher_px, 0.2).save(
            os.path.join(target_dir, "ic_launcher.png"), format="PNG", optimize=True
        )
        make_round_icon(source, launcher_px).save(
            os.path.join(target_dir, "ic_launcher_round.png"), format="PNG", optimize=True
        )
        make_adaptive_foreground(source, fg_px).save(
            os.path.join(target_dir, "ic_launcher_foreground.png"), format="PNG", optimize=True
        )

    values_dir = os.path.join(RES_DIR, "values")
    os.makedirs(values_dir, exist_ok=True)
    bg_xml = os.path.join(values_dir, "ic_launcher_background.xml")
    with open(bg_xml, "w", encoding="utf-8") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            "<resources>\n"
            '    <color name="ic_launcher_background">#070B14</color>\n'
            "</resources>\n"
        )

    print("Generated Android launcher icons successfully.")


if __name__ == "__main__":
    main()
