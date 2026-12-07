"""Gera os ícones do app (PNG) com Pillow: fundo verde, anel de "relógio" e um ponto de interrogação.

Uso: python tools/gerar-icones.py
"""
import math
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'icons')
TOP = (49, 160, 112)      # verde claro (canto de cima)
BOTTOM = (16, 84, 58)     # verde escuro (canto de baixo)
FONTS = [r'C:\Windows\Fonts\segoeuib.ttf', r'C:\Windows\Fonts\arialbd.ttf',
         '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']


def font(size):
    for f in FONTS:
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def gradient(n):
    """Degradê na diagonal, sem laço por pixel (linhas e colunas combinadas)."""
    ramp = Image.linear_gradient('L').resize((n, n))           # 0 em cima → 255 embaixo
    diag = Image.blend(ramp, ramp.transpose(Image.Transpose.ROTATE_90).transpose(Image.Transpose.FLIP_LEFT_RIGHT), 0.5)
    top = Image.new('RGB', (n, n), TOP)
    bottom = Image.new('RGB', (n, n), BOTTOM)
    return Image.composite(bottom, top, diag)


def draw_icon(n, scale):
    """scale = fração do lado ocupada pelo desenho (menor no maskable, que é cortado em círculo)."""
    S = n * 4  # desenha grande e reduz: bordas suaves
    img = gradient(S).convert('RGBA')
    cx = cy = S / 2
    r = S * 0.30 * scale
    w = S * 0.075 * scale
    box = [cx - r, cy - r, cx + r, cy + r]
    track = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(track).ellipse(box, outline=(255, 255, 255, 70), width=round(w))
    img = Image.alpha_composite(img, track)
    d = ImageDraw.Draw(img)
    start, end = -90, 200
    d.arc(box, start=start, end=end, fill=(255, 255, 255, 255), width=round(w))
    for ang in (start, end):  # pontas arredondadas
        a = math.radians(ang)
        px, py = cx + (r - w / 2) * math.cos(a), cy + (r - w / 2) * math.sin(a)
        d.ellipse([px - w / 2, py - w / 2, px + w / 2, py + w / 2], fill=(255, 255, 255, 255))
    f = font(round(S * 0.30 * scale))
    d.text((cx, cy + S * 0.005), '?', font=f, fill=(255, 255, 255, 255), anchor='mm')
    return img.resize((n, n), Image.LANCZOS).convert('RGB')


def main():
    os.makedirs(OUT, exist_ok=True)
    draw_icon(192, 1.0).save(os.path.join(OUT, 'icon-192.png'), optimize=True)
    draw_icon(512, 1.0).save(os.path.join(OUT, 'icon-512.png'), optimize=True)
    draw_icon(512, 0.78).save(os.path.join(OUT, 'icon-maskable-512.png'), optimize=True)
    draw_icon(180, 1.0).save(os.path.join(OUT, 'apple-touch-icon.png'), optimize=True)
    print('ícones gerados em', OUT)


if __name__ == '__main__':
    main()
